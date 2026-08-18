import assert from "node:assert/strict";
import test from "node:test";
import { loadConfig } from "../src/config.js";
import type { TrackingResult } from "../src/contracts.js";
import { RunManager, RunQueueFullError } from "../src/run-manager.js";

test("run manager enforces one active browser and a finite FIFO queue", async () => {
  const config = loadConfig({ TRACKING_MAX_CONCURRENCY: "1", TRACKING_QUEUE_LIMIT: "2" });
  const releases: Array<() => void> = [];
  const started: string[] = [];
  const manager = new RunManager(config, async ({ runId, request }) => {
    started.push(runId);
    await new Promise<void>((resolve) => releases.push(resolve));
    return resultFor(runId, request.reference);
  });
  const request = { carrier: "OOCL" as const, referenceType: "BOOKING" as const, reference: "OOLU1234567890" };

  const first = manager.create(request);
  const second = manager.create(request);
  const third = manager.create(request);
  assert.equal(manager.get(first.id)?.state, "RUNNING");
  assert.equal(manager.get(second.id)?.state, "QUEUED");
  assert.equal(manager.get(third.id)?.state, "QUEUED");
  assert.deepEqual(manager.stats(), { active: 1, queued: 2, maxConcurrency: 1, queueLimit: 2 });
  assert.throws(() => manager.create(request), RunQueueFullError);

  releases.shift()?.();
  await waitUntil(() => manager.get(second.id)?.state === "RUNNING");
  assert.deepEqual(started, [first.id, second.id]);
  releases.shift()?.();
  await waitUntil(() => manager.get(third.id)?.state === "RUNNING");
  releases.shift()?.();
  await waitUntil(() => manager.get(third.id)?.state === "COMPLETED");
  assert.deepEqual(started, [first.id, second.id, third.id]);
  assert.deepEqual(manager.stats(), { active: 0, queued: 0, maxConcurrency: 1, queueLimit: 2 });
});

test("run manager marks a deadline and releases its slot only after executor cleanup", async () => {
  const config = loadConfig({ TRACKING_RUN_TIMEOUT_MS: "20" });
  const manager = new RunManager(config, async ({ signal, runId, request }) => {
    await new Promise<void>((resolve) => signal.addEventListener("abort", () => setTimeout(resolve, 20), { once: true }));
    return resultFor(runId, request.reference);
  });
  const run = manager.create({
    carrier: "OOCL",
    referenceType: "BILL_OF_LADING",
    reference: "OOLU1234567890",
  });
  await waitUntil(() => manager.get(run.id)?.state === "FAILED");
  assert.match(manager.get(run.id)?.error ?? "", /deadline/);
  assert.equal(manager.stats().active, 1);
  await waitUntil(() => manager.stats().active === 0);
  assert.equal(manager.stats().active, 0);
});

function resultFor(runId: string, reference: string): TrackingResult {
  return {
    schemaVersion: "1.0",
    runId,
    status: "NOT_FOUND",
    carrier: { code: "OOCL", name: "OOCL", trackingUrl: null, detectedBy: "EXPLICIT", confidence: 1 },
    query: { reference, referenceType: "BOOKING" },
    fetchedAt: new Date().toISOString(),
    shipment: null,
    containers: [],
    evidence: [{ field: "query", value: reference, sourceUrl: "internal://test", method: "DOM" }],
    warnings: [],
    note: null,
  };
}

async function waitUntil(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("Timed out waiting for run state");
}
