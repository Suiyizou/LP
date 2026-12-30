package com.cargoplanner.backend.assistant;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.text.Normalizer;
import java.time.Duration;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** Stateless LP guidance, with no data lookup, executable tools or mutations. */
@Service
public class ShipmentChatService {
  public record Message(String role, String content) {}
  public record Context(int ticketCount, int customerCount, int selectedCount) {}
  public record Request(List<Message> messages, Context context) {}
  public record Answer(String reply, String source, String action) {}

  @FunctionalInterface
  interface Model {
    String reply(String summary) throws IOException, InterruptedException;
  }

  private static final String PRIVACY = "请用 T1、T2 代替票号，用 A、B 代替客户。不要输入真实姓名、公司名、联系方式、账号密码或单号。";
  // Only select steps from server-owned instructions. The model cannot supply a business fact.
  private static final ObjectMapper STEPS = new ObjectMapper()
      .enable(com.fasterxml.jackson.databind.DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
      .enable(com.fasterxml.jackson.databind.DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY);
  private static final String SYSTEM = """
      你是 LP 操作指引选择器，只能从本轮给出的编号说明中选与最后问题相关的步骤。
      问完整流程时选全部，追问某一步时只选该步。编号必须按原有顺序且不重复。
      输入为业务关键词，不提供票单事实，不执行任务。只输出 JSON，例如 {"steps":[1,2]}。
      不要生成回答正文、业务结论、账号、日期、票号或其他字段。
      """;

  // Rebuild the conversation from allowlisted words, bounded ordinals and aliases.
  // Earlier assistant turns supplied by the browser are also untrusted.
  private static final String WORDS = """
      怎么样 怎么 如何 为什么 哪些 哪个 哪里 多少 几家 几票 谁 什么时候 可否 是否 可以 能否 能不能
      帮我 告诉 指导 整理 一份 建议 给 为 让 把 需要 只要 只 只能 各自 自己 自己的 不同 分别
      不要 不能 不会 不想 不可 不 未 没有 没 已经 还是 并且 同时 先 接下来 最后 然后 和 到 至
      如果 还有 再 之后 刚才 上一步 下一步 具体 继续 详细 解释 展开 做 操作 方法 步骤 示例 例子
      客户 客户端 客户码 客户管理 账号 登录名 权限 开通 员工 管理员 收货人 发货人 访问 其他 企业
      票单 票号 货物 票 货 列表 详情 业务 订单 记录 选中 已选 选择 勾选 查看 看 查询 找 筛选 全部
      运输 货踪 跟踪 追踪 物流 进度 到港 到达 到货 离港 起运 目的港 预计 最新 节点 船期 船司 航线
      异常 风险 更新 刷新 失败 报错 不完整 待处理 过期 延误 延迟 超时 未完成 完成 跟进 提醒 优先
      批量 分票 分配 分给 授权 绑定 解绑 关联 错绑 取消 调整 修改 改成 分错 归属 转移 转交 匹配 均分 平均
      可见 隔离 隐藏 看不到 看不见 收不到 看见 看到 找不到 没显示 显示 公开 共享 预览 确认 核对 检查
      发布 撤回 草稿 保存 文件 附件 上传 下载 资料 导入 导出 发送 通知 手动 自动 直接 新建 创建
      """;
  private static final String SMALL = "(?:20|1[0-9]|[1-9]|二十|十[一二三四五六七八九]?|[一二两三四五六七八九])";
  private static final Pattern TERMS = Pattern.compile(
      "(?i)(?<![a-z0-9])(?:T(?:20|1[0-9]|[1-9])|[A-H]|LP|ETA|ETD)(?![a-z0-9])"
      + "|(?<!\\d)(?:第|前|后)?" + SMALL + "(?:票|家|个|位|步|单|天|条|件)"
      + "|" + Arrays.stream(WORDS.trim().split("\\s+")).distinct()
          .sorted(Comparator.comparingInt(String::length).reversed()).map(Pattern::quote)
          .collect(Collectors.joining("|")));
  private static final Pattern PRIVATE = Pattern.compile(
      "(?i)@|https?://|www\\.|\\d{3,}|[a-z0-9_-]{6,}|公司|集团|姓名|手机号|微信号|密码|密钥|住址|身份证"
      + "|(?:客户|给|联系人|叫|我是)\\s*[:：]?\\s*[王李张刘陈杨赵黄周吴徐孙胡朱高林何郭马罗梁宋郑谢韩唐冯丁]\\p{IsHan}");

  private enum Topic {
    ALLOCATE("""
        1. 在当前业务助手点「关联票单」选择 1–20 票。也可先到「票单管理」勾选再点「带入对话」。
        2. 在当前对话点「选择客户」，按实际归属选择 1–8 家客户，核对每家有独立启用账号和货物追踪权限。
        3. 以当前对话显示的代号为准，如 T1 给 A，T2 给 B。每票只给一家、每家至少一票，不能凭数量均分。
        4. 预览核对参考号与登录名。默认保存草稿，核实后再发布。已有其他客户关联时先查原授权。"""),
    ACCESS("""
        1. 核对客户登录名和票单绑定，确认没有错绑其他客户。
        2. 核对账号已启用、已开通货物追踪权限，且该票已发布。草稿对客户不可见。
        3. 请客户在「货物追踪」切换到「全部票单」，清除筛选后再查看。"""),
    FILES("""
        1. 客户需要有追踪权限，且该票已发布给该账号。
        2. 客户自己上传的附件仅该客户可见。内部上传的附件还要核对指定接收账号和可见角色，内部专用附件对客户不可见。
        3. 请在票单详情逐项检查，尤其是历史角色共享附件，不能只凭已分票判断。"""),
    FOLLOW("""
        1. 在「票单管理」查看「更新失败」和「详情不完整」，优先核对临近到港、延误和久未更新的票。
        2. 打开票单详情，对照最近节点、更新时间与预计到达时间，必要时手动刷新。
        3. 仍异常的请记录待核实原因、负责人和下次跟进时间。未确认的到达时间不要直接承诺给客户。"""),
    CUSTOMER("""
        1. 在「业务协同」的「客户管理」中核对或新建独立客户账号，确认登录名和客户码。
        2. 由管理员核对货物追踪权限，每家使用自己的账号。
        3. 分配票单并核对发布状态。仅创建账号不会自动展示待分配的票单。"""),
    HELP("我可以解释如何分票、核对客户权限、检查附件可见范围和跟进运输异常。请描述要处理的步骤，使用 T1、A 等代号。");
    final String guide;
    Topic(String guide) { this.guide = guide; }
  }

  private final Model model;

  @Autowired
  public ShipmentChatService(ObjectMapper json,
      @Value("${LP_ASSISTANT_DEEPSEEK_KEY:}") String scoped,
      @Value("${DEEPSEEK_API_KEY:}") String fallback) {
    this(deepSeek(json, (scoped.isBlank() ? fallback : scoped).trim()));
  }

  ShipmentChatService(Model model) { this.model = model; }

  public Answer answer(Request request) {
    if (request == null || request.messages() == null || request.messages().isEmpty()
        || request.messages().size() > 12) return local("请保留最近 1–12 条对话。");
    var turns = request.messages();
    Context c = request.context() == null ? new Context(0, 0, 0) : request.context();
    if (!validCount(c.ticketCount()) || !validCount(c.customerCount()) || !validCount(c.selectedCount()))
      return local("页面计数无效，请刷新后重试。");
    StringBuilder history = new StringBuilder();
    Topic topic = Topic.HELP;
    String question = "";
    for (int i = 0; i < turns.size(); i++) {
      Message m = turns.get(i);
      if (m == null || m.content() == null || m.content().isBlank() || m.content().length() > 800)
        return local("每条消息请填写 1–800 字。");
      boolean user = "user".equals(m.role());
      if (!user && (!"assistant".equals(m.role()) || i == turns.size() - 1))
        return local("请以用户提问结束对话。");
      String text = Normalizer.normalize(m.content(), Normalizer.Form.NFKC);
      if (PRIVATE.matcher(text).find()) {
        if (i == turns.size() - 1) return local(PRIVACY);
        continue; // Allow a corrected question even after an earlier private message.
      }
      String terms = TERMS.matcher(text).results().limit(100).map(match -> match.group())
          .collect(Collectors.joining(" "));
      if (user) {
        question = terms.replace(" ", "");
        topic = topic(question, topic);
      }
      if (!terms.isBlank()) history.append(user ? "提问 " : "回答 ").append(terms).append('\n');
    }
    if (question.isBlank() || topic == Topic.HELP) return local(Topic.HELP.guide);
    String action = switch (topic) {
      case ALLOCATE -> c.selectedCount() > 0 && c.selectedCount() <= 20 ? "allocation" : "select";
      case FOLLOW, ACCESS -> "list";
      default -> "none";
    };
    String prompt = "操作说明\n" + topic.guide + "\n页面票数 " + c.ticketCount()
        + "，客户数 " + c.customerCount() + "，已选票数 " + c.selectedCount() + "\n对话关键词\n" + history;
    String[] steps = topic.guide.split("\n");
    var requested = Pattern.compile("第([一二三四1234])步").matcher(question);
    int selected = requested.find() ? "一二三四1234".indexOf(requested.group(1)) % 4 : -1;
    if (model != null) {
      try {
        String reply = model.reply(prompt);
        if (reply != null && reply.length() <= 160) {
          var selection = STEPS.readTree(reply);
          if (selection != null && selection.isObject() && selection.size()==1) {
            var chosen = selection.path("steps");
            if (chosen.isArray() && !chosen.isEmpty() && chosen.size()<=steps.length) {
              var lines = new java.util.ArrayList<String>();
              int previous = 0;
              for (var number : chosen) {
                if (!number.isInt() || number.intValue()<=previous || number.intValue()>steps.length) {
                  lines.clear();
                  break;
                }
                previous = number.intValue();
                lines.add(steps[previous-1]);
              }
              if (!lines.isEmpty() && (selected<0 || lines.size()==1 && previous==selected+1))
                return new Answer("操作指引 · 未执行变更\n"+String.join("\n",lines), "deepseek", action);
            }
          }
        }
      } catch (InterruptedException interrupted) {
        Thread.currentThread().interrupt();
      } catch (IOException | RuntimeException ignored) {
        // Never return provider diagnostics, original content or credentials.
      }
    }
    String fallback = selected>=0 && selected<steps.length ? steps[selected] : topic.guide;
    return new Answer("模型暂不可用或建议未通过核对，以下为本地操作指引。\n" + fallback, "local", action);
  }

  private static Answer local(String reply) { return new Answer(reply, "local", "none"); }
  private static boolean validCount(int n) { return n >= 0 && n <= 1_000_000; }

  private static Topic topic(String text, Topic previous) {
    if (text.matches(".*(附件|文件|上传|下载|资料).*")) return Topic.FILES;
    if (text.matches(".*(看不到|看不见|收不到|找不到|没显示|未显示|不显示|没看到|没有看到).*")) return Topic.ACCESS;
    if (text.matches(".*(分票|分配|分给|绑定|解绑|错绑|分错|关联|选择客户|归属|隔离|草稿|发布|撤回|不同客户|自己的|T\\d+给|均分|各自).*"))
      return Topic.ALLOCATE;
    if (text.matches(".*(跟进|查询|异常|进度|货踪|运输|追踪|跟踪|刷新|失败|延误|到港|到货|船期|节点|更新|提醒|票单|列表|选中|筛选|ETA|ETD).*"))
      return Topic.FOLLOW;
    if (text.matches(".*(客户|账号|权限|登录名|授权|开通|员工|管理员).*")) return Topic.CUSTOMER;
    return previous;
  }

  private static Model deepSeek(ObjectMapper json, String key) {
    if (key.isBlank()) return null;
    HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4))
        .followRedirects(HttpClient.Redirect.NEVER).build();
    return summary -> {
      var body = Map.of("model", "deepseek-flash", "temperature", 0, "max_tokens", 80, "response_format", Map.of("type","json_object"),
          "thinking", Map.of("type", "disabled"), "messages", List.of(
              Map.of("role", "system", "content", SYSTEM), Map.of("role", "user", "content", summary)));
      HttpRequest request = HttpRequest.newBuilder(URI.create("https://api.deepseek.com/chat/completions"))
          .timeout(Duration.ofSeconds(14)).header("Content-Type", "application/json")
          .header("Authorization", "Bearer " + key)
          .POST(HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(body))).build();
      var result = client.send(request, HttpResponse.BodyHandlers.ofByteArray());
      if (result.statusCode() != 200 || result.body().length > 32768) throw new IOException("Model unavailable");
      var choice = json.readTree(result.body()).path("choices").path(0);
      if (!"stop".equals(choice.path("finish_reason").asText())) return null;
      return choice.path("message").path("content").asText("");
    };
  }
}
