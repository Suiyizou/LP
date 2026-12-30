package com.cargoplanner.backend.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.cargoplanner.backend.assistant.CustomerTrackingController.Request;
import com.cargoplanner.backend.assistant.CustomerTrackingController.Row;
import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.customer.CustomerAccessGuard;
import com.cargoplanner.backend.customer.CustomerLookupService;
import com.cargoplanner.backend.customer.CustomerRecord;
import com.cargoplanner.backend.shipment.ShipmentBatchTaskRequest;
import com.cargoplanner.backend.shipment.ShipmentBatchTrackingService;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/** Local H2 fixtures for the customer-specific chat operation, with no outbound carrier call. */
class CustomerTrackingControllerTest {
  private static final AuthenticatedUser OWNER = actor(1, "BUSINESS");
  private static final AuthenticatedUser ADMIN = actor(2, "ADMIN");
  private static final Row A = new Row("ticket-a","MSC","BOOKING","ABC000111");
  private static final Row B = new Row("ticket-b","MSC","BOOKING","ABC000222");
  private static final Row NEW = new Row(null,"MSC","BOOKING","NEW000333");
  private final MenuPermissions menus = mock(MenuPermissions.class);
  private final CustomerLookupService customers = mock(CustomerLookupService.class);
  private final ShipmentBatchTrackingService batch = mock(ShipmentBatchTrackingService.class);
  private CustomerTrackingController controller;
  private JdbcTemplate db;

  private static AuthenticatedUser actor(long id, String role) {
    return new AuthenticatedUser(id, "local-" + id, "Operator", role, "ACTIVE");
  }

  private static CustomerRecord client(String role, String status) {
    return new CustomerRecord(41L,"client-a","operator-a","A","CODE-A",role,
        null,null,null,status,null,null,1L,"Owner",1L,"Owner",null,null,1L);
  }

  @BeforeEach
  void setUp() {
    db = new JdbcTemplate(new DriverManagerDataSource(
        "jdbc:h2:mem:"+UUID.randomUUID()+";MODE=MySQL;DB_CLOSE_DELAY=-1","sa",""));
    db.execute("CREATE TABLE cp_shipments (id BIGINT PRIMARY KEY, public_id VARCHAR(64) UNIQUE, "
        + "carrier_code VARCHAR(32), responsible_agent_id BIGINT)");
    db.execute("CREATE TABLE cp_shipment_references (id BIGINT PRIMARY KEY, shipment_id BIGINT, "
        + "carrier_code VARCHAR(32), reference_type VARCHAR(24), reference_no_raw VARCHAR(160), "
        + "reference_no_normalized VARCHAR(128), primary_reference BOOLEAN)");
    db.execute("CREATE TABLE cp_customer_shipment_access (customer_id BIGINT, shipment_id BIGINT, "
        + "relationship_role VARCHAR(20), publication_status VARCHAR(20), PRIMARY KEY(customer_id,shipment_id))");
    db.update("INSERT INTO cp_shipments VALUES (11,'ticket-a','MSC',1), (22,'ticket-b','MSC',1)");
    db.update("""
        INSERT INTO cp_shipment_references VALUES
          (1,11,'MSC','BOOKING','ABC000111','ABC000111',TRUE),
          (2,22,'MSC','BOOKING','ABC000222','ABC000222',TRUE)
        """);
    db.update("INSERT INTO cp_customer_shipment_access VALUES (41,11,'SHIPPER','PUBLISHED'), (42,22,'SHIPPER','DRAFT')");
    when(menus.current(any(AuthenticatedUser.class))).thenReturn(
        new MenuPermissions.Access("local",List.of("business","tracking"),0));
    when(customers.requireAccessibleCustomer(eq("client-a"),any())).thenReturn(client("SHIPPER","ACTIVE"));
    when(batch.start(any(),any())).thenReturn(Map.of("taskId","batch_local","mode","QUERY_ONLY"));
    controller = new CustomerTrackingController(new CustomerAccessGuard(),menus,customers,
        new NamedParameterJdbcTemplate(db),batch);
  }

  private static Request request(boolean allowUnbound, Row... rows) {
    return new Request("client-a",List.of(rows),allowUnbound);
  }

  private ShipmentBatchTaskRequest captured(AuthenticatedUser actor) {
    var request = ArgumentCaptor.forClass(ShipmentBatchTaskRequest.class);
    verify(batch).start(request.capture(),eq(actor));
    var sent = request.getValue();
    assertThat(sent.mode()).isEqualTo("QUERY_ONLY");
    assertThat(sent.customerId()).isNull();
    assertThat(sent.publishToCustomer()).isFalse();
    assertThat(sent.items()).allSatisfy(row -> assertThat(row.importedDetails()).isNull());
    return sent;
  }

  private void rejected(Request input, AuthenticatedUser actor, HttpStatus expected) {
    assertThatThrownBy(() -> controller.start(input,actor)).isInstanceOfSatisfying(ApiException.class, error -> {
      assertThat(error.status()).isEqualTo(expected);
      assertThat(error.getMessage()).doesNotContain("client-a","ticket-b","ABC000222");
    });
    verifyNoInteractions(batch);
  }

  @Test void fullBatchPreservesAllSixtyRowsInOrder() {
    List<Row> rows = java.util.stream.IntStream.range(0, 60)
        .mapToObj(i -> new Row(null, "MSC", "BILLOFLADING", "NEWREF" + i))
        .toList();
    controller.start(new Request("client-a", rows, true), OWNER);
    var sent = captured(OWNER);
    assertThat(sent.items()).hasSize(60);
    assertThat(sent.items().get(59).number()).isEqualTo("NEWREF59");
  }

  @Test void assignedReferenceIsVerifiedAndOnlyTrackingFieldsAreForwarded() {
    var normalized = new Row("ticket-a","msc","booking"," abc 000111 ");
    var result = controller.start(request(false,normalized),OWNER);
    assertThat(result.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
    assertThat(result.getBody()).containsEntry("taskId","batch_local");
    verify(customers).requireAccessibleCustomer("client-a",OWNER);
    var sent = captured(OWNER);
    assertThat(sent.channel()).isEqualTo("AUTO");
    assertThat(sent.items()).hasSize(1);
    assertThat(sent.items().get(0).carrier()).isEqualTo("MSC");
    assertThat(sent.items().get(0).type()).isEqualTo("BOOKING");
    assertThat(sent.items().get(0).number()).isEqualTo(A.number());
    assertThat(sent.toString()).doesNotContain("client-a","ticket-a","CODE-A");
  }

  @Test void legacyBookingAndBillAliasesResolveOnlyWithinTheSelectedAccount() {
    db.update("UPDATE cp_shipment_references SET reference_type='BOOKING_NUMBER' WHERE id=1");
    db.update("INSERT INTO cp_shipment_references VALUES (3,11,'MSC','BILL_OF_LADING','BL000111','BL000111',FALSE)");
    var bill = new Row("ticket-a","MSC","BILLOFLADING","BL000111");
    rejected(request(true,new Row("ticket-b","MSC","BILLOFLADING","BL000111")),OWNER,HttpStatus.CONFLICT);
    var result = controller.start(request(false,A,bill),OWNER);
    assertThat(result.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
    assertThat(captured(OWNER).items()).extracting("type").containsExactly("BOOKING","BILLOFLADING");
  }

  @Test void aSingleOutOfScopeRowStopsTheWholeBatchEvenWithUnboundOptIn() {
    for (var actor : List.of(OWNER,ADMIN)) {
      rejected(request(false,A,B),actor,HttpStatus.CONFLICT);
      rejected(request(true,A,B),actor,HttpStatus.CONFLICT);
      rejected(request(true,new Row(A.shipmentId(),B.carrier(),B.type(),B.number())),actor,HttpStatus.CONFLICT);
      rejected(request(true,new Row(B.shipmentId(),A.carrier(),A.type(),A.number())),actor,HttpStatus.CONFLICT);
      rejected(request(true,new Row(A.shipmentId(),"ONE",A.type(),A.number())),actor,HttpStatus.CONFLICT);
      rejected(request(true,new Row(A.shipmentId(),A.carrier(),"BILLOFLADING",A.number())),actor,HttpStatus.CONFLICT);
    }
    db.update("DELETE FROM cp_customer_shipment_access WHERE shipment_id=11");
    rejected(request(true,A),OWNER,HttpStatus.CONFLICT);
  }

  @Test void explicitConfirmationPermitsOnlyNewReferencesAndNeverCreatesBindings() {
    rejected(request(false,A,NEW),ADMIN,HttpStatus.CONFLICT);
    var result = controller.start(request(true,A,NEW),ADMIN);
    assertThat(result.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
    var sent = captured(ADMIN);
    assertThat(sent.items()).extracting("number").containsExactly(A.number(),NEW.number());
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_shipments",Integer.class)).isEqualTo(2);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_customer_shipment_access",Integer.class)).isEqualTo(2);
    assertThat(db.queryForObject("SELECT publication_status FROM cp_customer_shipment_access WHERE shipment_id=22",
        String.class)).isEqualTo("DRAFT");
  }

  @Test void omittingIdOrChangingCarrierOrTypeCannotMakeExistingReferenceNew() {
    for (var existing : List.of(A,B)) {
      rejected(request(true,new Row(null,"MSC","BOOKING",existing.number())),OWNER,HttpStatus.CONFLICT);
      rejected(request(true,new Row(null,"ONE","BILLOFLADING",existing.number())),OWNER,HttpStatus.CONFLICT);
    }
    db.update("INSERT INTO cp_shipment_references VALUES (3,22,'COSCO','BOOKING','COSU123456789','COSU123456789',FALSE)");
    rejected(request(true,new Row(null,"COSCO","BOOKING","123456789")),OWNER,HttpStatus.CONFLICT);
    db.update("UPDATE cp_shipment_references SET reference_no_normalized='123456789' WHERE id=3");
    rejected(request(true,new Row(null,"COSCO","BILLOFLADING","COSU123456789")),OWNER,HttpStatus.CONFLICT);
  }

  @Test void rejectsRepeatedOrInvalidRowsAndWrongBatchSize() {
    rejected(request(true,A,new Row("ticket-a","msc","booking","abc 000111")),OWNER,HttpStatus.BAD_REQUEST);
    rejected(request(true,new Row(null,"COSCO","BOOKING","123456789"),
        new Row(null,"COSCO","BILLOFLADING","COSU123456789")),OWNER,HttpStatus.BAD_REQUEST);
    rejected(request(true,new Row(null,"UNKNOWN","BOOKING","ABC000333")),OWNER,HttpStatus.BAD_REQUEST);
    rejected(request(true,new Row(null,"MSC","BOOKING","?")),OWNER,HttpStatus.BAD_REQUEST);
    rejected(request(false),OWNER,HttpStatus.BAD_REQUEST);
    rejected(new Request("",List.of(A),false),OWNER,HttpStatus.BAD_REQUEST);
    rejected(new Request("client-a",Collections.nCopies(61,A),false),OWNER,HttpStatus.BAD_REQUEST);
  }

  @Test void requiresBusinessAndTrackingAndDisallowsCustomerAndOverseasRoles() {
    rejected(request(false,A),actor(3,"CUSTOMER"),HttpStatus.FORBIDDEN);
    rejected(request(false,A),actor(4,"OVERSEA_AGENT"),HttpStatus.FORBIDDEN);
    for (String permission : List.of("business","tracking")) {
      when(menus.current(OWNER)).thenReturn(new MenuPermissions.Access("local",List.of(permission),0));
      rejected(request(false,A),OWNER,HttpStatus.FORBIDDEN);
    }
    verifyNoInteractions(customers);
  }

  @Test void inactiveNonCustomerAndInaccessibleAccountsCannotSubmit() {
    when(customers.requireAccessibleCustomer("client-a",OWNER))
        .thenReturn(client("SHIPPER","DISABLED"),client("OVERSEA_AGENT","ACTIVE"))
        .thenThrow(new ApiException(HttpStatus.NOT_FOUND,"Customer not found"));
    rejected(request(false,A),OWNER,HttpStatus.CONFLICT);
    rejected(request(false,A),OWNER,HttpStatus.CONFLICT);
    rejected(request(false,A),OWNER,HttpStatus.NOT_FOUND);
  }
}

