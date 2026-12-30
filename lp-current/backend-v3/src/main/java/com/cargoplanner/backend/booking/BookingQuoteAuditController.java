package com.cargoplanner.backend.booking;

import static com.cargoplanner.backend.auth.AdminAuthInterceptor.CURRENT_USER_ATTRIBUTE;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.common.ApiException;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
class BookingQuoteAuditController {
  private final BookingBridgeClient client;
  private final NamedParameterJdbcTemplate jdbc;

  BookingQuoteAuditController(BookingBridgeClient client, NamedParameterJdbcTemplate jdbc) {
    this.client = client;
    this.jdbc = jdbc;
  }

  @GetMapping("/api/admin/booking/quote-audit")
  ResponseEntity<ObjectNode> audit(
      @RequestAttribute(value = CURRENT_USER_ATTRIBUTE, required = false) AuthenticatedUser actor,
      @RequestParam(defaultValue = "50") int limit,
      @RequestParam(required = false) Long beforeId,
      @RequestParam(required = false) String customerId
  ) {
    if (actor == null) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "BOOKING_LOGIN_REQUIRED", "Admin login required");
    }
    if (!actor.isAdmin()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "BOOKING_ADMIN_REQUIRED", "Admin permission required");
    }
    ObjectNode page = client.audit(limit, beforeId, customerId);
    appendCustomerNames(page);
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(page);
  }

  private void appendCustomerNames(ObjectNode page) {
    var items = page.withArray("items");
    var ids = new LinkedHashSet<String>();
    items.forEach(item -> ids.add(item.get("customerId").asText()));
    if (ids.isEmpty()) return;

    Map<String, CustomerLabel> labels = jdbc.query(
        """
        SELECT public_id, display_name, username
        FROM cp_customers
        WHERE public_id IN (:ids)
        """,
        Map.of("ids", ids),
        (row, index) -> new CustomerLabel(
            row.getString("public_id"), row.getString("display_name"), row.getString("username"))
    ).stream().collect(Collectors.toMap(CustomerLabel::id, Function.identity()));

    items.forEach(item -> {
      CustomerLabel label = labels.get(item.get("customerId").asText());
      if (label != null && item instanceof ObjectNode result) {
        result.put("customerDisplayName", label.displayName());
        result.put("customerUsername", label.username());
      }
    });
  }

  private record CustomerLabel(String id, String displayName, String username) {}
}
