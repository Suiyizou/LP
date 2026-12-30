package com.cargoplanner.backend.assistant;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.customer.*;
import com.cargoplanner.backend.customer.AssignmentAssistantService.Item;
import com.cargoplanner.backend.customer.AssignmentAssistantService.Plan;
import com.cargoplanner.backend.customer.AssignmentAssistantService.Proposed;
import com.cargoplanner.backend.customer.AssignmentAssistantService.Row;
import com.cargoplanner.backend.shipment.ShipmentTrackingService;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import static com.cargoplanner.backend.assistant.CopilotWorkflowService.*;

/** Only used from the workflow transaction. No credentials in previews or receipts. */
@Component
public class ClientAllocation {
  private final BusinessCustomerService sales;
  private final CustomerLookupService customers;
  private final CustomerInputRules rules;
  private final MenuPermissions menus;
  private final AssignmentAssistantService assignment;
  private final ShipmentTrackingService tracking;
  private final JdbcTemplate db;

  public ClientAllocation(BusinessCustomerService sales, CustomerLookupService customers,
      CustomerInputRules rules, MenuPermissions menus, AssignmentAssistantService assignment,
      ShipmentTrackingService tracking, JdbcTemplate db) {
    this.sales=sales;
    this.customers=customers;
    this.rules=rules;
    this.menus=menus;
    this.assignment=assignment;
    this.tracking=tracking;
    this.db=db;
  }

  // id is mandatory for reuse. Names are never sufficient authority to adopt an existing account.
  public record Recipient(String id, String displayName, String username, String partyRole,
                          String clientCode, List<String> shipmentIds) {}
  public record Scope(String customerId, String name, boolean created, boolean menu, List<String> references,
                      int batchVisible, long totalVisible) {}

  private static CustomerPrincipal principal(CustomerRecord c) {
    return new CustomerPrincipal(c.id(), c.publicId(), c.username(), c.displayName(), c.partyRole(), c.status());
  }

  private Proposed checkNew(Recipient row, AuthenticatedUser actor, Set<String> codes) {
    String name = rules.normalizeDisplayName(row.displayName());
    String login = rules.normalizeUsername(row.username());
    String code = clean(row.clientCode()).toUpperCase(Locale.ROOT);
    if (!code.matches("[A-Z0-9._-]{6,10}") || !codes.add(code))
      throw invalid("请为每个新客户填写不同的 6–10 位客户码。");
    if (!List.of("SHIPPER", "CONSIGNEE").contains(clean(row.partyRole())))
      throw invalid("请明确新客户的收发货身份。");
    String sql = "SELECT 1 FROM cp_customers WHERE status <> 'DELETED' AND LOWER(display_name)=LOWER(?)";
    List<Integer> names = actor.isAdmin()
        ? db.queryForList(sql+" LIMIT 1", Integer.class, name)
        : db.queryForList(sql+" AND responsible_agent_id=? LIMIT 1", Integer.class, name, actor.id());
    if (!names.isEmpty()) throw invalid("名录中已有同名客户，请选择原客户或核实全称。");
    if (!db.queryForList("""
        SELECT 1 FROM cp_customers WHERE LOWER(username)=LOWER(?) OR UPPER(client_code)=? LIMIT 1
        """, Integer.class, login, code).isEmpty())
      throw invalid("登录名或客户码不可用，请核实后重新预览。");
    return new Proposed(name, login, row.partyRole());
  }

  Review preflight(Request r, AuthenticatedUser actor) {
    if (r.recipients()==null || r.recipients().isEmpty() || r.recipients().size()>8 || r.publish()==null)
      throw invalid("请指定 1–8 家客户，并确认是否发布。");
    Map<String,Proposed> proposed = new HashMap<>();
    List<Item> items = new ArrayList<>();
    List<Change> changes = new ArrayList<>();
    List<Object> versions = new ArrayList<>();
    Set<String> names = new HashSet<>(), logins = new HashSet<>(), codes = new HashSet<>();
    for (Recipient row : r.recipients()) {
      if (row==null || row.shipmentIds()==null || row.shipmentIds().isEmpty() ||
          row.shipmentIds().size()+items.size()>20)
        throw invalid("每家至少一票，合计最多 20 票。");
      String id = clean(row.id());
      Proposed target;
      boolean create = id.isEmpty();
      if (create) {
        id = "new_"+proposed.size();
        target = checkNew(row, actor, codes);
        proposed.put(id, target);
      } else {
        customers.requireActiveShipmentImportCustomer(id, actor);
        CustomerRecord c = customers.requireManaged(id,actor);
        if (!id.equals(c.publicId()) || !CustomerLookupService.UNIQUE_PARTY_ROLES.contains(clean(c.partyRole())))
          throw invalid("客户已变更，请重新选择。");
        if (r.publish() && !menus.current(principal(c)).permissions().contains("business"))
          throw invalid("客户没有业务菜单权限，请联系管理员核对。助手不会修改权限。");
        target = new Proposed(c.displayName(), c.username(), c.partyRole());
        versions.add(Arrays.asList(id,c.responsibleAgentId(),c.updatedAt()));
      }
      if (!names.add(target.displayName().toLowerCase(Locale.ROOT)) ||
          !logins.add(target.username().toLowerCase(Locale.ROOT)))
        throw invalid("客户重名或重复，请逐家核实。");
      changes.add(new Change(target.displayName(), create ? "新建客户" : "已有客户",
          target.username(), "SHIPPER".equals(target.partyRole()) ? "发货人" : "收货人"));
      for (String ticket : row.shipmentIds()) items.add(new Item(ticket,id));
    }
    var checked=assignment.preflight(new Plan(items,r.publish(),null),actor,proposed);
    versions.add(checked.get("version"));
    for (Object raw : (List<?>)checked.get("rows")) {
      Row row=(Row) raw;
      String before=switch(row.previous()) {
        case "NEW" -> "未分配";
        case "DRAFT" -> "草稿";
        case "PUBLISHED" -> "已发布";
        default -> throw invalid("原关联状态异常，请先核实。");
      };
      changes.add(new Change(row.carrier()+" · "+row.referenceNo(), row.displayName(), before,
          r.publish() ? "已发布" : "草稿"));
    }
    return new Review(changes, versions);
  }

  List<Scope> execute(Request r, AuthenticatedUser actor, List<String> passwords, String ip) {
    if (passwords.size()!=r.recipients().stream().filter(v->clean(v.id()).isEmpty()).count())
      throw invalid("请只为本次新建的客户填写初始密码。");
    List<Item> items = new ArrayList<>();
    List<String> clients = new ArrayList<>();
    int index = 0;
    for (Recipient recipient : r.recipients()) {
      String id = clean(recipient.id());
      if (id.isEmpty()) {
        String pass = passwords.get(index++);
        rules.validateInternalPassword(pass);
        if (recipient.username().contains(pass) || recipient.displayName().contains(pass)
            || recipient.clientCode().contains(pass)) throw invalid("初始密码不能出现在开户资料中。");
        var request = new CreateCustomerRequest(recipient.username(), pass, recipient.displayName(),
            recipient.partyRole(), recipient.clientCode());
        id = (String)sales.create(request,actor,ip).get("id");
        CustomerRecord fresh = customers.requireManaged(id,actor);
        if (!fresh.username().equals(clean(recipient.username())) || !fresh.displayName().equals(clean(recipient.displayName()))
            || !fresh.partyRole().equals(recipient.partyRole()) || !fresh.clientCode().equalsIgnoreCase(clean(recipient.clientCode())))
          throw mismatch();
      }
      clients.add(id);
      for (String ticket : recipient.shipmentIds()) items.add(new Item(ticket,id));
    }
    // The same transaction still holds the original ticket locks. Re-run the
    // established guard with the actual new IDs, never placeholders.
    var actual=assignment.preview(new Plan(items,r.publish(),null),actor);
    assignment.confirm(new Plan(items,r.publish(),(String)actual.get("proof")),actor,ip);
    List<Scope> scopes = new ArrayList<>();
    for (int i=0;i<clients.size();i++) {
      Recipient row=r.recipients().get(i);
      CustomerRecord customer=customers.requireManaged(clients.get(i),actor);
      CustomerPrincipal principal = principal(customer);
      boolean menu=menus.current(principal).permissions().contains("business");
      if (r.publish() && !menu) throw mismatch();
      List<String> refs=new ArrayList<>();
      for (String ticket : row.shipmentIds()) {
        // Require exactly one binding, including any shipper/consignee role.
        List<String> rows=db.queryForList("""
            SELECT CASE WHEN a.customer_id=? AND a.publication_status=? AND a.relationship_role=?
            THEN (SELECT r.reference_no_raw FROM cp_shipment_references r WHERE r.shipment_id=s.id
                  ORDER BY CASE WHEN r.reference_type='BOOKING' THEN 0 ELSE 1 END,
                  r.primary_reference DESC,r.id LIMIT 1) ELSE NULL END
            FROM cp_customer_shipment_access a JOIN cp_shipments s ON s.id=a.shipment_id WHERE s.public_id=?
            """, String.class, customer.id(),r.publish()?"PUBLISHED":"DRAFT",customer.partyRole(),ticket);
        if (rows.size()!=1 || rows.get(0)==null) throw mismatch();
        refs.add(rows.get(0));
        if (r.publish() && !tracking.readAssignedSnapshotByShipmentId(ticket,principal)
            .path("customerReadOnly").asBoolean()) throw mismatch();
      }
      long total=menu ? tracking.listAssignedSnapshots(principal,1,5).path("total").asLong(-1) : 0;
      int visible=r.publish()?refs.size():0;
      boolean created=clean(row.id()).isEmpty();
      if (total<visible || (created && total!=visible)) throw mismatch();
      scopes.add(new Scope(customer.publicId(), customer.displayName(), created, menu, refs, visible, total));
    }
    return scopes;
  }

}
