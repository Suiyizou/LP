package com.cargoplanner.backend.carrieragent;

import com.cargoplanner.backend.common.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.NullNode;
import java.io.IOException;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.time.Duration;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Component
public class CarrierAgentClient {
  private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();
  private static final int MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
  private static final int MAX_ARTIFACT_BYTES = 5 * 1024 * 1024;
  private static final long DEFAULT_CONNECT_TIMEOUT_MS = 3_000;
  private static final long DEFAULT_READ_TIMEOUT_MS = 15_000;

  private final RestClient restClient;

  public CarrierAgentClient(Environment environment) {
    String baseUrl = firstNonBlank(
        environment.getProperty("app.carrier-agent.base-url"),
        environment.getProperty("APP_CARRIER_AGENT_BASE_URL"),
        "http://127.0.0.1:4317"
    );
    long connectTimeoutMs = boundedTimeout(
        firstNonBlank(
            environment.getProperty("app.carrier-agent.connect-timeout-ms"),
            environment.getProperty("APP_CARRIER_AGENT_CONNECT_TIMEOUT_MS")
        ),
        DEFAULT_CONNECT_TIMEOUT_MS
    );
    long readTimeoutMs = boundedTimeout(
        firstNonBlank(
            environment.getProperty("app.carrier-agent.read-timeout-ms"),
            environment.getProperty("APP_CARRIER_AGENT_READ_TIMEOUT_MS")
        ),
        DEFAULT_READ_TIMEOUT_MS
    );

    SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
    requestFactory.setConnectTimeout(Duration.ofMillis(connectTimeoutMs));
    requestFactory.setReadTimeout(Duration.ofMillis(readTimeoutMs));
    this.restClient = RestClient.builder()
        .baseUrl(normalizeBaseUrl(baseUrl))
        .requestFactory(requestFactory)
        .build();
  }

  public ResponseEntity<JsonNode> health() {
    return exchange(HttpMethod.GET, "/api/health", null);
  }

  public ResponseEntity<JsonNode> carriers() {
    return exchange(HttpMethod.GET, "/api/carriers", null);
  }

  public ResponseEntity<JsonNode> createRun(JsonNode request) {
    return exchange(HttpMethod.POST, "/api/runs", request);
  }

  public ResponseEntity<JsonNode> getRun(String runId) {
    return exchange(HttpMethod.GET, "/api/runs/{runId}", null, runId);
  }

  public ResponseEntity<JsonNode> cancelRun(String runId) {
    return exchange(HttpMethod.DELETE, "/api/runs/{runId}", null, runId);
  }

  public ResponseEntity<byte[]> getArtifact(String runId, String artifactId) {
    try {
      return restClient.get()
          .uri("/api/runs/{runId}/artifacts/{artifactId}", runId, artifactId)
          .exchange((outgoingRequest, response) -> {
            byte[] body = readBytes(response.getBody(), MAX_ARTIFACT_BYTES);
            MediaType contentType = response.getHeaders().getContentType();
            if (response.getStatusCode().is2xxSuccessful() && !allowedArtifactType(contentType)) {
              throw new ApiException(HttpStatus.BAD_GATEWAY, "Carrier agent returned an invalid artifact type");
            }
            ResponseEntity.BodyBuilder builder = ResponseEntity.status(response.getStatusCode());
            if (contentType != null) builder.contentType(contentType);
            return builder.body(body);
          });
    } catch (ApiException error) {
      throw error;
    } catch (ResourceAccessException error) {
      if (hasCause(error, SocketTimeoutException.class)) {
        throw new ApiException(HttpStatus.GATEWAY_TIMEOUT, "Carrier agent artifact request timed out");
      }
      throw new ApiException(HttpStatus.BAD_GATEWAY, "Carrier agent is unavailable");
    } catch (RestClientException error) {
      throw new ApiException(HttpStatus.BAD_GATEWAY, "Carrier agent returned an invalid artifact response");
    }
  }

  private ResponseEntity<JsonNode> exchange(
      HttpMethod method,
      String path,
      JsonNode requestBody,
      Object... uriVariables
  ) {
    try {
      RestClient.RequestBodySpec request = restClient.method(method).uri(path, uriVariables);
      if (requestBody != null) {
        request.contentType(MediaType.APPLICATION_JSON).body(requestBody);
      }
      return request.exchange((outgoingRequest, response) -> ResponseEntity
          .status(response.getStatusCode())
          .contentType(MediaType.APPLICATION_JSON)
          .body(readJson(response.getBody())));
    } catch (ApiException error) {
      throw error;
    } catch (ResourceAccessException error) {
      if (hasCause(error, SocketTimeoutException.class)) {
        throw new ApiException(HttpStatus.GATEWAY_TIMEOUT, "Carrier agent request timed out");
      }
      throw new ApiException(HttpStatus.BAD_GATEWAY, "Carrier agent is unavailable");
    } catch (RestClientException error) {
      throw new ApiException(HttpStatus.BAD_GATEWAY, "Carrier agent returned an invalid response");
    }
  }

  private JsonNode readJson(java.io.InputStream body) throws IOException {
    byte[] bytes = readBytes(body, MAX_RESPONSE_BYTES);
    if (bytes.length == 0) return NullNode.getInstance();
    try {
      JsonNode parsed = OBJECT_MAPPER.readTree(bytes);
      return parsed == null ? NullNode.getInstance() : parsed;
    } catch (IOException error) {
      throw new ApiException(HttpStatus.BAD_GATEWAY, "Carrier agent returned non-JSON content");
    }
  }

  private byte[] readBytes(java.io.InputStream body, int maximumBytes) throws IOException {
    byte[] bytes = body.readNBytes(maximumBytes + 1);
    if (bytes.length > maximumBytes) {
      throw new ApiException(HttpStatus.BAD_GATEWAY, "Carrier agent response is too large");
    }
    return bytes;
  }

  private boolean allowedArtifactType(MediaType contentType) {
    if (contentType == null || !"image".equalsIgnoreCase(contentType.getType())) return false;
    String subtype = contentType.getSubtype().toLowerCase(java.util.Locale.ROOT);
    return "jpeg".equals(subtype) || "png".equals(subtype) || "webp".equals(subtype);
  }

  private static String normalizeBaseUrl(String value) {
    String normalized = value == null ? "" : value.trim();
    while (normalized.endsWith("/")) {
      normalized = normalized.substring(0, normalized.length() - 1);
    }
    URI uri;
    try {
      uri = URI.create(normalized);
    } catch (IllegalArgumentException error) {
      throw new IllegalArgumentException("Carrier agent base URL is invalid", error);
    }
    String scheme = uri.getScheme();
    if (uri.getHost() == null
        || !("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))
        || uri.getUserInfo() != null
        || uri.getQuery() != null
        || uri.getFragment() != null) {
      throw new IllegalArgumentException("Carrier agent base URL must be an HTTP(S) origin");
    }
    String path = uri.getPath();
    if (path != null && !path.isBlank() && !"/".equals(path)) {
      throw new IllegalArgumentException("Carrier agent base URL must not contain a path");
    }
    return normalized;
  }

  private static long boundedTimeout(String configured, long fallback) {
    if (configured == null || configured.isBlank()) return fallback;
    try {
      return Math.max(100, Math.min(300_000, Long.parseLong(configured.trim())));
    } catch (NumberFormatException ignored) {
      return fallback;
    }
  }

  private static String firstNonBlank(String... values) {
    for (String value : values) {
      if (value != null && !value.isBlank()) return value.trim();
    }
    return null;
  }

  private static boolean hasCause(Throwable error, Class<? extends Throwable> causeType) {
    for (Throwable current = error; current != null; current = current.getCause()) {
      if (causeType.isInstance(current)) return true;
    }
    return false;
  }
}
