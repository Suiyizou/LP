import { Value } from "typebox/value";
import type { LabConfig } from "./config.js";
import {
  buildTrackingResult,
  normalizeReference,
  TrackingRequestSchema,
  type TrackingRequest,
  type TrackingResult,
} from "./contracts.js";
import { runPiTrackingAgent } from "./agent/pi-runner.js";
import {
  DEMO_NOTICE,
  demoCarrierResolution,
  demoTrackingRequest,
  startDemoFixture,
} from "./demo-fixture.js";
import { resolveCarrier } from "./router.js";
import type { RunEventSink } from "./run-events.js";

export interface ExecuteOptions {
  runId: string;
  request: TrackingRequest;
  config: LabConfig;
  signal: AbortSignal;
  onEvent: RunEventSink;
}

export async function executeTracking(options: ExecuteOptions): Promise<TrackingResult> {
  if (!Value.Check(TrackingRequestSchema, options.request)) {
    throw new Error("Invalid tracking request");
  }
  if (options.request.demo === true) return executeDemo(options);
  const resolution = resolveCarrier(options.request);
  options.onEvent(`船司路由：${resolution.kind} / ${resolution.carrierName ?? "未确定"}`);
  if (resolution.kind === "AMBIGUOUS") {
    return nonAgentResult(options, resolution, "AMBIGUOUS", resolution.warnings[0] ?? "Carrier is ambiguous");
  }
  if (resolution.kind === "DELEGATE_EXISTING") {
    return nonAgentResult(
      options,
      resolution,
      "DELEGATED_TO_EXISTING",
      "COSCO 已交给现有系统的准确查询通道，本独立模块不重复查询。",
    );
  }
  const submission = await runPiTrackingAgent({ ...options, resolution });
  return buildTrackingResult(options.runId, options.request, resolution, submission);
}

async function executeDemo(options: ExecuteOptions): Promise<TrackingResult> {
  if (!options.config.demo.enabled) {
    throw new Error("The isolated Agent success demo is disabled for this deployment");
  }
  options.onEvent({
    type: "SYSTEM",
    message: "启动本地隔离成功演示；将由真实模型操作真实浏览器",
    status: "DEMO",
    data: { businessData: false },
  });
  const fixture = await startDemoFixture();
  try {
    const request = demoTrackingRequest(fixture.url);
    const resolution = demoCarrierResolution(fixture.url);
    options.onEvent({
      type: "SYSTEM",
      message: `演示路由：${resolution.carrierName}`,
      status: "DEMO_READY",
      data: { reference: request.reference, referenceType: request.referenceType ?? "BOOKING" },
    });
    const submission = await runPiTrackingAgent({
      ...options,
      request,
      resolution,
      testAllowLocalhost: true,
    });
    const result = buildTrackingResult(options.runId, request, resolution, submission);
    result.note = result.note ? `${DEMO_NOTICE} ${result.note}` : DEMO_NOTICE;
    return result;
  } finally {
    await fixture.close();
  }
}

function nonAgentResult(
  options: ExecuteOptions,
  resolution: ReturnType<typeof resolveCarrier>,
  status: "AMBIGUOUS" | "DELEGATED_TO_EXISTING",
  note: string,
): TrackingResult {
  return {
    schemaVersion: "1.0",
    runId: options.runId,
    status,
    carrier: {
      code: resolution.carrier,
      name: resolution.carrierName,
      trackingUrl: resolution.trackingUrl,
      detectedBy: resolution.detectedBy,
      confidence: resolution.confidence,
    },
    query: {
      reference: normalizeReference(options.request.reference),
      referenceType: resolution.referenceType,
    },
    fetchedAt: new Date().toISOString(),
    shipment: null,
    containers: [],
    evidence: [
      {
        field: "routing",
        value: note,
        sourceUrl: "internal://carrier-router",
        method: "DOM",
      },
    ],
    warnings: resolution.warnings,
    note,
  };
}
