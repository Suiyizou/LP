package com.cargoplanner.backend.customer;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.common.ApiException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 运单导入的客户端匹配队列：待匹配列表与人工解决。
 */
@Service
public class CustomerClientMatchService {
  // Import attribution alone never grants access after a transfer or removal.
  private static final String EMPLOYEE_SCOPE =
      " AND (q.requested_by = ? OR s.responsible_agent_id = ?) AND "
          + ShipmentLookupService.shipmentAuthoritySql();
  private final JdbcTemplate jdbcTemplate;
  private final CustomerAccessGuard accessGuard;
  private final ShipmentLookupService shipmentLookupService;
  private final CustomerShipmentBindingService bindings;
  private final CustomerAuditService auditService;
  private final CustomerLookupService lookupService;

  public CustomerClientMatchService(
      JdbcTemplate jdbcTemplate,
      CustomerAccessGuard accessGuard,
      ShipmentLookupService shipmentLookupService,
      CustomerShipmentBindingService bindings,
      CustomerAuditService auditService,
      CustomerLookupService lookupService
  ) {
    this.jdbcTemplate = jdbcTemplate;
    this.accessGuard = accessGuard;
    this.shipmentLookupService = shipmentLookupService;
    this.bindings = bindings;
    this.auditService = auditService;
    this.lookupService = lookupService;
  }

  public Map<String, Object> listPendingClientMatches(AuthenticatedUser actor) {
    accessGuard.requireManager(actor);
    String base = """
        SELECT q.id, q.imported_client_code, q.match_reason, q.created_at, q.updated_at,
               s.public_id AS shipment_public_id, s.carrier_code,
               r.reference_type, r.reference_no_raw
        FROM cp_shipment_client_match_queue q
        JOIN cp_shipments s ON s.id = q.shipment_id
        LEFT JOIN cp_shipment_references r ON r.id = (
          SELECT r2.id FROM cp_shipment_references r2
          WHERE r2.shipment_id = s.id
          ORDER BY CASE WHEN r2.reference_type = 'BOOKING' THEN 0 ELSE 1 END,
                   r2.primary_reference DESC, r2.id ASC LIMIT 1
        )
        WHERE q.match_status = 'PENDING'
        """;
    List<Map<String, Object>> items = actor.isAdmin()
        ? jdbcTemplate.query(base + " ORDER BY q.updated_at DESC LIMIT 200", this::mapClientMatch)
        : jdbcTemplate.query(
            base + EMPLOYEE_SCOPE + " ORDER BY q.updated_at DESC LIMIT 200",
            this::mapClientMatch,
            actor.id(), actor.id(), actor.id(), actor.id(), actor.id()
        );
    return Map.of("items", items, "total", items.size());
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Map<String, Object> resolveClientMatch(
      long matchId,
      ResolveClientMatchRequest request,
      AuthenticatedUser actor,
      String ipAddress
  ) {
    accessGuard.requireManager(actor);
    if (request == null || request.customerId() == null || request.customerId().isBlank()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Customer is required to resolve the Client Code match");
    }
    String customerId = request.customerId().trim();
    lookupService.requireActiveShipmentImportCustomer(customerId, actor);
    CustomerRecord customer = lookupService.requireManaged(customerId, actor);
    // Use the same lock order as assistant assignment: customer, shipment, then queue.
    PendingClientMatch match = pendingMatch(matchId, actor, false);
    lookupService.lockShipment(match.shipmentId());
    if (!match.equals(pendingMatch(matchId, actor, true))) {
      throw new ApiException(HttpStatus.CONFLICT, "Client Code match changed. Please review it again");
    }
    // The standard draft assignment preserves an existing grant and all publication metadata.
    bindings.assignShipments(
        new ShipmentAssignmentRequest(
            List.of(match.shipmentPublicId()), customerId, Boolean.TRUE.equals(request.publishToCustomer())),
        actor, ipAddress);
    Instant now = Instant.now();
    int changed = jdbcTemplate.update(
        """
        UPDATE cp_shipment_client_match_queue
        SET match_status = 'RESOLVED', match_reason = 'MANUAL_BOUND',
            matched_customer_id = ?, resolved_at = ?, updated_at = ?
        WHERE id = ? AND match_status = 'PENDING'
        """,
        customer.id(), Timestamp.from(now), Timestamp.from(now), matchId
    );
    if (changed != 1) throw new ApiException(HttpStatus.CONFLICT, "Client Code match already resolved");
    auditService.customer(actor, "RESOLVE_CLIENT_CODE_MATCH", customer.id(),
        "Bound pending shipment " + match.shipmentPublicId(), ipAddress);
    return shipmentLookupService.requireBinding(customer.id(), match.shipmentPublicId());
  }

  private PendingClientMatch pendingMatch(long matchId, AuthenticatedUser actor, boolean lock) {
    String sql = """
        SELECT q.shipment_id, s.public_id, q.imported_client_code, q.updated_at
        FROM cp_shipment_client_match_queue q
        JOIN cp_shipments s ON s.id = q.shipment_id
        WHERE q.id = ? AND q.match_status = 'PENDING'
        """ + (actor.isAdmin() ? "" : EMPLOYEE_SCOPE) + (lock ? " FOR UPDATE" : "");
    Object[] args = actor.isAdmin()
        ? new Object[] {matchId}
        : new Object[] {matchId, actor.id(), actor.id(), actor.id(), actor.id(), actor.id()};
    return jdbcTemplate.query(sql,
        (rs, row) -> new PendingClientMatch(rs.getLong("shipment_id"), rs.getString("public_id"),
            rs.getString("imported_client_code"), rs.getTimestamp("updated_at")), args)
        .stream().findFirst()
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Pending Client Code match not found"));
  }

  private Map<String, Object> mapClientMatch(ResultSet rs, int rowNumber) throws SQLException {
    Map<String, Object> value = new LinkedHashMap<>();
    value.put("id", rs.getLong("id"));
    value.put("clientCode", rs.getString("imported_client_code"));
    value.put("reason", rs.getString("match_reason"));
    value.put("shipmentId", rs.getString("shipment_public_id"));
    value.put("carrier", rs.getString("carrier_code"));
    value.put("referenceType", rs.getString("reference_type"));
    value.put("referenceNo", rs.getString("reference_no_raw"));
    value.put("createdAt", ShipmentRowMappers.instantString(rs, "created_at"));
    value.put("updatedAt", ShipmentRowMappers.instantString(rs, "updated_at"));
    return value;
  }

  private record PendingClientMatch(
      long shipmentId, String shipmentPublicId, String clientCode, Timestamp updatedAt) {}
}
