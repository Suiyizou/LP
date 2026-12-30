package com.cargoplanner.backend.shipment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.customer.CustomerAuditService;
import com.cargoplanner.backend.shipment.CopilotRefreshController.Request;
import com.cargoplanner.backend.shipment.CopilotRefreshController.Result;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.transaction.support.TransactionTemplate;

class CopilotRefreshControllerTest {
  private JdbcTemplate db;
  private TransactionTemplate tx;
  private CopilotRefreshController api;
  private ShipmentAutoRefreshService scheduler;
  private final ShipmentTrackingService tracking = mock(ShipmentTrackingService.class);
  private final AuthenticatedUser actor = new AuthenticatedUser(7, "tester", "Tester", "ADMIN", "ACTIVE");
  private final ObjectMapper mapper = new ObjectMapper();
  private static final String SNAPSHOT = "{\"tracking\":{\"status\":\"In transit\"}}";

  @BeforeEach void setup() {
    var source = new DriverManagerDataSource("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
    db = new JdbcTemplate(source);
    tx = new TransactionTemplate(new DataSourceTransactionManager(source));
    db.execute("CREATE TABLE cp_shipments(id BIGINT PRIMARY KEY, public_id VARCHAR(36), carrier_code VARCHAR(32), current_snapshot_id BIGINT)");
    db.execute("CREATE TABLE cp_shipment_references(id BIGINT PRIMARY KEY, shipment_id BIGINT, reference_type VARCHAR(32), reference_no_normalized VARCHAR(35), carrier_code VARCHAR(32), primary_reference BOOLEAN)");
    db.execute("CREATE TABLE cp_tracking_snapshots(id BIGINT PRIMARY KEY, shipment_id BIGINT, snapshot_json VARCHAR(512), source_channel VARCHAR(32), invalidated_at TIMESTAMP)");
    db.execute("""
        CREATE TABLE cp_tracking_refresh_jobs(shipment_id BIGINT PRIMARY KEY, auto_refresh_enabled BOOLEAN,
          refresh_scope VARCHAR(24) DEFAULT 'FULL', supplemental_sources VARCHAR(128), terminal_status VARCHAR(40),
          next_attempt_at TIMESTAMP, lease_token VARCHAR(36), lease_until TIMESTAMP, failure_count INT, last_error VARCHAR(500),
          last_attempt_at TIMESTAMP, last_success_at TIMESTAMP, created_at TIMESTAMP, updated_at TIMESTAMP)
        """);
    db.execute("CREATE TABLE cp_admin_audit_log(admin_user_id BIGINT, action VARCHAR(64), target_type VARCHAR(32), target_id BIGINT, detail VARCHAR(512), ip_address VARCHAR(64))");
    db.update("INSERT INTO cp_shipments VALUES(1,'a','MSC',11)");
    db.update("INSERT INTO cp_shipment_references VALUES(1,1,'BILLOFLADING','TEST001','MSC',TRUE)");
    db.update("INSERT INTO cp_tracking_snapshots VALUES(11,1,?,'LEGACY',NULL)", SNAPSHOT);
    var config = new ShipmentAutoRefreshProperties();
    config.setDailyTime(LocalTime.of(5, 30));
    scheduler = new ShipmentAutoRefreshService(db, mapper, tracking, config);
    api = new CopilotRefreshController(db, new MenuPermissions(db), scheduler, config, new CustomerAuditService(db), mapper);
  }

  private Request preview(boolean enable) {
    var p = api.preview(new Request("a", enable, null), actor);
    assertThat(p.scheduler()).isFalse();
    assertThat(p.dailyTime()).isEqualTo("05:30");
    assertThat(p.expiresAt()).isBetween(Instant.now().plusSeconds(295), Instant.now().plusSeconds(301));
    return new Request("a", enable, p.token());
  }

  private Result confirm(Request input) {
    return tx.execute(status -> api.confirm(input, actor, new MockHttpServletRequest()));
  }

  @Test void createPauseSnapshotDiscoverySupplementalAndResume() throws Exception {
    var initial = preview(true);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_tracking_refresh_jobs", Integer.class)).isZero();
    var created = confirm(initial);
    assertThat(created.status()).isEqualTo("ACTIVE");
    assertThat(created.next()).isAfter(Instant.now());
    assertThat(created.receipt()).isNotBlank();
    assertThatThrownBy(() -> confirm(initial)).isInstanceOf(ApiException.class);
    assertThat(confirm(preview(false)).status()).isEqualTo("PAUSED");
    assertThat(scheduler.registerMissingJobs(Instant.now())).isZero();
    scheduler.synchronizePersistedSnapshot(new TrackingSnapshotPersistedEvent(1,"a",mapper.readTree(SNAPSHOT),Instant.now()));
    when(tracking.pendingLegacySupplementalSnapshotJson("a")).thenReturn(SNAPSHOT);
    var retry = new SupplementalTrackingRetryRequestedEvent("a",List.of("bookingInfo"),"test","pending",Instant.now());
    scheduler.onSupplementalRetryRequested(retry);
    assertThat(retry.scheduled()).isFalse();
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_tracking_refresh_jobs WHERE auto_refresh_enabled=FALSE AND refresh_scope='PAUSED' AND next_attempt_at IS NULL", Integer.class)).isOne();
    assertThat(confirm(preview(true)).status()).isEqualTo("ACTIVE");
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_admin_audit_log WHERE admin_user_id=7 AND target_id=1 AND detail LIKE '%receipt=%'", Integer.class)).isEqualTo(3);
    verify(tracking, never()).refreshAutomatically(anyString(),anyString(),anyString());
  }

  @Test void canceledChangedOrStaleTokensCannotWrite() {
    var cancel = preview(true);
    api.cancel(new Request(null,null,cancel.token()), actor);
    assertThatThrownBy(() -> confirm(cancel)).isInstanceOf(ApiException.class);
    var changed = preview(true);
    assertThatThrownBy(() -> confirm(new Request("a",false,changed.token()))).isInstanceOf(ApiException.class);
    var stale = preview(true);
    db.update("UPDATE cp_shipment_references SET reference_no_normalized='OTHER999'");
    assertThatThrownBy(() -> confirm(stale)).isInstanceOf(ApiException.class);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_tracking_refresh_jobs", Integer.class)).isZero();
  }

  @Test void onlyAdminCanManageAndProtectedJobsAreRejected() {
    for (var role : List.of("BUSINESS","CUSTOMER","OVERSEA_AGENT")) {
      var other = new AuthenticatedUser(2,"x","X",role,"ACTIVE");
      assertThatThrownBy(() -> api.preview(new Request("a",true,null), other))
          .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status().value()).isEqualTo(403));
    }
    confirm(preview(true));
    for (var column : List.of("lease_token='claimed'", "lease_until=CURRENT_TIMESTAMP", "refresh_scope='SUPPLEMENTAL'",
        "supplemental_sources='bookingInfo'", "terminal_status='HUMAN_REQUIRED'")) {
      db.update("UPDATE cp_tracking_refresh_jobs SET " + column);
      assertThatThrownBy(() -> preview(false)).isInstanceOf(ApiException.class);
      db.update("UPDATE cp_tracking_refresh_jobs SET lease_token=NULL,lease_until=NULL,refresh_scope='FULL',supplemental_sources=NULL,terminal_status=NULL");
    }
  }

  @Test void invalidManualTerminalOrUnsupportedSnapshotCannotStart() {
    for (String body : List.of("{}", "invalid", "{\"tracking\":{\"status\":\"Empty Returned\"}}")) {
      db.update("UPDATE cp_tracking_snapshots SET snapshot_json=?",body);
      assertThatThrownBy(() -> preview(true)).isInstanceOf(ApiException.class);
    }
    db.update("UPDATE cp_tracking_snapshots SET snapshot_json=?, source_channel='IMPORTED_MANUAL'",SNAPSHOT);
    assertThatThrownBy(() -> preview(true)).isInstanceOf(ApiException.class);
    db.update("UPDATE cp_tracking_snapshots SET source_channel='LEGACY',invalidated_at=CURRENT_TIMESTAMP");
    assertThatThrownBy(() -> preview(true)).isInstanceOf(ApiException.class);
    db.update("UPDATE cp_tracking_snapshots SET invalidated_at=NULL");
    db.update("UPDATE cp_shipments SET carrier_code='CMA'");
    db.update("UPDATE cp_shipment_references SET carrier_code='CMA'");
    assertThatThrownBy(() -> preview(true)).isInstanceOf(ApiException.class);
  }

  @Test void auditWriteFailureRollsBackJob() {
    var input = preview(true);
    db.execute("DROP TABLE cp_admin_audit_log");
    assertThatThrownBy(() -> confirm(input)).isInstanceOf(org.springframework.dao.DataAccessException.class);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_tracking_refresh_jobs", Integer.class)).isZero();
  }
}
