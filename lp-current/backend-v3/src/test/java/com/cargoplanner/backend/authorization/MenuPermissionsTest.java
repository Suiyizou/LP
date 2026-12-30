package com.cargoplanner.backend.authorization;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.common.ApiExceptionHandler;
import com.cargoplanner.backend.customer.CustomerPrincipal;
import java.util.List;
import com.cargoplanner.backend.auth.AuthService;
import com.cargoplanner.backend.shipment.ShipmentBatchTaskRequest;
import com.cargoplanner.backend.shipment.ShipmentBatchTrackingController;
import com.cargoplanner.backend.shipment.ShipmentBatchTrackingService;
import com.cargoplanner.backend.shipment.ShipmentImportDetails;
import com.cargoplanner.backend.shipment.ShipmentTrackRequest;
import com.cargoplanner.backend.shipment.ShipmentTrackingController;
import com.cargoplanner.backend.shipment.ShipmentTrackingService;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.servlet.HandlerMapping;

class MenuPermissionsTest {
  final AuthenticatedUser admin = new AuthenticatedUser(1,"admin","Admin","ADMIN","ACTIVE");
  final AuthenticatedUser sales = new AuthenticatedUser(2,"sales","Sales","BUSINESS","ACTIVE");
  final CustomerPrincipal client = new CustomerPrincipal(2,"client-2","client","C","SHIPPER","ACTIVE");
  JdbcTemplate db;
  MenuPermissions menus;
  MenuPermissionInterceptor guard;
  MockMvc mvc;

  @BeforeEach void setup() {
    db = new JdbcTemplate(new DriverManagerDataSource("jdbc:h2:mem:" + UUID.randomUUID()
        + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", ""));
    db.execute("CREATE TABLE cp_users(id BIGINT PRIMARY KEY, username VARCHAR, display_name VARCHAR, role VARCHAR, status VARCHAR)");
    db.execute("INSERT INTO cp_users VALUES (1,'admin','A','ADMIN','ACTIVE'), (2,'sales','Sales','BUSINESS','ACTIVE'),"
        + "(3,'disabled','D','BUSINESS','DISABLED'),(4,'legacy','L','OVERSEA_AGENT','ACTIVE'),(5,'old','V','BUSINESS','DELETED')");
    db.execute("CREATE TABLE cp_customers(id BIGINT PRIMARY KEY, public_id VARCHAR, username VARCHAR, display_name VARCHAR, party_role VARCHAR, status VARCHAR, responsible_agent_id BIGINT)");
    db.execute("INSERT INTO cp_customers VALUES (2,'client-2','client','C','SHIPPER','ACTIVE',2),(6,'gone','z','Gone','CONSIGNEE','DELETED',2),(7,'old','L','Old','OVERSEA_AGENT','ACTIVE',2)");
    db.execute("CREATE TABLE cp_user_menu_permissions(subject VARCHAR PRIMARY KEY, permissions VARCHAR NOT NULL, revision BIGINT NOT NULL, updated_by BIGINT NOT NULL, updated_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6))");
    db.execute("CREATE TABLE cp_admin_audit_log(admin_user_id BIGINT,action VARCHAR,target_type VARCHAR,target_id BIGINT,detail VARCHAR,ip_address VARCHAR)");
    menus = new MenuPermissions(db);
    guard = new MenuPermissionInterceptor(menus);
    mvc = MockMvcBuilders.standaloneSetup(new MenuPermissionController(menus)).addInterceptors(guard)
        .setControllerAdvice(new ApiExceptionHandler()).build();
  }

  @Test void defaultsAndScopesExcludeDeletedAndArchivedAccounts() throws Exception {
    var users = menus.list(admin);
    assertThat(users).extracting(MenuPermissions.UserView::subject)
        .containsExactly("internal:1","internal:2","internal:3","customer:client-2");
    assertThat(users.get(1).assignedCustomers()).containsExactly("C");
    assertThat(users.get(2).status()).isEqualTo("DISABLED");
    assertThat(menus.current(admin).permissions()).contains("booking");
    assertThat(menus.current(sales).permissions()).containsExactly("schedules","forecast","tracking","packing","rail","business","booking");
    assertThat(menus.current(client).permissions()).containsExactly("business","booking");
    assertThat(users.get(0).permissions()).isEqualTo(menus.current(admin).permissions());
    assertThat(users.get(1).permissions()).isEqualTo(menus.current(sales).permissions());
    assertThat(users.get(3).permissions()).isEqualTo(menus.current(client).permissions());
    assertThat(menus.current(sales).revision()).isZero();
    assertThat(menus.current(client).revision()).isZero();
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_user_menu_permissions",Integer.class)).isZero();
    mvc.perform(get("/api/auth/menu-permissions").requestAttr("currentUser",sales))
        .andExpect(status().isOk()).andExpect(jsonPath("$.subject").value("internal:2"));
    mvc.perform(get("/api/customer/menu-permissions").requestAttr("currentCustomer",client))
        .andExpect(status().isOk()).andExpect(jsonPath("$.permissions.length()").value(2));
    mvc.perform(get("/api/admin/menu-permissions").requestAttr("currentUser",sales))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/admin/menu-permissions").requestAttr("currentUser",admin))
        .andExpect(status().isOk()).andExpect(jsonPath("$.users.length()").value(4));
  }

  @Test void updatesAreVersionedAuditedAndImmediatelyEnforced() throws Exception {
    String body = """
        {"subject":"internal:2","permissions":["rail"],"revision":0}
        """;
    mvc.perform(get("/api/auth/forecast-access").requestAttr("currentUser",sales)).andExpect(status().isOk());
    mvc.perform(put("/api/admin/menu-permissions").requestAttr("currentUser",sales).contentType(MediaType.APPLICATION_JSON).content(body))
        .andExpect(status().isForbidden());
    mvc.perform(put("/api/admin/menu-permissions").requestAttr("currentUser",admin).contentType(MediaType.APPLICATION_JSON).content(body))
        .andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(1)).andExpect(jsonPath("$.assignedCustomers[0]").value("C"));
    mvc.perform(put("/api/admin/menu-permissions").requestAttr("currentUser",admin).contentType(MediaType.APPLICATION_JSON).content(body))
        .andExpect(status().isConflict()).andExpect(jsonPath("$.message").exists());
    mvc.perform(get("/api/auth/forecast-access").requestAttr("currentUser",sales)).andExpect(status().isForbidden());
    assertThat(menus.current(sales).permissions()).containsExactly("rail");
    assertThat(menus.current(client).permissions()).containsExactly("business","booking");
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_admin_audit_log WHERE admin_user_id=1 AND target_id=2",Integer.class)).isOne();
    for (String path : List.of("cargo-imports","excel-cleaning","text-recognition","workspace-files"))
      assertThat(check("/api/" + path + "/test",sales)).isTrue();
    for (String path : List.of("business/customers","business/dashboard","business/shipments","shipment-files","tracking","business/shipment-batch-tasks"))
      assertThatThrownBy(() -> check("/api/" + path + "/test",sales)).isInstanceOf(ApiException.class);
    assertThat(check("/api/auth/profile",sales)).isTrue();
    assertThat(check("/api/auth/logout",sales)).isTrue();
    assertThat(check("/api/announcements",sales)).isTrue();
    assertThat(check("/api/public/sailing-schedules",null)).isTrue();
    assertThat(check("/api/business/customers",admin)).isTrue();
    menus.update(admin,new MenuPermissions.Update("internal:2",List.of(),1L),"local");
    assertThat(menus.current(sales).permissions()).isEmpty();
    assertThatThrownBy(() -> check("/api/cargo-imports/test",sales)).isInstanceOf(ApiException.class);
  }

  @Test void disallowsCrossRolePrivilegesAndUnrecognizedSubjects() {
    for (var item : List.of(
        new MenuPermissions.Update("internal:1",List.of(),0L),
        new MenuPermissions.Update("internal:4",List.of("booking"),0L),
        new MenuPermissions.Update("internal:5",List.of("booking"),0L),
        new MenuPermissions.Update("internal:02",List.of(),0L),
        new MenuPermissions.Update("customer:client-2",List.of("rail"),0L),
        new MenuPermissions.Update("customer:client-2",List.of("booking","booking"),0L),
        new MenuPermissions.Update("customer:old",List.of("business"),0L),
        new MenuPermissions.Update("internal:2",List.of("admin"),0L))) {
      assertThatThrownBy(() -> menus.update(admin,item,"local")).isInstanceOf(ApiException.class);
    }
    assertThatThrownBy(() -> check("/api/business/customers/oversea-agents",admin)).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> check("/api/business/customers/transfer",sales)).isInstanceOf(ApiException.class);
    assertThat(menus.current(new AuthenticatedUser(4,"legacy","L","OVERSEA_AGENT","ACTIVE")).permissions())
        .containsExactly("tracking", "business");
    assertThatThrownBy(() -> menus.current(new CustomerPrincipal(2,"client-2","client","C","SHIPPER","ACTIVE",
        3L,"another","Another","SHIPPER"))).isInstanceOf(ApiException.class);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_admin_audit_log",Integer.class)).isZero();
  }

  @Test void onlyActiveAdministratorsCanManageEmployeeAgents() {
    String root = "/api/business/customers/oversea-agents";
    for (String rule : List.of("POST " + root, "POST " + root + "/batch", "PATCH " + root + "/{userId}",
        "POST " + root + "/{userId}/reset-password", "DELETE " + root + "/{userId}")) {
      String[] a = rule.split(" ");
      assertThat(check(a[1],admin,a[0])).isTrue();
      for (Object actor : List.of(sales, client, new AuthenticatedUser(4,"agent","A","OVERSEA_AGENT","ACTIVE"),
          new AuthenticatedUser(1,"disabled","D","ADMIN","DISABLED"))) {
        assertThatThrownBy(() -> check(a[1],actor,a[0])).isInstanceOf(ApiException.class);
      }
    }
    assertThatThrownBy(() -> check(root+"/other",admin,"POST")).isInstanceOf(ApiException.class);
  }

  @Test void bookingDefaultsOnAndBusinessIsIndependent() {
    assertThat(check("/api/customer/booking/quotes",client)).isTrue();
    assertThat(check("/api/customer/shipments",client)).isTrue();
    menus.update(admin,new MenuPermissions.Update("customer:client-2",List.of("booking"),0L),"local");
    assertThat(check("/api/customer/booking/quotes",client)).isTrue();
    assertThatThrownBy(() -> check("/api/customer/shipments",client)).isInstanceOf(ApiException.class);
    assertThat(check("/api/customer/logout",client)).isTrue();
    assertThat(check("/api/customer/announcements",client)).isTrue();
    menus.update(admin,new MenuPermissions.Update("internal:2",List.of("business"),0L),"local");
    assertThat(check("/api/business/shipments",sales)).isTrue();
    assertThat(check("/api/shipments/files",sales)).isTrue();
    assertThatThrownBy(() -> check("/api/business/shipment-batch-tasks",sales)).isInstanceOf(ApiException.class);
    menus.update(admin,new MenuPermissions.Update("internal:2",List.of("tracking"),1L),"local");
    assertThat(check("/api/business/shipments",sales)).isTrue();
    assertThat(check("/api/shipments/files",sales)).isTrue();
    assertThat(check("/api/business/shipment-batch-tasks",sales)).isTrue();
    assertThatThrownBy(() -> check("/api/business/customers",sales)).isInstanceOf(ApiException.class);
  }

  @Test void savedPermissionsAlwaysWinEvenWhenEmptyOrSetBeforeThisUpgrade() {
    db.update("INSERT INTO cp_user_menu_permissions(subject,permissions,revision,updated_by) VALUES ('internal:2','tracking,rail',5,1), ('customer:client-2','',8,1)");
    assertThat(menus.current(sales).permissions()).containsExactly("tracking","rail");
    assertThat(menus.current(client).permissions()).isEmpty();
    assertThat(menus.current(sales).revision()).isEqualTo(5);
    assertThat(menus.current(client).revision()).isEqualTo(8);
    assertThat(menus.list(admin).get(1).permissions()).isEqualTo(menus.current(sales).permissions());
    assertThat(menus.list(admin).get(3).permissions()).isEmpty();
    assertThatThrownBy(() -> check("/api/customer/booking/quotes",client)).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> check("/api/booking/test",sales)).isInstanceOf(ApiException.class);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_admin_audit_log",Integer.class)).isZero();
  }

  @Test void restoringEmployeeModulesPreservesCustomerAndAdminBoundaries() throws Exception {
    db.update("INSERT INTO cp_user_menu_permissions(subject,permissions,revision,updated_by) VALUES "
        + "('internal:2','packing,rail,business,booking',2,1)");
    var before = menus.list(admin).stream().filter(u -> u.subject().equals("internal:2")).findFirst().orElseThrow();
    assertThat(before.permissions()).containsExactly("packing","rail","business","booking");
    String internalTracking = "/api/business/shipment-batch-tasks";
    assertThatThrownBy(() -> check(internalTracking,sales)).isInstanceOf(ApiException.class);
    var restored = menus.update(admin,
        new MenuPermissions.Update(before.subject(),before.allowed(),before.revision()),"local");
    assertThat(restored.revision()).isEqualTo(3);
    assertThat(restored.permissions()).containsExactly("schedules","forecast","tracking","packing","rail","business","booking");
    assertThat(restored.assignedCustomers()).isEqualTo(before.assignedCustomers());
    assertThat(check(internalTracking,sales)).isTrue();
    mvc.perform(get("/api/admin/menu-permissions").requestAttr("currentUser",sales))
        .andExpect(status().isForbidden());
    assertThat(menus.current(client).permissions()).containsExactly("business","booking");
    assertThat(check("/api/customer/shipments",client)).isTrue();
    assertThatThrownBy(() -> check(internalTracking,client)).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> menus.update(admin,
        new MenuPermissions.Update("customer:client-2",List.of("business","tracking"),0L),"local"))
        .isInstanceOf(ApiException.class);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_admin_audit_log WHERE target_id=2",Integer.class)).isOne();
  }

  @Test void adminCanWithdrawAndRestoreBookingWithoutChangingOtherPermissions() {
    assertThat(check("/api/customer/booking/ui-session",client)).isTrue();
    assertThat(check("/api/booking/test",sales)).isTrue();
    menus.update(admin,new MenuPermissions.Update("customer:client-2",List.of("business"),0L),"local");
    assertThatThrownBy(() -> check("/api/customer/booking/ui-session",client)).isInstanceOf(ApiException.class);
    assertThat(check("/api/customer/shipments",client)).isTrue();
    assertThat(check("/api/booking/test",sales)).isTrue();
    menus.update(admin,new MenuPermissions.Update("internal:2",List.of("rail","business"),0L),"local");
    assertThatThrownBy(() -> check("/api/booking/test",sales)).isInstanceOf(ApiException.class);
    assertThat(check("/api/cargo-imports/test",sales)).isTrue();
    assertThat(check("/api/booking/test",admin)).isTrue();
    assertThat(menus.list(admin).get(1).permissions()).isEqualTo(menus.current(sales).permissions());
    assertThat(menus.list(admin).get(3).permissions()).isEqualTo(menus.current(client).permissions());
    menus.update(admin,new MenuPermissions.Update("customer:client-2",List.of("business","booking"),1L),"local");
    menus.update(admin,new MenuPermissions.Update("internal:2",List.of("rail","business","booking"),1L),"local");
    assertThat(check("/api/customer/booking/ui-session",client)).isTrue();
    assertThat(check("/api/booking/test",sales)).isTrue();
    assertThat(menus.current(sales).permissions()).containsExactly("rail","business","booking");
    assertThat(menus.current(client).permissions()).containsExactly("business","booking");
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_admin_audit_log",Integer.class)).isEqualTo(4);
  }

  @Test void trackingOnlyCannotBindClientsUsingLegacyImports() {
    menus.update(admin,new MenuPermissions.Update("internal:2",List.of("tracking"),0L),"local");
    var batch = org.mockito.Mockito.mock(ShipmentBatchTrackingService.class);
    var controller = new ShipmentBatchTrackingController(batch,null,menus);
    var bind = new ShipmentBatchTaskRequest("test","AUTO",List.of(),"client-2",true,"IMPORT");
    assertThatThrownBy(() -> controller.start(bind,sales))
        .isInstanceOfSatisfying(ApiException.class,e -> assertThat(e.code()).isEqualTo("MENU_ACCESS_DENIED"));
    var tracking = org.mockito.Mockito.mock(ShipmentTrackingService.class);
    var auth = org.mockito.Mockito.mock(AuthService.class);
    var req = new MockHttpServletRequest();
    org.mockito.Mockito.when(auth.authenticate("session",req)).thenReturn(sales);
    var single = new ShipmentTrackingController(tracking,auth,null,menus);
    var details = new ShipmentImportDetails(null,null,null,null,null,null,null,null,null,null,"client-2");
    var upload = new ShipmentTrackRequest("COSCO","AUTO","BOOKING","TEST",false,details);
    assertThatThrownBy(() -> single.track(upload,"session",null,req))
        .isInstanceOfSatisfying(ApiException.class,e -> assertThat(e.code()).isEqualTo("MENU_ACCESS_DENIED"));
    org.mockito.Mockito.verifyNoInteractions(batch,tracking);
  }

  @Test void trackingWithoutBusinessDoesNotAllowShipmentMutation() {
    menus.update(admin,new MenuPermissions.Update("internal:2",List.of("tracking"),0L),"local");
    for (String path : List.of("/api/business/shipments/assign","/api/business/shipments/batch-delete",
        "/api/shipments/{shipmentId}/files","/api/shipments/{shipmentId}/file-comments")) {
      assertThatThrownBy(() -> check(path,sales,"POST")).isInstanceOf(ApiException.class);
      assertThat(check(path,admin,"POST")).isTrue();
    }
    assertThatThrownBy(() -> check("/api/shipment-files/{fileId}/visibility",sales,"PATCH")).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> check("/api/shipment-files/{fileId}",sales,"DELETE")).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> check("/api/tracking/cma-session",sales,"PATCH")).isInstanceOf(ApiException.class);
    assertThat(check("/api/business/shipments/batch-refresh",sales,"POST")).isTrue();
    assertThat(check("/api/business/shipments/refresh-all",sales,"POST")).isTrue();
  }

  boolean check(String path, Object actor) { return check(path,actor,"GET"); }

  boolean check(String path, Object actor, String method) {
    var req = new MockHttpServletRequest(method,path);
    req.setAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE,path);
    req.setAttribute(actor instanceof CustomerPrincipal ? "currentCustomer" : "currentUser",actor);
    return guard.preHandle(req,new MockHttpServletResponse(),new Object());
  }
}
