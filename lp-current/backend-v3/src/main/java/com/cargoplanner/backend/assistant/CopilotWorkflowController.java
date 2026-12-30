package com.cargoplanner.backend.assistant;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.cargoplanner.backend.common.ClientInfo;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.*;
import static com.cargoplanner.backend.assistant.CopilotWorkflowService.*;

@RestController
@RequestMapping("/api/business/shipments/assistant/workflow")
public class CopilotWorkflowController {
  private final CopilotWorkflowService workflow;

  public CopilotWorkflowController(CopilotWorkflowService workflow) { this.workflow=workflow; }

  @PostMapping("/resolve")
  public List<Match> resolve(@RequestBody List<Ticket> rows,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    return workflow.resolve(rows,actor);
  }

  @PostMapping("/preview")
  public Preview preview(@RequestBody Request body,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    return workflow.preview(body,actor);
  }

  @PostMapping("/cancel")
  public Map<String,Boolean> cancel(@RequestBody Map<String,String> body,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    workflow.cancel(body.get("token"),actor);
    return Map.of("cancelled", true);
  }

  @PostMapping("/confirm")
  public Receipt confirm(@RequestBody Confirmation body,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor,
      HttpServletRequest request) {
    return workflow.confirm(body,actor,ClientInfo.ip(request));
  }
}
