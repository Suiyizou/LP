package com.cargoplanner.backend.assistant;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.text.Normalizer;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** Read-only interpreter for ordinal aliases. No business IDs, database access or general prompts. */
@Service
public class ShipmentIntentService {
  private static final String NUMBER = "(?:[1-9]|1[0-9]|20|[一二两三四五六七八九]|十[一二三四五六七八九]?|二十)";
  private static final Pattern RELATIVE = Pattern.compile(
      "(前面?|最前|接下来|接着|随后|再|后面?|最后)(" + NUMBER + ")(?:票单?|件|单)");
  private static final String ITEM = "(?:T|第)?(" + NUMBER + ")(?:票单?|件|单)?";
  private static final Pattern RANGE = Pattern.compile(ITEM + "(?:(?:到|至|-|~)" + ITEM + ")?");
  private static final Pattern CLAUSE = Pattern.compile(
      "(?:请)?(?:把|将)?([^C]+?)(?:分配给?|分给|指派给?|授权给?|绑定给?|交给|给|归属给?|归|给到|->|→|:|=)"
          + "(?:客户)?C([1-8])(?:[,;。.]|$)");
  private static final String EXAMPLE = "请明确每票对应的客户，例如 T1、T2 给 C1，T3 给 C2。";
  private static final String PROMPT = """
      你是票单分配意图解析器。T1 起表示按顺序选定的票单，C1 起表示客户。
      只输出 JSON 对象 {"owners":[1,2]}，按 T1 至 Tn 的顺序填入客户编号整数。
      例：T2给C1，T1给C2 返回 {"owners":[2,1]}。
      前两票指第1和第2票，接下来从上一组末尾继续，最后两票指倒数两票。
      若不明确、冲突或有遗漏返回 {"owners":[]}，绝不自行均分。
      """;

  @FunctionalInterface
  interface Interpreter {
    JsonNode read(String text, int count, int customers) throws IOException, InterruptedException;
  }

  private final Interpreter model;

  @Autowired
  public ShipmentIntentService(ObjectMapper json,
      @Value("${LP_ASSISTANT_DEEPSEEK_KEY:}") String scoped,
      @Value("${DEEPSEEK_API_KEY:}") String fallback) {
    this(deepSeek(json, (scoped.isBlank() ? fallback : scoped).trim()));
  }

  ShipmentIntentService(Interpreter model) {
    this.model = model;
  }

  public Map<String, Object> parse(String instruction, int count, int customers) {
    return parse(instruction, count, customers, model);
  }

  /** Business tools always use the complete local grammar, even when a provider is configured. */
  public Map<String, Object> parseRules(String instruction, int count, int customers) {
    return parse(instruction, count, customers, null);
  }

  private Map<String, Object> parse(String instruction, int count, int customers, Interpreter model) {
    if (customers < 1 || customers > 8 || count < customers || count > 20) {
      return invalid("请选择 1 至 20 票和 1 至 8 个客户，每个客户至少分配一票。");
    }
    if (instruction == null || instruction.isBlank() || instruction.length() > 500) {
      return invalid("请输入 500 字以内的分配指令。");
    }
    // Fully parse and validate every token before any provider request.
    String text = Normalizer.normalize(instruction, Normalizer.Form.NFKC).trim();
    if (text.matches("(?s).*\\d\\s+\\d.*")) return invalid(EXAMPLE);
    text = text.replaceAll("\\s*[,;。\\r\\n]+\\s*", ",")
        .replaceAll("(?<=[Cc][1-8])\\s+(?=[Tt第前后最再随接请把将])", ",")
        .replaceAll("\\s+", "").replace('t', 'T').replace('c', 'C');
    int[] owners = new int[count];
    Matcher clauses = CLAUSE.matcher(text);
    int end = 0;
    int previous = 0;
    while (end < text.length()) {
      if (!clauses.region(end, text.length()).lookingAt()) return invalid(EXAMPLE);
      end = clauses.end();
      int customer = Integer.parseInt(clauses.group(2));
      if (customer > customers) return invalid("客户编号超出所选范围。");
      String group = clauses.group(1);
      Matcher relative = RELATIVE.matcher(group);
      if (relative.matches()) {
        int size = number(relative.group(2));
        int start = switch (relative.group(1)) {
          case "前", "前面", "最前" -> 1;
          case "后", "后面", "最后" -> count - size + 1;
          default -> previous == 0 ? 0 : previous + 1;
        };
        if (!put(owners, start, start + size - 1, customer)) return invalid("票号越界或重复分配。");
        previous = start + size - 1;
      } else {
        // A bare quantity such as "两票" does not identify ticket T2.
        if (!group.startsWith("T") && !group.startsWith("第")) return invalid(EXAMPLE);
        for (String part : group.split("[、,和及与]", -1)) {
          Matcher range = RANGE.matcher(part);
          if (!range.matches()) return invalid(EXAMPLE);
          int first = number(range.group(1));
          int last = range.group(2) == null ? first : number(range.group(2));
          if (!put(owners, first, last, customer)) return invalid("票号越界、逆序或重复分配。");
          previous = last;
        }
      }
    }
    List<Map<String, Integer>> assignments = new ArrayList<>();
    boolean[] seen = new boolean[customers + 1];
    for (int i = 0; i < count; i++) {
      if (owners[i] == 0) return invalid("T" + (i + 1) + " 未指定客户，请补全后重试。");
      seen[owners[i]] = true;
      assignments.add(Map.of("ticket", i + 1, "customer", owners[i]));
    }
    for (int i = 1; i <= customers; i++) {
      if (!seen[i]) return invalid("C" + i + " 未分到票单，请确认选择范围。");
    }
    if (model != null) {
      try {
        JsonNode parsed = model.read(text, count, customers);
        if (!matches(parsed, owners)) {
          return Map.of("source", "deepseek", "assignments", List.of(),
              "note", "模型结果与逐票校验不一致，请改用逐票编号明确指令。");
        }
        return Map.of("source", "deepseek", "assignments", assignments,
            "note", "DeepSeek 已解析并通过逐票校验，请核对客户和票单后确认。");
      } catch (InterruptedException interrupted) {
        Thread.currentThread().interrupt();
        return invalid("解析已中止，请重新发起。");
      } catch (IOException | RuntimeException ignored) {
        // Never forward transport details, credentials or external error text.
      }
    }
    return Map.of("source", "rules", "assignments", assignments,
        "note", "已按明确编号用本地规则解析，请核对客户和票单后确认。");
  }

  private static boolean put(int[] owners, int first, int last, int customer) {
    if (first < 1 || last < first || last > owners.length) return false;
    for (int i = first; i <= last; i++) {
      if (owners[i - 1] != 0) return false;
      owners[i - 1] = customer;
    }
    return true;
  }

  private static int number(String string) {
    if (Character.isDigit(string.charAt(0))) return Integer.parseInt(string);
    if ("两".equals(string)) return 2;
    if ("二十".equals(string)) return 20;
    if (string.startsWith("十")) return string.length() == 1 ? 10 : 10 + number(string.substring(1));
    return "零一二三四五六七八九".indexOf(string);
  }

  private static Map<String, Object> invalid(String note) {
    return Map.of("source", "rules", "assignments", List.of(), "note", note);
  }

  private static boolean matches(JsonNode parsed, int[] owners) {
    if (parsed == null || !parsed.isArray() || parsed.size() != owners.length) return false;
    for (int i = 0; i < owners.length; i++) {
      JsonNode n = parsed.get(i);
      if (!n.isInt() || n.intValue() != owners[i]) return false;
    }
    return true;
  }

  // Reuse LP's assistant-only key convention, fixed DeepSeek endpoint and no-redirect policy.
  private static Interpreter deepSeek(ObjectMapper json, String key) {
    if (key.isBlank()) return null;
    HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5))
        .followRedirects(HttpClient.Redirect.NEVER).build();
    return (text, count, customers) -> {
      String input = count + "票，" + customers + "个客户。" + text;
      var payload = Map.of("model", "deepseek-flash", "temperature", 0, "max_tokens", 160,
          "thinking", Map.of("type", "disabled"), "response_format", Map.of("type", "json_object"),
          "messages", List.of(Map.of("role", "system", "content", PROMPT),
              Map.of("role", "user", "content", input)));
      HttpRequest request = HttpRequest.newBuilder(URI.create("https://api.deepseek.com/chat/completions"))
          .timeout(Duration.ofSeconds(18)).header("Content-Type", "application/json")
          .header("Authorization", "Bearer " + key)
          .POST(HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(payload))).build();
      var response = client.send(request, HttpResponse.BodyHandlers.ofByteArray());
      if (response.statusCode() != 200 || response.body().length > 32768) {
        throw new IOException("Model unavailable");
      }
      String content = json.readTree(response.body()).path("choices").path(0)
          .path("message").path("content").asText("");
      return json.readTree(content).path("owners");
    };
  }
}
