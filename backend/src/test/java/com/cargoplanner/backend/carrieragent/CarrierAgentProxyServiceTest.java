package com.cargoplanner.backend.carrieragent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.common.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;

class CarrierAgentProxyServiceTest {
  private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();

  private HttpServer upstream;
  private CarrierAgentProxyService service;
  private final AtomicInteger upstreamRequests = new AtomicInteger();
  private final AtomicInteger healthStatus = new AtomicInteger(200);
  private final AtomicLong healthDelayMs = new AtomicLong();
  private final AtomicReference<String> postedBody = new AtomicReference<>();
  private final AtomicReference<String> returnedRunState = new AtomicReference<>("RUNNING");
  private final AtomicInteger runSequence = new AtomicInteger();

  private final AuthenticatedUser business = user(11, "BUSINESS");
  private final AuthenticatedUser otherBusiness = user(12, "BUSINESS");
  private final AuthenticatedUser admin = user(13, "ADMIN");

  @BeforeEach
  void setUp() throws Exception {
    upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext("/api/health", this::handleHealth);
    upstream.createContext("/api/carriers", this::handleCarriers);
    upstream.createContext("/api/runs", this::handleRuns);
    upstream.start();
    service = serviceWithReadTimeout(2_000);
  }

  @AfterEach
  void tearDown() {
    upstream.stop(0);
  }

  @Test
  void forwardsJsonAndNormalizesTheAuthenticatedHealthResponse() throws Exception {
    JsonNode request = OBJECT_MAPPER.readTree("""
        {
          "carrier": "MSC",
          "referenceType": "BOOKING",
          "reference": "MSCUTEST123"
        }
        """);

    var health = service.health(business);
    var carriers = service.carriers(business);
    var created = service.createRun(business, request);
    String runId = created.getBody().path("id").asText();
    var current = service.getRun(business, runId);
    var cancelled = service.cancelRun(business, runId);

    assertThat(health.getStatusCode()).isEqualTo(HttpStatus.OK);
    assertThat(health.getBody().path("ok").asBoolean()).isTrue();
    assertThat(health.getBody().path("status").asText()).isEqualTo("UP");
    assertThat(health.getBody().path("service").asText()).isEqualTo("carrier-agent-lab");
    assertThat(carriers.getBody().path("carriers").get(0).path("code").asText())
        .isEqualTo("ONE");
    assertThat(created.getStatusCode().value()).isEqualTo(202);
    assertThat(OBJECT_MAPPER.readTree(postedBody.get())).isEqualTo(request);
    assertThat(current.getBody().path("state").asText()).isEqualTo("RUNNING");
    assertThat(cancelled.getBody().path("state").asText()).isEqualTo("CANCELLED");
    assertThatThrownBy(() -> service.getRun(business, runId))
        .isInstanceOf(ApiException.class)
        .satisfies(error -> assertThat(((ApiException) error).status())
            .isEqualTo(HttpStatus.NOT_FOUND));
  }

  @Test
  void retainsOwnershipAfterReturningATerminalRunSoEvidenceRemainsReviewable() throws Exception {
    JsonNode request = OBJECT_MAPPER.readTree("{\"carrier\":\"HAPAG_LLOYD\"}");
    String runId = service.createRun(business, request).getBody().path("id").asText();
    returnedRunState.set("COMPLETED");

    var completed = service.getRun(business, runId);

    assertThat(completed.getStatusCode()).isEqualTo(HttpStatus.OK);
    assertThat(completed.getBody().path("state").asText()).isEqualTo("COMPLETED");
    assertThat(service.getRun(business, runId).getStatusCode()).isEqualTo(HttpStatus.OK);
  }

  @Test
  void proxiesRunArtifactsOnlyToTheOwningUserWithNoStoreHeaders() throws Exception {
    JsonNode request = OBJECT_MAPPER.readTree("{\"carrier\":\"ONE\"}");
    String runId = service.createRun(business, request).getBody().path("id").asText();

    var artifact = service.getArtifact(business, runId, "1700000000000-result.jpg");

    assertThat(artifact.getStatusCode()).isEqualTo(HttpStatus.OK);
    assertThat(artifact.getHeaders().getContentType()).isEqualTo(MediaType.IMAGE_JPEG);
    assertThat(artifact.getHeaders().getCacheControl()).isEqualTo("no-store");
    assertThat(artifact.getHeaders().getFirst("X-Content-Type-Options")).isEqualTo("nosniff");
    assertThat(artifact.getBody()).isEqualTo("safe-image".getBytes(StandardCharsets.UTF_8));
    assertThatThrownBy(() -> service.getArtifact(otherBusiness, runId, "1700000000000-result.jpg"))
        .isInstanceOf(ApiException.class)
        .satisfies(error -> assertThat(((ApiException) error).status())
            .isEqualTo(HttpStatus.NOT_FOUND));
    assertThatThrownBy(() -> service.getArtifact(business, runId, "..%2Fauth.json"))
        .isInstanceOf(ApiException.class)
        .satisfies(error -> assertThat(((ApiException) error).status())
            .isEqualTo(HttpStatus.BAD_REQUEST));
  }

  @Test
  void hidesRunsFromEveryOtherUserIncludingAdministrators() throws Exception {
    JsonNode request = OBJECT_MAPPER.readTree("{\"carrier\":\"OOCL\"}");
    String runId = service.createRun(business, request).getBody().path("id").asText();
    int requestsAfterCreate = upstreamRequests.get();

    for (AuthenticatedUser outsider : List.of(otherBusiness, admin)) {
      assertThatThrownBy(() -> service.getRun(outsider, runId))
          .isInstanceOf(ApiException.class)
          .satisfies(error -> assertThat(((ApiException) error).status())
              .isEqualTo(HttpStatus.NOT_FOUND));
      assertThatThrownBy(() -> service.cancelRun(outsider, runId))
          .isInstanceOf(ApiException.class)
          .satisfies(error -> assertThat(((ApiException) error).status())
              .isEqualTo(HttpStatus.NOT_FOUND));
    }

    assertThat(upstreamRequests.get()).isEqualTo(requestsAfterCreate);
    assertThat(service.getRun(business, runId).getStatusCode()).isEqualTo(HttpStatus.OK);
  }

  @Test
  void allowsOnlyBusinessAndAdminAccountRoles() throws Exception {
    JsonNode request = OBJECT_MAPPER.readTree("{\"carrier\":\"MAERSK\"}");
    List<AuthenticatedUser> forbidden = List.of(
        user(21, "EMPLOYEE"),
        user(22, "CUSTOMER"),
        user(23, "OVERSEA_AGENT")
    );

    for (AuthenticatedUser actor : forbidden) {
      assertThatThrownBy(() -> service.health(actor))
          .isInstanceOf(ApiException.class)
          .satisfies(error -> assertThat(((ApiException) error).status())
              .isEqualTo(HttpStatus.FORBIDDEN));
      assertThatThrownBy(() -> service.carriers(actor))
          .isInstanceOf(ApiException.class)
          .satisfies(error -> assertThat(((ApiException) error).status())
              .isEqualTo(HttpStatus.FORBIDDEN));
      assertThatThrownBy(() -> service.createRun(actor, request))
          .isInstanceOf(ApiException.class)
          .satisfies(error -> assertThat(((ApiException) error).status())
              .isEqualTo(HttpStatus.FORBIDDEN));
    }

    assertThat(upstreamRequests.get()).isZero();
    assertThat(service.createRun(admin, request).getStatusCode().value()).isEqualTo(202);
  }

  @Test
  void mapsAnUnhealthyAgentToServiceUnavailableWithoutLeakingItsBody() {
    healthStatus.set(500);

    var health = service.health(business);

    assertThat(health.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
    assertThat(health.getBody().path("ok").asBoolean()).isFalse();
    assertThat(health.getBody().path("status").asText()).isEqualTo("DOWN");
    assertThat(health.getBody().path("upstreamStatus").asInt()).isEqualTo(500);
    assertThat(health.getBody().toString()).doesNotContain("internal-upstream-detail");
  }

  @Test
  void enforcesABoundedReadTimeout() {
    healthDelayMs.set(500);
    service = serviceWithReadTimeout(100);

    assertThatThrownBy(() -> service.health(business))
        .isInstanceOf(ApiException.class)
        .satisfies(error -> assertThat(((ApiException) error).status())
            .isEqualTo(HttpStatus.GATEWAY_TIMEOUT));
  }

  @Test
  void rejectsABaseUrlThatContainsCredentialsOrAPath() {
    assertThatThrownBy(() -> new CarrierAgentClient(new MockEnvironment()
        .withProperty("app.carrier-agent.base-url", "http://user:secret@example.com/private")))
        .isInstanceOf(IllegalArgumentException.class);
  }

  private CarrierAgentProxyService serviceWithReadTimeout(long timeoutMs) {
    MockEnvironment environment = new MockEnvironment()
        .withProperty(
            "app.carrier-agent.base-url",
            "http://127.0.0.1:" + upstream.getAddress().getPort()
        )
        .withProperty("app.carrier-agent.connect-timeout-ms", "1000")
        .withProperty("app.carrier-agent.read-timeout-ms", Long.toString(timeoutMs));
    return new CarrierAgentProxyService(new CarrierAgentClient(environment));
  }

  private void handleHealth(HttpExchange exchange) throws IOException {
    upstreamRequests.incrementAndGet();
    long delay = healthDelayMs.get();
    if (delay > 0) {
      try {
        Thread.sleep(delay);
      } catch (InterruptedException interrupted) {
        Thread.currentThread().interrupt();
      }
    }
    int status = healthStatus.get();
    String response = status == 200
        ? "{\"service\":\"carrier-agent-lab\"}"
        : "{\"error\":\"internal-upstream-detail\"}";
    respond(exchange, status, response);
  }

  private void handleCarriers(HttpExchange exchange) throws IOException {
    upstreamRequests.incrementAndGet();
    respond(exchange, 200, "{\"carriers\":[{\"code\":\"ONE\",\"name\":\"Ocean Network Express (ONE)\",\"mode\":\"BROWSER_AGENT\"}]}");
  }

  private void handleRuns(HttpExchange exchange) throws IOException {
    upstreamRequests.incrementAndGet();
    String path = exchange.getRequestURI().getPath();
    if ("POST".equals(exchange.getRequestMethod()) && "/api/runs".equals(path)) {
      postedBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
      int sequence = runSequence.incrementAndGet();
      respond(exchange, 202, String.format(
          "{\"id\":\"00000000-0000-4000-8000-%012d\",\"state\":\"QUEUED\"}",
          sequence
      ));
      return;
    }
    if ("GET".equals(exchange.getRequestMethod()) && path.contains("/artifacts/")) {
      byte[] body = "safe-image".getBytes(StandardCharsets.UTF_8);
      exchange.getResponseHeaders().set("Content-Type", "image/jpeg");
      try {
        exchange.sendResponseHeaders(200, body.length);
        exchange.getResponseBody().write(body);
      } finally {
        exchange.close();
      }
      return;
    }
    String runId = path.substring("/api/runs/".length());
    if ("GET".equals(exchange.getRequestMethod())) {
      respond(
          exchange,
          200,
          "{\"id\":\"" + runId + "\",\"state\":\"" + returnedRunState.get() + "\"}"
      );
      return;
    }
    if ("DELETE".equals(exchange.getRequestMethod())) {
      respond(exchange, 200, "{\"id\":\"" + runId + "\",\"state\":\"CANCELLED\"}");
      return;
    }
    respond(exchange, 405, "{\"error\":\"method not allowed\"}");
  }

  private void respond(HttpExchange exchange, int status, String json) throws IOException {
    byte[] body = json.getBytes(StandardCharsets.UTF_8);
    exchange.getResponseHeaders().set("Content-Type", "application/json");
    try {
      exchange.sendResponseHeaders(status, body.length);
      exchange.getResponseBody().write(body);
    } finally {
      exchange.close();
    }
  }

  private static AuthenticatedUser user(long id, String role) {
    return new AuthenticatedUser(id, "user-" + id, "User " + id, role, "ACTIVE");
  }
}
