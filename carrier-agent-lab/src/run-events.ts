export type RunEventType =
  | "SYSTEM"
  | "MODEL"
  | "ASSISTANT"
  | "TOOL_CALL"
  | "TOOL_RESULT"
  | "RETRY"
  | "RESULT"
  | "ERROR";

export type SafeTraceValue = string | number | boolean | null | SafeTraceValue[] | {
  [key: string]: SafeTraceValue;
};

export interface RunEventInput {
  message: string;
  type?: RunEventType;
  toolName?: string;
  toolCallId?: string;
  status?: string;
  data?: SafeTraceValue;
}

export type RunEventUpdate = string | RunEventInput;
export type RunEventSink = (event: RunEventUpdate) => void;

const SECRET_KEY = /(?:password|passwd|secret|token|authorization|cookie|credential|api[-_]?key)/i;
const RAW_PAGE_KEY = /^(?:content|data|image|html|dom|visibleText|elements|frames|snapshot)$/i;
const BASE64_LIKE = /(?:data:image\/[a-z0-9.+-]+;base64,)?[A-Za-z0-9+/]{96,}={0,2}/gi;
const BEARER_TOKEN = /\bBearer\s+[A-Za-z0-9._~+/-]{12,}/gi;
const NAMED_SECRET = /\b(password|passwd|secret|token|authorization|cookie|credential|api[-_]?key)\s*[:=]\s*([^\s,;]+)/gi;

export function sanitizeTraceText(value: unknown, maxLength = 800): string {
  let text = typeof value === "string" ? value : value instanceof Error ? value.message : String(value);
  if (/<!doctype\s+html|<html\b|"visibleText"\s*:|"elements"\s*:/i.test(text)) {
    return "[页面原始内容已隐藏]";
  }
  text = text
    .replace(BASE64_LIKE, "[二进制数据已隐藏]")
    .replace(BEARER_TOKEN, "Bearer [密钥已隐藏]")
    .replace(NAMED_SECRET, (_match, name: string) => `${name}=[密钥已隐藏]`)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  if (text.length > maxLength) return `${text.slice(0, maxLength)}…`;
  return text;
}

export function sanitizeTraceData(value: unknown, depth = 0): SafeTraceValue {
  if (depth > 4) return "[内容已截断]";
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : String(value);
  if (typeof value === "string") return sanitizeTraceText(value, 500);
  if (Array.isArray(value)) return value.slice(0, 20).map((entry) => sanitizeTraceData(entry, depth + 1));
  if (typeof value !== "object") return sanitizeTraceText(value, 200);
  const output: Record<string, SafeTraceValue> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>).slice(0, 30)) {
    if (SECRET_KEY.test(key)) {
      output[key] = "[密钥已隐藏]";
    } else if (RAW_PAGE_KEY.test(key)) {
      output[key] = "[页面/媒体原始内容已隐藏]";
    } else {
      output[key] = sanitizeTraceData(entry, depth + 1);
    }
  }
  return output;
}

export function publicAssistantText(message: unknown): string | null {
  if (!message || typeof message !== "object") return null;
  const candidate = message as { role?: unknown; content?: unknown };
  if (candidate.role !== "assistant") return null;
  if (typeof candidate.content === "string") {
    const text = sanitizeTraceText(candidate.content, 1200).trim();
    return text || null;
  }
  if (!Array.isArray(candidate.content)) return null;
  const text = candidate.content
    .filter((part): part is { type: "text"; text: string } => Boolean(part)
      && typeof part === "object"
      && (part as { type?: unknown }).type === "text"
      && typeof (part as { text?: unknown }).text === "string")
    .map((part) => part.text)
    .join("\n")
    .trim();
  return text ? sanitizeTraceText(text, 1200) : null;
}

export function summarizeToolCall(toolName: string, args: unknown): SafeTraceValue {
  const input = asRecord(args);
  switch (toolName) {
    case "browser_open":
      return { url: safeUrl(input.url) };
    case "browser_fill":
      return { ref: safeRef(input.ref), input: "[输入内容已隐藏]" };
    case "browser_select":
      return { ref: safeRef(input.ref), option: "[选择内容已隐藏]" };
    case "browser_click":
      return { ref: safeRef(input.ref) };
    case "browser_press":
      return { ref: safeRef(input.ref), key: sanitizeTraceText(input.key, 40) };
    case "browser_screenshot":
      return { label: sanitizeTraceText(input.label ?? "page", 60), media: "[截图内容不写入轨迹]" };
    case "browser_scroll":
      return { deltaY: finiteNumber(input.deltaY) };
    case "browser_wait":
      return { milliseconds: finiteNumber(input.milliseconds) };
    case "submit_tracking_result":
      return submissionSummary(input);
    default:
      return sanitizeTraceData(args);
  }
}

export function summarizeToolResult(toolName: string, result: unknown, isError: boolean): SafeTraceValue {
  const resultRecord = asRecord(result);
  const details = asRecord(resultRecord.details);
  const base: Record<string, SafeTraceValue> = { success: !isError };
  if (isError) {
    base.error = safeToolError(resultRecord);
    return base;
  }
  switch (toolName) {
    case "browser_open":
    case "browser_snapshot":
      return {
        ...base,
        url: safeUrl(details.url),
        title: sanitizeTraceText(details.title ?? "", 160),
        elementCount: finiteNumber(details.elementCount),
        challengeDetected: Boolean(details.challengeDetected),
        blockingReason: details.blockingReason == null ? null : sanitizeTraceText(details.blockingReason, 120),
      };
    case "browser_screenshot":
      return { ...base, url: safeUrl(details.url), media: "[截图内容不写入轨迹]" };
    case "submit_tracking_result":
      return { ...base, ...submissionSummary(details) };
    default:
      return base;
  }
}

function submissionSummary(value: Record<string, unknown>): Record<string, SafeTraceValue> {
  return {
    status: sanitizeTraceText(value.status ?? "UNKNOWN", 40),
    containerCount: Array.isArray(value.containers) ? value.containers.length : 0,
    evidenceCount: Array.isArray(value.evidence) ? value.evidence.length : 0,
    warningCount: Array.isArray(value.warnings) ? value.warnings.length : 0,
  };
}

function safeToolError(value: Record<string, unknown>): string {
  const candidate = value.error ?? value.errorMessage ?? value.message ?? "工具执行失败";
  return sanitizeTraceText(candidate, 300);
}

function safeRef(value: unknown): string {
  const text = typeof value === "string" ? value : "";
  return /^e\d+$/.test(text) ? text : "";
}

function safeUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    // Query strings and fragments frequently carry booking references, session
    // identifiers, or signed navigation state; none belong in the public trace.
    url.search = "";
    url.hash = "";
    return sanitizeTraceText(url.toString(), 500);
  } catch {
    return sanitizeTraceText(value, 500);
  }
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}
