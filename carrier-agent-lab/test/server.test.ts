import assert from "node:assert/strict";
import test from "node:test";
import { loadConfig } from "../src/config.js";
import type { TrackingResult } from "../src/contracts.js";
import { RunManager } from "../src/run-manager.js";
import { createLabServer } from "../src/server.js";

interface ApiRun {
  state: string;
  result?: { status: string } | null;
}

test("integrated preview page, health, and router-only API work without an LLM", async (t) => {
  const server = createLabServer(loadConfig({ TRACKING_BROWSER_HEADLESS: "true" }));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  const pageText = await page.text();
  assert.match(pageText, /船司货踪 Agent 预览/);
  assert.match(pageText, /href="\.\/styles\.css"/);
  assert.match(pageText, /src="\.\/app\.js"/);
  assert.doesNotMatch(pageText, /id="headed"/);
  const health = await fetch(`${origin}/api/health`);
  assert.equal(health.status, 200);
  const healthBody = await health.json() as {
    ok: boolean;
    status: string;
    service: string;
    queue: { maxConcurrency: number; queueLimit: number };
    demo: { enabled: boolean };
  };
  assert.equal(healthBody.ok, true);
  assert.equal(healthBody.status, "UP");
  assert.equal(healthBody.service, "carrier-agent-lab");
  assert.deepEqual(healthBody.queue, { active: 0, queued: 0, maxConcurrency: 1, queueLimit: 5 });
  assert.deepEqual(healthBody.demo, { enabled: false });
  const carrierResponse = await fetch(`${origin}/api/carriers`);
  assert.equal(carrierResponse.status, 200);
  const carrierBody = await carrierResponse.json() as {
    carriers: Array<{ code: string; mode: string }>;
  };
  assert.equal(carrierBody.carriers.length, 13);
  assert.equal(carrierBody.carriers.find((item) => item.code === "COSCO")?.mode, "EXISTING_SYSTEM");
  assert.equal(carrierBody.carriers.find((item) => item.code === "ONE")?.mode, "BROWSER_AGENT");
  const created = await fetch(`${origin}/api/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ carrier: "AUTO", referenceType: "BOOKING", reference: "123456789" }),
  });
  assert.equal(created.status, 202);
  const run = await created.json() as { id: string };
  let current: ApiRun | null = null;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    current = await (await fetch(`${origin}/api/runs/${run.id}`)).json() as ApiRun;
    if (current?.state === "COMPLETED") break;
  }
  assert.equal(current?.state, "COMPLETED");
  assert.equal(current?.result?.status, "AMBIGUOUS");
});

test("HTTP API rejects headed mode when disabled and returns 429 when its finite queue is full", async (t) => {
  const config = loadConfig({
    TRACKING_BROWSER_HEADLESS: "true",
    TRACKING_BROWSER_ALLOW_HEADED: "false",
    TRACKING_MAX_CONCURRENCY: "1",
    TRACKING_QUEUE_LIMIT: "1",
    TRACKING_RUN_TIMEOUT_MS: "200",
  });
  const blockingExecutor = async (): Promise<TrackingResult> => new Promise(() => undefined);
  const manager = new RunManager(config, blockingExecutor);
  const server = createLabServer(config, manager);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  const request = { carrier: "OOCL", referenceType: "BOOKING", reference: "OOLU1234567890" };

  const forbiddenHeaded = await fetch(`${origin}/api/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...request, headed: true }),
  });
  assert.equal(forbiddenHeaded.status, 400);

  assert.equal((await createRun(origin, request)).status, 202);
  assert.equal((await createRun(origin, request)).status, 202);
  const overflow = await createRun(origin, request);
  assert.equal(overflow.status, 429);
  const overflowBody = await overflow.json() as { code: string };
  assert.equal(overflowBody.code, "QUEUE_FULL");
});

function createRun(origin: string, body: object): Promise<Response> {
  return fetch(`${origin}/api/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
