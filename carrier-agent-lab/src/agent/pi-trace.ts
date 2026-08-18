import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import {
  sanitizeTraceText,
  summarizeToolCall,
  summarizeToolResult,
  toolResultAttachments,
  type RunEventSink,
} from "../run-events.js";

export interface PiTraceState {
  turnNumber: number;
  toolStartedAt?: Map<string, number>;
  sensitiveValues?: readonly string[];
  now?: () => number;
}

export function emitPiTraceEvent(
  event: AgentSessionEvent,
  state: PiTraceState,
  onEvent: RunEventSink,
): void {
  switch (event.type) {
    case "turn_start":
      state.turnNumber += 1;
      onEvent({
        type: "MODEL",
        message: `Agent 第 ${state.turnNumber} 轮 · 正在评估下一项操作`,
        status: "ANALYZING",
        outcome: "RUNNING",
        turn: state.turnNumber,
        decisionSummary: "正在依据当前可见页面证据选择下一项受限操作。",
        data: { turn: state.turnNumber },
      });
      return;
    case "message_end":
      // Even assistant text blocks can contain verbose hidden-work narration or
      // shipment identifiers. Publish a stable summary, never model-authored
      // chain-of-thought. Detailed auditable intent is attached to tool calls.
      onEvent({
        type: "ASSISTANT",
        message: `Agent 第 ${state.turnNumber} 轮 · 已完成公开决策评估`,
        status: "DECISION_READY",
        outcome: "SUCCESS",
        turn: state.turnNumber,
        decisionSummary: "本轮页面证据评估已结束；私有推理内容不会展示。",
      });
      return;
    case "tool_execution_start": {
      toolStartTimes(state).set(event.toolCallId, now(state));
      const input = summarizeToolCall(event.toolName, event.args);
      onEvent({
        type: "TOOL_CALL",
        message: `第 ${state.turnNumber} 轮 · 准备${displayToolName(event.toolName)}`,
        status: "RUNNING",
        outcome: "RUNNING",
        turn: state.turnNumber,
        decisionSummary: decisionSummaryForTool(event.toolName),
        toolName: event.toolName,
        toolCallId: event.toolCallId,
        toolInput: input,
        data: input,
      });
      return;
    }
    case "tool_execution_end": {
      const startedAt = toolStartTimes(state).get(event.toolCallId);
      toolStartTimes(state).delete(event.toolCallId);
      const output = summarizeToolResult(
        event.toolName,
        event.result,
        event.isError,
        state.sensitiveValues ?? [],
      );
      const attachments = toolResultAttachments(event.toolName, event.result);
      onEvent({
        type: "TOOL_RESULT",
        message: `第 ${state.turnNumber} 轮 · ${displayToolName(event.toolName)}${event.isError ? "失败" : "完成"}`,
        status: event.isError ? "ERROR" : "SUCCESS",
        outcome: event.isError ? "ERROR" : "SUCCESS",
        turn: state.turnNumber,
        toolName: event.toolName,
        toolCallId: event.toolCallId,
        toolOutput: output,
        ...(startedAt === undefined ? {} : { durationMs: Math.max(0, Math.round(now(state) - startedAt)) }),
        ...(attachments.length > 0 ? { attachments } : {}),
        data: output,
      });
      return;
    }
    case "auto_retry_start":
      onEvent({
        type: "RETRY",
        message: `模型请求重试 ${event.attempt}/${event.maxAttempts}`,
        status: "RETRYING",
        outcome: "RUNNING",
        turn: state.turnNumber,
        decisionSummary: "上一次模型请求未成功，系统将按受限重试策略再次请求。",
        data: {
          attempt: event.attempt,
          maxAttempts: event.maxAttempts,
          reason: publicRetryReason(event.errorMessage),
        },
      });
      return;
    default:
      // Streaming deltas are intentionally ignored: thinking_delta is private model
      // reasoning and tool updates can contain full DOM/screenshot payloads.
      return;
  }
}

function toolStartTimes(state: PiTraceState): Map<string, number> {
  state.toolStartedAt ??= new Map<string, number>();
  return state.toolStartedAt;
}

function now(state: PiTraceState): number {
  return state.now?.() ?? Date.now();
}

function decisionSummaryForTool(toolName: string): string {
  return ({
    browser_open: "已确认船司路由，准备打开对应的公开货踪站点。",
    browser_snapshot: "需要核对当前页面的可见结构，以定位下一步可交互控件。",
    browser_screenshot: "页面结构信息不足或布局依赖视觉呈现，准备读取当前可见区域截图。",
    browser_fill: "已定位查询输入框，准备写入已脱敏的查询条件。",
    browser_click: "页面控件已定位，准备触发一次受限点击操作。",
    browser_select: "已定位查询类型控件，准备选择已脱敏的选项。",
    browser_press: "页面需要键盘交互，准备发送允许范围内的按键。",
    browser_scroll: "当前视口信息不足，准备滚动页面继续查找可见内容。",
    browser_wait: "页面仍在更新，准备短暂等待后重新检查。",
    submit_tracking_result: "可见证据已收集，准备校验并提交结构化货踪结果。",
  } as Record<string, string>)[toolName] ?? "准备调用一个已注册的受限工具；未审核参数不会公开。";
}

function publicRetryReason(errorMessage: unknown): string {
  const value = typeof errorMessage === "string" ? errorMessage.toLowerCase() : "";
  if (/rate.?limit|too many requests|\b429\b/.test(value)) return "模型服务限流";
  if (/timeout|timed out|deadline/.test(value)) return "模型请求超时";
  if (/network|fetch|connection|socket/.test(value)) return "模型网络请求失败";
  if (/auth|unauthorized|forbidden|\b401\b|\b403\b/.test(value)) return "模型服务鉴权失败";
  return "模型请求失败（原始错误已隐藏）";
}

function displayToolName(toolName: string): string {
  return ({
    browser_open: "打开网页",
    browser_snapshot: "读取页面结构",
    browser_screenshot: "视觉查看页面",
    browser_fill: "填写查询条件",
    browser_click: "点击页面控件",
    browser_select: "选择查询类型",
    browser_press: "发送键盘操作",
    browser_scroll: "滚动页面",
    browser_wait: "等待页面响应",
    submit_tracking_result: "提交结构化货踪结果",
  } as Record<string, string>)[toolName] ?? sanitizeTraceText(toolName, 100);
}
