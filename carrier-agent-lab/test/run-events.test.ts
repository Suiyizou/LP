import assert from "node:assert/strict";
import test from "node:test";
import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import { emitPiTraceEvent } from "../src/agent/pi-trace.js";
import {
  publicAssistantText,
  sanitizeTraceData,
  summarizeToolCall,
  summarizeToolResult,
  type RunEventInput,
} from "../src/run-events.js";

test("public model trace includes assistant text but never private thinking blocks", () => {
  const message = {
    role: "assistant",
    content: [
      { type: "thinking", thinking: "private chain of thought" },
      { type: "text", text: "I will inspect the tracking form." },
    ],
  };
  assert.equal(publicAssistantText(message), "I will inspect the tracking form.");

  const emitted: RunEventInput[] = [];
  const state = { turnNumber: 0 };
  emitPiTraceEvent({ type: "message_end", message } as AgentSessionEvent, state, (event) => {
    if (typeof event !== "string") emitted.push(event);
  });
  emitPiTraceEvent({
    type: "message_update",
    assistantMessageEvent: { type: "thinking_delta", delta: "never emit this" },
  } as AgentSessionEvent, state, () => assert.fail("thinking delta must not emit a trace event"));
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0]?.type, "ASSISTANT");
  assert.doesNotMatch(JSON.stringify(emitted), /private chain of thought|never emit this/);
});

test("tool trace hides field values, raw DOM, screenshots, base64 and secrets", () => {
  const call = summarizeToolCall("browser_fill", {
    ref: "e17",
    value: "TOP-SECRET-BOOKING-VALUE",
    apiKey: "sk-test-secret",
  });
  assert.deepEqual(call, { ref: "e17", input: "[输入内容已隐藏]" });

  const result = summarizeToolResult("browser_snapshot", {
    content: [{ type: "text", text: "<html>raw DOM</html>" }],
    details: {
      url: "https://carrier.example/track?token=hidden-token",
      title: "Tracking",
      elementCount: 12,
      visibleText: "raw shipment page",
      image: "data:image/png;base64," + "A".repeat(200),
    },
  }, false);
  const json = JSON.stringify(result);
  assert.match(json, /elementCount/);
  assert.doesNotMatch(json, /raw DOM|raw shipment page|AAAA|hidden-token/);

  const sanitized = sanitizeTraceData({
    password: "hunter2",
    cookie: "session=value",
    html: "<html>secret page</html>",
    nested: { api_key: "secret-key" },
  });
  assert.doesNotMatch(JSON.stringify(sanitized), /hunter2|session=value|secret page|secret-key/);
});

test("pi tool lifecycle produces paired typed events with safe metadata", () => {
  const events: RunEventInput[] = [];
  const state = { turnNumber: 0 };
  const emit = (event: string | RunEventInput) => {
    if (typeof event !== "string") events.push(event);
  };
  emitPiTraceEvent({
    type: "tool_execution_start",
    toolCallId: "call-1",
    toolName: "browser_fill",
    args: { ref: "e2", value: "LABBOOKING123" },
  } as AgentSessionEvent, state, emit);
  emitPiTraceEvent({
    type: "tool_execution_end",
    toolCallId: "call-1",
    toolName: "browser_fill",
    result: { content: [{ type: "text", text: "Field filled" }], details: { ref: "e2" } },
    isError: false,
  } as AgentSessionEvent, state, emit);
  assert.deepEqual(events.map((event) => event.type), ["TOOL_CALL", "TOOL_RESULT"]);
  assert.deepEqual(events.map((event) => event.toolCallId), ["call-1", "call-1"]);
  assert.doesNotMatch(JSON.stringify(events), /LABBOOKING123/);
});
