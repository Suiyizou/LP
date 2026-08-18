import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import {
  publicAssistantText,
  sanitizeTraceText,
  summarizeToolCall,
  summarizeToolResult,
  type RunEventSink,
} from "../run-events.js";

export interface PiTraceState {
  turnNumber: number;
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
        message: `Agent 第 ${state.turnNumber} 轮 · 模型正在分析下一步`,
        status: "ANALYZING",
        data: { turn: state.turnNumber },
      });
      return;
    case "message_end": {
      const text = publicAssistantText(event.message);
      if (text) onEvent({ type: "ASSISTANT", message: text, status: "PUBLIC_MESSAGE" });
      return;
    }
    case "tool_execution_start":
      onEvent({
        type: "TOOL_CALL",
        message: `调用工具：${displayToolName(event.toolName)}`,
        status: "RUNNING",
        toolName: event.toolName,
        toolCallId: event.toolCallId,
        data: summarizeToolCall(event.toolName, event.args),
      });
      return;
    case "tool_execution_end":
      onEvent({
        type: "TOOL_RESULT",
        message: `${displayToolName(event.toolName)}：${event.isError ? "执行失败" : "执行完成"}`,
        status: event.isError ? "ERROR" : "SUCCESS",
        toolName: event.toolName,
        toolCallId: event.toolCallId,
        data: summarizeToolResult(event.toolName, event.result, event.isError),
      });
      return;
    case "auto_retry_start":
      onEvent({
        type: "RETRY",
        message: `模型请求重试 ${event.attempt}/${event.maxAttempts}`,
        status: "RETRYING",
        data: {
          attempt: event.attempt,
          maxAttempts: event.maxAttempts,
          reason: sanitizeTraceText(event.errorMessage, 240),
        },
      });
      return;
    default:
      // Streaming deltas are intentionally ignored: thinking_delta is private model
      // reasoning and tool updates can contain full DOM/screenshot payloads.
      return;
  }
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
