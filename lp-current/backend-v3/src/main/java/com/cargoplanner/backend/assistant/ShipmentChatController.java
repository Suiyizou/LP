package com.cargoplanner.backend.assistant;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.cargoplanner.backend.customer.CustomerAccessGuard;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ShipmentChatController {
  private final CustomerAccessGuard guard;
  private final ShipmentChatService chat;

  public ShipmentChatController(CustomerAccessGuard guard, ShipmentChatService chat) {
    this.guard = guard;
    this.chat = chat;
  }

  @PostMapping("/api/business/shipments/assistant/chat")
  public ShipmentChatService.Answer ask(
      @RequestBody ShipmentChatService.Request request,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    guard.requireManager(actor);
    return chat.answer(request);
  }
}
