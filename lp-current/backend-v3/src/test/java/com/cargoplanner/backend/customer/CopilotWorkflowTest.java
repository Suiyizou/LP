package com.cargoplanner.backend.customer;

import static com.cargoplanner.backend.assistant.CopilotWorkflowService.*;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.util.ReflectionTestUtils.getField;

import com.cargoplanner.backend.assistant.ClientAllocation;
import com.cargoplanner.backend.assistant.ClientAllocation.Recipient;
import com.cargoplanner.backend.assistant.CopilotWorkflowService;
import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.shipment.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

class CopilotWorkflowTest {
  private JdbcTemplate db;
  private CopilotWorkflowService service;
  private CustomerAuthService auth;
  private ShipmentTrackingService tracking;
  private AuthenticatedUser actor,other;
  private static final String IP="127.0.0.1";
  private final List<String> passes=IntStream.range(0,4).mapToObj(i->"Q3!"+UUID.randomUUID()).toList();

  @BeforeEach void init() throws Exception {
    var f=new CustomerAccessFlowTest();
    f.setUp();
    db=(JdbcTemplate)getField(f,"jdbcTemplate");
    try(var conn=db.getDataSource().getConnection()) {
      assertThat(conn.getMetaData().getURL()).startsWith("jdbc:h2:mem:");
    }
    db.execute("CREATE TABLE cp_user_menu_permissions(subject VARCHAR(128), permissions VARCHAR(256), revision BIGINT)");
    db.execute("ALTER TABLE cp_shipment_files ADD uploader_customer_id BIGINT");
    db.execute("ALTER TABLE cp_shipment_files ADD target_customer_id BIGINT");
    db.execute("ALTER TABLE cp_shipment_files ADD visibility VARCHAR(30)");
    db.execute("CREATE TABLE cp_shipment_file_visibility_roles(shipment_file_id BIGINT, visibility_role VARCHAR(30))");
    db.execute("CREATE TABLE cp_oversea_agent_shipment_follows(oversea_agent_customer_id BIGINT, shipment_id BIGINT, followed_at TIMESTAMP, last_refreshed_at TIMESTAMP)");
    var sales=(BusinessCustomerService)getField(f,"customerService");
    auth=(CustomerAuthService)getField(f,"authService");
    actor=(AuthenticatedUser)getField(f,"business");
    other=(AuthenticatedUser)getField(f,"otherBusiness");
    var manager=new DataSourceTransactionManager(db.getDataSource());
    var json=new ObjectMapper();
    var customers=(CustomerLookupService)getField(sales,"lookupService");
    var shipments=(ShipmentLookupService)getField(sales,"shipmentLookupService");
    var menus=new MenuPermissions(db);
    var assignment=new AssignmentAssistantService(new CustomerAccessGuard(),customers,shipments,
        (CustomerShipmentBindingService)getField(sales,"bindingService"),db,json);
    tracking=new ShipmentTrackingService(db,json,null,null,new ShipmentAccessService(db),new ShipmentTrackingProperties(),manager,e->{});
    var allocation=new ClientAllocation(sales,customers,new CustomerInputRules(),menus,assignment,tracking,db);
    var proxy=new ProxyFactory(new CopilotWorkflowService(sales,customers,shipments,menus,
        new CustomerAuditService(db),db,json,allocation));
    var tx=new TransactionInterceptor();
    tx.setTransactionManager(manager);
    tx.setTransactionAttributeSource(new AnnotationTransactionAttributeSource());
    proxy.addAdvice(tx);
    service=(CopilotWorkflowService)proxy.getProxy();
  }

  private Request shipments() {
    var rows=IntStream.range(1,9).mapToObj(i->new Ticket("MSC","BILLOFLADING","SYNTHLP0000"+i,"Shanghai","Hamburg")).toList();
    return new Request("createShipment",null,null,rows,null,null,null);
  }
  private Request allocation(List<String> ids,boolean publish) {
    var recipients=IntStream.range(0,4).mapToObj(i->new Recipient(null,"演示企业"+i,
        "lab.demo."+i,"CONSIGNEE","LAB000"+i,ids.subList(i*2,i*2+2))).toList();
    return new Request("allocateClients",recipients,publish,null,null,null,null);
  }
  private Confirmation approved(Request request,List<String> secrets) {
    return new Confirmation(service.preview(request,actor).token(),true,request,secrets);
  }
  private Receipt run(Request request) { return service.confirm(approved(request,List.of()),actor,IP); }
  private int count(String table) { return db.queryForObject("SELECT COUNT(*) FROM "+table,Integer.class); }

  @Test void fourNewCustomersEightTicketsRealLoginAndReadback() throws Exception {
    var ids=run(shipments()).shipmentIds();
    assertThat(service.resolve(shipments().tickets(),actor)).extracting(Match::shipmentId).containsExactlyElementsOf(ids);
    assertThatThrownBy(()->service.resolve(shipments().tickets(),other)).isInstanceOf(ApiException.class);
    var plan=allocation(ids,true);
    var confirmation=approved(plan,passes);
    assertThat(count("cp_customers")).isZero();
    assertThat(count("cp_customer_shipment_access")).isZero();
    var result=service.confirm(confirmation,actor,IP);
    assertThat(result.scopes()).hasSize(4).allMatch(s->s.created() && s.batchVisible()==2 && s.totalVisible()==2);
    assertThat(count("cp_customer_shipment_access")).isEqualTo(8);
    assertThat(count("cp_customers")).isEqualTo(4);
    assertThatThrownBy(()->service.confirm(confirmation,actor,IP)).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->service.preview(plan,actor)).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->service.preview(shipments(),actor)).isInstanceOf(ApiException.class);
    var request=new MockHttpServletRequest();
    request.setRemoteAddr(IP);
    for (int i=0;i<4;i++) {
      String username = "lab.demo." + i;
      String password = passes.get(i);
      String businessCode = "LAB000" + i;
      // A CRM routing code is never a login credential. Old clients cannot supply it as one.
      assertThatThrownBy(() -> auth.login(new CustomerLoginRequest(username, password, businessCode), request))
          .isInstanceOf(ApiException.class);
      var login=auth.login(new CustomerLoginRequest(username,password,null),request);
      var client=auth.authenticate(login.token(),request);
      var list=tracking.listAssignedSnapshots(client);
      assertThat(list.path("total").asInt()).isEqualTo(2);
      assertThat(list.path("items").findValuesAsText("shipmentId")).containsExactlyInAnyOrderElementsOf(ids.subList(2*i,2*i+2));
      for (int k=0;k<8;k++) {
        String id=ids.get(k);
        if (k/2!=i) assertThatThrownBy(()->tracking.readAssignedSnapshotByShipmentId(id,client)).isInstanceOf(ApiException.class);
        else assertThat(tracking.readAssignedSnapshotByShipmentId(id,client).path("customerReadOnly").asBoolean()).isTrue();
      }
      assertThat(result.toString()).doesNotContain(passes.get(i),"LAB000"+i);
    }
    assertThat(db.queryForObject("SELECT COUNT(*) FROM cp_admin_audit_log WHERE action='COPILOT_CONFIRMED' AND detail LIKE ?",
        Integer.class,"%"+result.receiptId())).isEqualTo(1);
    var targets=db.queryForList("SELECT detail FROM cp_admin_audit_log WHERE action='COPILOT_TARGET' AND detail LIKE ?",
        String.class,"%"+result.receiptId()+"%");
    assertThat(targets).hasSize(12);
    assertThat(targets.toString()).doesNotContain("LAB000","SYNTHLP",passes.get(0));
  }

  @Test void draftThenPublishExistingAndEditWhitelistedFields() {
    var ids=run(shipments()).shipmentIds();
    var draft=service.confirm(approved(allocation(ids,false),passes),actor,IP);
    assertThat(draft.scopes()).allMatch(s->s.totalVisible()==0 && s.batchVisible()==0);
    var recipients=IntStream.range(0,4).mapToObj(i->new Recipient(draft.scopes().get(i).customerId(),null,null,null,null,
        ids.subList(2*i,2*i+2))).toList();
    var publish=new Request("allocateClients",recipients,true,null,null,null,null);
    assertThat(run(publish).scopes()).allMatch(s->!s.created() && s.totalVisible()==2);
    assertThat(count("cp_customers")).isEqualTo(4);
    var id=recipients.get(0).id();
    run(new Request("editClient",null,null,null,id,"contactEmail","example@example.invalid"));
    assertThat(db.queryForObject("SELECT contact_email FROM cp_customers WHERE public_id=?",String.class,id))
        .isEqualTo("example@example.invalid");
    run(new Request("editShipment",null,null,null,ids.get(0),"job","JOB99"));
    run(new Request("editShipment",null,null,null,ids.get(0),"po","PO77"));
    assertThat(db.queryForObject("SELECT CONCAT(job_number,client_po_number) FROM cp_shipments WHERE public_id=?",String.class,ids.get(0)))
        .isEqualTo("JOB99PO77");
    assertThatThrownBy(()->run(new Request("editClient",null,null,null,id,"partyRole","SHIPPER"))).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->run(new Request("editShipment",null,null,null,ids.get(0),"clientNameCode","LAB0001"))).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->run(new Request("editShipment",null,null,null,ids.get(0),"job ","JOB101"))).isInstanceOf(ApiException.class);
  }

  @Test void rollbackAfterPartialCreationAndBlockUnauthorizedWrite() {
    var ids=run(shipments()).shipmentIds();
    var request=allocation(ids,true);
    assertThatThrownBy(()->service.preview(request,other)).isInstanceOf(ApiException.class);
    var invalid=approved(request,List.of(passes.get(0),passes.get(1),"x",passes.get(3)));
    var audits=count("cp_admin_audit_log");
    assertThatThrownBy(()->service.confirm(invalid,actor,IP)).isInstanceOf(ApiException.class);
    assertThat(count("cp_customers")).isZero();
    assertThat(count("cp_customer_shipment_access")).isZero();
    assertThat(count("cp_admin_audit_log")).isEqualTo(audits);
    var stale=approved(request,passes);
    db.update("UPDATE cp_shipments SET updated_at=DATEADD('MINUTE',-2,updated_at) WHERE public_id=?",ids.get(2));
    assertThatThrownBy(()->service.confirm(stale,actor,IP)).isInstanceOf(ApiException.class);
    assertThat(count("cp_customers")).isZero();
    var modified=approved(request,passes);
    assertThatThrownBy(()->service.confirm(new Confirmation(modified.token(),true,allocation(ids,false),passes),actor,IP))
        .isInstanceOf(ApiException.class);
    assertThat(count("cp_customers")).isZero();
  }

  @Test void cancelAndRevokePermissionBetweenPreviewAndConfirmation() {
    var count=count("cp_shipments");
    var c=approved(shipments(),List.of());
    assertThatThrownBy(()->service.confirm(c,other,IP)).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->service.confirm(new Confirmation(c.token(),false,c.request(),List.of()),actor,IP))
        .isInstanceOf(ApiException.class);
    service.cancel(c.token(),actor);
    assertThatThrownBy(()->service.confirm(c,actor,IP)).isInstanceOf(ApiException.class);
    var next=approved(shipments(),List.of());
    db.update("INSERT INTO cp_user_menu_permissions VALUES ('internal:1','tracking',1)");
    assertThatThrownBy(()->service.confirm(next,actor,IP)).isInstanceOf(ApiException.class);
    assertThat(count("cp_shipments")).isEqualTo(count);
  }

  @Test void optionalPortsRemainBlankAndEmptySnapshotsCannotPublish() {
    var ticket=new Ticket("MSC","BILLOFLADING","SYNTHLPEMPTY",null,null);
    var result=run(new Request("createShipment",null,null,List.of(ticket),null,null,null));
    assertThat(result.shipmentIds()).hasSize(1);
    var client=new Recipient(null,"空票演示","lab.demo.empty","SHIPPER","LAB0077",result.shipmentIds());
    var publish=new Request("allocateClients",List.of(client),true,null,null,null,null);
    assertThatThrownBy(()->service.preview(publish,actor)).isInstanceOfSatisfying(ApiException.class,
        e->assertThat(e.code()).isEqualTo("SNAPSHOT_NOT_PUBLISHABLE"));
    assertThat(count("cp_customers")).isZero();
  }
}
