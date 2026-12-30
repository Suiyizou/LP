package com.cargoplanner.backend.assistant;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.customer.CustomerAccessGuard;
import com.cargoplanner.backend.customer.CustomerLookupService;
import com.cargoplanner.backend.customer.CustomerRecord;
import com.cargoplanner.backend.customer.ShipmentReferences;
import com.cargoplanner.backend.shipment.ShipmentBatchItemRequest;
import com.cargoplanner.backend.shipment.ShipmentBatchTaskRequest;
import com.cargoplanner.backend.shipment.ShipmentBatchTrackingService;
import com.cargoplanner.backend.shipment.TrackingCarriers;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** Customer-scoped selection. The carrier only receives references, never a customer or a grant. */
@RestController
public class CustomerTrackingController {
  public record Request(String customerId, List<Row> items, boolean allowUnbound, String requestId) {
    public Request(String customerId, List<Row> items, boolean allowUnbound) {
      this(customerId, items, allowUnbound, null);
    }
  }
  public record Row(String shipmentId, String carrier, String type, String number) {}
  private record Reference(Row row, boolean assigned) {}

  private final CustomerAccessGuard guard;
  private final MenuPermissions menus;
  private final CustomerLookupService customers;
  private final NamedParameterJdbcTemplate jdbc;
  private final TrackingReceipts receipts;

  public CustomerTrackingController(CustomerAccessGuard guard, MenuPermissions menus,
      CustomerLookupService customers, NamedParameterJdbcTemplate jdbc,
      ShipmentBatchTrackingService tracking) {
    this.guard = guard;
    this.menus = menus;
    this.customers = customers;
    this.jdbc = jdbc;
    this.receipts = new TrackingReceipts(jdbc, tracking);
  }

  @Scheduled(fixedDelay = 5000)
  void collectReceipts() { receipts.collect(); }

  @Scheduled(cron = "0 15 0 * * *", zone = "Asia/Shanghai")
  void expireReceipts() { receipts.expire(); }

  private void requireAccess(AuthenticatedUser actor) {
    guard.requireManager(actor);
    var permissions = menus.current(actor);
    MenuPermissions.require(permissions, "business");
    MenuPermissions.require(permissions, "tracking");
  }

  private CustomerRecord requireCustomer(String customerId, AuthenticatedUser actor) {
    CustomerRecord client = customers.requireAccessibleCustomer(customerId, actor);
    if (!"ACTIVE".equals(client.status())
        || !("SHIPPER".equals(client.partyRole()) || "CONSIGNEE".equals(client.partyRole()))) {
      throw mismatch();
    }
    return client;
  }

  @GetMapping("/api/business/shipments/assistant/tracking/yesterday/{customerId}")
  public ResponseEntity<Map<String,Object>> yesterday(@PathVariable String customerId,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    requireAccess(actor);
    var client = requireCustomer(customerId, actor);
    var today = LocalDate.now(TrackingReceipts.ZONE);
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of(
        "date", today.minusDays(1).toString(), "customerId", client.publicId(),
        "items", receipts.yesterday(actor.id(), client.id(), today)));
  }

  @PostMapping("/api/business/shipments/assistant/tracking")
  public ResponseEntity<Map<String,Object>> start(@RequestBody Request request,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    requireAccess(actor);
    if (request == null || request.customerId() == null || request.customerId().isBlank()
        || request.requestId() != null && !request.requestId().matches("[a-zA-Z0-9_-]{16,64}")
        || request.items() == null || request.items().isEmpty() || request.items().size() > 60) {
      throw invalid();
    }
    CustomerRecord client = requireCustomer(request.customerId(), actor);
    Set<String> numbers = new HashSet<>();
    Set<String> identities = new HashSet<>();
    List<Row> rows = new ArrayList<>();
    for (Row input : request.items()) {
      if (input == null) throw invalid();
      String number = ShipmentReferences.normalizeReference(input.number());
      String carrier = TrackingCarriers.canonicalCode(input.carrier());
      String type = ShipmentReferences.normalizeReference(input.type());
      if (!number.matches("[A-Z0-9-]{4,35}") || !TrackingCarriers.CODES.contains(carrier)
          || !Set.of("BOOKING", "BILLOFLADING", "CONTAINER").contains(type)
          || !identities.add(ShipmentReferences.durableReferenceIdentity(carrier, type, number))) {
        throw invalid();
      }
      numbers.add(number);
      // The adapter treats prefixed and bare numeric COSCO bookings as the same query.
      if (number.matches("(?:COSU)?[0-9]{6,20}")) {
        String bare = number.replaceFirst("^COSU", "");
        numbers.add(bare);
        numbers.add("COSU" + bare);
      }
      rows.add(new Row(input.shipmentId(), carrier, type, number));
    }
    List<Reference> known = jdbc.query("""
        SELECT s.public_id, r.carrier_code, r.reference_type, r.reference_no_normalized,
               a.customer_id IS NOT NULL AS assigned_here
        FROM cp_shipment_references r
        JOIN cp_shipments s ON s.id = r.shipment_id
        LEFT JOIN cp_customer_shipment_access a
          ON a.shipment_id = s.id AND a.customer_id = :customer
        WHERE r.reference_no_normalized IN (:numbers)
        """, Map.of("customer", client.id(), "numbers", numbers),
        (rs, index) -> new Reference(new Row(rs.getString("public_id"),
            rs.getString("carrier_code"), canonicalType(rs.getString("reference_type")),
            rs.getString("reference_no_normalized")), rs.getBoolean("assigned_here")));
    List<ShipmentBatchItemRequest> queries = new ArrayList<>();
    for (Row row : rows) {
      if (row.shipmentId() != null && !row.shipmentId().isBlank()) {
        if (known.stream().noneMatch(ref -> ref.assigned() && row.equals(ref.row()))) throw mismatch();
      } else if (!request.allowUnbound() || known.stream().anyMatch(ref ->
          equivalentNumber(row.number(), ref.row().number()))) {
        // Do not reveal whether the reference exists, or who else might own it.
        throw mismatch();
      }
      queries.add(new ShipmentBatchItemRequest("row-" + (queries.size() + 1),
          row.carrier(), row.type(), row.number(), row.number(), false, null));
    }
    var task = new ShipmentBatchTaskRequest("LP Copilot", "AUTO", queries, null, false, "QUERY_ONLY");
    return ResponseEntity.accepted().body(receipts.start(task, actor, client.id(), rows, request.requestId()));
  }

  private static String canonicalType(String type) {
    return switch (type) {
      case "BILL_OF_LADING" -> "BILLOFLADING";
      case "BOOKING_NUMBER" -> "BOOKING";
      default -> type;
    };
  }

  private static boolean equivalentNumber(String a, String b) {
    return a.equalsIgnoreCase(b) || (a.matches("(?:COSU)?[0-9]{6,20}")
        && a.replaceFirst("^COSU", "").equals(b.replaceFirst("^COSU", "")));
  }

  private static ApiException invalid() {
    return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_TRACKING_LIST",
        "Check customer, unique references, carriers and types. Select 1 to 60 rows.");
  }
  private static ApiException mismatch() {
    return new ApiException(HttpStatus.CONFLICT, "CUSTOMER_TRACKING_MISMATCH",
        "The list could not be verified for this customer. Recheck customer and references.");
  }
}
