package com.cargoplanner.backend.assistant;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.customer.CustomerAccessGuard;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** Generates suggestions only. All data lookups, approvals and writes stay in their own endpoints. */
@RestController
public class AssistantPlanController {
  private final CustomerAccessGuard guard;
  private final MenuPermissions menus;
  private final AssistantPlanService service;

  public AssistantPlanController(CustomerAccessGuard guard, MenuPermissions menus, AssistantPlanService service) {
    this.guard = guard;
    this.menus = menus;
    this.service = service;
  }

  @PostMapping("/api/business/shipments/assistant/clarify")
  public AssistantPlanService.Suggestions clarify(@RequestBody AssistantPlanService.Request request,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    guard.requireManager(actor);
    MenuPermissions.require(menus.current(actor),"business");
    return service.clarify(request);
  }

  @PostMapping("/api/business/shipments/assistant/plan")
  public AssistantPlanService.Answer plan(@RequestBody AssistantPlanService.Request request,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    guard.requireManager(actor);
    MenuPermissions.require(menus.current(actor), "business");
    return service.plan(request);
  }
}

