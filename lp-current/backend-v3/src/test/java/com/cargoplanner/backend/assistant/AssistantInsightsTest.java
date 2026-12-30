package com.cargoplanner.backend.assistant;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static com.cargoplanner.backend.assistant.AssistantInsightsController.*;
import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.customer.BusinessCustomerService;
import com.cargoplanner.backend.customer.CustomerAccessGuard;
import com.cargoplanner.backend.customer.CustomerLookupService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;

class AssistantInsightsTest {
  private final AuthenticatedUser actor=new AuthenticatedUser(2,"staff","Demo","BUSINESS","ACTIVE");
  private final MenuPermissions menus=mock(MenuPermissions.class);
  private final BusinessCustomerService service=mock(BusinessCustomerService.class);
  private final AssistantInsightsController controller=new AssistantInsightsController(new CustomerAccessGuard(),menus,
      service,mock(CustomerLookupService.class),null,new ObjectMapper());
  private final LocalDate today=LocalDate.now(ZoneId.of("Asia/Shanghai"));

  @Test void distinguishUnknownFailureExceptionLateAndConfirmedDelay() {
    assertThat(classify(Map.of("trackingStatus","Pending update","snapshotFetchedAt",Instant.now().toString()),today)).isEqualTo("notQueried");
    assertThat(classify(Map.of(),today)).isEqualTo("notQueried");
    assertThat(classify(Map.of("snapshotFetchedAt","2026-01-01"),today)).isEqualTo("noStatus");
    assertThat(classify(Map.of("lastRefreshResult","FAILED"),today)).isEqualTo("error");
    assertThat(classify(Map.of("trackingStatus","Customs hold"),today)).isEqualTo("incident");
    assertThat(classify(Map.of("estimatedArrival","2020-03-01","trackingStatus","In transit"),today)).isEqualTo("late");
    assertThat(classify(Map.of("estimatedArrival","2020-03-01","actualArrival","2020-03-03"),today)).isEqualTo("confirmedLate");
    assertThat(classify(Map.of("estimatedArrival","2020-03-01","replay",true,"trackingStatus","In transit"),today)).isEmpty();
  }
  private void arrange() {
    when(menus.current(actor)).thenReturn(new MenuPermissions.Access("demo",List.of("business"),1));
    var rows=List.of(
        Map.of("shipmentId","1","trackingStatus","运输中","estimatedArrival",today.toString(),"snapshotFetchedAt",Instant.now().minus(Duration.ofDays(5)).toString()),
        Map.of("shipmentId","2","trackingStatus","还空箱","estimatedArrival",today.toString()),
        Map.of("shipmentId","3","boundCustomers",List.of(Map.of("id","x","displayName","Client","publicationStatus","DRAFT"))));
    when(service.listShipmentSnapshots(actor,1,100,null,false,null,null,false,null,null,null,null))
      .thenReturn(Map.of("total",3,"totalPages",1,"items",rows));
  }
  private List<String> matches(List<String> ids,Filter... filters) {
    return controller.inspect(new Query(null,ids,List.of(filters),null,3),actor).getBody().items().stream()
      .map(r->r.get("shipmentId").toString()).toList();
  }
  @Test void followsOriginalScopeAndOrderWhenNarrowing() {
    arrange();
    assertThat(matches(List.of("3","2","1"),Filter.OPEN)).containsExactly("3","1");
    assertThat(matches(null,Filter.WEEK,Filter.TRANSIT,Filter.STALE)).containsExactly("1");
    assertThat(matches(null,Filter.DRAFT)).containsExactly("3");
    assertThat(matches(null,Filter.FOLLOW)).containsExactly("1","3");
    assertThatThrownBy(()->matches(List.of("1","missing"))).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->matches(List.of())).isInstanceOf(ApiException.class);
  }
  @Test void failedRefreshDoesNotHideAnActualDepartureOrProveOne() {
    when(menus.current(actor)).thenReturn(new MenuPermissions.Access("demo",List.of("business"),1));
    var rows=List.of(
        Map.of("shipmentId","departed","actualDeparture",today.minusDays(1).toString(),"lastRefreshResult","FAILED"),
        Map.of("shipmentId","arrived","actualDeparture",today.minusDays(1).toString(),"actualArrival",today.toString(),"lastRefreshResult","FAILED"),
        Map.of("shipmentId","unknown","lastRefreshResult","FAILED"));
    when(service.listShipmentSnapshots(actor,1,100,null,false,null,null,false,null,null,null,null))
      .thenReturn(Map.of("total",3,"totalPages",1,"items",rows));
    assertThat(matches(null,Filter.TRANSIT,Filter.FAILED)).containsExactly("departed");
  }
  @Test void deniesBeforeDataAccess() {
    when(menus.current(actor)).thenReturn(new MenuPermissions.Access("demo",List.of("tracking"),1));
    assertThatThrownBy(()->matches(null,Filter.STALE)).isInstanceOf(ApiException.class);
    verifyNoInteractions(service);
  }

  @Test void negatedOrProvisionalEventsCannotProveAnArrivalOrDelay() {
    for (var status:List.of("未到港","还没到","未还空箱","未签收","没有已到港记录","预计已到港","已签收？",
        "undelivered","not delivered","not discharged","not yet arrived at destination","expected empty returned")) {
      var row=Map.<String,Object>of("trackingStatus",status,"estimatedArrival",today.minusDays(1).toString());
      assertThat(arrived(row,today)).as(status).isFalse();
      assertThat(classify(row,today)).as(status).isEqualTo("late");
    }
    for (var status:List.of("未延误","尚未确认延误","可能已延误","无运输异常","查验已解除",
        "not delayed","not yet delayed","no customs hold","no exception","Delayed?","may be delayed","undamaged")) {
      assertThat(classify(Map.of("trackingStatus",status),today)).as(status).isEmpty();
    }
    for (var status:List.of("未知","未知状态","待确认","N/A","unknown"))
      assertThat(classify(Map.of("trackingStatus",status),today)).as(status).isEqualTo("noStatus");
    assertThat(arrived(Map.of("trackingStatus","已提货，未还空箱"),today)).isTrue();
    assertThat(classify(Map.of("trackingStatus","未到港，已延误"),today)).isEqualTo("confirmedLate");
  }

  @Test void invalidTimesFutureEventsAndContradictoryStatusAreNotFirmEvidence() {
    assertThat(date("2026-01-01T16:05:00Z")).isEqualTo(LocalDate.parse("2026-01-02"));
    assertThat(date("2026-01-01 12:01:02")).isEqualTo(LocalDate.parse("2026-01-01"));
    for (String raw:List.of("2026-02-30","2026-01-01???",today.plusDays(1).toString())) {
      assertThat(arrived(Map.of("actualArrival",raw),today)).isFalse();
      assertThat(classify(Map.of("actualArrival",raw,"estimatedArrival","2020-01-01","trackingStatus","运输中"),today))
          .isEqualTo("late");
    }
    assertThat(classify(Map.of("actualArrival",today.toString(),"trackingStatus","还没到"),today)).isEqualTo("inconsistent");
    assertThat(classify(Map.of("actualArrival",today.toString(),"estimatedArrival",today.minusDays(1).toString(),
        "trackingStatus","Not delayed"),today)).isEqualTo("inconsistent");
  }

  @Test void historicalReplaysAndNegationsStayOutOfCurrentTransitAndDelayFilters() {
    when(menus.current(actor)).thenReturn(new MenuPermissions.Access("demo",List.of("business"),1));
    var rows=List.of(
        Map.of("shipmentId","replay","trackingStatus","Delayed","sourceChannel","HISTORY_REPLAY",
            "actualArrival",today.toString(),"estimatedArrival",today.minusDays(4).toString()),
        Map.of("shipmentId","old","trackingStatus","In transit","snapshot",new ObjectMapper().createObjectNode().put("replay",true)),
        Map.of("shipmentId","negated","trackingStatus","Not yet departed"),
        Map.of("shipmentId","actual","trackingStatus","已到港","estimatedArrival",today.toString()),
        Map.of("shipmentId","open","trackingStatus","在途，未到港"),
        Map.of("shipmentId","missing","trackingStatus","未知"),
        Map.of("shipmentId","future","actualDeparture",today.plusDays(1).toString()));
    when(service.listShipmentSnapshots(actor,1,100,null,false,null,null,false,null,null,null,null))
      .thenReturn(Map.of("total",rows.size(),"totalPages",1,"items",rows));
    assertThat(matches(null,Filter.TRANSIT)).containsExactly("open");
    assertThat(matches(null,Filter.DELAY)).isEmpty();
    assertThat(matches(null,Filter.OPEN)).containsExactly("negated","open","missing","future");
    assertThat(matches(null,Filter.STALE)).isEmpty();
    var all=controller.inspect(new Query(null,null,List.of(),null,3),actor).getBody();
    assertThat(all.items().get(0)).containsEntry("replay",true).containsEntry("arrivalRecorded",true);
    assertThat(all.items().get(2)).containsEntry("arrivalRecorded",false).containsEntry("arrivalUnknown",true);
    assertThat(all.items().get(3)).containsEntry("arrivalRecorded",true);
    assertThat(all.items().get(4)).containsEntry("arrivalUnknown",false);
  }
}
