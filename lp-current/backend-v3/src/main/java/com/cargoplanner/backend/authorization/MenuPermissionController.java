package com.cargoplanner.backend.authorization;

import static com.cargoplanner.backend.auth.UserAuthInterceptor.CURRENT_USER_ATTRIBUTE;
import static com.cargoplanner.backend.customer.CustomerAuthInterceptor.CURRENT_CUSTOMER_ATTRIBUTE;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.common.ClientInfo;
import com.cargoplanner.backend.customer.CustomerPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class MenuPermissionController {
  private final MenuPermissions service;

  public MenuPermissionController(MenuPermissions service) { this.service = service; }

  @GetMapping("/api/admin/menu-permissions")
  public Map<String, List<MenuPermissions.UserView>> list(
      @RequestAttribute(CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    return Map.of("users", service.list(actor));
  }

  @PutMapping("/api/admin/menu-permissions")
  public MenuPermissions.UserView save(@RequestAttribute(CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor,
      @RequestBody MenuPermissions.Update update, HttpServletRequest request) {
    return service.update(actor, update, ClientInfo.ip(request));
  }

  @GetMapping("/api/auth/forecast-access")
  public Map<String,Boolean> forecast(@RequestAttribute(CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor,
      jakarta.servlet.http.HttpServletResponse response) {
    response.setHeader("Cache-Control", "private, no-store");
    MenuPermissions.require(service.current(actor), "forecast");
    return Map.of("allowed", true);
  }

  @GetMapping("/api/auth/menu-permissions")
  public MenuPermissions.Access mine(@RequestAttribute(CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    return service.current(actor);
  }

  @GetMapping("/api/customer/menu-permissions")
  public MenuPermissions.Access customer(@RequestAttribute(CURRENT_CUSTOMER_ATTRIBUTE) CustomerPrincipal actor) {
    return service.current(actor);
  }
}
