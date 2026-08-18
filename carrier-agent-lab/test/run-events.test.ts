import assert from "node:assert/strict";
import test from "node:test";
import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import { emitPiTraceEvent } from "../src/agent/pi-trace.js";
import {
  redactSensitiveText,
  sanitizeRunAttachment,
  sanitizeTraceData,
  summarizeToolCall,
  summarizeToolResult,
  toolResultAttachments,
  type RunEventInput,
} from "../src/run-events.js";

test("public model trace emits only a bounded decision summary and never model-authored reasoning", () => {
  const message = {
    role: "assistant",
    content: [
      { type: "thinking", thinking: "private chain of thought" },
      { type: "text", text: "I will inspect TOP-SECRET-BOOKING-VALUE and here is my verbose reasoning." },
    ],
  };

  const emitted: RunEventInput[] = [];
  const state = { turnNumber: 3, sensitiveValues: ["TOP-SECRET-BOOKING-VALUE"] };
  emitPiTraceEvent({ type: "message_end", message } as AgentSessionEvent, state, (event) => {
    if (typeof event !== "string") emitted.push(event);
  });
  emitPiTraceEvent({
    type: "message_update",
    assistantMessageEvent: { type: "thinking_delta", delta: "never emit this" },
  } as AgentSessionEvent, state, () => assert.fail("thinking delta must not emit a trace event"));
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0]?.type, "ASSISTANT");
  assert.equal(emitted[0]?.turn, 3);
  assert.match(emitted[0]?.decisionSummary ?? "", /私有推理内容不会展示/);
  assert.doesNotMatch(
    JSON.stringify(emitted),
    /private chain of thought|never emit this|TOP-SECRET-BOOKING-VALUE|verbose reasoning/,
  );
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
  let clock = 1_000;
  const state = { turnNumber: 2, now: () => clock, sensitiveValues: ["LABBOOKING123"] };
  const emit = (event: string | RunEventInput) => {
    if (typeof event !== "string") events.push(event);
  };
  emitPiTraceEvent({
    type: "tool_execution_start",
    toolCallId: "call-1",
    toolName: "browser_fill",
    args: { ref: "e2", value: "LABBOOKING123" },
  } as AgentSessionEvent, state, emit);
  clock = 1_047;
  emitPiTraceEvent({
    type: "tool_execution_end",
    toolCallId: "call-1",
    toolName: "browser_fill",
    result: { content: [{ type: "text", text: "Field filled" }], details: { ref: "e2" } },
    isError: false,
  } as AgentSessionEvent, state, emit);
  assert.deepEqual(events.map((event) => event.type), ["TOOL_CALL", "TOOL_RESULT"]);
  assert.deepEqual(events.map((event) => event.toolCallId), ["call-1", "call-1"]);
  assert.deepEqual(events.map((event) => event.turn), [2, 2]);
  assert.equal(events[0]?.outcome, "RUNNING");
  assert.equal(events[1]?.outcome, "SUCCESS");
  assert.equal(events[1]?.durationMs, 47);
  assert.deepEqual(events[0]?.toolInput, { ref: "e2", input: "[输入内容已隐藏]" });
  assert.deepEqual(events[1]?.toolOutput, { success: true });
  assert.match(events[0]?.decisionSummary ?? "", /输入框/);
  assert.doesNotMatch(JSON.stringify(events), /LABBOOKING123/);
});

test("screenshot trace exposes only a safe run-scoped artifact identifier", () => {
  const rawResult = {
    content: [{ type: "image", data: "A".repeat(500), mimeType: "image/jpeg" }],
    details: {
      url: "https://carrier.example/track?booking=OOLU1234567890",
      path: "C:\\secret\\artifacts\\OOLU1234567890.jpg",
      artifactId: "ebc1cf8a-46bc-4e03-b361-12a8e80fc188.jpg",
      label: "OOLU1234567890 final result",
      mimeType: "image/jpeg",
    },
  };
  assert.deepEqual(summarizeToolResult("browser_screenshot", rawResult, false), {
    success: true,
    captured: true,
    media: "[截图内容通过受保护附件提供]",
  });
  assert.deepEqual(toolResultAttachments("browser_screenshot", rawResult), [{
    type: "SCREENSHOT",
    artifactId: "ebc1cf8a-46bc-4e03-b361-12a8e80fc188.jpg",
    label: "浏览器页面截图",
    mimeType: "image/jpeg",
  }]);
  assert.equal(sanitizeRunAttachment({
    type: "SCREENSHOT",
    artifactId: "../secret.jpg",
    label: "page",
    mimeType: "image/jpeg",
  }), null);
  assert.doesNotMatch(JSON.stringify(toolResultAttachments("browser_screenshot", rawResult)), /OOLU|C:\\|AAAA/);
});

test("unknown tool parameters and known business identifiers are never copied into public trace", () => {
  assert.deepEqual(summarizeToolCall("extension_unreviewed", {
    reference: "OOLU1234567890",
    rawDom: "secret page",
  }), { parameters: "[未审核工具参数已隐藏]" });
  assert.equal(
    redactSensitiveText("Could not validate OOLU1234567890", ["OOLU1234567890"]),
    "Could not validate [业务标识已隐藏]",
  );
});
