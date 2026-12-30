package com.cargoplanner.backend.assistant;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.customer.*;
import com.cargoplanner.backend.shipment.TrackingCarriers;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.security.MessageDigest;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Fixed write operations only. Approval binds actor, permission revision, exact
 * request and DB state. A restart invalidates previews. No secrets or order data
 * in the bounded token cache. Consume before mutation to block concurrent retries.
 */
@Service
public class CopilotWorkflowService {
  public record Ticket(String carrier, String type, String number, String origin, String destination) {}
  public record Request(String action, List<ClientAllocation.Recipient> recipients, Boolean publish,
      List<Ticket> tickets, String targetId, String field, String value) {}
  public record Confirmation(String token, boolean approved, Request request, List<String> passwords) {}
  public record Change(String target, String field, String before, String after) {}
  public record Preview(String token, long expiresAt, List<Change> changes) {}
  public record Receipt(String receiptId, String action, List<Change> changes,
      List<ClientAllocation.Scope> scopes, List<String> shipmentIds) {}
  record Review(List<Change> changes, List<Object> versions) {}
  private record Approval(long actor, long expires, byte[] digest) {}
  private record Fields(String job, String po, String code, String updatedAt) {}
  public record Match(String shipmentId, String carrier, String referenceNo, String referenceType) {}

  private final Map<String,Approval> pending=new HashMap<>();
  private final BusinessCustomerService sales;
  private final CustomerLookupService customers;
  private final ShipmentLookupService shipments;
  private final MenuPermissions menus;
  private final CustomerAuditService audits;
  private final JdbcTemplate db;
  private final ObjectMapper json;
  private final ClientAllocation allocation;

  public CopilotWorkflowService(BusinessCustomerService sales, CustomerLookupService customers,
      ShipmentLookupService shipments, MenuPermissions menus, CustomerAuditService audits,
      JdbcTemplate db, ObjectMapper json, ClientAllocation allocation) {
    this.sales=sales;
    this.customers=customers;
    this.shipments=shipments;
    this.menus=menus;
    this.audits=audits;
    this.db=db;
    this.json=json;
    this.allocation=allocation;
  }

  static String clean(String s) { return s==null?"":s.trim(); }
  static ApiException invalid(String message) {
    return new ApiException(HttpStatus.BAD_REQUEST,"WORKFLOW_INVALID",message);
  }
  static ApiException mismatch() {
    return new ApiException(HttpStatus.CONFLICT,"WORKFLOW_READBACK_FAILED","回读结果与预期不一致，已回滚本次操作。");
  }
  private static ApiException stale() {
    return new ApiException(HttpStatus.CONFLICT,"WORKFLOW_STALE","预览已过期、已使用或业务数据发生了变化，请重新核对。");
  }
  private long authorize(AuthenticatedUser actor) {
    if (actor==null || (!actor.isBusiness() && !actor.isAdmin())) throw MenuPermissions.denied();
    var grant = menus.current(actor);
    MenuPermissions.require(grant,"business");
    return grant.revision();
  }

  /** Exact, ordered, all-or-nothing resolution limited to the caller's assignment scope. */
  @Transactional(readOnly=true)
  public List<Match> resolve(List<Ticket> inputs, AuthenticatedUser actor) {
    authorize(actor);
    if (inputs==null || inputs.isEmpty() || inputs.size()>20) throw invalid("请提供 1–20 票。");
    Set<String> ids=new HashSet<>();
    List<Match> matches=new ArrayList<>();
    for (Ticket t : inputs) {
      if (t==null || !ShipmentReferences.normalizeReference(t.number()).matches("[A-Z0-9-]{4,35}"))
        throw invalid("请核对票号格式。");
      String sql="""
          SELECT DISTINCT s.public_id,s.carrier_code,r.reference_no_raw,r.reference_type
          FROM cp_shipments s JOIN cp_shipment_references r ON r.shipment_id=s.id
          WHERE r.reference_no_normalized=?
          """;
      List<Object> params=new ArrayList<>();
      params.add(ShipmentReferences.normalizeReference(t.number()));
      if (!clean(t.carrier()).isEmpty()) { sql+=" AND s.carrier_code=?"; params.add(TrackingCarriers.canonicalCode(t.carrier())); }
      if (!clean(t.type()).isEmpty()) { sql+=" AND r.reference_type=?"; params.add(t.type()); }
      if (!actor.isAdmin()) {
        sql+=" AND "+ShipmentLookupService.shipmentAuthoritySql();
        params.addAll(List.of(actor.id(),actor.id(),actor.id()));
      }
      var rows=db.query(sql+" LIMIT 2",(rs,n)->new Match(rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4)),
          params.toArray());
      if (rows.size()!=1 || !ids.add(rows.get(0).shipmentId()))
        throw invalid("第 "+(matches.size()+1)+" 票未唯一匹配、重复或不可操作。请核实船司、单号和权限，未登记的请先建票。");
      matches.add(rows.get(0));
    }
    return matches;
  }

  private byte[] digest(Request r, AuthenticatedUser actor, long revision, Review review) {
    try {
      return MessageDigest.getInstance("SHA-256").digest(
          json.writeValueAsBytes(List.of(actor.id(), actor.role(), revision, r, review)));
    } catch (Exception e) {
      throw new IllegalStateException("Workflow serialization failed",e);
    }
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public Preview preview(Request r,AuthenticatedUser actor) {
    long revision=authorize(actor);
    Review review=review(r,actor);
    String nonce=UUID.randomUUID().toString();
    long now=System.currentTimeMillis(), until=now+300000;
    byte[] digest=digest(r,actor,revision,review);
    synchronized (pending) {
      pending.values().removeIf(v->v.expires()<=now);
      if (pending.size()>=10000 || pending.values().stream().filter(v->v.actor()==actor.id()).count()>=64)
        throw invalid("待确认的操作过多，请先取消或等待预览过期。");
      pending.put(nonce,new Approval(actor.id(),until,digest));
    }
    return new Preview(nonce,until,review.changes());
  }

  private Approval take(String nonce, AuthenticatedUser actor) {
    synchronized (pending) {
      Approval a=pending.get(nonce);
      if (a==null || a.actor()!=actor.id()) throw stale();
      pending.remove(nonce);
      if (a.expires()<=System.currentTimeMillis()) throw stale();
      return a;
    }
  }

  public void cancel(String nonce, AuthenticatedUser actor) {
    authorize(actor);
    take(nonce,actor);
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public Receipt confirm(Confirmation c,AuthenticatedUser actor,String ip) {
    long revision=authorize(actor);
    if (c==null || !c.approved()) throw invalid("请明确确认预览中的变更。");
    Approval approval=take(c.token(),actor);
    Request r=c.request();
    Review reviewed=review(r,actor);
    if (approval.expires()<=System.currentTimeMillis() ||
        !MessageDigest.isEqual(approval.digest(),digest(r,actor,revision,reviewed))) throw stale();
    List<ClientAllocation.Scope> scopes=List.of();
    List<String> tickets=new ArrayList<>();
    switch (r.action()) {
      case "allocateClients" -> scopes=allocation.execute(r,actor,c.passwords()==null?List.of():c.passwords(),ip);
      case "createShipment" -> {
        for (Ticket ticket : r.tickets()) {
          var request=manual(ticket);
          String id=(String)sales.createShipment(request,actor,ip).get("shipmentId");
          var saved=shipments.requireAvailableShipment(id,actor);
          if (!request.referenceNo().equals(saved.get("referenceNo")) ||
              !request.carrier().equals(saved.get("carrier")) || !request.referenceType().equals(saved.get("referenceType"))
              || ((Number)saved.get("customerCount")).intValue()!=0) throw mismatch();
          var snapshot=sales.getShipmentSnapshot(actor,id);
          if (!"MANUAL".equals(snapshot.get("sourceChannel")) ||
              !request.portOfLoading().equals(Objects.toString(snapshot.get("portOfLoading"),"")) ||
              !request.portOfDischarge().equals(Objects.toString(snapshot.get("portOfDischarge"),""))) throw mismatch();
          tickets.add(id);
        }
      }
      case "editShipment" -> {
        Fields old=fields(r.targetId(),actor);
        String value=reviewed.changes().get(0).after();
        var edit=new ShipmentBusinessFieldsUpdateItem(r.targetId(),
            "job".equals(r.field())?value:old.job(), "po".equals(r.field())?value:old.po(), old.code());
        sales.updateShipmentBusinessFields(new ShipmentBusinessFieldsBatchUpdateRequest(List.of(edit)),actor,ip);
        Fields check=fields(r.targetId(),actor);
        if (!Objects.equals(check.job(),edit.forwarderJobNumber()) || !Objects.equals(check.po(),edit.clientPoNumber())
            || !Objects.equals(check.code(),old.code())) throw mismatch();
        tickets.add(r.targetId());
      }
      case "editClient" -> {
        String value=reviewed.changes().get(0).after();
        boolean email="contactEmail".equals(r.field());
        CustomerRecord previous=customers.requireManaged(r.targetId(),actor);
        sales.update(r.targetId(),new UpdateCustomerRequest(null,null,null,null,null,
            email?null:value, email?value:null),actor,ip);
        CustomerRecord check=customers.requireManaged(r.targetId(),actor);
        if (!value.equals(email?check.contactEmail():check.remark()) ||
            !Objects.equals(email?previous.remark():previous.contactEmail(),email?check.remark():check.contactEmail()) ||
            !Objects.equals(previous.clientCode(),check.clientCode()) || !previous.username().equals(check.username()) ||
            !previous.status().equals(check.status()) || !previous.partyRole().equals(check.partyRole()) ||
            previous.responsibleAgentId()!=check.responsibleAgentId()) throw mismatch();
      }
      default -> throw invalid("没有此操作。");
    }
    String receipt=UUID.randomUUID().toString();
    String detail=r.action()+" receipt="+receipt;
    // Journal all affected targets with the same receipt ID. Client codes,
    // credentials, contact details, notes and shipment references stay out.
    for (String id : tickets)
      audits.shipment(actor,"COPILOT_TARGET",shipments.requireShipment(id).id(),detail,ip);
    if ("editClient".equals(r.action()))
      audits.customer(actor,"COPILOT_TARGET",customers.requireManaged(r.targetId(),actor).id(),detail,ip);
    for (int i=0;i<scopes.size();i++) {
      long customer=customers.requireManaged(scopes.get(i).customerId(),actor).id();
      audits.customer(actor,"COPILOT_TARGET",customer,detail+" created="+scopes.get(i).created(),ip);
      for (String id : r.recipients().get(i).shipmentIds())
        audits.shipment(actor,"COPILOT_TARGET",shipments.requireShipment(id).id(),
            detail+" customer="+customer+" publish="+r.publish(),ip);
    }
    audits.record(actor,"COPILOT_CONFIRMED","USER",actor.id(),detail,ip);
    return new Receipt(receipt,r.action(),reviewed.changes(),scopes,tickets);
  }

  private Review review(Request r, AuthenticatedUser actor) {
    if (r==null) throw invalid("缺少操作。");
    return switch (r.action()==null?"":r.action()) {
      case "allocateClients" -> allocation.preflight(r,actor);
      case "createShipment" -> {
        if (r.tickets()==null || r.tickets().isEmpty() || r.tickets().size()>20)
          throw invalid("请选择 1–20 票新增，禁止覆盖。");
        List<CreateBusinessShipmentRequest> rows=r.tickets().stream().map(this::manual).toList();
        var checked=sales.inspectShipmentImportConflicts(new ShipmentImportConflictCheckRequest(rows),actor);
        if (!Integer.valueOf(rows.size()).equals(checked.get("checked")) || !Integer.valueOf(0).equals(checked.get("existingCount")))
          throw invalid("清单中有重复或已登记的票号，不能覆盖。");
        yield new Review(rows.stream().map(x->new Change(x.carrier()+" · "+x.referenceNo(),
            x.referenceType(), clean(x.portOfLoading())+" → "+clean(x.portOfDischarge()),"新建 · 未分配")).toList(),List.of());
      }
      case "editShipment" -> {
        Fields old=fields(r.targetId(),actor);
        var ticket=shipments.requireAvailableShipment(r.targetId(),actor);
        String value=field(r.value(),160);
        if (value.isBlank() || !("job".equals(r.field()) || "po".equals(r.field()))) throw invalid("请指定业务编号或客户 PO。");
        boolean job="job".equals(r.field());
        String before=job?old.job():old.po();
        if (value.equals(before)) throw invalid("当前值没有变化。");
        yield new Review(List.of(new Change(ticket.get("carrier")+" · "+ticket.get("referenceNo"),
            job?"业务编号":"客户 PO",before,value)),List.of(old));
      }
      case "editClient" -> {
        customers.requireActiveShipmentImportCustomer(r.targetId(),actor);
        CustomerRecord old=customers.requireManaged(r.targetId(),actor);
        if (!CustomerLookupService.UNIQUE_PARTY_ROLES.contains(clean(old.partyRole()))) throw MenuPermissions.denied();
        boolean email="contactEmail".equals(r.field());
        String value=clean(r.value());
        if ((!email && !"remark".equals(r.field())) || value.isEmpty() || value.length()>(email?254:500) ||
            (email && !value.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")))
          throw invalid("请填写有效联系邮箱或客户备注。");
        String before=email?old.contactEmail():old.remark();
        if (value.equals(before)) throw invalid("当前值没有变化。");
        yield new Review(List.of(new Change(old.displayName()+" · "+old.username(),email?"联系邮箱":"客户备注",before,value)),
            List.of(old));
      }
      default -> throw invalid("不支持此操作。");
    };
  }

  private Fields fields(String id,AuthenticatedUser actor) {
    ShipmentRecord s=shipments.requireShipment(id);
    customers.lockShipment(s.id());
    shipments.requireShipmentAssignmentAuthority(s,actor);
    return db.queryForObject("SELECT job_number,client_po_number,client_name_code,updated_at FROM cp_shipments WHERE id=?",
        (rs,n)->new Fields(rs.getString(1), rs.getString(2),rs.getString(3),rs.getString(4)),s.id());
  }

  private static String field(String value,int max) {
    String normalized=clean(value).replaceAll("\\s+"," ");
    if (normalized.length()>max) throw invalid("字段不能超过 "+max+" 字符。");
    return normalized;
  }

  private CreateBusinessShipmentRequest manual(Ticket t) {
    if (t==null) throw invalid("缺少票单。");
    String carrier=TrackingCarriers.canonicalCode(t.carrier());
    String number=ShipmentReferences.normalizeReference(t.number());
    if ("COSCO".equals(carrier) && number.matches("COSU[0-9]{6,20}")) number=number.substring(4);
    if (!number.matches("[A-Z0-9-]{4,35}") || !TrackingCarriers.supportsReference(carrier,clean(t.type())))
      throw invalid("请核实船司、单号及类型。COSCO 和 CMA 新建需使用订舱号。");
    return new CreateBusinessShipmentRequest(carrier,t.type(),number,null,null,null,null,
        field(t.origin(),160),field(t.destination(),160),null,null,null,null,null,null,null,null,null);
  }
}
