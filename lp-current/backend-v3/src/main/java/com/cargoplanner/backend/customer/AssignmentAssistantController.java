package com.cargoplanner.backend.customer;

import com.cargoplanner.backend.assistant.ShipmentIntentService;
import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.cargoplanner.backend.common.ClientInfo;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/business/shipments/assistant")
public class AssignmentAssistantController {
  private final CustomerAccessGuard guard;
  private final AssignmentAssistantService service;
  private final ShipmentIntentService intent;
  public record Instruction(String instruction,int count,int customers) {}

  public AssignmentAssistantController(CustomerAccessGuard guard, AssignmentAssistantService service,
      ShipmentIntentService intent) {
    this.guard=guard;
    this.service=service;
    this.intent=intent;
  }

  @PostMapping("/interpret")
  public Map<String,Object> interpret(@RequestBody Instruction body,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    guard.requireManager(actor);
    return intent.parse(body.instruction(),body.count(),body.customers());
  }

  @PostMapping("/preview")
  public Map<String,Object> preview(@RequestBody AssignmentAssistantService.Plan body,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    return service.preview(body,actor);
  }

  @PostMapping("/confirm")
  public Map<String,Object> confirm(@RequestBody AssignmentAssistantService.Plan body,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor,
      HttpServletRequest request) {
    return service.confirm(body,actor,ClientInfo.ip(request));
  }
}
