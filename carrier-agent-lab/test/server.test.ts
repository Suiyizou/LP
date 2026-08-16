import assert from "node:assert/strict";
import test from "node:test";
import { loadConfig } from "../src/config.js";
import { createLabServer } from "../src/server.js";

interface ApiRun {
  state: string;
  result?: { status: string } | null;
}

test("standalone page and router-only API work without an LLM", async (t) => {
  const server = createLabServer(loadConfig({ TRACKING_BROWSER_HEADLESS: "true" }));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /船司货踪 Agent 实验台/);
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
