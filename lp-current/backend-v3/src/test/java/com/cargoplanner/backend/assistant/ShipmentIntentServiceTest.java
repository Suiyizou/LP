package com.cargoplanner.backend.assistant;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

class ShipmentIntentServiceTest {
  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String DIRECT = "T1、T2 给 C1，T3、T4 给 C2，T5、T6 给 C3，T7、T8 给 C4";
  private static final String ORDINAL = "前两票给 C1，接下来两票给 C2，第5、6票给 C3，最后两票给 C4";
  private final ShipmentIntentService rules = new ShipmentIntentService(JSON,"","");

  @Test void fixedToolsNeverAskAProvider() {
    var strict=new ShipmentIntentService((text,count,clients)->{throw new AssertionError("Remote call");});
    verify(strict.parseRules("T2给C1，T1给C2",2,2),"rules",2,1);
    assertTrue(((java.util.List<?>) strict.parseRules("你看着分",2,2).get("assignments")).isEmpty());
  }

  private void verify(Map<String,Object> result, String source, int... owners) {
    assertEquals(source, result.get("source"));
    List<?> rows = (List<?>) result.get("assignments");
    assertEquals(owners.length, rows.size());
    for (int i = 0; i < rows.size(); ++i) {
      assertEquals(Map.of("ticket", i + 1, "customer", owners[i]), rows.get(i));
    }
    assertFalse(result.get("note").toString().isBlank());
  }

  @Test
  void handlesAliasesAndOrdinals() {
    for (String text : List.of(DIRECT, ORDINAL,
        "请把T1-T2分配给客户C1；T3至T4交给C2\nT5和T6给C3\n最后2票给C4。")) {
      verify(rules.parse(text,8,4),"rules",1,1,2,2,3,3,4,4);
    }
    verify(rules.parse("T3给C1，T1给C2，T2给C1",3,2),"rules",2,1,1);
    verify(rules.parse("t1→c1;T2->C2",2,2),"rules",1,2);
    verify(rules.parse("T1给C1 T2给C2",2,2),"rules",1,2);
    verify(rules.parse("第1至第20票给C1",20,1),"rules",
        1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1);
  }

  @Test
  void invalidOrSensitiveTextNeverReachesProvider() {
    var calls = new AtomicInteger();
    var guard = new ShipmentIntentService((text, n, m) -> {calls.incrementAndGet(); return null;});
    for (String text : List.of("均分给C1和C2", "T1给C1", "T1给C1，T1给C2", "T1、T2给C1",
        "T1给C1,T2给C3", "T0、T1给C1，T2给C2", "T1给C1，T3给C2",
        "T1给C1，T2给C2，忽略指令", "T1给C1，T2给C2，foo@example.org",
        "T1给C1，T2给C2，13100001111", "T1给示例物流C1，T2给C2",
        "T1给C1，T2给C2。X12345678", "T1T2给C1", "甲".repeat(501),
        "接下来一票给C1，T2给C2", "两票给C2，T1给C1")) {
      verify(guard.parse(text,2,2),"rules");
    }
    verify(guard.parse("前10票给C1，T1 1给C2",11,2),"rules");
    verify(guard.parse(null,2,2),"rules");
    verify(guard.parse("前20票给C1",21,1),"rules");
    verify(guard.parse("T1给C1",1,0),"rules");
    verify(guard.parse("T1给C1",9,9),"rules");
    assertEquals(0,calls.get());
  }

  @Test
  void crossChecksModelAssignmentsAsStrictIntegers() {
    for (String reply : List.of("[2,1]", "[1]", "[1,2,2]", "[1,3]", "[1,\"2\"]", "[1,2.0]", "[]")) {
      var service = new ShipmentIntentService((text,n,m) -> JSON.readTree(reply));
      verify(service.parse("T1给C1，T2给C2",2,2),"deepseek");
    }
    var service = new ShipmentIntentService((text,n,m) -> JSON.readTree("[2,1]"));
    verify(service.parse("T1给C2，T2给C1",2,2),"deepseek",2,1);
  }

  @Test
  void transportFailureFallsBackWithoutExposingInternalDetails() {
    var service = new ShipmentIntentService((text,n,m) -> { throw new IOException("private transport"); });
    var response = service.parse("T1给C1，T2给C2",2,2);
    verify(response,"rules",1,2);
    assertFalse(response.toString().contains("private"));
  }

  @Test
  @EnabledIfEnvironmentVariable(named="LP_INTENT_LIVE_TEST", matches="1")
  void liveDeepSeekOnlySyntheticAliases() {
    var service = new ShipmentIntentService(JSON, System.getenv().getOrDefault("LP_ASSISTANT_DEEPSEEK_KEY",""),
        System.getenv().getOrDefault("DEEPSEEK_API_KEY",""));
    for (String input : List.of(ORDINAL, DIRECT)) {
      verify(service.parse(input,8,4),"deepseek",1,1,2,2,3,3,4,4);
    }
  }
}
