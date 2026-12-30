package com.cargoplanner.backend.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

import com.cargoplanner.backend.assistant.CustomerTrackingController.Row;
import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.shipment.ShipmentBatchTaskRequest;
import com.cargoplanner.backend.shipment.ShipmentBatchTrackingService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

class TrackingReceiptsTest {
  private final AuthenticatedUser staff = new AuthenticatedUser(7, "staff", "Staff", "BUSINESS", "ACTIVE");
  private final ShipmentBatchTrackingService api = mock(ShipmentBatchTrackingService.class);
  private final ShipmentBatchTaskRequest task = new ShipmentBatchTaskRequest("test", "AUTO", List.of(), null, false, "QUERY_ONLY");
  private final Row first = new Row("ticket-a","MSC","BILLOFLADING","LPDEMO000001");
  private final Row other = new Row("ticket-b","MSC","BILLOFLADING","LPDEMO000002");
  private final Row fresh = new Row(null,"MSC","BILLOFLADING","LPDEMO000004");
  private final LocalDate today = LocalDate.of(2026, 12, 21);
  private TrackingReceipts receipts;
  private JdbcTemplate db;

  @BeforeEach void setUp() {
    var source = new DriverManagerDataSource("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
    new ResourceDatabasePopulator(new ClassPathResource("db/migration/V11__copilot_tracking_history.sql")).execute(source);
    db = new JdbcTemplate(source);
    db.execute("CREATE TABLE cp_shipments (id BIGINT PRIMARY KEY, public_id VARCHAR(64) UNIQUE)");
    db.execute("CREATE TABLE cp_shipment_references (shipment_id BIGINT, carrier_code VARCHAR(32), reference_type VARCHAR(24), reference_no_normalized VARCHAR(128))");
    db.execute("CREATE TABLE cp_customer_shipment_access (customer_id BIGINT, shipment_id BIGINT)");
    db.update("INSERT INTO cp_shipments VALUES (11,'ticket-a'), (22,'ticket-b')");
    db.update("INSERT INTO cp_shipment_references VALUES (11,'MSC','BILL_OF_LADING','LPDEMO000001'),(22,'MSC','BILLOFLADING','LPDEMO000002')");
    db.update("INSERT INTO cp_customer_shipment_access VALUES (41,11), (42,22)");
    receipts = new TrackingReceipts(new NamedParameterJdbcTemplate(db), api);
    when(api.start(task, staff)).thenReturn(Map.of("taskId", "batch-1"));
  }

  private Map<String,Object> item(Row row, int index, String at, String event) {
    var mapper = new ObjectMapper();
    var payload = mapper.createObjectNode().put("replay", true);
    payload.putObject("snapshot").putObject("summary").put("status", event).put("estimatedArrival", "2026-12-28");
    return Map.of("status", event.isBlank() ? "FAILED" : "SUCCEEDED", "finishedAt", at,
        "id", "row-" + index, "carrier", row.carrier(), "type", row.type(), "displayNumber", row.number(), "payload", payload);
  }

  private void capture(String when, String event) {
    receipts.start(task, staff, 41, List.of(first, fresh), null);
    when(api.status("batch-1", staff)).thenReturn(Map.of(
        "taskId", "batch-1", "mode", "QUERY_ONLY", "status", "COMPLETED",
        "items", List.of(item(first, 1, when, event), item(fresh, 2, when, "new"))));
    receipts.collect();
    receipts.collect();
  }

  @Test void deduplicatesSubmissionsAndRejectsKeyReuse() {
    when(api.status("batch-1", staff)).thenReturn(Map.of("taskId", "batch-1", "status", "RUNNING"));
    receipts.start(task, staff, 41, List.of(first), "request");
    assertThat(receipts.start(task, staff, 41, List.of(first), "request")).containsEntry("status", "RUNNING");
    assertThatThrownBy(() -> receipts.start(task, staff, 41, List.of(other), "request")).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> receipts.start(task, staff, 42, List.of(first), "request")).isInstanceOf(ApiException.class);
    verify(api, times(1)).start(task, staff);
  }

  @Test void latestQueryWithinShanghaiDayMustMatchActorCustomerBindingAndOriginalIdentity() {
    capture("2026-12-19T15:59:59Z", "older");
    capture("2026-12-19T16:00:00Z", "early");
    capture("2026-12-20T15:59:59Z", "last");
    capture("2026-12-20T15:59:59Z", "duplicate");
    capture("2026-12-20T16:00:00Z", "current");
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_copilot_tracking_receipts", Integer.class)).isEqualTo(4);
    assertThat(receipts.yesterday(7, 41, today)).singleElement().satisfies(r -> {
      assertThat(r.event()).isEqualTo("last");
      assertThat(r.replay()).isTrue();
      assertThat(r.eta()).isEqualTo("2026-12-28");
      assertThat(r.shipmentId()).isEqualTo("ticket-a");
    });
    assertThat(receipts.yesterday(8, 41, today)).isEmpty();
    assertThat(receipts.yesterday(7, 42, today)).isEmpty();
    db.update("UPDATE cp_shipment_references SET reference_no_normalized='REPLACED' WHERE shipment_id=11");
    assertThat(receipts.yesterday(7, 41, today)).isEmpty();
    db.update("UPDATE cp_shipment_references SET reference_no_normalized='LPDEMO000001' WHERE shipment_id=11");
    db.update("DELETE FROM cp_customer_shipment_access WHERE shipment_id=11");
    assertThat(receipts.yesterday(7, 41, today)).isEmpty();
  }

  @Test void failuresNeverBecomeTransportEventsAndForeignRowsAreIgnored() {
    capture("2026-12-20T10:00:00Z", "");
    assertThat(receipts.yesterday(7, 41, today)).singleElement().satisfies(r -> {
      assertThat(r.status()).isEqualTo("FAILED");
      assertThat(r.event()).isEmpty();
    });
    receipts.start(task, staff, 41, List.of(first), null);
    when(api.status("batch-1", staff)).thenReturn(Map.of("taskId", "batch-1", "mode", "QUERY_ONLY",
        "status", "COMPLETED", "items", List.of(item(other, 1, "2026-12-20T14:00:00Z", "not this ticket"))));
    receipts.collect();
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_copilot_tracking_receipts", Integer.class)).isEqualTo(1);
  }
}
