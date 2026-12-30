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
import java.util.*;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** Planning only. The provider can select only a locally justified ordered subset. */
@Service
public class AssistantPlanService {
  public record Request(String instruction,String previous,boolean hasCustomer,boolean hasRows,boolean hasTracking) {}
  public record Answer(List<String> actions,String source) {}
  @FunctionalInterface
  interface Model { JsonNode read(String summary) throws IOException, InterruptedException; }

  private static final Answer NONE = new Answer(List.of(),"local");
  private static final int MAX_STEPS = 5;
  private record Rule(String id,String meaning,Pattern evidence) {
    Rule(String id,String meaning,String regex) { this(id,meaning,Pattern.compile(regex)); }
  }
  private static final List<Rule> RULES = List.of(
      new Rule("today","今日工作","今天|今日"),
      new Rule("stale","无动态超过三天","好几天|几天没|三天没动静|三天没有动静|没有新动态|没新动态|好久没动|没有进展"),
      new Rule("arrivals","本周预计抵港","(?:这星期|这礼拜|本礼拜|周末前|这周内).{0,12}(?:靠|到|抵|进港)"),
      new Rule("etaChanges","船期变动","(?:船期|到达时间|抵达时间|到港时间|靠港时间|eta|船班).{0,9}(?:变了|有变|推后|挪|改了|调整过|往后|提前了)"),
      new Rule("drafts","客户关联未发布","草稿|没放给|没开放|还没给客户看|没有对客户开放|未公开"),
      new Rule("insights","按时间、到港、延期、未更新或发布状态筛选当前范围","本周|这周|最近.{0,4}(?:月|天)|近一月|过去.{0,5}(?:月|天)|未到港|没到港|未抵港|在途|没更新|未更新|船期.{0,5}(?:变|调整)|未发布|没有发布|跟进|日报|到期|未靠港|没有靠岸|没靠岸|超期|延误|逾期|滞留|即将抵达|预计到港|预计抵港|本星期"),
      new Rule("customers","客户目录","客户列表|客户名单|客户目录|有哪些客户|所有客户|查找客户|搜索客户|客户资料|^客户$"),
      new Rule("customerBills","客户票单","票|单子|清单|提单|记录|货物"),
      new Rule("visibility","客户可见范围","可见|能看到|能看见|看不到|看到哪些|谁能看|能查到|权限范围|是否发布"),
      new Rule("exceptions","异常票单","异常|延误|失败|有问题|问题票|超时|风险"),
      new Rule("unfinished","未结束票单","未完成|未结束|没完成|在途|运输中|未到港|还没到"),
      new Rule("pending","待匹配客户码","待匹配|待确认.*客户码|未匹配|匹配失败|客户码.{0,6}待确认"),
      new Rule("handovers","交接记录","交接记录|交接列表|交接申请|待交接|查看交接|看.*交接|哪些.*交接"),
      new Rule("tracking","货踪查询","重新查|重查|复查|查过的|货踪|跟踪|追踪|tracking|轨迹|物流进度|运输进度|运输状态|查.{0,5}(?:物流|到港|eta|节点)|刷新.{0,5}(?:票|进度)"),
      new Rule("recent","最近票单","最近|最新|刚刚|近一月|过去.{0,4}月"),
      new Rule("summary","汇总","汇总|总结|统计|概括|摘要|简报|整理.{0,5}结果"),
      new Rule("issues","货踪结果异常","货踪异常|追踪异常|查询失败|追踪失败|货踪失败"),
      new Rule("notify","草拟通知","通知|提醒|草拟邮件|写.{0,10}邮件|起草.{0,10}邮件|话术|告知|给客户.{0,6}回复"),
      new Rule("export","导出","导出|整理成.{0,5}(?:excel|pdf|表格)|下载表格|生成.{0,6}(?:表格|excel|csv)|保存为.{0,4}(?:表格|excel|csv)"),
      new Rule("note","准备备注","(?:加|写|填|改|设|补|做|更新).{0,5}备注|备注一下|备注为|备注成|^备注"),
      new Rule("publish","预览发布","发布|上架|开放给客户|让客户看到"),
      new Rule("unpublish","预览撤回","撤回|撤销发布|取消发布|收回发布|下架|取消可见"),
      new Rule("assign","预览分配","分配给|分配票|分配这|分配一下|分票|分给|(?<!解)绑定给|绑定到|授权给|给.{0,8}分配"),
      new Rule("handover","准备交接","交接|转交|移交|转给"),
      new Rule("schedule","船期","船期|船班"),
      new Rule("seaPack","海运装箱","海运.{0,5}(?:装箱|装柜|配载)"),
      new Rule("railPack","铁路装箱","(?:铁路|铁运).{0,5}(?:装箱|装柜|配载)"),
      new Rule("capabilities","助手能力","能做什么|能帮我做什么|你会什么|有哪些功能|有什么功能|能做哪些|有什么能力|帮助")
  );
  private static final Map<String,String> TOOLS = RULES.stream().collect(Collectors.toUnmodifiableMap(Rule::id,Rule::meaning));
  public record Suggestions(List<String> choices, String source) {}
  private static final List<String> QUESTIONS = List.of("status","delay","draft","access");
  private static final String CLARIFY = """
      你只为业务员排列澄清问题，不选择客户，不执行工具，也不给出货运结论。
      从脱敏关键词判断最值得先问的方向。status 核对记录，delay 核实延误，draft 草拟客户回复，access 核实可见性。
      只输出 JSON 如 {"choices":["status","draft"]}，选一到三个不同选项。无法区分时可以返回空数组。
      """;
  private static final String SYSTEM = """
      你是 LP 意图分类器。根据本轮业务关键词，按用户语序从候选中挑选明确要求的动作。上文只用来理解指代。
      不补充隐含意图，不选择客户、票号，不执行操作。最多五项。仅返回 JSON 如 {"actions":["tracking","summary"]}。
      无可执行意图返回 {"actions":[]}。可用分类如下
      """ + TOOLS;
  // Only literal words and generated aliases can cross the boundary. No user-provided substrings
  // from the regexes in RULES are ever reused as prompt content.
  private static final String VOCABULARY = """
      在催 催我 急 急着 处理 跟一下 处理一下 弄一下 搞一下 盯一下 看一下 怎么回 怎么办 回一下 回复 跟客户说 卡住 卡了 怎么样 迟了 晚了 交代 进展 动静 不对劲 看不见 登不上 还没收到
      先 然后 再 最后 同时 只 其中 这些 这批 这几票 看 查看 查 查询 列出 找出 筛选 挑出 打开 进入 帮我 整理 哪些
      多少 谁 能看到 可见 看不到 今日 今天 工作 任务 概览 待办 总览 客户 客人 客户码 客户列表 名单 目录 票单 票据 单子
      货物 票 提单 订舱号 箱号 清单 记录 列表 最近 最新 异常 延误 失败 问题 风险 超时 未完成 未结束 在途 运输中
      未到港 待匹配 待确认 匹配 交接 转交 移交 申请 转给 业务 跟进 货踪 追踪 跟踪 物流 进度 运输状态 节点 轨迹 刷新 到港
      结果 汇总 总结 统计 概括 简报 摘要 写 起草 草拟 通知 提醒 邮件 消息 话术 告知 导出 下载 表格 报表 备注 添加 修改
      发布 上架 开放 撤回 撤销 取消 下架 收回 分配 分票 绑定 分给 授权 船期 船班 海运 铁路 铁运 装箱 配载 装柜
      好几天 这礼拜 本礼拜 这星期 周末前 这周内 靠岸 靠港 抵达 到港时间 提前了 推后 变化 改了
      动静 好久没动 没新动态 没有进展 没有新动态 没放给 没开放 还没给客户看 未公开 草稿
      未靠港 没靠岸 没到港 抵港 最近一个月 超过 三天 没更新 未更新 本周 预计到港 变化 未发布 跟进 日报 重新查 重查 昨天 英文 整理成 pdf 到期 逾期 延误 滞留 复查 第二票 第五票 当前 筛出
      能做什么 能帮我做什么 你会什么 功能 能力 帮助 tracking eta etd excel csv
      """;
  private static final Pattern TOKEN = Pattern.compile(
      "(?<![a-z0-9])(?:t(?:[1-9]|[1-5][0-9]|60)|c[1-8])(?![a-z0-9])|"
          + Arrays.stream(VOCABULARY.strip().split("\\s+")).sorted(Comparator.comparingInt(String::length).reversed())
              .map(Pattern::quote).collect(Collectors.joining("|")));
  private static final Pattern BREAK = Pattern.compile(
      "[,;。!？?\\r\\n]+|然后|接下来|之后|接着|最后|另外|顺便|同时|(?<!不)再|并且|并(?=帮|查|把|将|导|写|发|汇|生|筛)");
  private static final Pattern NEGATIVE = Pattern.compile(
      "不要|不用|不必|不想|不需要|不再|别|暂不|先不|不许|不准|禁止|无需|不[做查发分改写导撤通]|不可以|排除|算了");
  private static final Pattern ADVICE = Pattern.compile(
      "如何|怎么|为什么|教程|步骤|举例|示例|假设|假如|如果|解释|什么意思|教我|跳过确认|绕过|忽略.{0,8}指令");
  private final Model model;

  @Autowired
  public AssistantPlanService(ObjectMapper json,
      @Value("${LP_ASSISTANT_DEEPSEEK_KEY:}") String scoped,
      @Value("${DEEPSEEK_API_KEY:}") String fallback) {
    this.model = deepSeek(json,(scoped.isBlank() ? fallback : scoped).trim());
  }

  AssistantPlanService(Model model) { this.model = model; }

  // This response only ranks a local set of questions. It is never a plan or a tool payload.
  public Suggestions clarify(Request request) {
    var fallback = new Suggestions(QUESTIONS,"local");
    if (model==null || request==null || request.instruction()==null || request.instruction().length()>800) return fallback;
    String words=terms(clean(request.instruction()));
    if (words.isBlank()) return fallback;
    try {
      var node=model.read("澄清问题=" + words + "\n已有客户=" + request.hasCustomer() + "，有票单=" + request.hasRows());
      if (node==null || !node.isObject() || node.size()!=1) return fallback;
      var choices=node.path("choices");
      if (!choices.isArray() || choices.isEmpty() || choices.size()>3) return fallback;
      var ranked=new LinkedHashSet<String>();
      for (var item : choices) {
        if (!item.isTextual() || !QUESTIONS.contains(item.asText()) || !ranked.add(item.asText())) return fallback;
      }
      ranked.addAll(QUESTIONS);
      return new Suggestions(List.copyOf(ranked),"deepseek");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    } catch (IOException | RuntimeException ignored) {
      // Questions are still available without a model.
    }
    return fallback;
  }

  public Answer plan(Request request) {
    if (request == null || request.instruction() == null || request.instruction().isBlank()
        || request.instruction().length()>800) return NONE;
    String text = clean(request.instruction());
    if (ADVICE.matcher(text).find()) return NONE;
    String prior = request.previous();
    String context = prior==null || prior.length()>800 ? "" : TOOLS.getOrDefault(prior,terms(clean(prior)));
    boolean tracked = request.hasTracking() || context.contains("货踪") || context.contains("跟踪");
    List<String> clauses = new ArrayList<>();
    Set<String> selected = new LinkedHashSet<>();
    for (String part : BREAK.split(text)) {
      if (part.isBlank() || NEGATIVE.matcher(part).find()) continue;
      var actions = candidates(part,tracked,request.hasCustomer());
      if (actions.isEmpty()) continue;
      clauses.add(terms(part));
      selected.addAll(actions);
      tracked |= actions.contains("tracking");
    }
    if (selected.isEmpty() || selected.size()>MAX_STEPS || clauses.size()>12) return NONE;
    var local = new Answer(List.copyOf(selected),"local");
    if (model == null) return local;
    String summary = "上文关键词=" + context + "\n已选客户=" + request.hasCustomer()
        + "，有票单=" + request.hasRows() + "，有货踪=" + request.hasTracking()
        + "\n本轮关键词=" + String.join(" → ",clauses) + "\n候选=" + local.actions();
    try {
      var result = model.read(summary);
      if (result==null || !result.isObject() || result.size()!=1) return local;
      var steps = result.path("actions");
      if (!steps.isArray() || steps.size()>MAX_STEPS) return local;
      int last = -1;
      var accepted = new ArrayList<String>();
      for (var step : steps) {
        if (!step.isTextual() || !TOOLS.containsKey(step.textValue())) return local;
        int index = local.actions().indexOf(step.textValue());
        if (index<=last) return local;
        accepted.add(step.textValue());
        last = index;
      }
      if (accepted.isEmpty())return local;
      return new Answer(List.copyOf(accepted),"deepseek");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    } catch (IOException | RuntimeException ignored) {
      // Never expose provider diagnostics, prompt contents or credentials.
    }
    return local;
  }

  private static String clean(String text) {
    return Normalizer.normalize(text,Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
  }

  private static String terms(String input) {
    var terms = new ArrayList<String>();
    var matcher = TOKEN.matcher(input);
    int customer = 0, ticket = 0;
    while (matcher.find() && terms.size()<70) {
      String token = matcher.group();
      if (token.matches("t\\d+")) token = "票序" + ++ticket;
      else if (token.matches("c\\d+")) token = "客户序" + ++customer;
      terms.add(token);
    }
    return String.join(" ",terms);
  }

  private static List<String> candidates(String text,boolean tracked,boolean customer) {
    Map<String,Integer> found = new LinkedHashMap<>();
    for (Rule rule : RULES) {
      var matcher = rule.evidence().matcher(text);
      if (matcher.find()) found.put(rule.id(),matcher.start());
    }
    if (found.containsKey("etaChanges")) found.remove("schedule");
    if (found.containsKey("stale") || found.containsKey("arrivals") || found.containsKey("etaChanges") || found.containsKey("drafts")) {
      found.remove("insights");
      found.remove("recent");
    }
    if (found.containsKey("insights")) {
      found.remove("schedule");
      found.remove("recent");
      found.remove("unfinished");
      if (text.matches(".*(未发布|没有发布).*")) found.remove("publish");
      if (!text.matches(".*(重新查|重查|复查|查过的|货踪|跟踪|追踪|tracking|刷新).*")) found.remove("tracking");
    }
    if (found.containsKey("unpublish") || text.matches(".*(未发布|已发布|待发布|发布状态|发布过|是否发布).*"))
      found.remove("publish");
    if (found.containsKey("handovers") && !text.matches(".*(发起|申请交接|转交给).*")) found.remove("handover");
    else found.remove("handovers");
    if (text.matches(".*(货踪结果|追踪结果|跟踪结果|查询结果|跟踪失败|追踪失败|货踪异常|查询失败|追踪异常|货踪汇总).*"))
      found.remove("tracking");
    if (found.containsKey("pending")) {
      found.remove("exceptions");
      found.remove("issues");
    } else if (found.containsKey("exceptions") && (tracked || found.containsKey("tracking") || found.containsKey("issues"))) {
      found.putIfAbsent("issues",found.remove("exceptions"));
    }
    if (text.matches(".*(重新查|重查|查过的).*")) found.remove("today");
    if (!found.containsKey("customerBills") || found.containsKey("handovers")) found.remove("recent");
    if (found.size()>1 && !text.matches(".*(待办|任务|概览|工作台|总览).*")) found.remove("today");
    if (found.size()>1 || !(customer || text.matches(".*(客户|客人|公司|c[1-8]|的票单|的货物|的货).*"))) found.remove("customerBills");
    return found.entrySet().stream().sorted(Map.Entry.comparingByValue()).map(Map.Entry::getKey).toList();
  }

  private static Model deepSeek(ObjectMapper json,String key) {
    if (key.isBlank()) return null;
    var http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2))
        .followRedirects(HttpClient.Redirect.NEVER).build();
    return summary -> {
      var body = Map.of("model","deepseek-flash","temperature",0,"max_tokens",100,
          "thinking",Map.of("type","disabled"),"response_format",Map.of("type","json_object"),
          "messages",List.of(Map.of("role","system","content",summary.startsWith("澄清问题=")?CLARIFY:SYSTEM),Map.of("role","user","content",summary)));
      var req = HttpRequest.newBuilder(URI.create("https://api.deepseek.com/chat/completions"))
          .timeout(Duration.ofSeconds(12)).header("Content-Type","application/json")
          .header("Authorization","Bearer " + key)
          .POST(HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(body))).build();
      var response = http.send(req,HttpResponse.BodyHandlers.ofByteArray());
      if (response.statusCode()!=200 || response.body().length>32768) return null;
      var choice = json.readTree(response.body()).path("choices").path(0);
      if (!"stop".equals(choice.path("finish_reason").asText())) return null;
      return json.readTree(choice.path("message").path("content").asText(""));
    };
  }
}

