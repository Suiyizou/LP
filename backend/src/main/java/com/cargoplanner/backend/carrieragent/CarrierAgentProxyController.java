package com.cargoplanner.backend.carrieragent;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/business/carrier-agent")
public class CarrierAgentProxyController {
  private final CarrierAgentProxyService service;

  public CarrierAgentProxyController(CarrierAgentProxyService service) {
    this.service = service;
  }

  @GetMapping("/health")
  public ResponseEntity<JsonNode> health(
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor
  ) {
    return service.health(actor);
  }

  @GetMapping("/carriers")
  public ResponseEntity<JsonNode> carriers(
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor
  ) {
    return service.carriers(actor);
  }

  @PostMapping("/runs")
  public ResponseEntity<JsonNode> createRun(
      @RequestBody JsonNode request,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor
  ) {
    return service.createRun(actor, request);
  }

  @GetMapping("/runs/{runId}")
  public ResponseEntity<JsonNode> getRun(
      @PathVariable String runId,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor
  ) {
    return service.getRun(actor, runId);
  }

  @GetMapping("/runs/{runId}/artifacts/{artifactId}")
  public ResponseEntity<byte[]> getArtifact(
      @PathVariable String runId,
      @PathVariable String artifactId,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor
  ) {
    return service.getArtifact(actor, runId, artifactId);
  }

  @DeleteMapping("/runs/{runId}")
  public ResponseEntity<JsonNode> cancelRun(
      @PathVariable String runId,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor
  ) {
    return service.cancelRun(actor, runId);
  }
}
