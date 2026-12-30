package com.cargoplanner.backend.shipment;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.common.ClientInfo;
import com.cargoplanner.backend.customer.CustomerAuditService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Single-shipment daily refresh controls only. Never launch a tracking call or change global settings. */
@RestController
@RequestMapping("/api/business/shipments/assistant/refresh")
public class CopilotRefreshController {
  public record Request(String shipmentId, Boolean enabled, String token) {}
  public record Result(String shipmentId, boolean enabled, String status, String dailyTime, String zone,
      boolean scheduler, Instant next, String token, Instant expiresAt, String receipt) {}
  private record State(long id, long snapshot, String carrier, String type, String number, String scope,
      String status, Timestamp updated, Timestamp next, int failures) {}
  private record Proof(long actor, String publicId, boolean enabled, State state, Instant next, Instant expiresAt) {}

  private final JdbcTemplate db;
  private final MenuPermissions menus;
  private final ShipmentAutoRefreshService schedule;
  private final ShipmentAutoRefreshProperties config;
  private final CustomerAuditService audit;
  private final ObjectMapper mapper;
  private final Map<String, Proof> pending = new ConcurrentHashMap<>();

  public CopilotRefreshController(JdbcTemplate db, MenuPermissions menus, ShipmentAutoRefreshService schedule,
      ShipmentAutoRefreshProperties config, CustomerAuditService audit, ObjectMapper mapper) {
    this.db = db;
    this.menus = menus;
    this.schedule = schedule;
    this.config = config;
    this.audit = audit;
    this.mapper = mapper;
  }

  private void authorize(AuthenticatedUser actor) {
    if (actor == null || !actor.isAdmin() || !"ACTIVE".equals(actor.status())) throw MenuPermissions.denied();
    var access = menus.current(actor);
    MenuPermissions.require(access, "business");
    MenuPermissions.require(access, "tracking");
  }

  @PostMapping("/preview")
  public Result preview(@RequestBody Request body,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    authorize(actor);
    if (body == null || body.enabled() == null || body.shipmentId() == null || body.shipmentId().isBlank()) {
      throw conflict("请指定一票货物和目标状态。");
    }
    var state = read(body.shipmentId(), false);
    if (body.enabled() == "ACTIVE".equals(state.status())) {
      throw conflict(body.enabled() ? "该票已启用每日更新。" : "该票目前没有运行中的每日任务。");
    }
    var now = Instant.now();
    pending.values().removeIf(p -> !now.isBefore(p.expiresAt()));
    if (pending.size() >= 500) throw conflict("待确认任务过多，请稍后再试。");
    var token = UUID.randomUUID().toString();
    var proof = new Proof(actor.id(), body.shipmentId(), body.enabled(), state, next(body, now), now.plusSeconds(300));
    pending.put(token, proof);
    return result(proof, state, token, null);
  }

  @PostMapping("/cancel")
  public Map<String, Boolean> cancel(@RequestBody Request body,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    authorize(actor);
    take(body, actor);
    return Map.of("cancelled", true);
  }

  private Proof take(Request body, AuthenticatedUser actor) {
    var proof = body == null || body.token() == null ? null : pending.get(body.token());
    if (proof == null || proof.actor() != actor.id() || !pending.remove(body.token(), proof)
        || !Instant.now().isBefore(proof.expiresAt())) throw conflict("预览已失效，请重新预览。");
    return proof;
  }

  @Transactional
  @PostMapping("/confirm")
  public Result confirm(@RequestBody Request body,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor,
      HttpServletRequest request) {
    authorize(actor);
    var proof = take(body, actor);
    if (!proof.publicId().equals(body.shipmentId()) || !Objects.equals(proof.enabled(), body.enabled()))
      throw conflict("变更目标不符，请重新预览。");
    var state = read(body.shipmentId(), true);
    var now = Instant.now();
    if (!proof.state().equals(state) || !Objects.equals(proof.next(), next(body, now))
        || !now.isBefore(proof.expiresAt())) throw conflict("票单或任务已变化，请重新预览。");

    var due = proof.next() == null ? null : Timestamp.from(proof.next());
    var stamp = Timestamp.from(now);
    // Retain the row when stopping. Missing-job discovery must never recreate a paused job.
    int rows = "NONE".equals(state.status()) ? db.update("""
        INSERT INTO cp_tracking_refresh_jobs
        (shipment_id, auto_refresh_enabled, refresh_scope, next_attempt_at, failure_count, created_at, updated_at)
        VALUES (?, TRUE, 'FULL', ?, 0, ?, ?)
        """, state.id(), due, stamp, stamp) : db.update("""
        UPDATE cp_tracking_refresh_jobs
        SET auto_refresh_enabled = ?, refresh_scope = ?, next_attempt_at = ?, updated_at = ?
        WHERE shipment_id = ? AND lease_token IS NULL AND lease_until IS NULL
          AND terminal_status IS NULL AND supplemental_sources IS NULL AND refresh_scope = ?
        """, body.enabled(), body.enabled() ? "FULL" : "PAUSED", due, stamp, state.id(), state.scope());
    var actual = read(body.shipmentId(), true);
    if (rows != 1 || !(proof.enabled() ? "ACTIVE" : "PAUSED").equals(actual.status())
        || !Objects.equals(due, actual.next())) throw conflict("任务回读不一致，已回滚。");
    var receipt = UUID.randomUUID().toString();
    audit.shipment(actor, "COPILOT_DAILY_REFRESH", state.id(),
        state.status() + " -> " + actual.status() + ", next=" + proof.next() + ", receipt=" + receipt, ClientInfo.ip(request));
    return result(proof, actual, null, receipt);
  }

  private Result result(Proof proof, State state, String token, String receipt) {
    return new Result(proof.publicId(), proof.enabled(), state.status(), config.getDailyTime().toString(),
        config.getTimeZone().getId(), config.isEnabled(), proof.next(), token, proof.expiresAt(), receipt);
  }

  private Instant next(Request request, Instant now) {
    return request.enabled() ? schedule.nextRegularAttempt(now, request.shipmentId()).truncatedTo(ChronoUnit.MICROS) : null;
  }

  private State read(String publicId, boolean lock) {
    // Use precisely the scheduler's first supported reference. All shipments are in administrator scope.
    String sql = """
        SELECT s.id, s.current_snapshot_id, s.carrier_code, t.snapshot_json, r.reference_type,
          r.reference_no_normalized, r.carrier_code AS ref_carrier, j.shipment_id, j.auto_refresh_enabled,
          j.refresh_scope, j.terminal_status, j.supplemental_sources, j.lease_token, j.lease_until, j.updated_at,
          j.next_attempt_at, j.failure_count
        FROM cp_shipments s JOIN cp_tracking_snapshots t ON t.id=s.current_snapshot_id AND t.shipment_id=s.id
        JOIN cp_shipment_references r ON r.shipment_id=s.id
        LEFT JOIN cp_tracking_refresh_jobs j ON j.shipment_id=s.id
        WHERE s.public_id=? AND t.invalidated_at IS NULL AND COALESCE(t.source_channel,'') <> 'IMPORTED_MANUAL'
          AND s.carrier_code IN (%s) AND %s
        ORDER BY r.primary_reference DESC, r.id LIMIT 1
        """.formatted(schedule.refreshCarrierCodes(), schedule.refreshReferencePredicate());
    return db.query(sql + (lock ? " FOR UPDATE" : ""), (rs, i) -> {
      var number = rs.getString("reference_no_normalized");
      if (!rs.getString("carrier_code").equals(rs.getString("ref_carrier")) ||
          number == null || !number.matches("[A-Z0-9-]{4,35}")) throw conflict("船司或查询单号无效。");
      JsonNode snapshot;
      try { snapshot = mapper.readTree(rs.getString("snapshot_json")); }
      catch (Exception e) { throw conflict("快照无法读取。"); }
      if (snapshot == null || !snapshot.isObject() || snapshot.isEmpty()
          || TrackingTerminalState.isEmptyReturned(snapshot) || ShipmentTrackingService.hasPendingLegacySupplemental(snapshot))
        throw conflict("当前快照无效、已还空箱或有补充查询在途。");
      var scope = rs.getString("refresh_scope");
      boolean exists = rs.getObject("shipment_id") != null;
      boolean enabled = rs.getBoolean("auto_refresh_enabled");
      if (rs.getString("terminal_status") != null || rs.getString("lease_token") != null
          || rs.getTimestamp("lease_until") != null || rs.getString("supplemental_sources") != null
          || exists && !"FULL".equals(scope) && !("PAUSED".equals(scope) && !enabled))
        throw conflict("任务已终止、正在执行或等待补充重试，无法修改。");
      return new State(rs.getLong("id"), rs.getLong("current_snapshot_id"), rs.getString("carrier_code"),
          rs.getString("reference_type"), number, scope, !exists ? "NONE" : enabled ? "ACTIVE" : "PAUSED",
          rs.getTimestamp("updated_at"), rs.getTimestamp("next_attempt_at"), rs.getInt("failure_count"));
    }, publicId).stream().findFirst().orElseThrow(() -> conflict("请选择有有效快照且支持每日更新的票单，手工导入票不可用。"));
  }

  private static ApiException conflict(String message) {
    return new ApiException(HttpStatus.CONFLICT, "REFRESH_REVIEW_REQUIRED", message);
  }
}
