package com.cargoplanner.backend.assistant;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.customer.*;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class CustomerVisibilityControllerTest {
  final CustomerLookupService lookup = mock(CustomerLookupService.class);
  final MenuPermissions menus = mock(MenuPermissions.class);
  final CustomerShipmentBindingService bindings = mock(CustomerShipmentBindingService.class);
  final AuthenticatedUser actor = new AuthenticatedUser(1L,"operator","Op","BUSINESS","ACTIVE");
  final CustomerVisibilityController controller =
      new CustomerVisibilityController(new CustomerAccessGuard(),lookup,bindings,menus);

  void status(String status) {
    when(lookup.requireAccessibleCustomer("abc",actor)).thenReturn(new CustomerRecord(
        1L,"abc","a","A","code","SHIPPER",null,null,null,status,null,null,1L,"Op",1L,"Op",null,null,2L));
  }
  @BeforeEach void setup(){
    status("ACTIVE");
    when(menus.current(actor)).thenReturn(new MenuPermissions.Access("op",List.of("business"),1));
    when(bindings.listShipments("abc",actor)).thenReturn(Map.of("items",List.of(
        Map.of("shipmentId","a","publicationStatus","PUBLISHED","note","private"),
        Map.of("shipmentId","b","publicationStatus","DRAFT"))));
  }
  @Test void onlyPublishedWithMenu(){
    when(menus.current(any(CustomerPrincipal.class))).thenReturn(new MenuPermissions.Access("abc",List.of("business"),1));
    var response=controller.check("abc",actor);
    assertThat(response.getHeaders().getCacheControl()).contains("no-store");
    assertThat(response.getBody().items()).extracting("visible").containsExactly(true,false);
    assertThat(response.getBody().toString()).doesNotContain("private");
  }
  @Test void publishedWithoutMenu(){
    when(menus.current(any(CustomerPrincipal.class))).thenReturn(new MenuPermissions.Access("abc", List.of("booking"),1));
    assertThat(controller.check("abc",actor).getBody().items()).extracting("visible").containsOnly(false);
  }
  @Test void disabled(){
    status("DISABLED");
    assertThat(controller.check("abc",actor).getBody().items()).extracting("visible").containsOnly(false);
    verify(menus,never()).current(any(CustomerPrincipal.class));
  }
  @Test void outsideScope(){
    when(lookup.requireAccessibleCustomer("other",actor)).thenThrow(MenuPermissions.denied());
    assertThatThrownBy(()->controller.check("other",actor)).isInstanceOf(RuntimeException.class);
    verifyNoInteractions(bindings);
  }
}
