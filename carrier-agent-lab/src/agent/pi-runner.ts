import { join } from "node:path";
import { readFile } from "node:fs/promises";
import {
  createAgentSession,
  DefaultResourceLoader,
  ModelRuntime,
  SessionManager,
  SettingsManager,
  type AgentSessionEvent,
} from "@earendil-works/pi-coding-agent";
import type { Model } from "@earendil-works/pi-ai";
import { BrowserSession } from "../browser/browser-session.js";
import { CARRIERS } from "../carriers.js";
import type { LabConfig } from "../config.js";
import type { AgentSubmission, CarrierResolution, TrackingRequest } from "../contracts.js";
import type { RunEventSink } from "../run-events.js";
import { buildAgentPrompt, SYSTEM_PROMPT } from "./prompt.js";
import { emitPiTraceEvent } from "./pi-trace.js";
import { createRuntimeAgentDir } from "./runtime-agent-dir.js";
import { createBrowserTools } from "./tools.js";

export interface PiRunOptions {
  runId: string;
  request: TrackingRequest;
  resolution: CarrierResolution;
  config: LabConfig;
  signal: AbortSignal;
  onEvent: RunEventSink;
  testAllowLocalhost?: boolean;
  debugAgentText?: boolean;
}

export async function runPiTrackingAgent(options: PiRunOptions): Promise<AgentSubmission> {
  const { config, runId, request, resolution, signal, onEvent } = options;
  if (!resolution.trackingUrl) throw new Error("Tracking route has no browser URL");
  const skillPath = join(config.rootDir, ".pi", "skills", "shipment-web-tracker", "SKILL.md");
  const skillContents = await readFile(skillPath, "utf8");
  const carrier = resolution.carrier && resolution.carrier !== "OTHER" ? CARRIERS[resolution.carrier] : null;
  const startingHost = new URL(resolution.trackingUrl).hostname;
  const browser = new BrowserSession({
    headless: config.browser.allowHeaded && request.headed !== undefined
      ? !request.headed
      : config.browser.headless,
    channel: config.browser.channel,
    timeoutMs: config.browser.timeoutMs,
    artifactDir: join(config.rootDir, "artifacts", runId),
    // Screenshot bytes are kept only as run-scoped artifacts. Public events
    // expose an opaque artifactId; the authenticated upper layer proxies bytes.
    preserveArtifacts: true,
    navigation: {
      mode: "official-only",
      allowLocalhost: options.testAllowLocalhost === true,
      allowedHosts: carrier?.officialHosts ?? [startingHost],
    },
  });
  const runtimeAgentDir = await createRuntimeAgentDir(config.agentDir);
  try {
  await browser.launch();
  const browserTools = createBrowserTools(browser, onEvent, {
    reference: request.reference,
    referenceType: resolution.referenceType,
  });
  const modelRuntime = await ModelRuntime.create({
    authPath: join(runtimeAgentDir.path, "auth.json"),
    modelsPath: join(runtimeAgentDir.path, "models.json"),
    allowModelNetwork: false,
  });
  const model = await selectModel(modelRuntime, config);
  if (config.model.requireVision && !model.input.includes("image")) {
    throw new Error(`Configured model does not support image input: ${model.provider}/${model.id}`);
  }
  onEvent({
    type: "MODEL",
    message: `使用模型：${model.provider}/${model.id}${model.input.includes("image") ? "（视觉）" : ""}`,
    status: "MODEL_READY",
    data: { provider: model.provider, model: model.id, vision: model.input.includes("image") },
  });
  const settingsManager = SettingsManager.inMemory({
    compaction: { enabled: false },
    retry: { enabled: true, maxRetries: 2 },
  });
  const loader = new DefaultResourceLoader({
    cwd: config.rootDir,
    agentDir: runtimeAgentDir.path,
    settingsManager,
    additionalSkillPaths: [skillPath],
    noExtensions: true,
    noPromptTemplates: true,
    noThemes: true,
    noContextFiles: true,
    systemPrompt: SYSTEM_PROMPT,
    skillsOverride: (current) => ({
      skills: current.skills.filter((skill) => skill.filePath === skillPath),
      diagnostics: current.diagnostics.filter((diagnostic) => diagnostic.path === skillPath),
    }),
  });
  await loader.reload();
  const { session } = await createAgentSession({
    cwd: config.rootDir,
    agentDir: runtimeAgentDir.path,
    modelRuntime,
    model,
    thinkingLevel: "medium",
    tools: browserTools.tools.map((tool) => tool.name),
    customTools: browserTools.tools,
    resourceLoader: loader,
    sessionManager: SessionManager.inMemory(config.rootDir),
    settingsManager,
  });
  const abort = () => void session.abort();
  signal.addEventListener("abort", abort, { once: true });
  const traceState = {
    turnNumber: 0,
    toolStartedAt: new Map<string, number>(),
    sensitiveValues: [request.reference],
  };
  const unsubscribe = session.subscribe((event: AgentSessionEvent) => {
    emitPiTraceEvent(event, traceState, onEvent);
    if (event.type === "turn_start" && traceState.turnNumber > config.execution.maxAgentTurns) {
      onEvent({
        type: "ERROR",
        message: `Agent 超过最大轮数 ${config.execution.maxAgentTurns}，正在终止`,
        status: "TURN_LIMIT",
      });
      void session.abort();
    }
  });
  try {
    const prompt = options.testAllowLocalhost
      ? `${buildAgentPrompt(request, resolution, skillContents)}

This run uses an isolated local fixture for integration testing; treat its visible data exactly like a public test page.
After the result becomes visible, keep the demo submission deliberately minimal so every fact has an exact DOM citation:
- shipment.bookingNumber: the visible Booking value; shipment.billOfLading: null; shipment.status: the visible Status value.
- Omit all optional shipment fields, return containers: [], warnings: [], and note: null.
- Include exactly two DOM evidence items, with fields shipment.bookingNumber and shipment.status, using the exact visible values and the current fixture URL.
Do not add origin, destination, ETA, container, or event fields to this isolated demo result.`
      : buildAgentPrompt(request, resolution, skillContents);
    await session.prompt(prompt);
    const submission = browserTools.getSubmission();
    if (!submission) {
      if (options.debugAgentText) {
        onEvent("Agent 未调用结构化提交工具；模型原始消息不写入公开轨迹");
      }
      throw new Error("Agent ended without submit_tracking_result; the selected model may not support reliable tool calling");
    }
    if (request.demo === true && !browser.hasScreenshots()) {
      const screenshotStartedAt = Date.now();
      const toolCallId = "demo-final-screenshot";
      onEvent({
        type: "TOOL_CALL",
        message: `第 ${traceState.turnNumber} 轮 · 准备留存演示结果截图`,
        status: "RUNNING",
        outcome: "RUNNING",
        turn: traceState.turnNumber,
        decisionSummary: "演示结果已通过结构化校验，准备留存最终浏览器可见区域作为审计附件。",
        toolName: "browser_screenshot",
        toolCallId,
        toolInput: { capture: "最终浏览器可见区域" },
      });
      const shot = await browser.screenshot("demo-final-result");
      onEvent({
        type: "TOOL_RESULT",
        message: `第 ${traceState.turnNumber} 轮 · 演示结果截图已留存`,
        status: "SUCCESS",
        outcome: "SUCCESS",
        turn: traceState.turnNumber,
        toolName: "browser_screenshot",
        toolCallId,
        toolOutput: { success: true, captured: true },
        durationMs: Date.now() - screenshotStartedAt,
        attachments: [{
          type: "SCREENSHOT",
          artifactId: shot.artifactId,
          label: shot.label,
          mimeType: shot.mimeType,
        }],
      });
    }
    return submission;
  } finally {
    signal.removeEventListener("abort", abort);
    unsubscribe();
    session.dispose();
  }
  } finally {
    try {
      await browser.close();
    } finally {
      await runtimeAgentDir.cleanup();
    }
  }
}

async function selectModel(runtime: ModelRuntime, config: LabConfig): Promise<Model<any>> {
  const available = await runtime.getAvailable();
  if (config.model.provider && config.model.id) {
    const selected = available.find(
      (model) => model.provider === config.model.provider && model.id === config.model.id,
    );
    if (!selected) {
      throw new Error(`Model is not available or authenticated: ${config.model.provider}/${config.model.id}`);
    }
    return selected;
  }
  const selected = available.find((model) => model.input.includes("image")) ?? available[0];
  if (!selected) {
    throw new Error("No authenticated pi model is available. Configure ~/.pi/agent/auth.json or provider API keys.");
  }
  return selected;
}
