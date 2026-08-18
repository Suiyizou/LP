package com.cargoplanner.backend.carrieragent;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.common.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.regex.Pattern;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;

@Service
public class CarrierAgentProxyService {
  private static final int MAX_OWNED_RUNS = 1_000;
  private static final Pattern RUN_ID = Pattern.compile(
      "^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
      Pattern.CASE_INSENSITIVE
  );
  private static final Pattern ARTIFACT_ID = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$");

  private final CarrierAgentClient client;
  private final Map<String, Long> runOwners = new ConcurrentHashMap<>();
  private final ConcurrentLinkedQueue<String> runOrder = new ConcurrentLinkedQueue<>();

  public CarrierAgentProxyService(CarrierAgentClient client) {
    this.client = client;
  }

  public ResponseEntity<JsonNode> health(AuthenticatedUser actor) {
    requireBusinessOrAdmin(actor);
    ResponseEntity<JsonNode> upstream = client.health();
    if (!upstream.getStatusCode().is2xxSuccessful()) {
      ObjectNode body = JsonNodeFactory.instance.objectNode();
      body.put("ok", false);
      body.put("status", "DOWN");
      body.put("upstreamStatus", upstream.getStatusCode().value());
      return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(body);
    }

    ObjectNode body = upstream.getBody() != null && upstream.getBody().isObject()
        ? ((ObjectNode) upstream.getBody()).deepCopy()
        : JsonNodeFactory.instance.objectNode();
    if (body.has("ok") && !body.path("ok").asBoolean()) {
      body.put("status", "DOWN");
      return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(body);
    }
    body.put("ok", true);
    body.put("status", "UP");
    return ResponseEntity.ok(body);
  }

  public ResponseEntity<JsonNode> carriers(AuthenticatedUser actor) {
    requireBusinessOrAdmin(actor);
    return client.carriers();
  }

  public ResponseEntity<JsonNode> createRun(AuthenticatedUser actor, JsonNode request) {
    requireBusinessOrAdmin(actor);
    if (request == null || !request.isObject()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Carrier agent request must be a JSON object");
    }
    ResponseEntity<JsonNode> response = client.createRun(request);
    if (!response.getStatusCode().is2xxSuccessful()) return response;

    String runId = response.getBody() == null ? "" : response.getBody().path("id").asText("").trim();
    if (!validRunId(runId)) {
      throw new ApiException(HttpStatus.BAD_GATEWAY, "Carrier agent returned an invalid run id");
    }
    Long previousOwner = runOwners.putIfAbsent(runId, actor.id());
    if (previousOwner != null && previousOwner.longValue() != actor.id()) {
      throw new ApiException(HttpStatus.BAD_GATEWAY, "Carrier agent returned a duplicate run id");
    }
    if (previousOwner == null) {
      runOrder.add(runId);
      trimOwners();
    }
    return response;
  }

  public ResponseEntity<JsonNode> getRun(AuthenticatedUser actor, String runId) {
    requireOwnedRun(actor, runId);
    ResponseEntity<JsonNode> response = client.getRun(runId);
    if (response.getStatusCode().value() == HttpStatus.NOT_FOUND.value()) {
      releaseOwnership(runId, actor.id());
    }
    return response;
  }

  public ResponseEntity<byte[]> getArtifact(
      AuthenticatedUser actor,
      String runId,
      String artifactId
  ) {
    requireOwnedRun(actor, runId);
    if (artifactId == null || !ARTIFACT_ID.matcher(artifactId).matches()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Carrier agent artifact id is invalid");
    }
    ResponseEntity<byte[]> response = client.getArtifact(runId, artifactId);
    if (!response.getStatusCode().is2xxSuccessful()) {
      return ResponseEntity.status(response.getStatusCode()).build();
    }
    MediaType contentType = response.getHeaders().getContentType();
    return ResponseEntity.status(response.getStatusCode())
        .contentType(contentType == null ? MediaType.IMAGE_JPEG : contentType)
        .cacheControl(CacheControl.noStore())
        .header("X-Content-Type-Options", "nosniff")
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            ContentDisposition.inline().filename(artifactId).build().toString()
        )
        .body(response.getBody());
  }

  public ResponseEntity<JsonNode> cancelRun(AuthenticatedUser actor, String runId) {
    requireOwnedRun(actor, runId);
    ResponseEntity<JsonNode> response = client.cancelRun(runId);
    if (response.getStatusCode().is2xxSuccessful()) {
      releaseOwnership(runId, actor.id());
    }
    return response;
  }

  private void trimOwners() {
    while (runOwners.size() > MAX_OWNED_RUNS) {
      String oldest = runOrder.poll();
      if (oldest == null) return;
      runOwners.remove(oldest);
    }
  }

  private void releaseOwnership(String runId, long actorId) {
    if (runOwners.remove(runId, actorId)) runOrder.remove(runId);
  }

  private void requireOwnedRun(AuthenticatedUser actor, String runId) {
    requireBusinessOrAdmin(actor);
    if (!validRunId(runId)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Carrier agent run id is invalid");
    }
    Long ownerId = runOwners.get(runId);
    if (ownerId == null || ownerId.longValue() != actor.id()) {
      throw new ApiException(HttpStatus.NOT_FOUND, "Carrier agent run not found");
    }
  }

  private boolean validRunId(String runId) {
    return runId != null && RUN_ID.matcher(runId).matches();
  }

  private void requireBusinessOrAdmin(AuthenticatedUser actor) {
    if (actor == null || !(actor.isBusiness() || actor.isAdmin())) {
      throw new ApiException(
          HttpStatus.FORBIDDEN,
          "Business user or administrator permission is required"
      );
    }
  }
}
