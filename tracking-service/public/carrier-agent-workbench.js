const API_ROOT = "/api/business/carrier-agent";
const AUTH_TOKEN_KEY = "cargo-planner-auth-token";
const AUTH_USER_KEY = "cargo-planner-auth-user";
const TERMINAL_STATES = new Set(["COMPLETED", "FAILED", "CANCELLED"]);
const ALLOWED_ROLES = new Set(["BUSINESS", "ADMIN"]);
const POLL_RETRY_LIMIT = 4;
const POLL_RETRY_BASE_MS = 1_500;

const DEFAULT_CARRIERS = [
  { code: "MAERSK", name: "Maersk", mode: "BROWSER_AGENT" },
  { code: "OOCL", name: "OOCL", mode: "BROWSER_AGENT" },
  { code: "CMA", name: "CMA CGM", mode: "BROWSER_AGENT" },
  { code: "COSCO", name: "COSCO", mode: "EXISTING_SYSTEM" },
  { code: "HAPAG_LLOYD", name: "Hapag-Lloyd", mode: "BROWSER_AGENT" },
  { code: "MSC", name: "MSC", mode: "BROWSER_AGENT" },
  { code: "MATSON", name: "Matson", mode: "BROWSER_AGENT" },
  { code: "ONE", name: "Ocean Network Express (ONE)", mode: "BROWSER_AGENT" },
  { code: "HMM", name: "HMM", mode: "BROWSER_AGENT" },
  { code: "EVERGREEN", name: "Evergreen Line", mode: "BROWSER_AGENT" },
  { code: "YANG_MING", name: "Yang Ming", mode: "BROWSER_AGENT" },
  { code: "WAN_HAI", name: "Wan Hai Lines", mode: "BROWSER_AGENT" },
  { code: "ZIM", name: "ZIM", mode: "BROWSER_AGENT" }
];

const COPY = {
  en: {
    kicker: "SHIPMENT VISIBILITY · AGENT LOOKUP",
    title: "Carrier tracking agent",
    description: "Tell the Agent what to track. It will select an official source, operate the browser and return a reviewable record.",
    runtime: "AGENT RUNTIME",
    checking: "Checking service",
    online: "Service ready",
    offline: "Service unavailable",
    coverageLabel: "Carrier coverage",
    coverageValue: "13 carriers",
    sourceLabel: "Query source",
    sourceValue: "Official sites",
    evidenceLabel: "Result assurance",
    evidenceValue: "Evidence retained",
    handlingLabel: "Data handling",
    handlingValue: "Review only",
    queryTitle: "Lookup details",
    singleTicket: "SINGLE SHIPMENT",
    referenceGroup: "Shipment reference",
    customCarrierGroup: "Unlisted carrier source",
    carrier: "Carrier",
    autoCarrier: "Auto detect",
    otherCarrier: "Other carrier",
    existingRoute: "existing route",
    referenceType: "Reference type",
    billOfLading: "Bill of lading",
    booking: "Booking number",
    container: "Container number",
    autoType: "Auto infer",
    reference: "Reference",
    referencePlaceholder: "Enter a 4–40 character business reference",
    referenceFormat: "Use 4–40 letters, numbers, dots, underscores, slashes, or hyphens; start with a letter or number.",
    referenceHelp: "Use the original reference exactly as shown on the shipping document.",
    carrierName: "Carrier name",
    officialUrl: "Confirmed official public carrier tracking URL (required)",
    browserNote: "The query uses the carrier's official public page. CAPTCHA or sign-in will be routed for manual handling, and results remain in review mode until confirmed.",
    start: "Start lookup",
    cancel: "Stop",
    send: "Send",
    sessionsLabel: "Agent sessions",
    newConversation: "New conversation",
    today: "TODAY",
    sessionTitle: "Carrier lookup",
    sessionEmpty: "Waiting for a command",
    browserReady: "Real browser connected",
    traceSafe: "Public messages and tool steps only",
    demoTitle: "Run success demo",
    demoNote: "Fixed local test data",
    assistantName: "Carrier Agent",
    assistantScope: "Official-site browser operator",
    welcomeMessage: "Tell me the carrier and a bill, booking or container number. I will choose the source and show each browser tool step.",
    commandLabel: "Message the Agent",
    commandPlaceholder: "For example: Track ONE bill of lading ONEYDEMO12345678",
    recognitionEmpty: "The Agent will identify the carrier, ticket type and reference.",
    recognitionReady: "Recognized: {carrier} · {type} · {reference}",
    commandUnrecognized: "I could not identify a valid reference. Include a 4–40 character bill, booking or container number.",
    commandAmbiguous: "I found more than one possible reference. Send one shipment reference per conversation.",
    commandAccepted: "I have the shipment. I am selecting the official source and starting the browser.",
    demoCommand: "Run the browser Agent success demo with fixed local test data.",
    demoAccepted: "Starting a real Agent and browser run against the local test carrier page. The returned shipment is demo data.",
    advanced: "Advanced query details",
    advancedNote: "Review or correct Agent recognition",
    traceDescription: "Step summaries · public model messages · tool calls",
    traceDetails: "Structured details",
    reviewMode: "Review mode",
    completedReply: "The lookup is complete. Status: {status}. The normalized record and source evidence are ready for review.",
    failedReply: "The Agent run ended without a result: {error}",
    retryStatus: "Retry status",
    pollRetrying: "Unable to read the Agent run. Retrying in {seconds}s.",
    pollPaused: "Automatic status retries are paused. Retry the status check or cancel the run.",
    executionTitle: "Execution trace",
    active: "Active",
    queued: "Queued",
    capacity: "Capacity",
    waiting: "Waiting for a lookup command.",
    resultTitle: "Tracking result",
    normalizedRecord: "NORMALIZED RECORD",
    noResult: "No result yet",
    noResultNote: "Submit a reference to review shipment facts, containers, exceptions and source evidence.",
    rawResult: "View normalized JSON",
    signInRequired: "A BUSINESS or ADMIN platform session is required.",
    startFailed: "Unable to start the Agent run.",
    pollFailed: "Unable to read the Agent run.",
    cancelFailed: "Unable to cancel the Agent run.",
    carrierNameRequired: "Enter the carrier name for an unlisted carrier.",
    customUrlRequired: "Enter the confirmed official public tracking URL for this carrier (http:// or https://).",
    status: "Status",
    resultCarrier: "Carrier",
    resultReference: "Reference",
    route: "Route",
    eta: "ETA",
    containers: "Containers",
    evidence: "Evidence",
    shipment: "Shipment",
    bookingNumber: "Booking",
    billNumber: "Bill of lading",
    origin: "Origin",
    destination: "Destination",
    vesselVoyage: "Vessel / voyage",
    warnings: "Warnings",
    containerNumber: "Container",
    currentLocation: "Current location",
    latestEvent: "Latest event",
    sourceEvidence: "Source evidence",
    openSource: "Open source",
    runError: "Run error",
    capabilities: "Workbench summary"
  },
  zh: {
    kicker: "货踪运营 · AGENT 查询",
    title: "船司货踪 Agent 工作台",
    description: "直接告诉 Agent 要查询的票号，它会选择官方来源、操作浏览器并返回可复核结果。",
    runtime: "AGENT 运行服务",
    checking: "正在检查服务",
    online: "服务已就绪",
    offline: "服务不可用",
    coverageLabel: "船司覆盖",
    coverageValue: "13 家船司",
    sourceLabel: "查询来源",
    sourceValue: "船司官网",
    evidenceLabel: "结果保障",
    evidenceValue: "来源证据留存",
    handlingLabel: "数据处理",
    handlingValue: "仅供业务复核",
    queryTitle: "查询条件",
    singleTicket: "单票查询",
    referenceGroup: "业务票号信息",
    customCarrierGroup: "未收录船司来源",
    carrier: "船司",
    autoCarrier: "自动判断",
    otherCarrier: "其他船司",
    existingRoute: "现有稳定通道",
    referenceType: "票号类型",
    billOfLading: "提单号",
    booking: "订舱号",
    container: "箱号",
    autoType: "自动识别",
    reference: "业务票号",
    referencePlaceholder: "输入 4–40 位提单号、订舱号或箱号",
    referenceFormat: "限 4–40 位字母、数字、点、下划线、斜杠或连字符，且必须以字母或数字开头。",
    referenceHelp: "请按运输单据原样录入，系统不会自动补全或改写票号。",
    carrierName: "船司名称",
    officialUrl: "已确认的船司官方公开货踪网址（必填）",
    browserNote: "查询将访问船司官方公开页面；遇到验证码或登录要求时转为人工处理，结果经复核前不会写入业务档案。",
    start: "发起查询",
    cancel: "停止",
    send: "发送",
    sessionsLabel: "Agent 会话",
    newConversation: "新对话",
    today: "今天",
    sessionTitle: "船司货踪查询",
    sessionEmpty: "等待查询命令",
    browserReady: "真实浏览器已连接",
    traceSafe: "仅展示公开消息与工具步骤",
    demoTitle: "运行成功演示",
    demoNote: "固定本地测试数据",
    assistantName: "货踪 Agent",
    assistantScope: "船司官网浏览器操作员",
    welcomeMessage: "告诉我船司以及提单号、订舱号或箱号。我会选择查询来源，并展示每一步浏览器工具调用。",
    commandLabel: "给 Agent 发送消息",
    commandPlaceholder: "例如：查询 ONE 提单号 ONEYDEMO12345678",
    recognitionEmpty: "Agent 会自动识别船司、票号类型与业务票号。",
    recognitionReady: "已识别：{carrier} · {type} · {reference}",
    commandUnrecognized: "没有识别到有效票号，请在命令中包含 4–40 位提单号、订舱号或箱号。",
    commandAmbiguous: "识别到多个可能的票号，请每次会话只发送一个提单号、订舱号或箱号。",
    commandAccepted: "已收到这票货踪任务，正在选择官方来源并启动浏览器。",
    demoCommand: "运行一次固定本地测试数据的浏览器 Agent 成功演示。",
    demoAccepted: "正在让真实 Agent 和浏览器访问本地测试船司页面；返回内容会明确标注为演示数据。",
    advanced: "高级查询信息",
    advancedNote: "复核或修正 Agent 识别结果",
    traceDescription: "步骤摘要 · 模型公开消息 · 工具调用",
    traceDetails: "结构化详情",
    reviewMode: "复核模式",
    completedReply: "查询已完成，结果状态：{status}。标准化货踪记录与来源证据已放在右侧供复核。",
    failedReply: "Agent 本次未能返回结果：{error}",
    retryStatus: "恢复状态查询",
    pollRetrying: "暂时无法读取 Agent 任务，将在 {seconds} 秒后重试。",
    pollPaused: "自动状态重试已暂停，请恢复状态查询或取消任务。",
    executionTitle: "运行轨迹",
    active: "执行中",
    queued: "排队中",
    capacity: "队列容量",
    waiting: "等待货踪查询命令。",
    resultTitle: "货踪查询结果",
    normalizedRecord: "统一数据格式",
    noResult: "暂无查询结果",
    noResultNote: "提交业务票号后，可在此复核货物信息、箱信息、异常提示与来源证据。",
    rawResult: "查看标准化数据",
    signInRequired: "需要 BUSINESS 或 ADMIN 平台登录态。",
    startFailed: "无法启动 Agent 查询。",
    pollFailed: "无法读取 Agent 任务。",
    cancelFailed: "无法取消 Agent 任务。",
    carrierNameRequired: "查询未列出的船司时，请填写船司名称。",
    customUrlRequired: "请填写已确认的船司官方公开货踪网址（以 http:// 或 https:// 开头）。",
    status: "结果状态",
    resultCarrier: "船司",
    resultReference: "查询票号",
    route: "运输路线",
    eta: "预计到达",
    containers: "箱量",
    evidence: "证据数",
    shipment: "货物信息",
    bookingNumber: "订舱号",
    billNumber: "提单号",
    origin: "起运地",
    destination: "目的地",
    vesselVoyage: "船名 / 航次",
    warnings: "注意事项",
    containerNumber: "箱号",
    currentLocation: "当前位置",
    latestEvent: "最新节点",
    sourceEvidence: "来源证据",
    openSource: "打开来源",
    runError: "任务错误",
    capabilities: "工作台业务摘要"
  }
};

const elements = {
  view: document.querySelector("#carrier-agent-view"),
  nav: document.querySelector("#carrier-agent-nav-item"),
  form: document.querySelector("#carrier-agent-form"),
  command: document.querySelector("#carrier-agent-command"),
  conversationMessages: document.querySelector("#carrier-agent-conversation-messages"),
  newConversation: document.querySelector("#carrier-agent-new-conversation"),
  demo: document.querySelector("#carrier-agent-demo"),
  recognition: document.querySelector("#carrier-agent-recognition"),
  sessionSubtitle: document.querySelector("#carrier-agent-session-subtitle"),
  advanced: document.querySelector("#carrier-agent-advanced"),
  carrier: document.querySelector("#carrier-agent-carrier"),
  referenceType: document.querySelector("#carrier-agent-reference-type"),
  reference: document.querySelector("#carrier-agent-reference"),
  otherFields: document.querySelector("#carrier-agent-other-fields"),
  carrierName: document.querySelector("#carrier-agent-carrier-name"),
  customUrl: document.querySelector("#carrier-agent-custom-url"),
  submit: document.querySelector("#carrier-agent-submit"),
  cancel: document.querySelector("#carrier-agent-cancel"),
  retry: document.querySelector("#carrier-agent-retry"),
  error: document.querySelector("#carrier-agent-error"),
  service: document.querySelector("#carrier-agent-service-state"),
  serviceLabel: document.querySelector("#carrier-agent-service-label"),
  queueActive: document.querySelector("#carrier-agent-queue-active"),
  queueWaiting: document.querySelector("#carrier-agent-queue-waiting"),
  queueCapacity: document.querySelector("#carrier-agent-queue-capacity"),
  runState: document.querySelector("#carrier-agent-run-state"),
  events: document.querySelector("#carrier-agent-events"),
  result: document.querySelector("#carrier-agent-result"),
  rawPanel: document.querySelector("#carrier-agent-raw-panel"),
  rawJson: document.querySelector("#carrier-agent-raw-json")
};

let carriers = DEFAULT_CARRIERS;
let activeRunId = "";
let currentRun = null;
let pollTimer = null;
let busy = false;
let runtimeState = "checking";
let sessionToken = "";
let sessionFingerprint = "";
let authEpoch = 0;
let runtimeEpoch = 0;
let runEpoch = 0;
let runtimeController = null;
let runController = null;
let pollFailureCount = 0;
let pollingPaused = false;
let lastUserCommand = "";
let demoRun = false;
let lastRenderedTerminalId = "";

if (elements.view && elements.form) {
  initialize();
}

function initialize() {
  applyCopy();
  renderCarrierOptions();
  synchronizeAuthorization();
  elements.carrier.addEventListener("change", () => {
    renderOtherFields();
    renderRecognitionFromFields();
  });
  elements.referenceType.addEventListener("change", renderRecognitionFromFields);
  elements.reference.addEventListener("input", renderRecognitionFromFields);
  elements.form.addEventListener("submit", startRun);
  elements.command.addEventListener("input", recognizeCommand);
  elements.command.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      elements.form.requestSubmit();
    }
  });
  elements.cancel.addEventListener("click", cancelRun);
  elements.retry.addEventListener("click", retryPoll);
  elements.demo.addEventListener("click", startDemoRun);
  elements.newConversation.addEventListener("click", resetConversation);
  elements.nav?.addEventListener("click", () => void refreshRuntime());
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === AUTH_TOKEN_KEY || event.key === AUTH_USER_KEY) {
      synchronizeAuthorization();
      if (authorizedSession()) void refreshRuntime();
    }
  });
  window.addEventListener("pagehide", () => {
    window.clearTimeout(pollTimer);
    abortController(runtimeController);
    abortController(runController);
  });
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    synchronizeAuthorization();
    if (activeRunId && busy) {
      pollingPaused = false;
      schedulePoll(0);
    }
    if (authorizedSession()) void refreshRuntime();
  });
  new MutationObserver(() => {
    applyCopy();
    renderCarrierOptions();
    renderEvents(Array.isArray(currentRun?.events) ? currentRun.events : []);
    if (currentRun) renderRun(currentRun);
    else renderEmptyResult();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  void refreshRuntime();
}

function lang() {
  return document.documentElement.lang.toLowerCase().startsWith("zh") ? "zh" : "en";
}

function t(key) {
  return COPY[lang()][key] ?? COPY.en[key] ?? key;
}

function applyCopy() {
  document.querySelectorAll("[data-agent-i18n]").forEach((node) => {
    node.textContent = t(node.dataset.agentI18n);
  });
  document.querySelectorAll("[data-agent-i18n-placeholder]").forEach((node) => {
    node.setAttribute("placeholder", t(node.dataset.agentI18nPlaceholder));
  });
  document.querySelectorAll("[data-agent-i18n-title]").forEach((node) => {
    node.setAttribute("title", t(node.dataset.agentI18nTitle));
  });
  document.querySelectorAll("[data-agent-i18n-aria-label]").forEach((node) => {
    node.setAttribute("aria-label", t(node.dataset.agentI18nAriaLabel));
  });
  if (elements.service) setServiceState(elements.service.dataset.state || "checking");
}

function readSession() {
  try {
    const token = localStorage.getItem(AUTH_TOKEN_KEY) || "";
    const user = JSON.parse(localStorage.getItem(AUTH_USER_KEY) || "null");
    return { token, user, role: String(user?.role || "").trim().toUpperCase() };
  } catch {
    return { token: "", user: null, role: "" };
  }
}

function authorizedSession() {
  const session = readSession();
  return session.token && ALLOWED_ROLES.has(session.role) ? session : null;
}

function fingerprintSession(session) {
  if (!session) return "";
  const identity = session.user?.id ?? session.user?.username ?? session.user?.email ?? "";
  return `${session.token}|${session.role}|${String(identity)}`;
}

function synchronizeAuthorization() {
  const session = authorizedSession();
  const nextToken = session?.token || "";
  const nextFingerprint = fingerprintSession(session);
  const sessionChanged = nextFingerprint !== sessionFingerprint;
  sessionToken = nextToken;
  sessionFingerprint = nextFingerprint;
  const authorized = Boolean(session);
  if (sessionChanged || !authorized) {
    invalidateAsyncOperations();
    clearSensitiveWorkbench();
  }
  if (!authorized && elements.nav) elements.nav.hidden = true;
  if (!authorized && !elements.view.hidden) window.location.hash = "overview";
  setBusy(busy);
}

function invalidateAsyncOperations() {
  authEpoch += 1;
  runtimeEpoch += 1;
  runEpoch += 1;
  window.clearTimeout(pollTimer);
  abortController(runtimeController);
  abortController(runController);
  runtimeController = null;
  runController = null;
}

function abortController(controller) {
  if (controller && !controller.signal.aborted) controller.abort();
}

function clearSensitiveWorkbench() {
  window.clearTimeout(pollTimer);
  activeRunId = "";
  currentRun = null;
  busy = false;
  pollFailureCount = 0;
  pollingPaused = false;
  lastUserCommand = "";
  demoRun = false;
  lastRenderedTerminalId = "";
  elements.command.value = "";
  elements.reference.value = "";
  elements.carrierName.value = "";
  elements.customUrl.value = "";
  elements.runState.textContent = "IDLE";
  elements.runState.dataset.state = "IDLE";
  elements.recognition.textContent = t("recognitionEmpty");
  elements.sessionSubtitle.textContent = t("sessionEmpty");
  elements.conversationMessages.replaceChildren();
  renderEvents([]);
  renderEmptyResult();
  clearError();
}

function renderEmptyResult() {
  const empty = document.createElement("div");
  empty.className = "carrier-agent-empty-result";
  const icon = textNode("span", "");
  icon.setAttribute("aria-hidden", "true");
  empty.append(icon, textNode("strong", t("noResult")), textNode("p", t("noResultNote")));
  elements.result.replaceChildren(empty);
  elements.rawPanel.hidden = true;
  elements.rawJson.textContent = "";
}

async function refreshRuntime() {
  const session = authorizedSession();
  if (!session) {
    setServiceState("offline");
    updateQueue(null);
    return;
  }
  runtimeEpoch += 1;
  abortController(runtimeController);
  const controller = new AbortController();
  runtimeController = controller;
  const context = {
    epoch: runtimeEpoch,
    authEpoch,
    fingerprint: sessionFingerprint,
    token: session.token,
    controller
  };
  setServiceState("checking");
  try {
    const [health, catalog] = await Promise.all([
      requestJson("/health", { signal: controller.signal, token: session.token }),
      requestJson("/carriers", { signal: controller.signal, token: session.token }).catch((error) => {
        if (isAbortError(error) || error?.sessionExpired) throw error;
        return null;
      })
    ]);
    if (!isCurrentRuntimeRequest(context)) return;
    if (Array.isArray(catalog?.carriers) && catalog.carriers.length) {
      const sanitized = catalog.carriers
        .slice(0, 100)
        .filter((item) => /^[A-Z][A-Z_]{0,63}$/.test(String(item?.code || "")) && String(item?.name || "").trim())
        .map((item) => ({
          code: String(item.code),
          name: String(item.name).trim().slice(0, 160),
          mode: item.mode === "EXISTING_SYSTEM" ? "EXISTING_SYSTEM" : "BROWSER_AGENT"
        }));
      if (sanitized.length) carriers = sanitized;
    }
    renderCarrierOptions();
    updateQueue(health?.queue);
    setServiceState(health?.ok === false ? "offline" : "online");
  } catch (error) {
    if (!isCurrentRuntimeRequest(context) || isAbortError(error)) return;
    setServiceState("offline");
    updateQueue(null);
  } finally {
    if (runtimeController === controller) runtimeController = null;
  }
}

function isCurrentRuntimeRequest(context) {
  return context.epoch === runtimeEpoch
    && context.authEpoch === authEpoch
    && context.fingerprint === sessionFingerprint
    && context.token === sessionToken
    && !context.controller.signal.aborted;
}

function renderCarrierOptions() {
  if (!elements.carrier) return;
  const selected = elements.carrier.value || "AUTO";
  const options = [makeOption("AUTO", t("autoCarrier"))];
  for (const item of carriers) {
    const suffix = item.mode === "EXISTING_SYSTEM" ? ` · ${t("existingRoute")}` : "";
    options.push(makeOption(item.code, `${item.name}${suffix}`));
  }
  options.push(makeOption("OTHER", t("otherCarrier")));
  elements.carrier.replaceChildren(...options);
  elements.carrier.value = [...elements.carrier.options].some((option) => option.value === selected)
    ? selected
    : "AUTO";
  renderOtherFields();
}

function makeOption(value, label) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  return option;
}

function renderOtherFields() {
  const custom = elements.carrier.value === "OTHER";
  elements.otherFields.hidden = !custom;
  elements.carrierName.required = custom;
  elements.customUrl.required = custom;
}

function recognizeCommand() {
  const parsed = parseTrackingCommand(elements.command.value);
  if (parsed.ambiguous) {
    elements.recognition.textContent = t("commandAmbiguous");
    return parsed;
  }
  if (parsed.reference) {
    elements.carrier.value = [...elements.carrier.options].some((option) => option.value === parsed.carrier)
      ? parsed.carrier
      : "AUTO";
    elements.referenceType.value = parsed.referenceType;
    elements.reference.value = parsed.reference;
    renderOtherFields();
  }
  renderRecognitionFromFields();
  return parsed;
}

function parseTrackingCommand(value) {
  const message = String(value || "").trim();
  const normalized = message.toUpperCase();
  const aliases = [
    ["HAPAG_LLOYD", ["HAPAG-LLOYD", "HAPAG LLOYD", "HAPAG", "赫伯罗特"]],
    ["YANG_MING", ["YANG MING", "YANGMING", "阳明"]],
    ["WAN_HAI", ["WAN HAI", "WANHAI", "万海"]],
    ["MAERSK", ["MAERSK", "马士基"]],
    ["OOCL", ["OOCL", "东方海外"]],
    ["CMA", ["CMA CGM", "CMA", "达飞"]],
    ["COSCO", ["COSCO", "中远海运", "中远"]],
    ["MATSON", ["MATSON", "美森"]],
    ["ONE", ["OCEAN NETWORK EXPRESS", "海洋网联", "日本海洋网联", "ONE"]],
    ["HMM", ["HMM", "现代商船", "现代"]],
    ["MSC", ["MSC", "地中海"]],
    ["EVERGREEN", ["EVERGREEN", "长荣"]],
    ["ZIM", ["ZIM", "以星"]]
  ];
  const carrier = aliases.find(([, names]) => names.some((name) => commandIncludesAlias(normalized, name)))?.[0] || "AUTO";
  const referenceType = /箱号|柜号|CONTAINER/.test(normalized)
    ? "CONTAINER"
    : /订舱|BOOKING/.test(normalized)
      ? "BOOKING"
      : /提单|BILL\s+OF\s+LADING|\bBOL\b|B\/L/.test(normalized)
        ? "BILL_OF_LADING"
        : "AUTO";
  const candidates = message.match(/[A-Za-z0-9][A-Za-z0-9._/-]{3,39}/g) || [];
  const references = [...new Set(candidates
    .filter((candidate) => /\d/.test(candidate))
    .filter((candidate) => !/^https?:/i.test(candidate))
    .map((candidate) => candidate.toUpperCase()))];
  const reference = references.length === 1 ? references[0] : "";
  return { carrier, referenceType, reference, ambiguous: references.length > 1 };
}

function commandIncludesAlias(normalizedMessage, alias) {
  const normalizedAlias = alias.toUpperCase();
  if (/[^\x00-\x7F]/.test(normalizedAlias)) return normalizedMessage.includes(normalizedAlias);
  const escaped = normalizedAlias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^A-Z0-9])${escaped}($|[^A-Z0-9])`).test(normalizedMessage);
}

function renderRecognitionFromFields() {
  const reference = elements.reference.value.trim();
  if (!reference) {
    elements.recognition.textContent = t("recognitionEmpty");
    return;
  }
  const carrier = elements.carrier.selectedOptions[0]?.textContent?.split(" · ")[0] || elements.carrier.value;
  const referenceType = elements.referenceType.selectedOptions[0]?.textContent || elements.referenceType.value;
  elements.recognition.textContent = formatCopy("recognitionReady", { carrier, type: referenceType, reference });
}

async function startRun(event) {
  event.preventDefault();
  if (busy) return;
  const parsed = recognizeCommand();
  if (parsed.ambiguous) {
    showError(t("commandAmbiguous"));
    elements.command.focus();
    return;
  }
  const reference = parsed.reference || elements.reference.value.trim();
  if (!reference || !/^[A-Za-z0-9][A-Za-z0-9._/-]{3,39}$/.test(reference)) {
    elements.advanced.open = true;
    showError(t("commandUnrecognized"));
    elements.command.focus();
    return;
  }
  elements.reference.value = reference;
  if (elements.carrier.value === "OTHER") {
    if (!elements.carrierName.value.trim()) {
      showError(t("carrierNameRequired"));
      elements.advanced.open = true;
      elements.carrierName.focus();
      return;
    }
    if (!safeHttpUrl(elements.customUrl.value.trim())) {
      showError(t("customUrlRequired"));
      elements.advanced.open = true;
      elements.customUrl.focus();
      return;
    }
  }
  if (!elements.form.reportValidity()) return;
  const payload = {
    carrier: elements.carrier.value,
    referenceType: elements.referenceType.value,
    reference: elements.reference.value.trim()
  };
  if (payload.carrier === "OTHER") {
    payload.carrierName = elements.carrierName.value.trim();
    payload.customUrl = elements.customUrl.value.trim();
  }
  const command = elements.command.value.trim() || `${payload.carrier} · ${payload.referenceType} · ${payload.reference}`;
  await submitTrackingRun(payload, command, false);
}

async function startDemoRun() {
  if (busy) return;
  const payload = {
    carrier: "OTHER",
    referenceType: "BOOKING",
    reference: "LABBOOKING123",
    demo: true
  };
  await submitTrackingRun(payload, t("demoCommand"), true);
}

async function submitTrackingRun(payload, command, isDemo) {
  window.clearTimeout(pollTimer);
  clearError();
  const session = authorizedSession();
  if (!session) {
    showError(t("signInRequired"));
    return;
  }
  const context = beginRunRequest(session);
  activeRunId = "";
  currentRun = null;
  pollFailureCount = 0;
  pollingPaused = false;
  demoRun = isDemo;
  lastUserCommand = command;
  appendChatMessage("user", command);
  appendChatMessage("assistant", isDemo ? t("demoAccepted") : t("commandAccepted"));
  elements.sessionSubtitle.textContent = payload.reference;
  elements.command.value = "";
  elements.runState.textContent = "STARTING";
  elements.runState.dataset.state = "STARTING";
  renderEvents([]);
  renderEmptyResult();
  setBusy(true);
  try {
    const run = await requestJson("/runs", {
      method: "POST",
      body: payload,
      signal: context.controller.signal,
      token: context.token
    });
    if (!isCurrentRunRequest(context)) return;
    activeRunId = String(run?.id || "");
    if (!activeRunId) throw new Error(t("startFailed"));
    renderRun(run);
    if (TERMINAL_STATES.has(String(run?.state || "").toUpperCase())) {
      activeRunId = "";
      setBusy(false);
    } else {
      setBusy(true);
      schedulePoll();
    }
  } catch (error) {
    if (!isCurrentRunRequest(context) || isAbortError(error)) return;
    showError(error?.message || t("startFailed"));
    elements.runState.textContent = "IDLE";
    elements.runState.dataset.state = "IDLE";
    setBusy(false);
  } finally {
    finishRunRequest(context);
  }
}

function appendChatMessage(role, message, meta = "") {
  const article = document.createElement("article");
  article.className = `carrier-agent-message is-${role}`;
  if (role === "assistant") article.append(textNode("span", "AI"));
  const body = document.createElement("div");
  if (meta) body.append(textNode("small", meta));
  body.append(textNode("p", message));
  article.append(body);
  elements.conversationMessages.append(article);
  article.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function resetConversation() {
  if (busy) return;
  currentRun = null;
  lastUserCommand = "";
  demoRun = false;
  lastRenderedTerminalId = "";
  elements.command.value = "";
  elements.reference.value = "";
  elements.carrier.value = "AUTO";
  elements.referenceType.value = "AUTO";
  elements.carrierName.value = "";
  elements.customUrl.value = "";
  elements.sessionSubtitle.textContent = t("sessionEmpty");
  elements.runState.textContent = "IDLE";
  elements.runState.dataset.state = "IDLE";
  elements.conversationMessages.replaceChildren();
  renderOtherFields();
  renderRecognitionFromFields();
  renderEvents([]);
  renderEmptyResult();
  clearError();
  elements.command.focus();
}

function schedulePoll(delay = 1000) {
  window.clearTimeout(pollTimer);
  if (!activeRunId || pollingPaused) return;
  pollTimer = window.setTimeout(pollRun, delay);
}

async function pollRun() {
  const runId = activeRunId;
  const session = authorizedSession();
  if (!runId || pollingPaused) return;
  if (!session) {
    synchronizeAuthorization();
    return;
  }
  const context = beginRunRequest(session);
  try {
    const run = await requestJson(`/runs/${encodeURIComponent(runId)}`, {
      signal: context.controller.signal,
      token: context.token
    });
    if (!isCurrentRunRequest(context, runId)) return;
    pollFailureCount = 0;
    pollingPaused = false;
    clearError();
    renderRun(run);
    if (TERMINAL_STATES.has(String(run?.state || "").toUpperCase())) {
      activeRunId = "";
      setBusy(false);
      void refreshRuntime();
    } else {
      schedulePoll();
    }
  } catch (error) {
    if (!isCurrentRunRequest(context, runId) || isAbortError(error)) return;
    pollFailureCount += 1;
    setBusy(true);
    if (pollFailureCount <= POLL_RETRY_LIMIT) {
      const delay = Math.min(POLL_RETRY_BASE_MS * (2 ** (pollFailureCount - 1)), 12_000);
      showError(formatCopy("pollRetrying", { seconds: Math.ceil(delay / 1000) }));
      schedulePoll(delay);
    } else {
      pollingPaused = true;
      showError(t("pollPaused"));
      setBusy(true);
    }
  } finally {
    finishRunRequest(context);
  }
}

async function cancelRun() {
  const runId = activeRunId;
  const session = authorizedSession();
  if (!runId || !session) return;
  window.clearTimeout(pollTimer);
  pollingPaused = false;
  const context = beginRunRequest(session);
  setBusy(true);
  try {
    const run = await requestJson(`/runs/${encodeURIComponent(runId)}`, {
      method: "DELETE",
      signal: context.controller.signal,
      token: context.token
    });
    if (!isCurrentRunRequest(context, runId)) return;
    renderRun(run);
    activeRunId = "";
    pollFailureCount = 0;
    setBusy(false);
    void refreshRuntime();
  } catch (error) {
    if (!isCurrentRunRequest(context, runId) || isAbortError(error)) return;
    showError(error?.message || t("cancelFailed"));
    if (error?.status === 404) {
      activeRunId = "";
      setBusy(false);
    } else {
      pollFailureCount = 0;
      pollingPaused = false;
      setBusy(true);
      schedulePoll();
    }
  } finally {
    finishRunRequest(context);
  }
}

function retryPoll() {
  if (!activeRunId || !authorizedSession()) return;
  pollFailureCount = 0;
  pollingPaused = false;
  clearError();
  setBusy(true);
  schedulePoll(0);
}

function beginRunRequest(session) {
  runEpoch += 1;
  abortController(runController);
  const controller = new AbortController();
  runController = controller;
  return {
    epoch: runEpoch,
    authEpoch,
    fingerprint: sessionFingerprint,
    token: session.token,
    controller
  };
}

function isCurrentRunRequest(context, expectedRunId = null) {
  return context.epoch === runEpoch
    && context.authEpoch === authEpoch
    && context.fingerprint === sessionFingerprint
    && context.token === sessionToken
    && (expectedRunId === null || expectedRunId === activeRunId)
    && !context.controller.signal.aborted;
}

function finishRunRequest(context) {
  if (runController === context.controller) runController = null;
}

function renderRun(run) {
  currentRun = run;
  const state = String(run?.state || "IDLE").toUpperCase();
  elements.runState.textContent = state;
  elements.runState.dataset.state = state;
  renderEvents(Array.isArray(run?.events) ? run.events : []);
  if (run?.result) renderResult(run.result);
  else if (run?.error) renderRunError(run.error);
  else renderEmptyResult();
  const terminalId = TERMINAL_STATES.has(state) ? String(run?.id || `${state}:${lastUserCommand}`) : "";
  if (terminalId && terminalId !== lastRenderedTerminalId) {
    lastRenderedTerminalId = terminalId;
    if (run?.result) {
      appendChatMessage("assistant", formatCopy("completedReply", { status: run.result.status || "UNKNOWN" }));
    } else if (run?.error) {
      appendChatMessage("assistant", formatCopy("failedReply", { error: String(run.error) }));
    }
  }
}

function renderEvents(items) {
  const visibleItems = items.filter((entry) => !isPrivateReasoningEvent(entry));
  if (!visibleItems.length) {
    const item = document.createElement("li");
    item.className = "is-empty";
    item.textContent = t("waiting");
    elements.events.replaceChildren(item);
    return;
  }
  elements.events.replaceChildren(...visibleItems.map((entry) => {
    const item = document.createElement("li");
    const type = normalizeEventType(entry?.type);
    item.className = `is-${type.toLowerCase().replaceAll("_", "-")}`;
    const marker = document.createElement("i");
    marker.setAttribute("aria-hidden", "true");
    const content = document.createElement("div");
    const heading = document.createElement("div");
    const label = textNode("strong", eventTypeLabel(type, entry));
    const time = document.createElement("time");
    time.textContent = formatTime(entry?.at);
    heading.append(label, time);
    const message = document.createElement("p");
    message.textContent = String(entry?.message || "—");
    content.append(heading, message);
    const safeData = sanitizeTraceData(entry?.data);
    if (safeData !== undefined) {
      const details = document.createElement("details");
      details.append(textNode("summary", t("traceDetails")));
      const pre = document.createElement("pre");
      pre.textContent = JSON.stringify(safeData, null, 2);
      details.append(pre);
      content.append(details);
    }
    item.append(marker, content);
    return item;
  }));
}

function normalizeEventType(value) {
  const normalized = String(value || "SYSTEM").trim().toUpperCase();
  return /^[A-Z][A-Z_]{0,31}$/.test(normalized) ? normalized : "SYSTEM";
}

function eventTypeLabel(type, entry) {
  const labels = lang() === "zh"
    ? { SYSTEM: "系统", MODEL: "模型步骤", ASSISTANT: "Agent 消息", TOOL_CALL: "工具调用", TOOL_RESULT: "工具结果", RETRY: "自动重试", RESULT: "结果", ERROR: "错误" }
    : { SYSTEM: "System", MODEL: "Model step", ASSISTANT: "Agent message", TOOL_CALL: "Tool call", TOOL_RESULT: "Tool result", RETRY: "Automatic retry", RESULT: "Result", ERROR: "Error" };
  const tool = String(entry?.toolName || "").trim();
  return tool && (type === "TOOL_CALL" || type === "TOOL_RESULT") ? `${labels[type] || type} · ${tool}` : labels[type] || type;
}

function isPrivateReasoningEvent(entry) {
  const type = normalizeEventType(entry?.type);
  return ["THINKING", "REASONING", "CHAIN_OF_THOUGHT", "INTERNAL_REASONING"].includes(type);
}

function sanitizeTraceData(value, depth = 0) {
  if (value === undefined || value === null) return undefined;
  if (depth > 3) return "[truncated]";
  if (typeof value === "string") {
    if (/^data:(?:image|application)\//i.test(value) || value.length > 4_000) return "[large content omitted]";
    return value.slice(0, 1_200);
  }
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => sanitizeTraceData(item, depth + 1));
  if (typeof value !== "object") return String(value);
  const output = {};
  for (const [key, item] of Object.entries(value).slice(0, 30)) {
    if (/thinking|reasoning|chain.?of.?thought|internal.?prompt|base64|screenshot.?data/i.test(key)) continue;
    output[key] = sanitizeTraceData(item, depth + 1);
  }
  return output;
}

function renderResult(result) {
  const shipment = result?.shipment || {};
  const containers = Array.isArray(result?.containers) ? result.containers : [];
  const evidence = Array.isArray(result?.evidence) ? result.evidence : [];
  const warnings = Array.isArray(result?.warnings) ? result.warnings : [];
  const summary = document.createElement("section");
  summary.className = "carrier-agent-result-summary";

  const status = document.createElement("div");
  status.className = "carrier-agent-result-status";
  status.dataset.status = String(result?.status || "UNKNOWN");
  status.append(
    textNode("small", t("status")),
    textNode("strong", String(result?.status || "UNKNOWN")),
    textNode("p", String(result?.note || "—"))
  );

  const facts = document.createElement("dl");
  addFact(facts, t("resultCarrier"), result?.carrier?.name || result?.carrier?.code);
  addFact(facts, t("resultReference"), result?.query?.reference);
  addFact(facts, t("route"), routeLabel(shipment));
  addFact(facts, t("eta"), formatDateTime(shipment?.eta));
  addFact(facts, t("containers"), containers.length);
  addFact(facts, t("evidence"), evidence.length);
  summary.append(status, facts);

  const detailGrid = document.createElement("div");
  detailGrid.className = "carrier-agent-detail-grid";
  detailGrid.append(renderShipment(shipment), renderEvidence(evidence));

  const fragments = [summary, detailGrid];
  if (containers.length) fragments.push(renderContainers(containers));
  if (warnings.length) fragments.push(renderWarnings(warnings));
  elements.result.replaceChildren(...fragments);
  elements.rawPanel.hidden = false;
  elements.rawJson.textContent = JSON.stringify(result, null, 2);
}

function renderShipment(shipment) {
  const section = document.createElement("section");
  section.className = "carrier-agent-detail-section";
  section.append(textNode("h2", t("shipment")));
  const facts = document.createElement("dl");
  facts.className = "carrier-agent-detail-list";
  addFact(facts, t("bookingNumber"), shipment?.bookingNumber);
  addFact(facts, t("billNumber"), shipment?.billOfLading);
  addFact(facts, t("status"), shipment?.status);
  addFact(facts, t("origin"), shipment?.origin);
  addFact(facts, t("destination"), shipment?.destination);
  addFact(facts, t("vesselVoyage"), [shipment?.vessel, shipment?.voyage].filter(Boolean).join(" / "));
  section.append(facts);
  return section;
}

function renderEvidence(evidence) {
  const section = document.createElement("section");
  section.className = "carrier-agent-detail-section";
  section.append(textNode("h2", t("sourceEvidence")));
  const list = document.createElement("ul");
  list.className = "carrier-agent-evidence-list";
  for (const entry of evidence.slice(0, 20)) {
    const item = document.createElement("li");
    item.append(textNode("span", String(entry?.method || "DOM")));
    const body = document.createElement("div");
    body.append(textNode("strong", String(entry?.field || "—")), textNode("p", String(entry?.value || "—")));
    const source = safeHttpUrl(entry?.sourceUrl);
    if (source) {
      const link = document.createElement("a");
      link.href = source;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = t("openSource");
      body.append(link);
    }
    item.append(body);
    list.append(item);
  }
  if (!evidence.length) list.append(textNode("li", "—"));
  section.append(list);
  return section;
}

function renderContainers(containers) {
  const section = document.createElement("section");
  section.className = "carrier-agent-container-section";
  section.append(textNode("h2", t("containers")));
  const wrap = document.createElement("div");
  wrap.className = "carrier-agent-table-wrap";
  const table = document.createElement("table");
  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  [t("containerNumber"), t("status"), t("currentLocation"), t("latestEvent")].forEach((label) => {
    const heading = textNode("th", label);
    heading.scope = "col";
    headRow.append(heading);
  });
  head.append(headRow);
  const body = document.createElement("tbody");
  for (const container of containers.slice(0, 100)) {
    const row = document.createElement("tr");
    [container?.number, container?.status, container?.currentLocation, container?.latestEvent].forEach((value) => {
      row.append(textNode("td", valueOrDash(value)));
    });
    body.append(row);
  }
  table.append(head, body);
  wrap.append(table);
  section.append(wrap);
  return section;
}

function renderWarnings(warnings) {
  const section = document.createElement("section");
  section.className = "carrier-agent-warning-section";
  section.append(textNode("h2", t("warnings")));
  const list = document.createElement("ul");
  warnings.forEach((warning) => list.append(textNode("li", String(warning))));
  section.append(list);
  return section;
}

function renderRunError(error) {
  const box = document.createElement("div");
  box.className = "carrier-agent-run-error";
  box.append(textNode("strong", t("runError")), textNode("p", String(error)));
  elements.result.replaceChildren(box);
  elements.rawPanel.hidden = true;
  elements.rawJson.textContent = "";
}

function addFact(list, label, value) {
  const row = document.createElement("div");
  row.append(textNode("dt", label), textNode("dd", valueOrDash(value)));
  list.append(row);
}

function textNode(tag, value) {
  const node = document.createElement(tag);
  node.textContent = String(value ?? "");
  return node;
}

function routeLabel(shipment) {
  if (!shipment?.origin && !shipment?.destination) return "—";
  return `${valueOrDash(shipment.origin)} → ${valueOrDash(shipment.destination)}`;
}

function valueOrDash(value) {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

function formatCopy(key, values = {}) {
  return Object.entries(values).reduce(
    (message, [name, value]) => message.replaceAll(`{${name}}`, String(value)),
    t(key)
  );
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(lang() === "zh" ? "zh-CN" : "en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(date);
}

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(lang() === "zh" ? "zh-CN" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(date);
}

function safeHttpUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function setBusy(nextBusy) {
  busy = Boolean(nextBusy);
  const authorized = Boolean(authorizedSession());
  elements.submit.disabled = busy || !authorized || runtimeState !== "online";
  elements.demo.disabled = busy || !authorized || runtimeState !== "online";
  elements.newConversation.disabled = busy;
  elements.cancel.disabled = !busy || !activeRunId;
  elements.retry.hidden = !pollingPaused;
  elements.retry.disabled = !pollingPaused || !activeRunId || !authorized;
  [elements.command, elements.carrier, elements.referenceType, elements.reference, elements.carrierName, elements.customUrl]
    .forEach((control) => { control.disabled = busy; });
}

function setServiceState(state) {
  const normalized = ["checking", "online", "offline"].includes(state) ? state : "offline";
  runtimeState = normalized;
  elements.service.dataset.state = normalized;
  elements.serviceLabel.textContent = t(normalized);
  setBusy(busy);
}

function updateQueue(queue) {
  elements.queueActive.textContent = Number.isFinite(queue?.active) ? String(queue.active) : "—";
  elements.queueWaiting.textContent = Number.isFinite(queue?.queued) ? String(queue.queued) : "—";
  elements.queueCapacity.textContent = Number.isFinite(queue?.maxConcurrency) && Number.isFinite(queue?.queueLimit)
    ? `${queue.maxConcurrency} + ${queue.queueLimit}`
    : "—";
}

function showError(message) {
  elements.error.textContent = message;
  elements.error.hidden = false;
}

function clearError() {
  elements.error.textContent = "";
  elements.error.hidden = true;
}

function isAbortError(error) {
  return error?.name === "AbortError";
}

function abortError() {
  return new DOMException("The request was superseded", "AbortError");
}

function handleSessionExpired(expectedToken) {
  if (readSession().token !== expectedToken) return;
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
  } catch {
    // Redirecting still prevents use of an expired session when storage is unavailable.
  }
  synchronizeAuthorization();
  window.location.replace("/");
}

async function requestJson(path, { method = "GET", body, signal, token } = {}) {
  const session = authorizedSession();
  if (!session) throw new Error(t("signInRequired"));
  const requestToken = token || session.token;
  if (requestToken !== session.token) throw abortError();
  const response = await fetch(`${API_ROOT}${path}`, {
    method,
    signal,
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "X-Auth-Token": requestToken,
      ...(body === undefined ? {} : { "Content-Type": "application/json" })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  if (response.status === 401) {
    handleSessionExpired(requestToken);
    const error = new Error("Platform session expired");
    error.status = 401;
    error.sessionExpired = true;
    throw error;
  }
  if (!response.ok) {
    const message = typeof payload?.message === "string"
      ? payload.message
      : typeof payload?.error === "string"
        ? payload.error
        : `${response.status} ${response.statusText}`.trim();
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return payload;
}
