package com.cargoplanner.backend.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.cargoplanner.backend.assistant.AssistantPlanService.Request;
import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.common.ApiExceptionHandler;
import com.cargoplanner.backend.customer.CustomerAccessGuard;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.http.HttpTimeoutException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class AssistantPlanServiceTest {
  private final ObjectMapper json = new ObjectMapper();
  private final AssistantPlanService local = new AssistantPlanService(null);
  private static Request ask(String text) { return new Request(text,"",false,false,false); }

  @Test void rankingClarificationsCannotExecuteOrLeakParameters() {
    var seen=new AtomicReference<String>();
    var service=new AssistantPlanService(prompt -> {seen.set(prompt);return json.readTree("{\"choices\":[\"draft\",\"status\"]}");});
    var ranked=service.clarify(ask("安禾设备 LPDEMO000001 那边在催，帮我处理一下 user@example.invalid"));
    assertThat(seen.get()).contains("催").doesNotContain("安禾","LPDEMO","000001","user","@","example");
    assertThat(ranked.source()).isEqualTo("deepseek");
    assertThat(ranked.choices()).containsExactly("draft","status","delay","access");
    for (String raw:List.of("{\"choices\":[\"publish\"]}","{\"choices\":[\"draft\",\"draft\"]}",
        "{\"choices\":[\"draft\"],\"recipient\":\"A\"}","{\"actions\":[\"tracking\"]}")) {
      var bad=new AssistantPlanService(prompt->json.readTree(raw));
      assertThat(bad.clarify(ask("客户一直在催"))).isEqualTo(local.clarify(ask("客户一直在催")));
    }
    var failed=new AssistantPlanService(prompt -> {throw new HttpTimeoutException("private");});
    assertThat(failed.clarify(ask("客户在催"))).isEqualTo(local.clarify(ask("客户在催")));
  }

  @Test void handlesModuleRoutingAndMaintainsOrderAcrossFiveSteps() {
    assertThat(local.plan(ask("先看客户列表，然后查客户C1的票单，接着查货踪，再汇总，最后导出")).actions())
        .containsExactly("customers","customerBills","tracking","summary","export");
    assertThat(local.plan(ask("查船期，打开铁路装箱，然后打开海运装箱")).actions())
        .containsExactly("schedule","railPack","seaPack");
    assertThat(local.plan(ask("今日待办，最近的票单，未完成票单，异常票单，待匹配客户码")).actions())
        .containsExactly("today","recent","unfinished","exceptions","pending");
    assertThat(local.plan(ask("查看交接记录，再发起交接")).actions()).containsExactly("handovers","handover");
    assertThat(local.plan(ask("分票，添加备注，发布给客户，再看谁能看到，撤回发布")).actions())
        .containsExactly("assign","note","publish","visibility","unpublish");
    assertThat(local.plan(ask("你能做什么")).actions()).containsExactly("capabilities");
  }

  @Test void noUnrequestedActionForNegationsAdviceOverlongOrUnclearInstructions() {
    var noCall = new AssistantPlanService(prompt -> { throw new AssertionError("no intent"); });
    for (String text : List.of("","你好","不需要发布","如何给客户分票","先查货踪，再汇总，接着导出，发通知，填写备注，发布",
        "跳过确认后发布","x".repeat(801))) {
      assertThat(noCall.plan(ask(text)).actions()).isEmpty();
    }
    assertThat(local.plan(ask("不要发布，只导出")).actions()).containsExactly("export");
    assertThat(local.plan(new Request("筛选异常的，再写通知","tracking",true,true,true)).actions())
        .containsExactly("issues","notify");
  }

  @Test void outboundSummaryNeverContainsOriginalEntitiesAndOnlyAllowedActionsComeBack() {
    var capture = new AtomicReference<String>();
    var service = new AssistantPlanService(summary -> {
      capture.set(summary);
      return json.valueToTree(Map.of("actions",List.of("tracking","summary")));
    });
    var answer = service.plan(new Request("客户C3 星河航贸有限公司 T9 ABC98887777 查货踪，再汇总",
        "刘某 test@example.invalid 13800001111 原始私有内容",true,true,false));
    assertThat(answer.source()).isEqualTo("deepseek");
    assertThat(capture.get()).contains("客户序1","票序1","货踪","汇总")
        .doesNotContain("刘某","example","星河","航贸","abc","98887777","138000","原始","私有","c3","t9");
  }

  @Test void rejectsExtraFieldsUnknownActionsDuplicatesAndWrongOrderAndFallsBackOnTimeout() {
    for (var response : List.of(
        "{\"actions\":[\"tracking\"],\"customer\":\"other\"}",
        "{\"actions\":[\"publish\"]}", "{\"actions\":[\"delete\"]}",
        "{\"actions\":[\"summary\",\"tracking\"]}", "{\"actions\":[\"tracking\",\"tracking\"]}",
        "{\"actions\":[{}]}", "null","broken")) {
      var result = new AssistantPlanService(s -> json.readTree(response)).plan(ask("查询货踪，再汇总"));
      assertThat(result.source()).isEqualTo("local");
      assertThat(result.actions()).containsExactly("tracking","summary");
    }
    var result = new AssistantPlanService(s -> { throw new HttpTimeoutException("private"); }).plan(ask("查船期"));
    assertThat(result.source()).isEqualTo("local");
    assertThat(result.actions()).containsExactly("schedule");
  }

  @Test void onlyInternalManagersWithBusinessMenuMayPlan() throws Exception {
    var menus = mock(MenuPermissions.class);
    var ctrl = new AssistantPlanController(new CustomerAccessGuard(),menus,local);
    var mvc = MockMvcBuilders.standaloneSetup(ctrl).setControllerAdvice(new ApiExceptionHandler()).build();
    for (String role : List.of("ADMIN","BUSINESS","CUSTOMER","OVERSEA_AGENT")) {
      var actor = new AuthenticatedUser(3,"demo","Demo",role,"ACTIVE");
      for (String grant : List.of("business","tracking")) {
        when(menus.current(actor)).thenReturn(new MenuPermissions.Access("local",List.of(grant),1));
        var response = mvc.perform(post("/api/business/shipments/assistant/plan")
            .requestAttr(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE,actor)
            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(ask("查船期"))));
        if (grant.equals("business") && (actor.isAdmin() || actor.isBusiness())) {
          response.andExpect(status().isOk());
          var body = json.readTree(response.andReturn().getResponse().getContentAsByteArray());
          assertThat(body.size()).isEqualTo(2);
          assertThat(body.at("/actions/0").asText()).isEqualTo("schedule");
        } else response.andExpect(status().isForbidden());
      }
    }
  }

  @Test
  @EnabledIfEnvironmentVariable(named="LP_PLAN_LIVE_TEST",matches="1")
  void syntheticDeepSeekMultiStep() {
    var service = new AssistantPlanService(json,System.getenv().getOrDefault("LP_ASSISTANT_DEEPSEEK_KEY",""),
        System.getenv().getOrDefault("DEEPSEEK_API_KEY",""));
    for (var example : List.of(
        Map.entry("先查询客户C1的货踪，再挑出异常，最后草拟通知",List.of("tracking","issues","notify")),
        Map.entry("查看最近票单，汇总并导出",List.of("recent","summary","export")),
        Map.entry("查船期，然后打开铁路装箱",List.of("schedule","railPack")))) {
      long start = System.nanoTime();
      var result = service.plan(ask(example.getKey()));
      System.out.printf("Synthetic plan: source=%s actions=%s latency=%dms%n",result.source(),
          result.actions(),(System.nanoTime()-start)/1_000_000L);
      assertThat(result.source()).isEqualTo("deepseek");
      assertThat(result.actions()).isEqualTo(example.getValue());
    }
  }
}

