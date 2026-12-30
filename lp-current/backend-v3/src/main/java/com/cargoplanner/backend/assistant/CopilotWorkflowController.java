package com.cargoplanner.backend.assistant;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.cargoplanner.backend.common.ClientInfo;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.MapperFeature;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.core.StreamReadFeature;
import java.util.Map;
import org.springframework.web.bind.annotation.*;
import static com.cargoplanner.backend.assistant.CopilotWorkflowService.*;

@RestController
@RequestMapping("/api/business/shipments/assistant/workflow")
public class CopilotWorkflowController {
  private final CopilotWorkflowService workflow;
  private static final JsonMapper STRICT=JsonMapper.builder()
      .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
      .disable(MapperFeature.ALLOW_COERCION_OF_SCALARS)
      .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS, DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
      .build();

  private static <T> T parse(byte[] body,Class<T> type) {
    if(body==null || body.length>65536) throw invalid("请核对操作参数。");
    try {
      T value=STRICT.readValue(body,type);
      if(value==null) throw invalid("请核对操作参数。");
      return value;
    } catch(java.io.IOException ex) { throw invalid("请核对操作参数。"); }
  }

  public CopilotWorkflowController(CopilotWorkflowService workflow) { this.workflow=workflow; }

  @PostMapping("/resolve")
  public List<Match> resolve(@RequestBody List<Ticket> rows,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    return workflow.resolve(rows,actor);
  }

  @PostMapping("/preview")
  public Preview preview(@RequestBody byte[] body,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    return workflow.preview(parse(body,Request.class),actor);
  }

  @PostMapping("/cancel")
  public Map<String,Boolean> cancel(@RequestBody Map<String,String> body,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    workflow.cancel(body.get("token"),actor);
    return Map.of("cancelled", true);
  }

  @PostMapping("/confirm")
  public Receipt confirm(@RequestBody byte[] body,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor,
      HttpServletRequest request) {
    return workflow.confirm(parse(body,Confirmation.class),actor,ClientInfo.ip(request));
  }
}
