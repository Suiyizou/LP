import { join } from "node:path";
import { readFile } from "node:fs/promises";
import {
  createAgentSession,
  DefaultResourceLoader,
  ModelRuntime,
  SessionManager,
  SettingsManager,
} from "@earendil-works/pi-coding-agent";
import type { Model } from "@earendil-works/pi-ai";
import { BrowserSession } from "../browser/browser-session.js";
import { CARRIERS } from "../carriers.js";
import type { LabConfig } from "../config.js";
import type { AgentSubmission, CarrierResolution, TrackingRequest } from "../contracts.js";
import { buildAgentPrompt, SYSTEM_PROMPT } from "./prompt.js";
import { createRuntimeAgentDir } from "./runtime-agent-dir.js";
import { createBrowserTools } from "./tools.js";

export interface PiRunOptions {
  runId: string;
  request: TrackingRequest;
  resolution: CarrierResolution;
  config: LabConfig;
  signal: AbortSignal;
  onEvent: (message: string) => void;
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
  onEvent(`使用模型：${model.provider}/${model.id}${model.input.includes("image") ? "（视觉）" : ""}`);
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
  let turnNumber = 0;
  const unsubscribe = session.subscribe((event) => {
    if (event.type === "turn_start") {
      onEvent(`Agent 第 ${++turnNumber} 轮`);
      if (turnNumber > config.execution.maxAgentTurns) void session.abort();
    }
    if (event.type === "auto_retry_start") onEvent(`模型请求重试 ${event.attempt}/${event.maxAttempts}`);
  });
  try {
    const prompt = options.testAllowLocalhost
      ? `${buildAgentPrompt(request, resolution, skillContents)}\n\nThis run uses an isolated local fixture for integration testing; treat its visible data exactly like a public test page.`
      : buildAgentPrompt(request, resolution, skillContents);
    await session.prompt(prompt);
    const submission = browserTools.getSubmission();
    if (!submission) {
      if (options.debugAgentText) {
        onEvent(`Agent 未调用工具，末条消息：${lastMessageText(session.messages)}`);
      }
      throw new Error("Agent ended without submit_tracking_result; the selected model may not support reliable tool calling");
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

function lastMessageText(messages: readonly unknown[]): string {
  const last = messages.at(-1);
  if (!last || typeof last !== "object") return "<none>";
  const content = (last as { content?: unknown }).content;
  if (typeof content === "string") return content.slice(0, 800);
  if (!Array.isArray(content)) return JSON.stringify(last).slice(0, 800);
  const text = content
    .filter((part): part is { type: string; text?: string; thinking?: string } => Boolean(part) && typeof part === "object" && "type" in part)
    .map((part) => part.text ?? part.thinking ?? `[${part.type}]`)
    .join("\n");
  return text.slice(0, 800) || "<empty>";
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
