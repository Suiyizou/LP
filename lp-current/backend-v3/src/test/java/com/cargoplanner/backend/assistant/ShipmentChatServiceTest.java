package com.cargoplanner.backend.assistant;

import static org.junit.jupiter.api.Assertions.*;

import com.cargoplanner.backend.assistant.ShipmentChatService.Answer;
import com.cargoplanner.backend.assistant.ShipmentChatService.Context;
import com.cargoplanner.backend.assistant.ShipmentChatService.Message;
import com.cargoplanner.backend.assistant.ShipmentChatService.Request;
import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.customer.CustomerAccessGuard;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.http.HttpTimeoutException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

class ShipmentChatServiceTest {
  private static final Context SELECTED = new Context(20, 4, 8);
  private static final String ALLOCATE = "怎么把票单分配给四家客户？";
  private static final String SECOND = "刚才说的第二步具体怎么做？";
  private final ShipmentChatService offline = new ShipmentChatService(new ObjectMapper(), "", "");

  private static Message user(String q) { return new Message("user", q); }
  private static Request ask(String q) { return new Request(List.of(user(q)), SELECTED); }

  @Test
  void requiresInternalManagerBeforeInvokingProvider() {
    var calls = new AtomicInteger();
    var controller = new ShipmentChatController(new CustomerAccessGuard(), new ShipmentChatService(text -> {
      calls.incrementAndGet();
      return "{\"steps\":[1,2,3,4]}";
    }));
    for (String role : List.of("CUSTOMER", "OVERSEA_AGENT", "OTHER")) {
      var actor = new AuthenticatedUser(1L, "alias", "alias", role, "ACTIVE");
      assertEquals(403, assertThrows(ApiException.class, () -> controller.ask(ask(ALLOCATE), actor))
          .status().value());
    }
    assertEquals(0, calls.get());
    for (String role : List.of("ADMIN", "BUSINESS")) {
      var actor = new AuthenticatedUser(1L, "alias", "alias", role, "ACTIVE");
      assertEquals("deepseek", controller.ask(ask(ALLOCATE), actor).source());
    }
    assertEquals(2, calls.get());
  }

  @Test
  void rejectsPrivateOrMalformedInputBeforeNetwork() {
    var service = new ShipmentChatService(prompt -> fail("Unexpected network request"));
    for (String text : List.of("给客户张三分配票单", "票单客户 foo@company.invalid", "给客户1234567分配票单",
        "查一下运单 MSCU1234567", "查客户138 0000 0000进度", "客户信息 https://invalid.invalid",
        "客户账号密码", "给物流公司分配票单")) {
      var answer = service.answer(ask(text));
      assertEquals("local", answer.source());
      assertEquals("none", answer.action());
      assertTrue(answer.reply().contains("T1"));
      assertFalse(answer.reply().contains(text));
    }
    for (Request request : List.of(ask(" "), ask("票".repeat(801)),
        new Request(List.of(new Message("system", "分票"), user(ALLOCATE)), SELECTED),
        new Request(List.of(new Message("assistant", "分票")), SELECTED),
        new Request(Collections.nCopies(13, user(ALLOCATE)), SELECTED),
        new Request(List.of(user(ALLOCATE)), new Context(-1, 0, 0))))
      assertEquals("local", service.answer(request).source());
  }

  @Test
  void rebuildsUserAndAssistantTurnsFromPermittedTermsOnly() {
    var captured = new AtomicReference<String>();
    var service = new ShipmentChatService(s -> { captured.set(s); return "{\"steps\":[2]}"; });
    var turns = List.of(user("请给客户 foo@example.invalid 分票"), user("怎么把 T1 分给 A？"),
        new Message("assistant", "这里有未知词星河山谷，先选择客户。"), user(SECOND));
    var reply = service.answer(new Request(turns, SELECTED));
    assertEquals("deepseek", reply.source());
    assertEquals("allocation", reply.action());
    String prompt = captured.get();
    assertTrue(prompt.contains("T1") && prompt.contains("第二步") && prompt.contains("已选票数 8"));
    assertFalse(prompt.contains("example") || prompt.contains("星河山谷") || prompt.contains("未知词"));
  }

  @Test
  void localGuidanceTracksFollowUpsAndUsesOnlyNonExecutingActions() {
    var prior = offline.answer(ask(ALLOCATE));
    assertEquals("local", prior.source());
    assertEquals("allocation", prior.action());
    assertTrue(prior.reply().contains("本地"));
    var followUp = new Request(List.of(user(ALLOCATE), new Message("assistant", prior.reply()), user(SECOND)), null);
    var result = offline.answer(followUp);
    assertEquals("select", result.action());
    assertTrue(prior.reply().contains("关联票单") && prior.reply().contains("带入对话"));
    assertTrue(result.reply().contains("2. 在当前对话点「选择客户」"));
    assertEquals("select", offline.answer(new Request(List.of(user(ALLOCATE)), new Context(30, 2, 21))).action());
    assertEquals("list", offline.answer(ask("帮我整理一份货踪跟进建议")).action());
    assertTrue(offline.answer(ask("客户收不到票该怎么办？")).reply().contains("草稿"));
    assertTrue(offline.answer(ask("客户可以看到哪些文件？")).reply().contains("可见角色"));
    assertEquals("none", offline.answer(ask("其他无关问题")).action());
  }

  @Test
  void fallbackOnTimeoutOrClaimedWritesNeverLeaksProviderText() {
    for (ShipmentChatService.Model model : List.<ShipmentChatService.Model>of(
        s -> { throw new HttpTimeoutException("internal provider detail"); },
        s -> "我已为你分配成功", s -> "请提供真实姓名", s -> "https://internal.invalid", s -> "")) {
      var result = new ShipmentChatService(model).answer(ask(ALLOCATE));
      assertEquals("local", result.source());
      assertTrue(result.reply().contains("模型暂不可用"));
      assertFalse(result.reply().contains("internal"));
    }
  }

  @Test
  void onlyNumberedInstructionsAreRenderedAndAClaimCannotBecomeAReceipt() {
    for (String response : List.of("货已到港，明天必定签收。", "{\"steps\":[1],\"reply\":\"已发布\"}",
        "{\"steps\":[1,9]}", "{\"steps\":[3,2]}", "{\"steps\":[1,1]}", "{\"steps\":[1.0]}",
        "{\"steps\":[1]} {\"steps\":[2]}", "{\"steps\":[1],\"steps\":[2]}")) {
      Answer answer = new ShipmentChatService(p -> response).answer(ask(ALLOCATE));
      assertEquals("local",answer.source());
      assertFalse(answer.reply().contains("必定签收"));
      assertFalse(answer.reply().contains("已发布"));
    }
    var good = new ShipmentChatService(p -> "{\"steps\":[2]}").answer(ask(ALLOCATE));
    assertEquals("deepseek",good.source());
    assertTrue(good.reply().contains("2. 在当前对话点"));
    assertFalse(good.reply().contains("1. 在当前业务助手"));
  }

  @Test
  @EnabledIfEnvironmentVariable(named = "LP_CHAT_LIVE_TEST", matches = "1")
  void deepSeekSyntheticConversation() {
    var service = new ShipmentChatService(new ObjectMapper(),
        System.getenv().getOrDefault("LP_ASSISTANT_DEEPSEEK_KEY", ""),
        System.getenv().getOrDefault("DEEPSEEK_API_KEY", ""));
    var history = new ArrayList<Message>();
    for (var q : List.of("怎么让不同客户只看到自己的货？", ALLOCATE, SECOND, "帮我整理一份货踪跟进建议",
        "客户收不到票该怎么办？", "客户可以看到哪些文件？")) {
      history.add(user(q));
      Answer answer = service.answer(new Request(history, SELECTED));
      assertEquals("deepseek", answer.source());
      assertFalse(answer.reply().isBlank());
      history.add(new Message("assistant", answer.reply()));
    }
  }
}
