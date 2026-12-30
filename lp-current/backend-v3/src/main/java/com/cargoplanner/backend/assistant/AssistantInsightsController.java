package com.cargoplanner.backend.assistant;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.customer.BusinessCustomerService;
import com.cargoplanner.backend.customer.CustomerAccessGuard;
import com.cargoplanner.backend.customer.CustomerLookupService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.http.*;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

/** Compute on the same authorized, ordered rows as the shipment workbench. Never return raw snapshots. */
@RestController
@RequestMapping("/api/business/shipments/assistant")
public class AssistantInsightsController {
  private final CustomerAccessGuard guard;
  private final MenuPermissions menus;
  private final BusinessCustomerService service;
  private final CustomerLookupService customers;
  private final NamedParameterJdbcTemplate jdbc;
  private final ObjectMapper mapper;
  private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
  private static final int LIMIT = 2000;

  public AssistantInsightsController(CustomerAccessGuard guard, MenuPermissions menus, BusinessCustomerService service,
      CustomerLookupService customers, NamedParameterJdbcTemplate jdbc, ObjectMapper mapper) {
    this.guard=guard; this.menus=menus; this.service=service; this.customers=customers; this.jdbc=jdbc; this.mapper=mapper;
  }

  public enum Filter { OPEN, TRANSIT, STALE, WEEK, CHANGE, DRAFT, FOLLOW, DELAY, EXCEPTION, TODAY, FAILED, MISSING }
  public record Query(String customerId, List<String> shipmentIds, List<Filter> filters, Integer days, Integer staleDays) {}
  public record Result(LocalDate today, LocalDate from, int scanned, int unknownArrival, int noBaseline,
                       Map<String,Integer> counts, List<Map<String,Object>> items) {}
  private static final List<String> FIELDS=List.of("shipmentId","carrier","referenceNo","referenceType",
      "forwarderJobNumber","portOfLoading","portOfDischarge","estimatedDeparture","actualDeparture",
      "estimatedArrival","actualArrival","actualDelivery","lastRefreshResult","lastRefreshAt","snapshotFetchedAt","lastTrackedAt",
      "trackingStatus","sourceChannel","createdAt","vesselVoyage","currentLocation");
  // A carrier note can contain several clauses. A negated, planned or uncertain event is not
  // evidence that the event took place. Keep the same vocabulary as the Copilot result view.
  private static final Pattern UNCERTAIN = Pattern.compile(
      "(?i)未|没|并非|不是|无|不再|尚待|预计|预报|计划|可能|风险|疑似|待确认|待核实|待定|是否|取消|解除|已恢复|[?？]"
      + "|\\b(not|no|never|without|pending|unconfirmed|unknown|planned|expected|estimated|possible|possibly|may|might|risk|resolved|released|cancelled|canceled)\\b|n['’]t\\b");
  private static final Pattern ARRIVED=Pattern.compile(
      "(?i)已到港|已抵港|已签收|已提货|还空箱|空箱已归还|\\b(empty returned|discharged|delivered|arrived at destination)\\b");
  private static final Pattern DEPARTED=Pattern.compile(
      "(?i)在途|运输中|已离港|已开船|\\b(in transit|departed|on board|sailing)\\b");
  private static final Pattern DELAYED=Pattern.compile("(?i)已延误|确认延误|\\bdelayed\\b");
  private static final Pattern NO_DELAY=Pattern.compile("(?i)未延误|没有延误|无延误|\\b(not (?:yet )?delayed|no delay|on time)\\b");
  private static final Pattern NOT_ARRIVED=Pattern.compile("(?i)(未|没|没有)(到港|到达|抵港|到$)|\\bnot (?:yet )?arrived\\b");
  private static final Pattern INCIDENT=Pattern.compile(
      "(?i)查验|扣留|甩柜|运输异常|滞留|破损|\\b(customs hold|damaged|exception|rolled over)\\b");
  private static final Pattern UNKNOWN=Pattern.compile("(?i)^(unknown|n/?a|null|none|—|-|暂无状态|暂无数据|无数据|未知|状态未知|未知状态|待确认|待核实|不详)$");
  private static boolean evidence(String status, Pattern kind) {
    for (String clause : status.split("[，,；;。\\n]|(?i)\\bbut\\b")) {
      if (kind.matcher(clause).find() && !UNCERTAIN.matcher(clause).find()) return true;
    }
    return false;
  }
  private static boolean replay(Map<String,Object> row) {
    return Boolean.TRUE.equals(row.get("replay")) || "HISTORY_REPLAY".equalsIgnoreCase(text(row,"sourceChannel"));
  }
  static String text(Map<String,Object> row,String key) {
    return Objects.toString(row.get(key),"").strip();
  }
  static LocalDate date(String raw) {
    if (raw==null || raw.length()<10) return null;
    try {
      if (raw.length()==10) return LocalDate.parse(raw);
      String normalized=raw.strip().replace(' ','T');
      try { return OffsetDateTime.parse(normalized).atZoneSameInstant(ZONE).toLocalDate(); }
      catch (DateTimeException local) { return LocalDateTime.parse(normalized).toLocalDate(); }
    } catch (DateTimeException invalid) { return null; }
  }
  static Instant instant(String raw) {
    try { return Instant.parse(raw); } catch (RuntimeException ignored) { return null; }
  }
  private static boolean recorded(Map<String,Object> row,String field,LocalDate today) {
    var day=date(text(row,field));
    return day!=null && !day.isAfter(today);
  }
  static boolean arrived(Map<String,Object> row, LocalDate today) {
    return recorded(row,"actualArrival",today) || recorded(row,"actualDelivery",today)
        || evidence(text(row,"trackingStatus"),ARRIVED);
  }
  static String classify(Map<String,Object> row,LocalDate today) {
    String refresh=text(row,"lastRefreshResult"), status=text(row,"trackingStatus");
    if ("FAILED".equals(refresh)) return "error";
    if ("PARTIAL".equals(refresh)) return "partial";
    LocalDate eta=date(text(row,"estimatedArrival")), ata=date(text(row,"actualArrival"));
    boolean replay=replay(row);
    if (!replay) {
      boolean delayed=ata!=null && eta!=null && ata.isAfter(eta) && !ata.isAfter(today) || evidence(status,DELAYED);
      if (delayed && NO_DELAY.matcher(status).find() || arrived(row,today) && NOT_ARRIVED.matcher(status).find())
        return "inconsistent";
      if (delayed) return "confirmedLate";
      if (evidence(status,INCIDENT)) return "incident";
    }
    if (status.matches("(?i)^(pending update|not queried|待更新|未查询|尚未查询)$")) return "notQueried";
    if (status.isBlank() || UNKNOWN.matcher(status).matches()) {
      return status.isBlank() && text(row,"snapshotFetchedAt").isBlank() && text(row,"lastTrackedAt").isBlank()
          && text(row,"lastRefreshAt").isBlank() && !replay ? "notQueried" : "noStatus";
    }
    if (!replay && !arrived(row,today) && eta!=null && eta.isBefore(today)) return "late";
    return "";
  }
  private static ApiException invalid() {
    return new ApiException(HttpStatus.BAD_REQUEST,"ASSISTANT_SCOPE_INVALID","Invalid selection or time window");
  }

  @PostMapping("/insights")
  @Transactional(readOnly=true)
  public ResponseEntity<Result> inspect(@RequestBody Query query,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    guard.requireManager(actor);
    MenuPermissions.require(menus.current(actor),"business");
    int days=query.days()==null?0:query.days(), staleDays=query.staleDays()==null?3:query.staleDays();
    if (days<0 || days>366 || staleDays<1 || staleDays>366 || query.filters()==null || query.filters().size()>12
        || query.filters().stream().anyMatch(Objects::isNull)) throw invalid();
    String customer=query.customerId();
    if (customer!=null) {
      if (customer.isBlank()) throw invalid();
      customers.requireAccessibleCustomer(customer,actor);
    }
    Set<String> selected=null;
    if (query.shipmentIds()!=null) {
      selected=new LinkedHashSet<>(query.shipmentIds());
      if (selected.isEmpty() || selected.size()>LIMIT || selected.contains(null) || selected.size()!=query.shipmentIds().size()) throw invalid();
    }
    Instant now=Instant.now();
    LocalDate today=now.atZone(ZONE).toLocalDate(), monday=today.with(DayOfWeek.MONDAY);
    LocalDate from=days==0?null:today.minusDays(days-1);
    Map<String,Map<String,Object>> scope=new LinkedHashMap<>();
    for (int page=1;;page++) {
      var result=service.listShipmentSnapshots(actor,page,100,customer,false,null,null,false,null,
          from==null?null:from.toString(),from==null?null:today.toString(),null);
      int total=((Number)result.get("total")).intValue();
      if (total>LIMIT) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"ASSISTANT_SCOPE_LIMIT","请限定客户或日期，每次最多分析 2000 票");
      for (Object raw:(List<?>)result.get("items")) {
        Map<?,?> item=(Map<?,?>)raw;
        String id=(String)item.get("shipmentId");
        if (selected!=null && !selected.contains(id)) continue;
        Map<String,Object> row=new LinkedHashMap<>();
        for (String key:FIELDS) if (item.get(key)!=null) row.put(key,item.get(key));
        if (Boolean.TRUE.equals(item.get("replay")) || replay(row)) row.put("replay",true);
        if (item.get("snapshot") instanceof JsonNode snapshot) {
          if (text(row,"trackingStatus").isBlank()) row.put("trackingStatus",snapshot.at("/summary/latestEvent/name").asText(""));
          row.put("replay",replay(row) || snapshot.path("replay").asBoolean() || "HISTORY_REPLAY".equalsIgnoreCase(snapshot.path("source").asText()));
        }
        var clients=new LinkedHashSet<String>();
        var drafts=new ArrayList<String>();
        if (item.get("boundCustomers") instanceof List<?> parties) for (Object entry:parties) {
          Map<?,?> party=(Map<?,?>)entry;
          String client=(String)party.get("id");
          if (customer!=null && !customer.equals(client)) continue;
          clients.add(client);
          if ("DRAFT".equals(party.get("publicationStatus"))) drafts.add((String)party.get("displayName"));
        }
        if (customer!=null && !clients.contains(customer)) throw MenuPermissions.denied();
        row.put("customerIds",clients);
        row.put("draftClients",String.join("、",drafts));
        scope.put(id,row);
      }
      if (page>=((Number)result.get("totalPages")).intValue()) break;
    }
    if (selected!=null && !scope.keySet().containsAll(selected)) {
      throw new ApiException(HttpStatus.CONFLICT,"ASSISTANT_SCOPE_CHANGED","票单范围已变化，请重新查询");
    }
    var filters=query.filters();
    var baseline=filters.contains(Filter.CHANGE)?previous(scope.keySet()):Map.<String,String>of();
    var rows=new ArrayList<Map<String,Object>>();
    var counts=new LinkedHashMap<String,Integer>();
    int unknown=0,missing=0;
    for (String id:selected==null?scope.keySet():selected) {
      var row=scope.get(id);
      String reason=classify(row,today);
      Instant updated=instant(text(row,"snapshotFetchedAt"));
      if (updated==null) updated=instant(text(row,"lastTrackedAt"));
      boolean replay=replay(row);
      boolean arrivalRecorded=arrived(row,today);
      boolean open=!replay && !arrivalRecorded;
      boolean transit=open && (recorded(row,"actualDeparture",today) || evidence(text(row,"trackingStatus"),DEPARTED));
      boolean stale=!replay && updated!=null && updated.isBefore(now.minus(Duration.ofDays(staleDays)));
      boolean uncertain=open && !transit;
      LocalDate eta=date(text(row,"estimatedArrival"));
      String previous=baseline.get(id);
      if (filters.contains(Filter.CHANGE) && (previous==null || eta==null)) missing++;
      if (uncertain) unknown++;
      row.put("issue",reason);
      row.put("arrivalRecorded",arrivalRecorded);
      row.put("replay",replay);
      row.put("arrivalUnknown",uncertain);
      row.put("stale",stale);
      if (previous!=null) row.put("previousEta",previous);
      boolean include=true;
      for (Filter filter:filters) {
        include &= switch (filter) {
          case OPEN -> open;
          // A failed refresh does not erase a recorded departure. Retain the failure as a separate issue.
          case TRANSIT -> transit;
          case STALE -> stale;
          case WEEK -> open && eta!=null && !eta.isBefore(monday) && eta.isBefore(monday.plusDays(7));
          case CHANGE -> !replay && previous!=null && eta!=null && !eta.equals(date(previous))
              && updated!=null && !updated.isAfter(now) && !updated.isBefore(now.minus(Duration.ofDays(30)));
          case DRAFT -> !text(row,"draftClients").isEmpty();
          case DELAY -> "confirmedLate".equals(reason);
          case FOLLOW -> !replay && (!reason.isEmpty() || open && stale);
          case EXCEPTION -> !reason.isEmpty();
          case TODAY -> !replay && !reason.isEmpty() && List.of("createdAt","lastRefreshAt","snapshotFetchedAt").stream()
              .map(key->instant(text(row,key))).filter(Objects::nonNull).anyMatch(t->!t.isAfter(now) && today.equals(t.atZone(ZONE).toLocalDate()));
          case FAILED -> "error".equals(reason);
          case MISSING -> "noStatus".equals(reason) || "notQueried".equals(reason);
        };
      }
      if (!include) continue;
      rows.add(row);
      counts.merge(reason.isEmpty()?open&&stale?"stale":"ok":reason,1,Integer::sum);
    }
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Result(today,from,scope.size(),unknown,missing,counts,rows));
  }

  private Map<String,String> previous(Set<String> ids) {
    Map<String,String> result=new HashMap<>();
    if (!ids.isEmpty()) jdbc.query("""
      SELECT s.public_id, p.snapshot_json FROM cp_shipments s
      JOIN cp_tracking_snapshots p ON p.id=(
        SELECT MAX(h.id) FROM cp_tracking_snapshots h
        WHERE h.shipment_id=s.id AND h.id<s.current_snapshot_id AND h.invalidated_at IS NULL
          AND COALESCE(h.source_channel,'') NOT IN ('HISTORY_REPLAY','IMPORTED_MANUAL'))
      WHERE s.public_id IN (:ids)
      """,Map.of("ids",ids),rs->{
        try {
          var prior=mapper.readTree(rs.getString(2));
          if (prior==null || prior.path("replay").asBoolean() || "HISTORY_REPLAY".equalsIgnoreCase(prior.path("source").asText())) return;
          var times=prior.path("keyTimes");
          String eta=times.at("/estimatedFinalArrival/time").asText(times.at("/estimatedArrival/time").asText(""));
          if (date(eta)!=null) result.put(rs.getString(1),eta);
        } catch (java.io.IOException ignored) { /* Missing evidence is never a change. */ }
      });
    return result;
  }
}
