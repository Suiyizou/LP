package com.cargoplanner.backend.shipment;

import static com.cargoplanner.backend.auth.UserAuthInterceptor.CURRENT_USER_ATTRIBUTE;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.authorization.MenuPermissionInterceptor;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.common.ApiExceptionHandler;
import com.cargoplanner.backend.customer.BusinessCustomerService;
import com.cargoplanner.backend.shipment.TrackingAdapterClient.NormalizedTrackRequest;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.util.ArrayDeque;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.concurrent.ExecutorService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

/** Real HTTP mappings, menu interceptor and batch runner. No real carrier or database access. */
class QueryOnlyTrackingIsolationTest {
  private static final String BASE = "/api/business/shipment-batch-tasks";
  private static final AuthenticatedUser OWNER = actor(1, "BUSINESS");
  private static final AuthenticatedUser COLLEAGUE = actor(2, "BUSINESS");
  private static final AuthenticatedUser ADMIN = actor(3, "ADMIN");
  private static final AuthenticatedUser NO_TRACKING = actor(4, "BUSINESS");
  private static final AuthenticatedUser AGENT = actor(5, "OVERSEA_AGENT");
  private static final AuthenticatedUser CUSTOMER = actor(6, "CUSTOMER");
  private static final String QUERY = """
      {
        "mode":"QUERY_ONLY","channel":"AUTO","customerId":"example-customer","publishToCustomer":true,
        "items":[{"id":"first","sourceRow":3,"carrier":"MSC","type":"BOOKING","number":"ABC000123",
                  "importedDetails":{"clientNameCode":"EXAMPLE","forwarderJobNumber":"PRIVATE-01"}},
                 {"id":"second","sourceRow":4,"carrier":"MSC","type":"BOOKING","number":"?"}]
      }
      """;

  private final ObjectMapper json = new ObjectMapper();
  private final TrackingAdapterClient adapter = mock(TrackingAdapterClient.class);
  private final ShipmentTrackingService persistence = mock(ShipmentTrackingService.class);
  private final BusinessCustomerService customers = mock(BusinessCustomerService.class);
  private final PublishedShipmentTaskService published = mock(PublishedShipmentTaskService.class);
  private final Queue<Runnable> pending = new ArrayDeque<>();
  private MockMvc mvc;

  private static AuthenticatedUser actor(long id, String role) {
    return new AuthenticatedUser(id, "demo-" + id, "Demo", role, "ACTIVE");
  }

  @BeforeEach
  void setUp() {
    // Deliberately separate HTTP acceptance from worker execution to exercise in-flight access.
    var executor = mock(ExecutorService.class);
    doAnswer(call -> { pending.add(call.getArgument(0)); return null; })
        .when(executor).execute(any(Runnable.class));
    var batch = new ShipmentBatchTrackingService(persistence, customers, executor, 0, 0, 0, 0, Clock.systemUTC());
    ReflectionTestUtils.setField(batch, "queryAdapterClient", adapter);
    when(persistence.usesLocalTrackingQueue()).thenReturn(true);
    when(adapter.track(any(NormalizedTrackRequest.class))).thenAnswer(call -> {
      var envelope = json.createObjectNode();
      envelope.putObject("snapshot").putObject("summary").put("status", "In transit");
      return envelope;
    });
    var menu = mock(MenuPermissions.class);
    for (var actor : List.of(OWNER, COLLEAGUE, ADMIN, NO_TRACKING, AGENT, CUSTOMER)) {
      // Even if a non-manager somehow had tracking permission, service roles must still reject them.
      var grants = actor == NO_TRACKING ? List.of("business") : List.of("tracking");
      when(menu.current(actor)).thenReturn(new MenuPermissions.Access(actor.username(),grants,1));
    }
    mvc = MockMvcBuilders.standaloneSetup(new ShipmentBatchTrackingController(batch,published,menu))
        .addInterceptors(new MenuPermissionInterceptor(menu))
        .setControllerAdvice(new ApiExceptionHandler()).build();
  }

  @AfterEach
  void neverWritesOrPublishes() {
    // Only a feature flag may be read. This excludes track(), manual placeholders, matching,
    // published jobs, and all binding and publication paths, including partly failed batches.
    verify(persistence, atLeast(0)).usesLocalTrackingQueue();
    verifyNoMoreInteractions(persistence);
    verifyNoInteractions(customers, published);
    assertThat(pending).isEmpty();
  }

  private JsonNode submit(AuthenticatedUser actor, String body, int code) throws Exception {
    var response = mvc.perform(post(BASE).requestAttr(CURRENT_USER_ATTRIBUTE, actor)
        .contentType(MediaType.APPLICATION_JSON).content(body))
        .andExpect(status().is(code)).andReturn().getResponse();
    return json.readTree(response.getContentAsByteArray());
  }

  private JsonNode read(AuthenticatedUser actor, String task, int code) throws Exception {
    var response = mvc.perform(get(BASE + "/{task}",task).requestAttr(CURRENT_USER_ATTRIBUTE, actor))
        .andExpect(status().is(code)).andReturn().getResponse();
    return json.readTree(response.getContentAsByteArray());
  }

  @Test void ignoresAssignmentAndPublicationFlagsAndReturnsOneOutcomePerInputRow() throws Exception {
    var accepted = submit(OWNER, QUERY, 202);
    String task = accepted.path("taskId").asText();
    assertThat(task).startsWith("batch_");
    assertThat(accepted.path("mode").asText()).isEqualTo("QUERY_ONLY");
    assertThat(accepted.path("customerId").isNull()).isTrue();
    assertThat(accepted.path("publishToCustomer").asBoolean(true)).isFalse();
    verifyNoInteractions(adapter);
    pending.remove().run();
    var result = read(OWNER, task, 200);
    assertThat(result.path("status").asText()).isEqualTo("COMPLETED");
    assertThat(result.path("total").asInt()).isEqualTo(2);
    assertThat(result.path("succeeded").asInt()).isEqualTo(1);
    assertThat(result.path("failed").asInt()).isEqualTo(1);
    var ok = result.at("/items/0");
    assertThat(ok.path("id").asText()).isEqualTo("first");
    assertThat(ok.path("sourceRow").asInt()).isEqualTo(3);
    assertThat(ok.path("status").asText()).isEqualTo("SUCCEEDED");
    assertThat(ok.at("/payload/snapshot/summary/status").asText()).isEqualTo("In transit");
    assertThat(ok.path("shipmentId").isNull() || ok.path("shipmentId").isMissingNode()).isTrue();
    var failure = result.at("/items/1");
    assertThat(failure.path("id").asText()).isEqualTo("second");
    assertThat(failure.path("status").asText()).isEqualTo("FAILED");
    assertThat(failure.path("errorCode").asText()).isEqualTo("INVALID_REFERENCE");
    verify(adapter).track(new NormalizedTrackRequest("MSC","AUTO","BOOKING","ABC000123",task));
    verifyNoMoreInteractions(adapter);
  }

  @Test void taskOwnerAndAdminCanReadButAnotherEmployeeCannotReadOrCancel() throws Exception {
    var first = submit(OWNER, QUERY, 202).path("taskId").asText();
    submit(OWNER, QUERY, 409);
    var second = submit(COLLEAGUE, QUERY, 202).path("taskId").asText();
    assertThat(second).isNotEqualTo(first);
    assertThat(read(COLLEAGUE,first,403).toString()).doesNotContain("ABC000123","PRIVATE-01");
    read(OWNER,second,403);
    mvc.perform(post(BASE + "/{task}/cancel",first).requestAttr(CURRENT_USER_ATTRIBUTE,COLLEAGUE))
        .andExpect(status().isForbidden());
    pending.remove().run();
    pending.remove().run();
    assertThat(read(OWNER,first,200).path("succeeded").asInt()).isEqualTo(1);
    assertThat(read(ADMIN,first,200).path("taskId").asText()).isEqualTo(first);
    assertThat(read(COLLEAGUE,second,200).path("taskId").asText()).isEqualTo(second);
    read(COLLEAGUE,first,403);
    read(OWNER,second,403);
  }

  @Test void businessOnlyCustomerAndOverseasAgentCannotLaunchOrInspectQueries() throws Exception {
    var first = submit(ADMIN, QUERY, 202).path("taskId").asText();
    for (var actor : List.of(NO_TRACKING,AGENT,CUSTOMER)) {
      submit(actor,QUERY,403);
      read(actor,first,403);
      mvc.perform(post(BASE + "/{task}/cancel",first).requestAttr(CURRENT_USER_ATTRIBUTE,actor))
          .andExpect(status().isForbidden());
    }
    pending.remove().run();
    assertThat(read(ADMIN,first,200).path("status").asText()).isEqualTo("COMPLETED");
  }

  @Test void rejectsOversizeAndPreventsSilentFallbackToCustomerImportWithTrackingOnlyGrant() throws Exception {
    var row = Map.of("carrier","MSC","type","BOOKING","number","ABC000123");
    submit(OWNER,json.writeValueAsString(Map.of("mode","QUERY_ONLY","items",Collections.nCopies(61,row))),400);
    var missingMode = (com.fasterxml.jackson.databind.node.ObjectNode)json.readTree(QUERY);
    missingMode.remove("mode");
    submit(OWNER,missingMode.toString(),403);
    submit(OWNER,missingMode.put("mode","IMPORT").toString(),403);
    verifyNoInteractions(adapter);
  }
}

