package com.cargoplanner.backend.assistant;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.customer.CustomerAccessGuard;
import com.cargoplanner.backend.customer.CustomerLookupService;
import com.cargoplanner.backend.customer.CustomerPrincipal;
import com.cargoplanner.backend.customer.CustomerRecord;
import com.cargoplanner.backend.customer.CustomerShipmentBindingService;
import java.util.List;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RestController;

/** Check list visibility only. No impersonation, file access, or permission to publish. */
@RestController
public class CustomerVisibilityController {
  private final CustomerAccessGuard guard;
  private final CustomerLookupService customers;
  private final CustomerShipmentBindingService bindings;
  private final MenuPermissions menus;

  public CustomerVisibilityController(CustomerAccessGuard guard, CustomerLookupService customers,
      CustomerShipmentBindingService bindings, MenuPermissions menus) {
    this.guard = guard;
    this.customers = customers;
    this.bindings = bindings;
    this.menus = menus;
  }

  public record Entry(String shipmentId, String publicationStatus, boolean visible) {}
  public record Visibility(String customerId, boolean active, boolean trackingMenu, List<Entry> items) {}

  @GetMapping("/api/business/shipments/assistant/visibility/{customerId}")
  public ResponseEntity<Visibility> check(@PathVariable String customerId,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    guard.requireManager(actor);
    MenuPermissions.require(menus.current(actor), "business");
    CustomerRecord client = customers.requireAccessibleCustomer(customerId, actor);
    if (!List.of("SHIPPER", "CONSIGNEE").contains(client.partyRole())) throw MenuPermissions.denied();
    boolean active = "ACTIVE".equals(client.status());
    boolean menu = active && menus.current(new CustomerPrincipal(client.id(), client.publicId(),
        client.username(), client.displayName(), client.partyRole(), client.status()))
        .permissions().contains("business");
    Map<String,Object> data = bindings.listShipments(customerId, actor);
    List<Entry> entries = ((List<?>) data.get("items")).stream().map(raw -> {
      Map<?,?> item = (Map<?,?>) raw;
      String status = (String) item.get("publicationStatus");
      return new Entry((String) item.get("shipmentId"), status, menu && "PUBLISHED".equals(status));
    }).toList();
    return ResponseEntity.ok().cacheControl(CacheControl.noStore())
        .body(new Visibility(client.publicId(), active, menu, entries));
  }
}
