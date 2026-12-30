package com.cargoplanner.backend.customer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.cargoplanner.backend.customer.AssignmentAssistantService.Item;
import com.cargoplanner.backend.customer.AssignmentAssistantService.Plan;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.shipment.CustomerShipmentExport;
import com.cargoplanner.backend.shipment.ShipmentAccessService;
import com.cargoplanner.backend.shipment.ShipmentFileProperties;
import com.cargoplanner.backend.shipment.ShipmentFileService;
import com.cargoplanner.backend.shipment.ShipmentTrackRequest;
import com.cargoplanner.backend.shipment.ShipmentTrackingProperties;
import com.cargoplanner.backend.shipment.ShipmentTrackingService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;

/** Isolated LP customer scenario. No production endpoint, carrier adapter or real customer data. */
class FourCustomerShipmentIsolationTest {
  private static final String IP = "127.0.0.1";
  private static final List<String> PARTIES = List.of("A", "B", "C", "D");
  private record Ticket(String id, String reference, String file, String marker) {}
  private final List<CustomerPrincipal> customers = new ArrayList<>();
  private final List<Ticket> tickets = new ArrayList<>();
  private BusinessCustomerService sales;
  private AuthenticatedUser operator;
  private AuthenticatedUser otherBusiness;
  private AuthenticatedUser employee;
  private AuthenticatedUser admin;
  private AssignmentAssistantService assistant;
  private CustomerClientMatchService matches;
  private ShipmentTrackingService tracking;
  private ShipmentFileService files;
  private JdbcTemplate db;
  @TempDir Path storage;

  @BeforeEach
  void setUp() throws Exception {
    // Reuse the established H2 directory, shipment schema and service wiring without a Spring Boot app.
    var fixture = new CustomerAccessFlowTest();
    fixture.setUp();
    db = (JdbcTemplate) ReflectionTestUtils.getField(fixture, "jdbcTemplate");
    var ds = db.getDataSource();
    try (var connection = ds.getConnection()) {
      assertThat(connection.getMetaData().getURL()).startsWith("jdbc:h2:mem:");
    }
    sales = (BusinessCustomerService) ReflectionTestUtils.getField(fixture, "customerService");
    operator = (AuthenticatedUser) ReflectionTestUtils.getField(fixture, "business");
    otherBusiness = (AuthenticatedUser) ReflectionTestUtils.getField(fixture, "otherBusiness");
    employee = (AuthenticatedUser) ReflectionTestUtils.getField(fixture, "employee");
    admin = (AuthenticatedUser) ReflectionTestUtils.getField(fixture, "admin");
    // Apply the same @Transactional boundary that would be active in production.
    var proxy = new ProxyFactory(new AssignmentAssistantService(
        (CustomerAccessGuard) ReflectionTestUtils.getField(sales, "accessGuard"),
        (CustomerLookupService) ReflectionTestUtils.getField(sales, "lookupService"),
        (ShipmentLookupService) ReflectionTestUtils.getField(sales, "shipmentLookupService"),
        (CustomerShipmentBindingService) ReflectionTestUtils.getField(sales, "bindingService"),
        db, new ObjectMapper()));
    var tx = new TransactionInterceptor();
    tx.setTransactionManager(new DataSourceTransactionManager(ds));
    tx.setTransactionAttributeSource(new AnnotationTransactionAttributeSource());
    proxy.addAdvice(tx);
    assistant = (AssignmentAssistantService)proxy.getProxy();
    var matchProxy = new ProxyFactory(ReflectionTestUtils.getField(sales, "clientMatchService"));
    matchProxy.addAdvice(tx);
    matches = (CustomerClientMatchService) matchProxy.getProxy();
    var auth = (CustomerAuthService) ReflectionTestUtils.getField(fixture, "authService");
    var request = new MockHttpServletRequest();
    request.setRemoteAddr(IP);
    var acl = new ShipmentAccessService(db);
    extendSchema();
    tracking = new ShipmentTrackingService(db, new ObjectMapper(), null, null, acl,
        new ShipmentTrackingProperties(), new DataSourceTransactionManager(ds), event -> {});
    var props = new ShipmentFileProperties();
    props.setRoot(storage.toString());
    props.setMinFreeSpaceBytes(0);
    files = new ShipmentFileService(db, new ObjectMapper(), acl, props);

    // Import independent tickets BEFORE creating the new accounts. First two routes reuse
    // 2026-12-12's local LP acceptance scenarios. All identifiers and file contents are synthetic.
    for (String key : PARTIES) {
      String reference = "LPQA2601" + (PARTIES.indexOf(key) + 1);
      String origin = switch (key) {
        case "A" -> "Shanghai";
        case "B" -> "Ningbo";
        case "C" -> "Qingdao";
        default -> "Shenzhen";
      };
      String destination = switch (key) {
        case "A" -> "Hamburg";
        case "B" -> "Rotterdam";
        case "C" -> "Singapore";
        default -> "Long Beach";
      };
      var shipment = sales.createShipment(new CreateBusinessShipmentRequest(
          "COSCO", "BOOKING", reference, "In Transit", null, "DEMO-JOB-" + key,
          "DEMO 001W", origin, destination, "PO-" + key, "2026-12-10", "2027-01-12",
          "2026-12-10", null, null, origin, "1 x 40HC", null), operator, IP);
      String shipmentId = (String) shipment.get("shipmentId");
      tickets.add(new Ticket(shipmentId, reference, null, "owner-" + key));
    }
    for (String key : PARTIES) {
      String username = "lp-demo-" + key.toLowerCase();
      String pass = "Example!" + UUID.randomUUID();
      var created = sales.create(new CreateCustomerRequest(username, pass, "Demo " + key,
          key.compareTo("C") < 0 ? "SHIPPER" : "CONSIGNEE"), operator, IP);
      var login = auth.login(new CustomerLoginRequest(username, pass, (String) created.get("customerCode")), request);
      var customer = auth.authenticate(login.token(), request);
      assertThat(customer.publicId()).isEqualTo(created.get("id"));
      customers.add(customer);
    }
    assertThat(customers).extracting(CustomerPrincipal::publicId).doesNotHaveDuplicates();
    assertThat(tickets).extracting(Ticket::id).doesNotHaveDuplicates();
  }

  private void assign(int i, boolean publish) {
    var request = new ShipmentAssignmentRequest(List.of(tickets.get(i).id()), customers.get(i).publicId(), publish);
    var result = publish ? sales.assignShipments(request, operator, IP) :
        ((CustomerShipmentBindingService) ReflectionTestUtils.getField(sales, "bindingService")).saveAssistantDraft(request, operator, IP);
    assertThat(result).containsEntry("visibleCount", publish ? 1 : 0);
  }

  private void changePublication(int i, boolean publish) {
    sales.setShipmentPublication(customers.get(i).publicId(), tickets.get(i).id(),
        new ShipmentPublicationRequest(publish), operator, IP);
  }

  private void attach(int i) {
    var ticket = tickets.get(i);
    var upload = new MockMultipartFile("file", "details.txt", "text/plain",
        ticket.marker().getBytes(StandardCharsets.UTF_8));
    var saved = files.store(upload, ticket.id(), operator, "RELATED", "PARTIES",
        customers.get(ownerOf(i)).publicId(), IP);
    tickets.set(i, new Ticket(ticket.id(), ticket.reference(), saved.record().publicId(), ticket.marker()));
  }

  private static void denied(HttpStatus expected, ThrowingCallable action) {
    assertThatThrownBy(action).isInstanceOfSatisfying(ApiException.class,
        error -> assertThat(error.status()).isEqualTo(expected));
  }

  private int ownerOf(int ticketIndex) {
    return ticketIndex / (tickets.size() / customers.size());
  }

  private void matrix(boolean... visible) throws Exception {
    for (int i = 0; i < 4; i++) {
      var customer = customers.get(i);
      JsonNode list = tracking.listAssignedSnapshots(customer);
      int expected = visible[i] ? tickets.size() / customers.size() : 0;
      assertThat(list.path("total").asInt(-1)).isEqualTo(expected);
      assertThat(list.path("items").size()).isEqualTo(expected);
      for (int j = 0; j < tickets.size(); j++) {
        var ticket = tickets.get(j);
        var lookup = new ShipmentTrackRequest("COSCO", "AUTO", "BOOKING", ticket.reference(), false);
        if (i == ownerOf(j) && visible[i]) {
          assertThat(list.path("items").toString()).contains(ticket.id(), ticket.reference());
          assertThat(tracking.readAssignedSnapshotByShipmentId(ticket.id(), customer)
              .path("customerReadOnly").asBoolean()).isTrue();
          assertThat(tracking.readAssignedSnapshot(lookup, customer).path("customerReadOnly").asBoolean()).isTrue();
          if (ticket.file() != null) {
            var items = (List<?>)files.listCustomer(ticket.id(), customer).get("items");
            assertThat(items).hasSize(1);
            assertThat(((java.util.Map<?,?>)items.get(0)).get("id")).isEqualTo(ticket.file());
            assertThat(Files.readString(files.contentCustomer(ticket.file(), customer, IP).path()))
                .isEqualTo(ticket.marker());
            assertThat(files.previewCustomer(ticket.file(), customer, IP)).isNotNull();
          }
        } else {
          assertThat(list.toString()).doesNotContain(ticket.reference(), ticket.id());
          denied(HttpStatus.NOT_FOUND, () -> tracking.readAssignedSnapshotByShipmentId(ticket.id(), customer));
          denied(HttpStatus.FORBIDDEN, () -> tracking.readAssignedSnapshot(lookup, customer));
          denied(HttpStatus.FORBIDDEN, () -> files.listCustomer(ticket.id(), customer));
          if (ticket.file() != null) {
            denied(HttpStatus.FORBIDDEN, () -> files.contentCustomer(ticket.file(), customer, IP));
            denied(HttpStatus.FORBIDDEN, () -> files.previewCustomer(ticket.file(), customer, IP));
          }
        }
      }
    }
  }

  @Test void draftPublishWithdrawRepublishAndRevokeWithExistingLogins() throws Exception {
    matrix(false,false,false,false);
    for (int i = 0; i < 4; i++) assign(i, false);
    matrix(false,false,false,false);
    for (int i = 0; i < 4; i++) {
      changePublication(i, true);
      attach(i);
    }
    matrix(true,true,true,true);
    changePublication(0, false);
    matrix(false,true,true,true);
    changePublication(0, true);
    matrix(true,true,true,true);
    sales.unbindShipment(customers.get(2).publicId(), tickets.get(2).id(), operator, IP);
    matrix(true,true,false,true);
  }

  @Test void fourLoginsEightTicketsCheckSearchFilesTrackingAndReopenedExcel() throws Exception {
    for (int i = 5; i <= 8; i++) {
      String ref = "LPQA2601" + i;
      var row = sales.createShipment(new CreateBusinessShipmentRequest(
          "COSCO", "BOOKING", ref, "In Transit", null, "DEMO-JOB-" + i, "DEMO 002W",
          "Shanghai", "Singapore", "PO-" + i, "2026-12-10", "2027-01-12",
          "2026-12-10", null, null, "Shanghai", "1 x 40HC", null), operator, IP);
      tickets.add(new Ticket((String) row.get("shipmentId"), ref, null, "file-" + i));
    }
    List<Item> pairs = new ArrayList<>();
    for (int i = 0; i < tickets.size(); i++) pairs.add(pair(i, ownerOf(i)));
    var approved = review(new Plan(pairs,true,null));
    checkNoWrites();
    assertThat(assistant.confirm(approved,operator,IP))
        .containsEntry("customerCount",4).containsEntry("visibleCount",8).containsEntry("assigned",8);
    assertThat(db.queryForList("""
        SELECT COUNT(*) FROM cp_customer_shipment_access WHERE publication_status='PUBLISHED'
        GROUP BY customer_id
        """,Integer.class)).containsExactly(2,2,2,2);
    for (int i = 0; i < tickets.size(); i++) attach(i);
    matrix(true,true,true,true);
    var exports = new CustomerShipmentExport(db);
    for (int i = 0; i < customers.size(); i++) {
      var customer = customers.get(i);
      var own = tickets.subList(i*2, i*2+2);
      var selected = new CustomerShipmentExport.Selection(own.stream().map(Ticket::id).toList());
      var response = exports.export(selected, customer);
      assertThat(response.getHeaders().getCacheControl()).contains("no-store");
      try (var book = new XSSFWorkbook(new ByteArrayInputStream(response.getBody()))) {
        var sheet = book.getSheetAt(0);
        assertThat(sheet.getPhysicalNumberOfRows()).isEqualTo(3);
        assertThat(sheet.getRow(1).getCell(0).getStringCellValue()).isEqualTo(own.get(0).reference());
        assertThat(sheet.getRow(2).getCell(0).getStringCellValue()).isEqualTo(own.get(1).reference());
      }
      for (int j = 0; j < tickets.size(); j++) {
        var ticket = tickets.get(j);
        var result = tracking.listAssignedSnapshots(customer,1,20,false,null,null,false,null,
            ticket.reference().toLowerCase(java.util.Locale.ROOT));
        boolean allowed = i == ownerOf(j);
        assertThat(result.path("total").asInt()).isEqualTo(allowed ? 1 : 0);
        assertThat(result.path("items").size()).isEqualTo(allowed ? 1 : 0);
        if (!allowed) {
          String foreign = customers.get(ownerOf(j)).publicId();
          denied(HttpStatus.FORBIDDEN, () -> tracking.listAssignedSnapshots(customer,1,20,false,foreign));
          var mixed = new CustomerShipmentExport.Selection(List.of(own.get(0).id(),ticket.id()));
          denied(HttpStatus.FORBIDDEN, () -> exports.export(mixed,customer));
        }
      }
      sales.setShipmentPublication(customer.publicId(), own.get(0).id(),
          new ShipmentPublicationRequest(false), operator, IP);
      denied(HttpStatus.FORBIDDEN, () -> exports.export(selected,customer));
    }
  }

  @Test void oneClickPublishIsIdempotentAndDowngradeMustBeExplicit() throws Exception {
    for (int i = 0; i < 4; i++) {
      assign(i, true);
      attach(i);
      var id = tickets.get(i).id();
      var repeat = sales.assignShipments(new ShipmentAssignmentRequest(
          List.of(id,id), customers.get(i).publicId(), false), operator, IP);
      assertThat(repeat).containsEntry("assigned",0).containsEntry("visibleCount",1);
    }
    matrix(true,true,true,true);
  }

  @Test void sameRoleConflictAbortsEntireBatchButOppositeRoleIsSupported() {
    assign(0, true);
    String original = tickets.get(0).id();
    var attempted = new ShipmentAssignmentRequest(
        List.of(tickets.get(1).id(), original), customers.get(1).publicId(), true);
    denied(HttpStatus.CONFLICT, () -> sales.assignShipments(attempted, operator, IP));
    assertThat(tracking.listAssignedSnapshots(customers.get(1)).path("total").asInt()).isZero();
    // Explicit opt-in to sharing: a consignee is allowed on a shipper's existing shipment.
    // Exclusive ABCD automation must reject this at preview and at commit.
    sales.assignShipments(new ShipmentAssignmentRequest(List.of(original),
        customers.get(2).publicId(), true), operator, IP);
    assertThat(tracking.listAssignedSnapshots(customers.get(2))
        .path("items").get(0).path("shipmentId").asText()).isEqualTo(original);
    assertThat(tracking.listAssignedSnapshots(customers.get(0))
        .path("items").get(0).path("shipmentId").asText()).isEqualTo(original);
  }

  private Item pair(int ticket, int customer) {
    return new Item(tickets.get(ticket).id(), customers.get(customer).publicId());
  }

  private Plan plan(boolean publish) {
    return new Plan(List.of(pair(0,0), pair(1,1), pair(2,2), pair(3,3)), publish, null);
  }

  private Plan review(Plan request) {
    var preview = assistant.preview(request, operator);
    assertThat(preview.get("proof")).isInstanceOf(String.class);
    assertThat((List<?>)preview.get("rows")).hasSize(request.items().size());
    return new Plan(request.items(), request.publish(), (String)preview.get("proof"));
  }

  private void checkNoWrites() {
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_customer_shipment_access", Integer.class)).isZero();
  }

  private long queue(String shipmentId, AuthenticatedUser importer) {
    db.update("""
        INSERT INTO cp_shipment_client_match_queue
          (shipment_id,imported_client_code,match_status,match_reason,requested_by,created_at,updated_at)
        SELECT id,'TEST-CODE','PENDING','NO_MATCH',?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
        FROM cp_shipments WHERE public_id=?
        """,importer.id(),shipmentId);
    return db.queryForObject("""
        SELECT q.id FROM cp_shipment_client_match_queue q JOIN cp_shipments s ON s.id=q.shipment_id
        WHERE s.public_id=?
        """,Long.class,shipmentId);
  }

  @Test void resolvingPublishedClientCodePreservesTheOriginalGrantAndCannotBeRepeated() throws Exception {
    assign(0,true);
    attach(0);
    long id = queue(tickets.get(0).id(), operator);
    var original = db.queryForMap("SELECT * FROM cp_customer_shipment_access");
    var request = new ResolveClientMatchRequest(customers.get(0).publicId());
    assertThat(matches.listPendingClientMatches(operator)).containsEntry("total", 1);
    assertThat(matches.resolveClientMatch(id, request, admin, IP))
        .containsEntry("publicationStatus", "PUBLISHED");
    assertThat(db.queryForMap("SELECT * FROM cp_customer_shipment_access")).isEqualTo(original);
    assertThat(matches.listPendingClientMatches(operator)).containsEntry("total", 0);
    denied(HttpStatus.NOT_FOUND, () -> matches.resolveClientMatch(id, request, operator, IP));
    assertThat(db.queryForObject("""
        SELECT COUNT(*) FROM cp_admin_audit_log WHERE action='RESOLVE_CLIENT_CODE_MATCH'
        """,Integer.class)).isEqualTo(1);
    matrix(true,false,false,false);
  }

  @Test void resolvingClientCodeRequiresCurrentScopeActiveCustomerAndConflictFreeAssignment() {
    var request = new ResolveClientMatchRequest(customers.get(0).publicId());
    var outside = sales.createShipment(new CreateBusinessShipmentRequest(
        "COSCO","BOOKING","LPQA26199","In Transit",null),otherBusiness,IP);
    long outsideId = queue((String) outside.get("shipmentId"), operator);
    assertThat(matches.listPendingClientMatches(operator)).containsEntry("total",0);
    assertThat(matches.listPendingClientMatches(otherBusiness)).containsEntry("total",1);
    denied(HttpStatus.NOT_FOUND, () -> matches.resolveClientMatch(outsideId,request,operator,IP));
    denied(HttpStatus.NOT_FOUND, () -> matches.resolveClientMatch(outsideId,request,otherBusiness,IP));
    denied(HttpStatus.FORBIDDEN, () -> matches.resolveClientMatch(outsideId,request,employee,IP));
    checkNoWrites();
    long id = queue(tickets.get(0).id(),operator);
    db.update("UPDATE cp_customers SET status='DISABLED' WHERE id=?", customers.get(0).id());
    denied(HttpStatus.CONFLICT, () -> matches.resolveClientMatch(id,request,operator,IP));
    checkNoWrites();
    db.update("UPDATE cp_customers SET status='ACTIVE' WHERE id=?", customers.get(0).id());
    assertThat(matches.resolveClientMatch(id,request,operator,IP)).containsEntry("publicationStatus","PUBLISHED");
    assertThat(tracking.listAssignedSnapshots(customers.get(0)).path("total").asInt()).isEqualTo(1);
    assign(1,true);
    long conflict = queue(tickets.get(1).id(),operator);
    denied(HttpStatus.CONFLICT, () -> matches.resolveClientMatch(conflict,request,operator,IP));
    assertThat(matches.listPendingClientMatches(operator)).containsEntry("total",1);
    assertThat(tracking.listAssignedSnapshots(customers.get(1)).path("total").asInt()).isEqualTo(1);
  }

  @Test void clientMatchRollsBackTheAssignmentOnQueueFailure() {
    long id = queue(tickets.get(0).id(),operator);
    db.execute("ALTER TABLE cp_shipment_client_match_queue ADD CONSTRAINT test_fail CHECK (match_status='PENDING')");
    assertThatThrownBy(() -> matches.resolveClientMatch(id,
        new ResolveClientMatchRequest(customers.get(0).publicId()),operator,IP))
        .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
    checkNoWrites();
    assertThat(matches.listPendingClientMatches(operator)).containsEntry("total",1);
  }

  @Test void accessToASharedTicketDoesNotExposeAnotherManagersCustomerAccount() {
    assign(0,true);
    var shared = tickets.get(0);
    var other = customers.get(2);
    db.update("UPDATE cp_customers SET responsible_agent_id=? WHERE id=?",otherBusiness.id(),other.id());
    sales.assignShipments(new ShipmentAssignmentRequest(List.of(shared.id()), other.publicId(),true),admin,IP);
    db.update("UPDATE cp_shipments SET client_name_code='OTHER-CODE' WHERE public_id=?",shared.id());
    assertThat(sales.getShipmentSnapshot(admin,shared.id()).get("boundCustomers").toString())
        .contains(other.publicId(),customers.get(0).publicId());
    var visible = sales.getShipmentSnapshot(operator,shared.id());
    assertThat(visible).containsEntry("customerCount",2);
    assertThat(visible.toString()).contains(customers.get(0).publicId())
        .doesNotContain(other.publicId(),other.username(),"OTHER-CODE");
    db.update("UPDATE cp_shipments SET business_note='CONFIDENTIAL' WHERE public_id=?",shared.id());
    var lookup = new ShipmentTrackRequest("COSCO","AUTO","BOOKING",shared.reference(),false);
    for (var row : List.of(tracking.listAssignedSnapshots(customers.get(0)),
        tracking.readAssignedSnapshotByShipmentId(shared.id(),customers.get(0)),
        tracking.readAssignedSnapshot(lookup,customers.get(0)))) {
      assertThat(row.toString()).doesNotContain("CONFIDENTIAL","OTHER-CODE",other.publicId());
    }
    assertThat(sales.listShipmentSnapshots(otherBusiness,1,20,null,false).toString())
        .contains(other.publicId()).doesNotContain(customers.get(0).publicId(),customers.get(0).username());
    assertThat(sales.listShipmentSnapshots(operator,1,20,other.publicId(),false)).containsEntry("total",0L);
    denied(HttpStatus.NOT_FOUND, () -> sales.listShipments(other.publicId(),operator));
    denied(HttpStatus.NOT_FOUND, () -> sales.getShipmentSnapshot(otherBusiness,tickets.get(1).id()));
    denied(HttpStatus.FORBIDDEN, () -> files.list(tickets.get(1).id(),otherBusiness));
  }

  @Test void assistantHttpPreviewConfirmAndRevoke() throws Exception {
    db.execute("CREATE TABLE IF NOT EXISTS cp_user_menu_permissions (subject VARCHAR(128) PRIMARY KEY,permissions VARCHAR(500),revision BIGINT)");
    var menus=new com.cargoplanner.backend.authorization.MenuPermissions(db);
    var mvc = MockMvcBuilders.standaloneSetup(
        new AssignmentAssistantController(new CustomerAccessGuard(), assistant, null, sales, menus))
        .setControllerAdvice(new com.cargoplanner.backend.common.ApiExceptionHandler()).build();
    var mapper = new ObjectMapper();
    String route = "/api/business/shipments/assistant/";
    var draft = plan(true);
    var preview = mapper.readTree(mvc.perform(post(route+"preview")
        .requestAttr(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE, operator)
        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsBytes(java.util.Map.of("items",draft.items(),"publish",true))))
        .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());
    assertThat(preview.path("rows").size()).isEqualTo(4);
    for (int i=0; i<4; i++) {
      var row = preview.path("rows").get(i);
      assertThat(row.path("customerId").asText()).isEqualTo(customers.get(i).publicId());
      assertThat(row.path("shipmentId").asText()).isEqualTo(tickets.get(i).id());
      assertThat(row.path("referenceNo").asText()).isEqualTo(tickets.get(i).reference());
      assertThat(row.path("previous").asText()).isEqualTo("NEW");
    }
    checkNoWrites();
    matrix(false,false,false,false);
    var approved = java.util.Map.of("items",draft.items(),"publish",true,"proof",preview.path("proof").asText(),
        "operation","PUBLISH","approved",true);
    var result = mapper.readTree(mvc.perform(post(route+"confirm")
        .requestAttr(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE, operator)
        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsBytes(approved)))
        .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());
    assertThat(result.path("customerCount").asInt()).isEqualTo(4);
    assertThat(result.path("assigned").asInt()).isEqualTo(4);
    assertThat(result.path("visibleCount").asInt()).isEqualTo(4);
    for (int i=0; i<4; i++) attach(i);
    matrix(true,true,true,true);
    changePublication(0, false);
    sales.unbindShipment(customers.get(3).publicId(), tickets.get(3).id(), operator, IP);
    matrix(false,true,true,false);
  }

  @Test void assistantDraftThenPublishAndNeverReplayAfterWithdrawal() throws Exception {
    var approved = review(plan(false));
    assertThat(assistant.confirm(approved, operator, IP))
        .containsEntry("assigned",4).containsEntry("visibleCount",0);
    matrix(false,false,false,false);
    var ready = review(plan(true));
    assertThat(assistant.confirm(ready, operator, IP))
        .containsEntry("assigned",0).containsEntry("visibleCount",4);
    matrix(true,true,true,true);
    denied(HttpStatus.BAD_REQUEST, () -> assistant.preview(plan(false), operator));
    denied(HttpStatus.CONFLICT, () -> assistant.confirm(ready, operator, IP));
    // Restore exactly the same draft states. The proof itself must be single-use.
    for (int i=0; i<4; i++) changePublication(i, false);
    denied(HttpStatus.CONFLICT, () -> assistant.confirm(ready, operator, IP));
    matrix(false,false,false,false);
  }

  @Test void assistantRejectsNewAudienceAfterPreviewAndIgnoresNoOpBatches() {
    var ready = review(plan(true));
    sales.transferCustomers(new CustomerTransferRequest(
        List.of(customers.get(0).publicId()), Long.toString(employee.id())), operator, IP);
    denied(HttpStatus.CONFLICT, () -> assistant.confirm(ready, operator, IP));
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_customer_shipment_access",Integer.class)).isZero();
    var participants = db.queryForList("SELECT * FROM cp_shipment_participants ORDER BY shipment_id,user_id");
    assign(0,false);
    denied(HttpStatus.CONFLICT, () -> assistant.preview(plan(false), operator));
    assertThat(db.queryForList("SELECT * FROM cp_shipment_participants ORDER BY shipment_id,user_id")).isEqualTo(participants);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_customer_shipment_access",Integer.class)).isEqualTo(1);
    assistant.confirm(review(plan(true)),operator,IP);
    denied(HttpStatus.CONFLICT, () -> assistant.preview(plan(true), operator));
  }

  @Test void assistantBlocksLegacyRecipientOrDisabledEmployee() {
    var ready=review(plan(true));
    db.update("INSERT INTO cp_oversea_agent_customers(customer_id,oversea_agent_customer_id,assigned_by) VALUES (?,?,?)",
        customers.get(0).id(),customers.get(1).id(),operator.id());
    denied(HttpStatus.CONFLICT, () -> assistant.preview(plan(true),operator));
    denied(HttpStatus.CONFLICT, () -> assistant.confirm(ready,operator,IP));
    db.update("DELETE FROM cp_oversea_agent_customers WHERE customer_id=?",customers.get(0).id());
    sales.transferCustomers(new CustomerTransferRequest(
        List.of(customers.get(0).publicId()), Long.toString(employee.id())),operator,IP);
    var assigned=review(plan(true));
    db.update("UPDATE cp_users SET status='DISABLED' WHERE id=?",employee.id());
    denied(HttpStatus.CONFLICT, () -> assistant.confirm(assigned,operator,IP));
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_customer_shipment_access",Integer.class)).isZero();
  }

  public static final class UnexpectedPublication implements org.h2.api.Trigger {
    @Override public void fire(java.sql.Connection connection,Object[] oldRow,Object[] newRow)
        throws java.sql.SQLException {
      try (var sql=connection.createStatement();
           var columns=sql.executeQuery("SELECT * FROM cp_customer_shipment_access WHERE 1=0")) {
        newRow[columns.findColumn("publication_status")-1]="PUBLISHED";
      }
    }
  }

  @Test void toolRollsBackIfPersistedStateDisagreesWithTheReviewedDraft() {
    var draft=plan(false);
    var token=assistant.previewTool(draft,operator,0).get("proof");
    var approved=new Plan(draft.items(),false,(String)token);
    // A synthetic H2 trigger returns successfully but writes a different publication state.
    db.execute("CREATE TRIGGER unexpected_publication BEFORE INSERT ON cp_customer_shipment_access "
        +"FOR EACH ROW CALL '"+UnexpectedPublication.class.getName()+"'");
    denied(HttpStatus.CONFLICT,()->assistant.confirmTool(approved,operator,0,IP));
    checkNoWrites();
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_admin_audit_log WHERE action='ASSIGN_CUSTOMER_SHIPMENTS'",
        Integer.class)).isZero();
    denied(HttpStatus.CONFLICT,()->assistant.confirmTool(approved,operator,0,IP));
  }

  @Test void simultaneousConfirmationsCommitOnlyOnce() throws Exception {
    var ready=review(plan(true));
    var barrier=new CyclicBarrier(2);
    var workers=Executors.newFixedThreadPool(2);
    try {
      Callable<Integer> submit=() -> {
        barrier.await(10,TimeUnit.SECONDS);
        try {
          assistant.confirm(ready,operator,IP);
          return 200;
        } catch (ApiException ex) {
          return ex.status().value();
        }
      };
      var first=workers.submit(submit);
      var second=workers.submit(submit);
      assertThat(List.of(first.get(15,TimeUnit.SECONDS),second.get(15,TimeUnit.SECONDS)))
          .containsExactlyInAnyOrder(200,409);
      assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_customer_shipment_access",Integer.class)).isEqualTo(4);
      assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_admin_audit_log WHERE action='ASSIGN_CUSTOMER_SHIPMENTS'",
          Integer.class)).isEqualTo(4);
    } finally {
      workers.shutdownNow();
    }
  }

  @Test void explicitToolHandlesAreSingleUseAndPermissionBound() {
    var request=plan(false);
    var a=assistant.previewTool(request,operator,4);
    var b=assistant.previewTool(request,operator,4);
    assertThat(a.get("proof")).isNotEqualTo(b.get("proof"));
    var first=new Plan(request.items(),false,(String)a.get("proof"));
    var second=new Plan(request.items(),false,(String)b.get("proof"));
    denied(HttpStatus.CONFLICT, () -> assistant.cancelTool(first.proof(),otherBusiness));
    assistant.cancelTool(first.proof(),operator);
    denied(HttpStatus.CONFLICT, () -> assistant.confirmTool(first,operator,4,IP));
    denied(HttpStatus.CONFLICT, () -> assistant.confirmTool(second,operator,5,IP));
    denied(HttpStatus.CONFLICT, () -> assistant.confirmTool(second,operator,4,IP));
    checkNoWrites();
  }

  @Test void assistantRejectsAmbiguityMissingOwnerOrSnapshotAndDifferentPartySharing() throws Exception {
    denied(HttpStatus.BAD_REQUEST, () -> assistant.preview(new Plan(List.of(pair(0,0),pair(0,2)),true,null), operator));
    denied(HttpStatus.BAD_REQUEST, () -> assistant.preview(new Plan(List.of(pair(0,0)),null,null), operator));
    denied(HttpStatus.BAD_REQUEST, () -> assistant.preview(new Plan(List.of(new Item(tickets.get(0).id(),null)),true,null), operator));
    denied(HttpStatus.NOT_FOUND, () -> assistant.preview(new Plan(List.of(new Item(tickets.get(0).id(),"missing")),true,null), operator));
    var unusable = review(plan(true));
    db.update("UPDATE cp_customers SET status = 'DISABLED' WHERE public_id = ?", customers.get(1).publicId());
    denied(HttpStatus.CONFLICT, () -> assistant.preview(plan(true), operator));
    denied(HttpStatus.CONFLICT, () -> assistant.confirm(unusable, operator, IP));
    db.update("UPDATE cp_customers SET status = 'ACTIVE' WHERE public_id = ?", customers.get(1).publicId());
    db.update("UPDATE cp_tracking_snapshots SET invalidated_at = CURRENT_TIMESTAMP WHERE shipment_id = "
        + "(SELECT id FROM cp_shipments WHERE public_id = ?)",tickets.get(3).id());
    denied(HttpStatus.CONFLICT, () -> assistant.preview(plan(true), operator));
    db.update("UPDATE cp_tracking_snapshots SET invalidated_at = NULL WHERE shipment_id = "
        + "(SELECT id FROM cp_shipments WHERE public_id = ?)",tickets.get(3).id());
    checkNoWrites();
    var beforeConflict = review(plan(true));
    // The manual workflow permits a shipper and a consignee together. ABCD must stay exclusive.
    ((CustomerShipmentBindingService) ReflectionTestUtils.getField(sales, "bindingService")).saveAssistantDraft(new ShipmentAssignmentRequest(List.of(tickets.get(0).id()),
        customers.get(2).publicId(), false), operator, IP);
    denied(HttpStatus.CONFLICT, () -> assistant.preview(plan(true), operator));
    denied(HttpStatus.CONFLICT, () -> assistant.confirm(beforeConflict, operator, IP));
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_customer_shipment_access", Integer.class)).isEqualTo(1);
    matrix(false,false,false,false);
  }

  @Test void assistantRejectsUnauthorizedOperatorWrongSalesOwnerAndCustomer() {
    var draft = plan(true);
    var approved = review(draft);
    var customer = new AuthenticatedUser(1L, "client", "Client", "CUSTOMER", "ACTIVE");
    for (var actor : List.of(employee, customer)) {
      denied(HttpStatus.FORBIDDEN, () -> assistant.preview(draft, actor));
      denied(HttpStatus.FORBIDDEN, () -> assistant.confirm(approved, actor, IP));
    }
    denied(HttpStatus.FORBIDDEN, () -> assistant.preview(draft, null));
    denied(HttpStatus.NOT_FOUND, () -> assistant.preview(draft, otherBusiness));
    denied(HttpStatus.NOT_FOUND, () -> assistant.confirm(approved, otherBusiness, IP));
    // Administrator can review, but cannot submit a proof issued to an employee.
    assertThat(assistant.preview(draft, admin)).containsKey("proof");
    denied(HttpStatus.CONFLICT, () -> assistant.confirm(approved, admin, IP));
    var external = sales.createShipment(new CreateBusinessShipmentRequest(
        "COSCO", "BOOKING", "LPQA26015", "In Transit", null), otherBusiness, IP);
    var outOfScope = new Item((String)external.get("shipmentId"), customers.get(0).publicId());
    denied(HttpStatus.FORBIDDEN, () -> assistant.preview(new Plan(List.of(outOfScope),false,null), operator));
    checkNoWrites();
  }

  @Test void assistantRejectsTamperedOrExpiredPlanAndChangedData() {
    var draft = plan(true);
    var approved = review(draft);
    String proof = approved.proof();
    String expired = (System.currentTimeMillis()-1000L) + proof.substring(13);
    var swapped = List.of(pair(0,1), pair(1,0), pair(2,2), pair(3,3));
    for (var changed : List.of(draft, new Plan(draft.items(),false,proof),
        new Plan(swapped,true,proof), new Plan(List.of(pair(0,0)),true,proof),
        new Plan(draft.items(),true,expired), new Plan(draft.items(),true,"bogus"))) {
      denied(HttpStatus.CONFLICT, () -> assistant.confirm(changed, operator, IP));
    }
    db.update("UPDATE cp_customers SET display_name = 'Revised' WHERE public_id = ?",customers.get(0).publicId());
    denied(HttpStatus.CONFLICT, () -> assistant.confirm(approved, operator, IP));
    var current = review(draft);
    db.update("UPDATE cp_shipments SET updated_at = TIMESTAMP '2020-01-01 00:00:00' WHERE public_id = ?",tickets.get(3).id());
    denied(HttpStatus.CONFLICT, () -> assistant.confirm(current, operator, IP));
    checkNoWrites();
  }

  @Test void assistantRollsBackTheCompleteBatchOnLastWriteFailure() throws Exception {
    var approved = review(plan(true));
    // Service processes customer groups in public-ID order. Reject the final insert in H2.
    var last = customers.stream().map(CustomerPrincipal::publicId).sorted().toList().get(3);
    long blocked = db.queryForObject("SELECT id FROM cp_customers WHERE public_id = ?",Long.class,last);
    db.execute("ALTER TABLE cp_customer_shipment_access ADD CONSTRAINT reject_last_insert CHECK (customer_id <> "+blocked+")");
    assertThatThrownBy(() -> assistant.confirm(approved, operator, IP))
        .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
    checkNoWrites();
    matrix(false,false,false,false);
  }

  @Test void switchingToAnotherShipperNeverExposesTargetedAttachments() throws Exception {
    assign(0, true);
    attach(0);
    var old = tickets.get(0);
    var sender = customers.get(0);
    var replacement = customers.get(1);
    var upload = new MockMultipartFile("file", "private.txt", "text/plain", "private".getBytes(StandardCharsets.UTF_8));
    String customerUpload = files.storeCustomer(upload,old.id(),sender,"RELATED",IP).record().publicId();
    assertThat((List<?>)files.listCustomer(old.id(),sender).get("items")).hasSize(2);
    sales.unbindShipment(sender.publicId(),old.id(),operator,IP);
    sales.assignShipments(new ShipmentAssignmentRequest(List.of(old.id()),replacement.publicId(),true),operator,IP);
    assertThat(tracking.listAssignedSnapshots(replacement).path("total").asInt()).isEqualTo(1);
    assertThat((List<?>)files.listCustomer(old.id(),replacement).get("items")).isEmpty();
    for (String file : List.of(old.file(), customerUpload)) {
      denied(HttpStatus.NOT_FOUND, () -> files.contentCustomer(file,replacement,IP));
      denied(HttpStatus.NOT_FOUND, () -> files.previewCustomer(file,replacement,IP));
      denied(HttpStatus.FORBIDDEN, () -> files.contentCustomer(file,sender,IP));
    }
    // The operator may still intentionally share another document with the new recipient.
    var another = new MockMultipartFile("file", "replacement.txt", "text/plain", "ok".getBytes(StandardCharsets.UTF_8));
    var id = files.store(another,old.id(),operator,"RELATED","PARTIES",replacement.publicId(),IP).record().publicId();
    assertThat((List<?>)files.listCustomer(old.id(),replacement).get("items")).hasSize(1);
    assertThat(Files.readString(files.contentCustomer(id,replacement,IP).path())).isEqualTo("ok");
  }

  @Test void assistantRequiresReviewOfPreviouslyTargetedFilesBeforeReassignment() {
    var replacement = new Plan(List.of(pair(0,1), pair(2,2)),true,null);
    var proof = review(replacement);
    assign(0,true);
    attach(0);
    var old = tickets.get(0);
    sales.unbindShipment(customers.get(0).publicId(),old.id(),operator,IP);
    // No current bindings. A separate historical file is still explicitly for A.
    checkNoWrites();
    assertThatThrownBy(() -> assistant.preview(replacement,operator))
        .isInstanceOfSatisfying(ApiException.class, e -> {
          assertThat(e.status()).isEqualTo(HttpStatus.CONFLICT);
          assertThat(e.code()).isEqualTo("ASSIGNMENT_OTHER_RECIPIENT");
        });
    denied(HttpStatus.CONFLICT, () -> assistant.confirm(proof,operator,IP));
    checkNoWrites();
    // Same recipient is safe. Marking the old attachment internal also permits re-assignment.
    assertThat(assistant.preview(plan(true),operator)).containsKey("proof");
    files.updateVisibility(old.file(),"INTERNAL_ONLY",null,operator,IP);
    var result = assistant.confirm(review(replacement),operator,IP);
    assertThat(result).containsEntry("assigned",2);
    assertThat((List<?>)files.listCustomer(old.id(),customers.get(1)).get("items")).isEmpty();
  }

  @Test void assistantStopsOnRoleSharedFilesEvenWhenRoleDiffersOrChangesAfterPreview() {
    var proposed = plan(true);
    var approved = review(proposed);
    var upload = new MockMultipartFile("file", "shared.txt", "text/plain", "shared".getBytes(StandardCharsets.UTF_8));
    // A will be a shipper. Even a consignee-only document requires a manual check.
    var stored = files.store(upload,tickets.get(0).id(),operator,"RELATED",List.of("CONSIGNEE"),IP);
    assertThat(stored.record().targetCustomerId()).isNull();
    assertSharedFileBlocked(() -> assistant.preview(proposed,operator));
    assertSharedFileBlocked(() -> assistant.preview(plan(false),operator));
    assertSharedFileBlocked(() -> assistant.confirm(approved,operator,IP));
    checkNoWrites();
    files.updateVisibilityRoles(stored.record().publicId(),List.of("SHIPPER","OVERSEA_AGENT"),operator,IP);
    // Explicit roles take precedence even if a legacy visibility column is stale.
    db.update("UPDATE cp_shipment_files SET visibility='INTERNAL' WHERE id=?",stored.record().id());
    assertSharedFileBlocked(() -> assistant.preview(proposed,operator));
    files.updateVisibilityRoles(stored.record().publicId(),List.of("OVERSEA_AGENT"),operator,IP);
    var result = assistant.confirm(review(proposed),operator,IP);
    assertThat(result).containsEntry("visibleCount",4);
    assertThat((List<?>)files.listCustomer(tickets.get(0).id(),customers.get(0)).get("items")).isEmpty();
  }

  @Test void assistantChecksLegacyPartiesDefaultButAllowsPrivateUploadsInternalAndDeletedFiles() {
    var upload = new MockMultipartFile("file", "legacy.txt", "text/plain", "legacy".getBytes(StandardCharsets.UTF_8));
    var ticket = tickets.get(0);
    assign(0,true);
    var privateFile = files.storeCustomer(upload,ticket.id(),customers.get(0),"RELATED",IP);
    sales.unbindShipment(customers.get(0).publicId(),ticket.id(),operator,IP);
    var replacement = new Plan(List.of(pair(0,1)),true,null);
    var internal = files.store(upload,ticket.id(),operator,"RELATED",List.of("OVERSEA_AGENT"),IP);
    db.update("DELETE FROM cp_shipment_file_visibility_roles WHERE shipment_file_id=?",internal.record().id());
    var approved = review(replacement);
    var legacy = files.store(upload,ticket.id(),operator,"RELATED",List.of("SHIPPER"),IP);
    db.update("DELETE FROM cp_shipment_file_visibility_roles WHERE shipment_file_id=?",legacy.record().id());
    assertSharedFileBlocked(() -> assistant.preview(replacement,operator));
    assertSharedFileBlocked(() -> assistant.confirm(approved,operator,IP));
    checkNoWrites();
    db.update("UPDATE cp_shipment_files SET status='DELETED' WHERE id=?",legacy.record().id());
    var result = assistant.confirm(review(replacement),operator,IP);
    assertThat(result).containsEntry("visibleCount",1);
    assertThat((List<?>)files.listCustomer(ticket.id(),customers.get(1)).get("items")).isEmpty();
    denied(HttpStatus.NOT_FOUND, () -> files.contentCustomer(privateFile.record().publicId(),customers.get(1),IP));
  }

  @Test void assistantRejectsPendingCodeMatchDuringReviewAndAgainBeforeWriting() {
    var proposed = plan(true);
    var approved = review(proposed);
    db.update("""
        INSERT INTO cp_shipment_client_match_queue
          (shipment_id,imported_client_code,match_status,match_reason,requested_by,created_at,updated_at)
        SELECT id,'PENDING1','PENDING','NOT_FOUND',?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
        FROM cp_shipments WHERE public_id=?
        """,operator.id(),tickets.get(3).id());
    assertAssignmentConflict("ASSIGNMENT_PENDING_MATCH", () -> assistant.preview(proposed,operator));
    assertAssignmentConflict("ASSIGNMENT_PENDING_MATCH", () -> assistant.preview(plan(false),operator));
    assertAssignmentConflict("ASSIGNMENT_PENDING_MATCH", () -> assistant.confirm(approved,operator,IP));
    checkNoWrites();
    // Customer D's match is now confirmed manually and the corresponding ticket is a draft.
    assign(3,false);
    db.update("""
        UPDATE cp_shipment_client_match_queue SET match_status='RESOLVED', match_reason='MANUAL_BOUND',
          matched_customer_id=?,resolved_at=CURRENT_TIMESTAMP WHERE imported_client_code='PENDING1'
        """,customers.get(3).id());
    var result = assistant.confirm(review(proposed),operator,IP);
    assertThat(result).containsEntry("assigned",3).containsEntry("visibleCount",4);
  }

  @Test void assistantRejectsLegacyOrNonCustomerRoleOnPreviewAndConfirmation() {
    var proposed = plan(true);
    var approved = review(proposed);
    for (var role : List.of("OVERSEA_AGENT","AGENT")) {
      db.update("UPDATE cp_customers SET party_role=? WHERE public_id=?",role,customers.get(2).publicId());
      assertAssignmentConflict("ASSIGNMENT_CUSTOMER_ROLE", () -> assistant.preview(proposed,operator));
      assertAssignmentConflict("ASSIGNMENT_CUSTOMER_ROLE", () -> assistant.confirm(approved,operator,IP));
      checkNoWrites();
    }
  }

  private static void assertSharedFileBlocked(ThrowingCallable action) {
    assertAssignmentConflict("ASSIGNMENT_SHARED_FILE", action);
  }

  private static void assertAssignmentConflict(String code, ThrowingCallable action) {
    assertThatThrownBy(action).isInstanceOfSatisfying(ApiException.class, error -> {
      assertThat(error.status()).isEqualTo(HttpStatus.CONFLICT);
      assertThat(error.code()).isEqualTo(code);
    });
  }

  private void extendSchema() {
    db.execute("""
        CREATE TABLE cp_oversea_agent_shipment_follows (
          oversea_agent_customer_id BIGINT NOT NULL,
          shipment_id BIGINT NOT NULL,
          followed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          last_refreshed_at TIMESTAMP,
          PRIMARY KEY (oversea_agent_customer_id, shipment_id)
        )
        """);
    db.execute("ALTER TABLE cp_shipment_files RENAME TO unused_file_stub");
    db.execute("ALTER TABLE cp_shipment_file_audit RENAME TO unused_audit_stub");
    db.execute("""
        CREATE TABLE cp_shipment_file_storage_lock (
          id TINYINT PRIMARY KEY,
          lock_name VARCHAR(64) NOT NULL UNIQUE
        )
        """);
    db.execute("""
        CREATE TABLE cp_shipment_files (
          id BIGINT AUTO_INCREMENT PRIMARY KEY,
          public_id CHAR(36) NOT NULL UNIQUE,
          shipment_id BIGINT NOT NULL,
          uploader_user_id BIGINT,
          uploader_customer_id BIGINT,
          target_customer_id BIGINT,
          uploader_role_snapshot VARCHAR(24) NOT NULL,
          document_category VARCHAR(32) NOT NULL,
          original_file_name VARCHAR(255) NOT NULL,
          stored_relative_path VARCHAR(512) NOT NULL UNIQUE,
          content_type VARCHAR(160) NOT NULL,
          extension VARCHAR(20) NOT NULL,
          size_bytes BIGINT NOT NULL,
          sha256 CHAR(64) NOT NULL,
          visibility VARCHAR(20) NOT NULL,
          status VARCHAR(20) NOT NULL,
          created_at TIMESTAMP NOT NULL,
          updated_at TIMESTAMP NOT NULL,
          deleted_at TIMESTAMP,
          deleted_by BIGINT,
          deleted_by_customer_id BIGINT
        )
        """);
    db.execute("""
        CREATE TABLE cp_shipment_file_visibility_roles (
          shipment_file_id BIGINT NOT NULL,
          visibility_role VARCHAR(24) NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (shipment_file_id, visibility_role)
        )
        """);
    db.execute("""
        CREATE TABLE cp_shipment_file_audit (
          id BIGINT AUTO_INCREMENT PRIMARY KEY,
          shipment_file_id BIGINT NOT NULL,
          shipment_id BIGINT NOT NULL,
          actor_user_id BIGINT,
          actor_customer_id BIGINT,
          action VARCHAR(32) NOT NULL,
          before_json CLOB,
          after_json CLOB,
          ip_address VARCHAR(64),
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """);
    db.update("INSERT INTO cp_shipment_file_storage_lock (id, lock_name) VALUES (1, 'shipment-file-capacity')");
  }
}

