package com.cargoplanner.backend.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.cargoplanner.backend.admin.ApiAuditInterceptor;
import com.cargoplanner.backend.auth.AdminAuthInterceptor;
import com.cargoplanner.backend.auth.AuthService;
import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.common.RequestStats;
import com.cargoplanner.backend.common.WebConfig;
import com.cargoplanner.backend.customer.CustomerAuthInterceptor;
import com.cargoplanner.backend.customer.CustomerAuthService;
import com.cargoplanner.backend.customer.CustomerPrincipal;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpServer;
import jakarta.servlet.http.Cookie;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import com.cargoplanner.backend.authorization.MenuPermissions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(controllers = {BookingQuoteController.class, BookingQuoteAuditController.class, BookingEmbedController.class})
@Import({
    BookingBridgeClient.class, BookingEmbedSession.class, WebConfig.class, UserAuthInterceptor.class, AdminAuthInterceptor.class,
    CustomerAuthInterceptor.class, ApiAuditInterceptor.class, RequestStats.class
})
class BookingGatewayIntegrationTest {
  private static final String CUSTOMER_ROUTE = "/api/customer/booking/quotes";
  private static final String AUDIT_ROUTE = "/api/admin/booking/quote-audit";
  private static final String CUSTOMER_ID = "28539850-64fe-4546-b4c6-c5a5068629f5";
  private static final String OTHER_CUSTOMER_ID = "210ff9cb-a083-4020-a688-37a311916f05";
  private static final String NAMESPACE = "integration_test";
  private static final String CUSTOMER_SERVICE_TOKEN = "private-customer-token";
  private static final String AUDIT_SERVICE_TOKEN = "private-audit-token";
  private static final CustomerPrincipal CUSTOMER =
      new CustomerPrincipal(1, CUSTOMER_ID, "customer", "Customer", "SHIPPER", "ACTIVE");
  private static final CustomerPrincipal OTHER_CUSTOMER =
      new CustomerPrincipal(2, OTHER_CUSTOMER_ID, "other", "Other", "SHIPPER", "ACTIVE");
  private static final CustomerPrincipal AGENT =
      new CustomerPrincipal(3, "agent", "agent", "Agent", "OVERSEA_AGENT", "ACTIVE");
  private static final AuthenticatedUser ADMIN =
      new AuthenticatedUser(4, "admin", "Admin", "ADMIN", "ACTIVE");
  private static final AuthenticatedUser BUSINESS =
      new AuthenticatedUser(5, "biz", "Biz", "BUSINESS", "ACTIVE");

  private static final AtomicReference<Reply> REPLY = new AtomicReference<>();
  private static final AtomicReference<Outbound> OUTBOUND = new AtomicReference<>();
  private static HttpServer bookingStub;

  @Autowired private MockMvc mvc;
  @Autowired private ObjectMapper mapper;
  @MockitoBean private AuthService authService;
  @MockitoBean private MenuPermissions menus;
  @MockitoBean private CustomerAuthService customerAuthService;
  @MockitoBean private JdbcTemplate jdbcTemplate;
  @MockitoBean private NamedParameterJdbcTemplate namedJdbcTemplate;

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry props) throws IOException {
    bookingStub = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    bookingStub.createContext("/", exchange -> {
      try (exchange) {
        byte[] requestBody = exchange.getRequestBody().readAllBytes();
        OUTBOUND.set(new Outbound(exchange.getRequestURI(), exchange.getRequestHeaders(), requestBody));
        Reply reply = REPLY.get();
        byte[] responseBody = reply.body().getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        reply.headers().forEach(exchange.getResponseHeaders()::set);
        exchange.sendResponseHeaders(reply.status(), responseBody.length);
        exchange.getResponseBody().write(responseBody);
      }
    });
    bookingStub.start();
    props.add("APP_BOOKING_BASE_URL", () -> "http://127.0.0.1:" + bookingStub.getAddress().getPort());
    props.add("APP_BOOKING_SERVICE_TOKEN", () -> CUSTOMER_SERVICE_TOKEN);
    props.add("APP_BOOKING_PLATFORM_AUDIT_TOKEN", () -> AUDIT_SERVICE_TOKEN);
    props.add("APP_BOOKING_PLATFORM_NAMESPACE", () -> NAMESPACE);
    props.add("APP_BOOKING_SECURE_COOKIE", () -> true);
  }

  @AfterAll
  static void stopStub() {
    if (bookingStub != null) bookingStub.stop(0);
  }

  @BeforeEach
  void setup() {
    // These gateway contract tests require an explicit admin booking grant.
    for (var customer : java.util.List.of(CUSTOMER, OTHER_CUSTOMER)) {
      doReturn(new MenuPermissions.Access("customer:" + customer.publicId(), java.util.List.of("booking"), 1))
          .when(menus).current(customer);
    }
    REPLY.set(new Reply(500, "{}"));
    OUTBOUND.set(null);
    var unauthorized = new ApiException(HttpStatus.UNAUTHORIZED, "Login required");
    doThrow(unauthorized).when(customerAuthService).authenticate(isNull(), any());
    doReturn(CUSTOMER).when(customerAuthService).authenticate(eq("customer-login"), any());
    doReturn(OTHER_CUSTOMER).when(customerAuthService).authenticate(eq("other-login"), any());
    doReturn(AGENT).when(customerAuthService).authenticate(eq("agent-login"), any());
    doThrow(unauthorized).when(authService).authenticate(isNull(), any());
    doReturn(ADMIN).when(authService).authenticate(eq("admin-login"), any());
    doReturn(BUSINESS).when(authService).authenticate(eq("business-login"), any());
  }

  @Test
  void sendsOnlyServerIdentityAndQuoteFields() throws Exception {
    REPLY.set(new Reply(202, """
        {
          "taskId":7,"name":"Test","status":"queued",
          "owner":"internal-owner","secret":"private",
          "runs":[{"runId":2,"status":"queued","secret":"private"}],
          "quotes":[{"carrier":"COSCO","priceUsd":"123.45","secret":"private"}]
        }
        """));
    mvc.perform(post(CUSTOMER_ROUTE)
        .header("X-Customer-Token", "customer-login")
        .header("X-Booking-Owner", OTHER_CUSTOMER_ID)
        .header("X-Booking-Platform", "spoofed")
        .header("Authorization", "Bearer spoofed")
        .contentType(MediaType.APPLICATION_JSON)
        .content("""
            {"name":"Test","originLocode":"CNSHA","destinationLocode":"USLAX",
             "containerCode":"40HC","carrier":"COSCO",
             "clientSubmissionId":"a04c74da-9eff-4ad3-8dd0-b4b715d1c696",
             "owner":"spoofed","autoBook":true,"autoPay":true}
            """))
        .andExpect(status().isAccepted())
        .andExpect(header().string("Cache-Control", "no-store"))
        .andExpect(jsonPath("$.taskId").value(7))
        .andExpect(jsonPath("$.owner").doesNotExist())
        .andExpect(jsonPath("$.secret").doesNotExist())
        .andExpect(jsonPath("$.runs[0].secret").doesNotExist())
        .andExpect(jsonPath("$.quotes[0].priceUsd").value("123.45"))
        .andExpect(jsonPath("$.quotes[0].secret").doesNotExist());

    Outbound outbound = OUTBOUND.get();
    assertThat(outbound.uri().toString()).isEqualTo("/internal/platform/quotes");
    assertThat(outbound.headers().getFirst("X-Booking-Owner")).isEqualTo(NAMESPACE + "_" + CUSTOMER_ID);
    assertThat(outbound.headers().getFirst("X-Booking-Platform")).isEqualTo(NAMESPACE);
    assertThat(outbound.headers().getFirst("Authorization")).isEqualTo("Bearer " + CUSTOMER_SERVICE_TOKEN);
    assertThat(outbound.headers().getFirst("X-Customer-Token")).isNull();
    assertThat(outbound.headers().getFirst("Upgrade")).isNull();
    var body = mapper.readTree(outbound.body());
    assertThat(body.size()).isEqualTo(6);
    assertThat(body.path("carrier").asText()).isEqualTo("COSCO");
    assertThat(body.has("owner")).isFalse();
    assertThat(body.has("autoBook")).isFalse();
    assertThat(body.has("autoPay")).isFalse();
  }

  @Test
  void detailForTheOtherLoginUsesItsOwnIdentityAndHidesUpstreamMessage() throws Exception {
    REPLY.set(new Reply(404, """
        {"detail":"This task belongs to private account data"}
        """));
    mvc.perform(get(CUSTOMER_ROUTE + "/7").header("X-Customer-Token", "other-login"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("BOOKING_QUOTE_NOT_FOUND"))
        .andExpect(jsonPath("$.message").value("Booking quote not found"));
    assertThat(OUTBOUND.get().headers().getFirst("X-Booking-Owner"))
        .isEqualTo(NAMESPACE + "_" + OTHER_CUSTOMER_ID);
  }

  @Test
  void customerAndAuditChannelsRequireTheirOwnActiveAccountTypes() throws Exception {
    mvc.perform(get(CUSTOMER_ROUTE)).andExpect(status().isUnauthorized());
    mvc.perform(get(CUSTOMER_ROUTE).header("X-Customer-Token", "agent-login"))
        .andExpect(status().isForbidden());
    mvc.perform(get(AUDIT_ROUTE).header("X-Customer-Token", "customer-login"))
        .andExpect(status().isUnauthorized());
    mvc.perform(get(AUDIT_ROUTE).header("X-Auth-Token", "business-login"))
        .andExpect(status().isForbidden());
    assertThat(OUTBOUND.get()).isNull();
  }

  @Test
  void auditUsesDistinctTokenAndCursorAndRejectsAnUnexpectedPlatformOwner() throws Exception {
    REPLY.set(new Reply(200, """
        {"items":[],"nextBeforeId":null}
        """));
    mvc.perform(get(AUDIT_ROUTE).param("limit", "5").param("beforeId", "10")
        .param("customerId", CUSTOMER_ID).header("X-Auth-Token", "admin-login"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items").isArray());
    Outbound outbound = OUTBOUND.get();
    assertThat(outbound.uri().toString())
        .isEqualTo("/internal/platform/quote-audit?limit=5&beforeId=10&owner=" + NAMESPACE + "_" + CUSTOMER_ID);
    assertThat(outbound.headers().getFirst("Authorization")).isEqualTo("Bearer " + AUDIT_SERVICE_TOKEN);
    assertThat(outbound.headers().getFirst("X-Booking-Platform")).isEqualTo(NAMESPACE);
    assertThat(outbound.headers().getFirst("X-Booking-Owner")).isNull();

    REPLY.set(new Reply(200, """
        {"items":[{"owner":"unrelated_platform_other","taskId":7}],"nextBeforeId":null}
        """));
    mvc.perform(get(AUDIT_ROUTE).header("X-Auth-Token", "admin-login"))
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("BOOKING_INVALID_RESPONSE"));
  }

  @Test
  void quoteDeletionIsRejectedBeforeItReachesTheBookingService() throws Exception {
    mvc.perform(delete(CUSTOMER_ROUTE + "/7").header("X-Customer-Token", "customer-login"))
        .andExpect(status().isMethodNotAllowed())
        .andExpect(header().string("Allow", "GET,HEAD,OPTIONS"));
    assertThat(OUTBOUND.get()).isNull();
  }

  @Test
  void embedBootstrapUsesExistingCustomerAndNativePageRevalidatesThatLogin() throws Exception {
    mvc.perform(post("/api/customer/booking/ui-session")).andExpect(status().isUnauthorized());
    Cookie ticket = embedTicket();
    REPLY.set(new Reply(200, "<p>Original booking interface</p>", Map.of(
        "Content-Type", "text/html; charset=utf-8", "Set-Cookie", "python_session=do-not-forward"
    )));
    mvc.perform(get(BookingEmbedController.EMBED_PATH + "/tasks/new").cookie(ticket)
        .header("Authorization", "Bearer client-set").header("X-Booking-Owner", OTHER_CUSTOMER_ID))
        .andExpect(status().isOk())
        .andExpect(header().string("X-Frame-Options", "SAMEORIGIN"))
        .andExpect(header().doesNotExist("Set-Cookie"))
        .andExpect(content().string("<p>Original booking interface</p>"));
    assertThat(OUTBOUND.get().headers().getFirst("Cookie")).isNull();
    assertThat(OUTBOUND.get().headers().getFirst("X-Booking-Owner")).isEqualTo(NAMESPACE + "_" + CUSTOMER_ID);
    assertThat(OUTBOUND.get().headers().getFirst("Authorization")).isEqualTo("Bearer " + CUSTOMER_SERVICE_TOKEN);

    doThrow(new ApiException(HttpStatus.UNAUTHORIZED, "Revoked"))
        .when(customerAuthService).authenticate(eq("customer-login"), any());
    OUTBOUND.set(null);
    mvc.perform(get(BookingEmbedController.EMBED_PATH + "/tasks").cookie(ticket))
        .andExpect(status().isUnauthorized())
        .andExpect(content().string(org.hamcrest.Matchers.containsString("booking-embed-status")))
        .andExpect(header().string("Set-Cookie", org.hamcrest.Matchers.containsString("Max-Age=0")));
    assertThat(OUTBOUND.get()).isNull();
  }

  @Test
  void embedRestrictsMethodsAndRoutesAndRejectsForeignRedirects() throws Exception {
    Cookie ticket = embedTicket();
    String prefix = BookingEmbedController.EMBED_PATH;
    mvc.perform(get(prefix + "/settings").cookie(ticket)).andExpect(status().isNotFound());
    mvc.perform(post(prefix + "/tasks/7/delete").cookie(ticket)
        .header("Sec-Fetch-Site", "same-origin")).andExpect(status().isNotFound());
    mvc.perform(post(prefix + "/tasks/create").cookie(ticket)
        .header("Sec-Fetch-Site", "cross-site")).andExpect(status().isForbidden());
    assertThat(OUTBOUND.get()).isNull();

    REPLY.set(new Reply(303, "", Map.of("Location", prefix + "/compare/7")));
    mvc.perform(post(prefix + "/tasks/create").cookie(ticket)
        .header("Sec-Fetch-Site", "same-origin")
        .contentType(MediaType.APPLICATION_FORM_URLENCODED)
        .content("name=preserve+original&origin_locode=CNSHA"))
        .andExpect(status().isSeeOther())
        .andExpect(header().string("Location", prefix + "/compare/7"));
    assertThat(new String(OUTBOUND.get().body(), StandardCharsets.UTF_8))
        .isEqualTo("name=preserve+original&origin_locode=CNSHA");

    REPLY.set(new Reply(200, "<div>Refreshing</div>", Map.of("Content-Type", "text/html")));
    mvc.perform(post(prefix + "/compare/7/refresh").cookie(ticket)
        .header("Sec-Fetch-Site", "same-origin").header("HX-Request", "true"))
        .andExpect(status().isOk()).andExpect(content().string("<div>Refreshing</div>"));
    assertThat(OUTBOUND.get().headers().getFirst("HX-Request")).isEqualTo("true");
    assertThat(OUTBOUND.get().body()).isEmpty();

    REPLY.set(new Reply(303, "", Map.of("Location", "https://other.example/path")));
    mvc.perform(get(prefix + "/tasks/new").cookie(ticket)).andExpect(status().isBadGateway());
  }

  private Cookie embedTicket() throws Exception {
    var result = mvc.perform(post("/api/customer/booking/ui-session").header("X-Customer-Token", "customer-login"))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "no-store"))
        .andExpect(jsonPath("$.url").value(BookingEmbedController.EMBED_PATH + "/"))
        .andReturn();
    String cookie = result.getResponse().getHeader("Set-Cookie");
    assertThat(cookie).contains("Secure", "HttpOnly", "SameSite=Strict", "Path=" + BookingEmbedController.EMBED_PATH)
        .doesNotContain("customer-login");
    String[] nameValue = cookie.split(";", 2)[0].split("=", 2);
    return new Cookie(nameValue[0], nameValue[1]);
  }

  private record Reply(int status, String body, Map<String, String> headers) {
    Reply(int status, String body) {
      this(status, body, Map.of());
    }
  }

  private record Outbound(URI uri, Headers headers, byte[] body) {}
}
