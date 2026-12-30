package com.cargoplanner.backend.assistant;

import com.cargoplanner.backend.assistant.CustomerTrackingController.Row;
import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.shipment.ShipmentBatchTaskRequest;
import com.cargoplanner.backend.shipment.ShipmentBatchTrackingService;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

/**
 * Keep query-only tracking independent from the shipment ledger. Observe only tasks launched here,
 * never accept receipt fields from a caller. Repeating a request still passes the controller's fresh
 * customer, role, menu and reference checks before it reaches the deduplication key.
 */
final class TrackingReceipts {
  private static final Logger LOG = LoggerFactory.getLogger(TrackingReceipts.class);
  static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
  private static final Set<String> TERMINAL = Set.of("COMPLETED", "STOPPED", "PAUSED", "FAILED", "CANCELLED");
  private final NamedParameterJdbcTemplate db;
  private final ShipmentBatchTrackingService tracking;
  private record RetryKey(long user, String requestId) {}
  private record Batch(String taskId, AuthenticatedUser actor, long customerId, List<Row> rows, Instant expires) {}
  private final Map<RetryKey, Batch> launched = new ConcurrentHashMap<>();
  private final Map<String, Batch> waiting = new ConcurrentHashMap<>();

  TrackingReceipts(NamedParameterJdbcTemplate db, ShipmentBatchTrackingService tracking) {
    this.db = db;
    this.tracking = tracking;
  }

  synchronized Map<String,Object> start(ShipmentBatchTaskRequest request, AuthenticatedUser actor,
      long customerId, List<Row> rows, String requestId) {
    var key = new RetryKey(actor.id(), requestId);
    var previous = launched.get(key);
    if (previous != null) {
      if (previous.customerId() != customerId || !previous.rows().equals(rows)) {
        throw new ApiException(HttpStatus.CONFLICT, "TRACKING_REQUEST_CHANGED",
            "The original request cannot be reused for another selection");
      }
      return tracking.status(previous.taskId(), actor);
    }
    var result = tracking.start(request, actor);
    var id = (String) result.get("taskId");
    var batch = new Batch(id, actor, customerId, List.copyOf(rows), Instant.now().plus(Duration.ofHours(24)));
    if (requestId != null) launched.put(key, batch);
    if (rows.stream().anyMatch(r -> r.shipmentId() != null && !r.shipmentId().isBlank())) waiting.put(id, batch);
    return result;
  }

  // Collect completion even if a user switched conversations or closed the browser.
  void collect() {
    var now = Instant.now();
    launched.values().removeIf(batch -> now.isAfter(batch.expires()));
    waiting.forEach((id, batch) -> {
      if (now.isAfter(batch.expires())) {
        waiting.remove(id);
        return;
      }
      try {
        var result = tracking.status(id, batch.actor());
        if (!TERMINAL.contains(result.get("status"))) return;
        if ("QUERY_ONLY".equals(result.get("mode")) && id.equals(result.get("taskId"))
            && result.get("items") instanceof List<?> items && items.size() == batch.rows().size()) {
          for (int i = 0; i < items.size(); ++i) {
            if (items.get(i) instanceof Map<?,?> item) record(batch, item, i);
          }
        }
        waiting.remove(id);
      } catch (ApiException e) {
        if (e.status() == HttpStatus.NOT_FOUND || e.status() == HttpStatus.FORBIDDEN) waiting.remove(id);
      } catch (RuntimeException e) {
        LOG.warn("Copilot tracking receipt unavailable, retry on the next pass ({})", e.getClass().getSimpleName());
      }
    });
  }

  void expire() {
    db.update("DELETE FROM cp_copilot_tracking_receipts WHERE queried_ms < :old",
        Map.of("old", startOf(LocalDate.now(ZONE).minusDays(1))));
  }

  private static long startOf(LocalDate day) {
    return day.atStartOfDay(ZONE).toInstant().toEpochMilli();
  }

  private static String first(JsonNode node, int limit, String... paths) {
    if (node == null) return "";
    for (String path : paths) {
      String value = node.at(path).asText("").strip();
      if (!value.isEmpty()) return value.substring(0, Math.min(value.length(), limit));
    }
    return "";
  }

  private void record(Batch batch, Map<?,?> item, int index) {
    var row = batch.rows().get(index);
    if (row.shipmentId() == null || row.shipmentId().isBlank() || !("row-" + (index + 1)).equals(item.get("id"))
        || !row.number().equals(item.get("displayNumber")) || !row.carrier().equals(item.get("carrier"))
        || !row.type().equals(item.get("type")) || !(item.get("finishedAt") instanceof String ended)
        || !("SUCCEEDED".equals(item.get("status")) || "FAILED".equals(item.get("status")))) return;
    var payload = item.get("payload") instanceof JsonNode p ? p : null;
    boolean replay = payload != null && (payload.path("replay").asBoolean() || payload.at("/snapshot/replay").asBoolean()
        || "HISTORY_REPLAY".equals(payload.path("source").asText()));
    var snapshot = payload == null ? null : payload.path("snapshot");
    String event = first(snapshot, 180, "/summary/status", "/summary/transportStatus",
        "/tracking/status", "/summary/latestEvent/name");
    String eta = first(snapshot, 80, "/keyTimes/estimatedArrival/reportedTime", "/keyTimes/estimatedArrival/time",
        "/keyTimes/estimatedArrival/value", "/summary/estimatedArrival");
    db.getJdbcTemplate().update("""
        INSERT INTO cp_copilot_tracking_receipts
        (actor_id, customer_id, shipment_public_id, carrier_code, reference_kind, reference_number, queried_ms,
          result_status, movement, eta, replay) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE queried_ms = queried_ms
        """, batch.actor().id(), batch.customerId(), row.shipmentId(), row.carrier(), row.type(), row.number(),
        Instant.parse(ended).toEpochMilli(), item.get("status"), event, eta, replay);
  }

  record Previous(String shipmentId, String carrier, String type, String number, String status, String event,
      String eta, boolean replay, long queriedAt) {}

  List<Previous> yesterday(long actorId, long customerId, LocalDate today) {
    // Both current binding and exact reference are required. Neither revoked grants nor a replacement
    // number on a shipment should revive yesterday's query.
    var values = db.query("""
        SELECT h.* FROM cp_copilot_tracking_receipts h
        JOIN cp_shipments s ON s.public_id = h.shipment_public_id
        JOIN cp_customer_shipment_access a ON a.shipment_id = s.id AND a.customer_id = h.customer_id
        JOIN cp_shipment_references r ON r.shipment_id = s.id AND r.carrier_code = h.carrier_code
             AND r.reference_no_normalized = h.reference_number
             AND h.reference_kind = CASE r.reference_type WHEN 'BOOKING_NUMBER' THEN 'BOOKING'
                WHEN 'BILL_OF_LADING' THEN 'BILLOFLADING' ELSE r.reference_type END
        WHERE h.actor_id = :actor AND h.customer_id = :customer AND h.queried_ms >= :start AND h.queried_ms < :end
        ORDER BY h.queried_ms DESC, h.shipment_public_id
        """, Map.of("actor", actorId, "customer", customerId, "start", startOf(today.minusDays(1)),
            "end", startOf(today)), (rs, i) -> new Previous(rs.getString("shipment_public_id"),
                rs.getString("carrier_code"), rs.getString("reference_kind"), rs.getString("reference_number"),
                rs.getString("result_status"), rs.getString("movement"), rs.getString("eta"),
                rs.getBoolean("replay"), rs.getLong("queried_ms")));
    var latest = new LinkedHashMap<Row, Previous>();
    for (var item : values) {
      latest.putIfAbsent(new Row(item.shipmentId(), item.carrier(), item.type(), item.number()), item);
    }
    return List.copyOf(latest.values());
  }
}
