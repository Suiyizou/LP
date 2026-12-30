package com.cargoplanner.backend.customer;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.common.ApiException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** One recipient per shipment, independent of shipper/consignee roles.
 * The model never receives a public ID or an executable confirmation. */
@Service
public class AssignmentAssistantService {
  public record Item(String shipmentId, String customerId) {}
  public record Plan(List<Item> items, Boolean publish, String proof) {}
  public record Row(String shipmentId, String referenceNo, String carrier, String customerId,
                    String displayName, String username, String partyRole, String previous, String agentUsername) {}
  public record Proposed(String displayName, String username, String partyRole) {}
  private record Target(long id, String publicId, String displayName, String username, String partyRole) {}
  private final CustomerAccessGuard guard;
  private final CustomerLookupService customers;
  private final ShipmentLookupService shipments;
  private final CustomerShipmentBindingService binding;
  private final JdbcTemplate db;
  private final ObjectMapper json;
  private final byte[] key = new byte[32];
  // Like the signing key, the replay cache is private to this JVM. Restarting
  // invalidates outstanding proofs. No shipment data is stored in the cache.
  private final Map<String,Long> spent=new HashMap<>();
  // Opaque, cancellable UI handles. Keep the actual authority to commit on the server.
  private record Approval(long actor, String role, long revision, long expires, Plan plan) {}
  private final Map<String,Approval> pending=new HashMap<>();

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public Map<String,Object> previewTool(Plan request,AuthenticatedUser actor,long revision) {
    var checked=check(request,actor,null,false,Map.of(),false);
    long now=System.currentTimeMillis(), expires=(Long)checked.get("expiresAt");
    String handle=UUID.randomUUID().toString();
    var frozen=new Plan(List.copyOf(request.items()),request.publish(),(String)checked.get("proof"));
    synchronized(pending) {
      pending.values().removeIf(p->p.expires()<=now);
      if (pending.size()>=10000 || pending.values().stream().filter(p->p.actor()==actor.id()).count()>=64)
        throw invalid("未确认的预览过多，请先取消或等待过期。");
      pending.put(handle,new Approval(actor.id(),actor.role(),revision,expires,frozen));
    }
    return Map.of("rows",checked.get("rows"),"publish",request.publish(),"proof",handle,"expiresAt",expires,
        "operation",request.publish()?"PUBLISH":"SAVE_DRAFT");
  }
  private Approval take(String handle, AuthenticatedUser actor) {
    guard.requireManager(actor);
    synchronized(pending) {
      var approval=pending.get(handle);
      if(approval==null || approval.actor()!=actor.id() || !approval.role().equals(actor.role())) throw stale();
      pending.remove(handle);
      if(approval.expires()<=System.currentTimeMillis()) throw stale();
      return approval;
    }
  }
  public void cancelTool(String proof, AuthenticatedUser actor) {
    take(proof,actor);
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public Map<String,Object> confirmTool(Plan submitted, AuthenticatedUser actor,long revision,String ip) {
    var approved=take(submitted.proof(),actor);
    var frozen=approved.plan();
    if(revision!=approved.revision() || !frozen.items().equals(submitted.items()) ||
        !frozen.publish().equals(submitted.publish())) throw stale();
    return check(frozen,actor,ip,true,Map.of(),false);
  }

  public AssignmentAssistantService(CustomerAccessGuard guard, CustomerLookupService customers,
      ShipmentLookupService shipments, CustomerShipmentBindingService binding,
      JdbcTemplate db, ObjectMapper json) {
    this.guard=guard;
    this.customers=customers;
    this.shipments=shipments;
    this.binding=binding;
    this.db=db;
    this.json=json;
    new SecureRandom().nextBytes(key);
  }

  private static ApiException invalid(String message) {
    return new ApiException(HttpStatus.BAD_REQUEST, "ASSIGNMENT_PLAN_INVALID", message);
  }

  private static ApiException stale() {
    return new ApiException(HttpStatus.CONFLICT, "ASSIGNMENT_CHANGED", "分配方案已失效，或票单、客户信息发生变化。请重新核对。");
  }

  private String sign(Object payload) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(key, "HmacSHA256"));
      return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(json.writeValueAsBytes(payload)));
    } catch (Exception e) {
      throw new IllegalStateException("Cannot validate assignment preview", e);
    }
  }

  private synchronized void consume(String proof, long expires) {
    long now=System.currentTimeMillis();
    spent.values().removeIf(deadline->deadline<=now);
    if (spent.size()>=10000 || expires<=now || spent.putIfAbsent(proof,expires)!=null) throw stale();
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public Map<String,Object> preview(Plan plan, AuthenticatedUser actor) {
    return check(plan, actor, null, false, Map.of(), false);
  }

  /** Read-only preflight for an enclosing workflow. A proposed recipient never
   * has an existing binding and can never be passed into the write path. */
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public Map<String,Object> preflight(Plan plan, AuthenticatedUser actor, Map<String,Proposed> proposed) {
    return check(plan, actor, null, false, proposed, true);
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public Map<String,Object> confirm(Plan plan, AuthenticatedUser actor, String ip) {
    return check(plan, actor, ip, true, Map.of(), false);
  }

  private Map<String,Object> check(Plan plan, AuthenticatedUser actor, String ip, boolean write,
      Map<String,Proposed> proposed, boolean preflight) {
    guard.requireManager(actor);
    if (plan == null || plan.publish()==null || plan.items()==null || plan.items().isEmpty() || plan.items().size()>20)
      throw invalid("请选择 1 至 20 票，明确是否发布。");
    long now=System.currentTimeMillis(), until=now+300000L;
    if (write) {
      if (plan.proof()==null || !plan.proof().matches("[0-9]{13}\\.[a-zA-Z0-9_-]{43}")) throw stale();
      until=Long.parseLong(plan.proof().substring(0,13));
      if (until<=now || until>now+300000L) throw stale();
    }
    Map<String,List<String>> groups=new TreeMap<>();
    Set<String> unique=new HashSet<>();
    for (Item item:plan.items()) {
      if (item==null || item.customerId()==null || item.shipmentId()==null ||
          !item.customerId().matches("[a-zA-Z0-9_-]{1,64}") || !item.shipmentId().matches("[a-zA-Z0-9_-]{1,64}"))
        throw invalid("每票必须明确选择一家客户。");
      if (!unique.add(item.shipmentId().toLowerCase(Locale.ROOT))) throw invalid("同一票只能指定一家客户。");
      groups.computeIfAbsent(item.customerId(), k->new ArrayList<>()).add(item.shipmentId());
    }
    if (groups.size()>8) throw invalid("单次最多选择 8 家客户。");
    Map<String,Target> clients=new HashMap<>();
    Map<String,String> agents=new HashMap<>();
    List<Object> versions=new ArrayList<>();
    for (String id:groups.keySet()) {
      if (preflight && !write && proposed.containsKey(id)) {
        Proposed draft=proposed.get(id);
        if (!id.startsWith("new_") || !CustomerLookupService.UNIQUE_PARTY_ROLES.contains(draft.partyRole()))
          throw invalid("请明确新客户的收发货身份。");
        clients.put(id,new Target(-1, id, draft.displayName(), draft.username(), draft.partyRole()));
        continue;
      }
      customers.requireActiveShipmentImportCustomer(id,actor);
      CustomerRecord customer=customers.requireManaged(id,actor);
      if (!id.equals(customer.publicId()) || !"ACTIVE".equals(customer.status())) throw stale();
      if (customer.partyRole()==null || !CustomerLookupService.UNIQUE_PARTY_ROLES.contains(customer.partyRole()))
        throw new ApiException(HttpStatus.CONFLICT,"ASSIGNMENT_CUSTOMER_ROLE",
            "仅可分配给发货人或收货人客户。请核对所选客户的货运身份后重新预览。");
      // A transfer can change the audience without changing the shipment or the customer name.
      // Lock and include both employee links and historical overseas scopes in the reviewed version.
      var links=db.queryForList("""
          SELECT a.employee_user_id, a.updated_at, u.username, u.role, u.status
          FROM cp_customer_employee_assignments a JOIN cp_users u ON u.id=a.employee_user_id
          WHERE a.customer_id=? ORDER BY a.employee_user_id FOR UPDATE
          """,customer.id());
      if (links.size()>1 || links.stream().anyMatch(link ->
          !"ACTIVE".equals(link.get("status")) || !"OVERSEA_AGENT".equals(link.get("role"))))
        throw new ApiException(HttpStatus.CONFLICT,"ASSIGNMENT_AGENT_INVALID",
            "客户的海外代理关联异常，请先核对代理账号。");
      if (!links.isEmpty()) agents.put(id,(String)links.get(0).get("username"));
      if (!db.queryForList("""
          SELECT oversea_agent_customer_id FROM cp_oversea_agent_customers
          WHERE customer_id=? FOR UPDATE
          """,Long.class,customer.id()).isEmpty())
        throw new ApiException(HttpStatus.CONFLICT,"ASSIGNMENT_LEGACY_AGENT",
            "客户仍关联旧版代理客户账号，请先人工核实可见范围。");
      versions.add(List.of(id,customer.responsibleAgentId(),links));
      clients.put(id,new Target(customer.id(), id, customer.displayName(), customer.username(), customer.partyRole()));
    }
    // Lock in stable order, recheck ownership, publication and all existing bindings.
    Map<String,Row> rows=new HashMap<>();
    for (Item item:plan.items().stream().sorted(Comparator.comparing(Item::shipmentId)).toList()) {
      Target client=clients.get(item.customerId());
      ShipmentRecord s=shipments.requireShipment(item.shipmentId());
      customers.lockShipment(s.id());
      if (!s.publicId().equals(item.shipmentId())) throw stale();
      shipments.requireShipmentAssignmentAuthority(s,actor);
      // A pending import must first be reconciled with its customer code. Otherwise
      // resolving it after assignment could grant an unrelated account access.
      if (db.queryForList("""
          SELECT match_status FROM cp_shipment_client_match_queue
          WHERE shipment_id = ? FOR UPDATE
          """, String.class, s.id()).stream().anyMatch("PENDING"::equalsIgnoreCase))
        throw new ApiException(HttpStatus.CONFLICT,"ASSIGNMENT_PENDING_MATCH",
            "第 "+(plan.items().indexOf(item)+1)+" 票有待确认的客户码匹配。请先人工处理匹配，再重新预览。");
      List<String> statuses=db.query(
          "SELECT customer_id, publication_status FROM cp_customer_shipment_access WHERE shipment_id=? FOR UPDATE",
          (rs, idx)->rs.getLong(1)==client.id()?rs.getString(2):"OTHER",s.id());
      if (statuses.size()>1 || statuses.contains("OTHER"))
        throw new ApiException(HttpStatus.CONFLICT,"ASSIGNMENT_OTHER_CUSTOMER",
            "第 "+(plan.items().indexOf(item)+1)+" 票已关联其他客户。未写入任何分配，请到票单详情核实原授权。");
      // An unbound historical ticket may still carry files addressed by staff to
      // the old customer. Require an explicit review instead of changing ownership.
      if (!db.queryForList("""
          SELECT id FROM cp_shipment_files
          WHERE shipment_id = ? AND status = 'READY' AND uploader_customer_id IS NULL
            AND target_customer_id IS NOT NULL AND target_customer_id <> ?
          LIMIT 1 FOR UPDATE
          """, Long.class, s.id(), client.id()).isEmpty())
        throw new ApiException(HttpStatus.CONFLICT,"ASSIGNMENT_OTHER_RECIPIENT",
            "第 "+(plan.items().indexOf(item)+1)+" 票仍有发给其他客户的附件。请到票单详情核对附件权限后重新预览。");
      if (hasRoleSharedAttachment(s.id()))
        throw new ApiException(HttpStatus.CONFLICT,"ASSIGNMENT_SHARED_FILE",
            "第 "+(plan.items().indexOf(item)+1)+" 票有按收发货人角色共享的附件。请先人工核对附件权限，改为仅内部可见或指定收件客户后重新预览。");
      String state=statuses.isEmpty()?"NEW":statuses.get(0);
      if ("PUBLISHED".equals(state) && !plan.publish()) throw invalid("已有公开票单不能通过保存草稿撤回，请先核对原授权。");
      if (!"NEW".equals(state) && !"DRAFT".equals(state) && !"PUBLISHED".equals(state)) throw stale();
      if ("PUBLISHED".equals(state) || ("DRAFT".equals(state) && !plan.publish()))
        throw new ApiException(HttpStatus.CONFLICT,"ASSIGNMENT_UNCHANGED",
            "第 "+(plan.items().indexOf(item)+1)+" 票"+("PUBLISHED".equals(state)?"已发布":"已保存为草稿")
            +"，无需重复操作。整批未写入，请移除该票后重新预览。");
      if (plan.publish()) binding.requirePublishableSnapshot(s.id());
      List<String> refs=db.queryForList("SELECT reference_no_raw FROM cp_shipment_references WHERE shipment_id=? ORDER BY CASE WHEN reference_type='BOOKING' THEN 0 ELSE 1 END, primary_reference DESC, id LIMIT 1",String.class,s.id());
      String reference=refs.isEmpty()?s.publicId():refs.get(0);
      versions.add(db.queryForMap("SELECT current_snapshot_id, updated_at, responsible_agent_id FROM cp_shipments WHERE id=?",s.id()));
      rows.put(s.publicId(),new Row(s.publicId(),reference,s.carrier(),client.publicId(),client.displayName(),client.username(),client.partyRole(),state,agents.getOrDefault(client.publicId(),"")));
    }
    List<Row> ordered=plan.items().stream().map(i->rows.get(i.shipmentId())).toList();
    if (preflight) return Map.of("rows",ordered,"version",sign(List.of(ordered, versions)));
    String proof=until+"."+sign(List.of(actor.id(),actor.role(),until,plan.publish(),ordered,versions));
    if (!write) return Map.of("proof",proof,"rows",ordered,"publish",plan.publish(),"expiresAt",until);
    if (until<=System.currentTimeMillis() || !MessageDigest.isEqual(proof.getBytes(StandardCharsets.US_ASCII),
        plan.proof().getBytes(StandardCharsets.US_ASCII))) throw stale();
    consume(proof,until);
    int added=0, visible=0;
    for (var group:groups.entrySet()) {
      var request=new ShipmentAssignmentRequest(group.getValue(),group.getKey(),plan.publish());
      var result=plan.publish() ? binding.assignShipments(request,actor,ip) : binding.saveAssistantDraft(request,actor,ip);
      added+=(Integer)result.get("assigned");
      visible+=(Integer)result.get("visibleCount");
    }
    // Before committing, match every row against the frozen recipient and publication state.
    List<Map<String,Object>> receipts=new ArrayList<>();
    String desired=plan.publish()?"PUBLISHED":"DRAFT";
    if (visible!=(plan.publish()?ordered.size():0) ||
        added!=ordered.stream().filter(row->"NEW".equals(row.previous())).count()) throw stale();
    for (var row:ordered) {
      var saved=db.queryForList("""
          SELECT s.public_id AS shipment_public_id, c.public_id, a.publication_status, a.relationship_role
          FROM cp_customer_shipment_access a JOIN cp_customers c ON c.id=a.customer_id
          JOIN cp_shipments s ON s.id=a.shipment_id WHERE s.public_id=?
          """,row.shipmentId());
      if (saved.size()!=1 || !row.customerId().equals(saved.get(0).get("public_id")) ||
          !desired.equals(saved.get(0).get("publication_status")) ||
          !row.partyRole().equals(saved.get(0).get("relationship_role")) ||
          !row.shipmentId().equals(saved.get(0).get("shipment_public_id"))) throw stale();
      receipts.add(Map.of("shipmentId",saved.get(0).get("shipment_public_id"),
          "customerId",saved.get(0).get("public_id"),"publicationStatus",saved.get(0).get("publication_status")));
    }
    return Map.of("total",ordered.size(),"customerCount",groups.size(),"assigned",added,
        "visibleCount",visible,"publish",plan.publish(),"atomic",true,"receipts",List.copyOf(receipts));
  }

  // Mirror ShipmentFileService's effective visibility. Explicit customer roles always
  // require review. Without recognized roles, legacy PARTIES defaults to both parties.
  private boolean hasRoleSharedAttachment(long shipmentId) {
    return !db.queryForList("""
        SELECT f.id FROM cp_shipment_files f
        WHERE f.shipment_id = ? AND f.status = 'READY'
          AND f.uploader_customer_id IS NULL AND f.target_customer_id IS NULL
          AND (
            EXISTS (
              SELECT 1 FROM cp_shipment_file_visibility_roles r
              WHERE r.shipment_file_id = f.id
                AND UPPER(TRIM(r.visibility_role)) IN ('SHIPPER', 'CONSIGNEE')
            )
            OR (
              UPPER(TRIM(COALESCE(f.visibility, 'PARTIES'))) NOT IN ('INTERNAL', 'INTERNAL_ONLY')
              AND NOT EXISTS (
                SELECT 1 FROM cp_shipment_file_visibility_roles r
                WHERE r.shipment_file_id = f.id
                  AND REPLACE(REPLACE(UPPER(TRIM(r.visibility_role)), '-', '_'), ' ', '_')
                      IN ('AGENT', 'OVERSEA_AGENT', 'OVERSEAS_AGENT')
              )
            )
          )
        LIMIT 1 FOR UPDATE
        """, Long.class, shipmentId).isEmpty();
  }
}
