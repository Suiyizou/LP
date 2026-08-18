package com.cargoplanner.backend.carrieragent;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class CarrierAgentProxyControllerTest {
  private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();

  @Test
  void exposesTheBusinessPreviewEndpoints() throws Exception {
    CarrierAgentProxyService service = mock(CarrierAgentProxyService.class);
    CarrierAgentProxyController controller = new CarrierAgentProxyController(service);
    MockMvc mvc = MockMvcBuilders.standaloneSetup(controller).build();
    AuthenticatedUser actor = new AuthenticatedUser(
        7,
        "business7",
        "Business Seven",
        "BUSINESS",
        "ACTIVE"
    );
    String runId = "00000000-0000-4000-8000-000000000007";
    JsonNode request = OBJECT_MAPPER.readTree("{\"carrier\":\"MSC\"}");
    JsonNode queued = OBJECT_MAPPER.readTree("{\"id\":\"" + runId + "\",\"state\":\"QUEUED\"}");
    JsonNode running = OBJECT_MAPPER.readTree("{\"id\":\"" + runId + "\",\"state\":\"RUNNING\"}");
    JsonNode cancelled = OBJECT_MAPPER.readTree("{\"id\":\"" + runId + "\",\"state\":\"CANCELLED\"}");
    JsonNode health = OBJECT_MAPPER.readTree("{\"ok\":true,\"status\":\"UP\"}");
    JsonNode carriers = OBJECT_MAPPER.readTree("{\"carriers\":[{\"code\":\"ONE\"}]}");
    when(service.health(actor)).thenReturn(ResponseEntity.ok(health));
    when(service.carriers(actor)).thenReturn(ResponseEntity.ok(carriers));
    when(service.createRun(eq(actor), any(JsonNode.class)))
        .thenReturn(ResponseEntity.accepted().body(queued));
    when(service.getRun(actor, runId)).thenReturn(ResponseEntity.ok(running));
    when(service.getArtifact(actor, runId, "trace.jpg"))
        .thenReturn(ResponseEntity.ok().contentType(MediaType.IMAGE_JPEG).body(new byte[] {1, 2, 3}));
    when(service.cancelRun(actor, runId)).thenReturn(ResponseEntity.ok(cancelled));

    mvc.perform(get("/api/business/carrier-agent/health")
            .requestAttr(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE, actor))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.ok").value(true));
    mvc.perform(get("/api/business/carrier-agent/carriers")
            .requestAttr(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE, actor))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.carriers[0].code").value("ONE"));
    mvc.perform(post("/api/business/carrier-agent/runs")
            .requestAttr(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE, actor)
            .contentType(MediaType.APPLICATION_JSON)
            .content(request.toString()))
        .andExpect(status().isAccepted())
        .andExpect(jsonPath("$.state").value("QUEUED"));
    mvc.perform(get("/api/business/carrier-agent/runs/{runId}", runId)
            .requestAttr(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE, actor))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.state").value("RUNNING"));
    mvc.perform(get("/api/business/carrier-agent/runs/{runId}/artifacts/{artifactId}", runId, "trace.jpg")
            .requestAttr(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE, actor))
        .andExpect(status().isOk());
    mvc.perform(delete("/api/business/carrier-agent/runs/{runId}", runId)
            .requestAttr(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE, actor))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.state").value("CANCELLED"));

    verify(service).health(actor);
    verify(service).carriers(actor);
    verify(service).createRun(actor, request);
    verify(service).getRun(actor, runId);
    verify(service).getArtifact(actor, runId, "trace.jpg");
    verify(service).cancelRun(actor, runId);
  }
}
