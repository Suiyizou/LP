import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createBrowserTools } from "../src/agent/tools.js";
import { BrowserSession, type PageSnapshot } from "../src/browser/browser-session.js";
import type { AgentSubmission } from "../src/contracts.js";

const SOURCE_URL = "https://tracking.example.test/result";

test("NOT_FOUND accepts explicit DOM business-negative evidence", async () => {
  const result = await submitNotFound({
    value: "No matching shipment was found for the supplied bill of lading.",
    method: "DOM",
  });
  assert.equal(result.status, "NOT_FOUND");
});

test("NOT_FOUND rejects visual-only or ambiguous evidence", async () => {
  await assert.rejects(
    submitNotFound({ value: "No matching shipment was found.", method: "VISION" }),
    /requires explicit DOM or HYBRID evidence/,
  );
  await assert.rejects(
    submitNotFound({ value: "Search completed.", method: "DOM" }),
    /requires explicit DOM or HYBRID evidence/,
  );
  await assert.rejects(
    submitNotFound({ value: "Not Found", method: "DOM" }),
    /requires explicit DOM or HYBRID evidence/,
  );
});

test("NOT_FOUND rejects a blocked page even when a business-negative phrase can be cherry-picked", async () => {
  await assert.rejects(
    submitNotFound(
      { value: "No matching shipment was found.", method: "DOM" },
      "REQUEST_REJECTED",
    ),
    /blocked or failed page \(REQUEST_REJECTED\)/,
  );
});

test("browser incident page records a blocker that prevents cherry-picked NOT_FOUND evidence", async (t) => {
  const server = createServer((request, response) => {
    if (request.url === "/missing") {
      response.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
      response.end("<!doctype html><html><title>404 Not Found</title><body>404 Not Found</body></html>");
      return;
    }
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(`<!doctype html><html><title>Request error</title><body>
      <p>Your page request is unrecognized. Please quote incident ID DEMO-42.</p>
      <p>No matching shipment was found.</p>
    </body></html>`);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert(address && typeof address === "object");
  const artifactDir = await mkdtemp(join(tmpdir(), "carrier-agent-not-found-"));
  const browser = new BrowserSession({
    headless: true,
    channel: null,
    timeoutMs: 10_000,
    artifactDir,
    navigation: { mode: "public-https", allowLocalhost: true },
  });
  t.after(async () => {
    await browser.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(artifactDir, { recursive: true, force: true });
  });
  await browser.launch();
  const snapshot = await browser.open(`http://127.0.0.1:${address.port}/result`);
  assert.equal(snapshot.blockingReason, "REQUEST_REJECTED");

  const toolSet = createBrowserTools(browser, () => undefined, {
    reference: "SYNTHETIC123",
    referenceType: "BILL_OF_LADING",
  });
  const submitTool = toolSet.tools.find((tool) => tool.name === "submit_tracking_result");
  assert(submitTool);
  await assert.rejects(
    submitTool.execute(
      "incident-page",
      {
        status: "NOT_FOUND",
        shipment: { bookingNumber: null, billOfLading: null, status: null },
        containers: [],
        evidence: [{
          field: "query.result",
          value: "No matching shipment was found.",
          sourceUrl: snapshot.url,
          method: "DOM",
        }],
        warnings: [],
        note: null,
      },
      undefined,
      undefined,
      {} as never,
    ),
    /blocked or failed page \(REQUEST_REJECTED\)/,
  );

  const missing = await browser.open(`http://127.0.0.1:${address.port}/missing`);
  assert.equal(missing.blockingReason, "REQUEST_REJECTED");
  await assert.rejects(
    submitTool.execute(
      "404-page",
      {
        status: "NOT_FOUND",
        shipment: { bookingNumber: null, billOfLading: null, status: null },
        containers: [],
        evidence: [{
          field: "query.result",
          value: "Not Found",
          sourceUrl: missing.url,
          method: "DOM",
        }],
        warnings: [],
        note: null,
      },
      undefined,
      undefined,
      {} as never,
    ),
    /blocked or failed page \(REQUEST_REJECTED\)/,
  );
});

test("NOT_FOUND rejects operational failure text instead of treating it as a shipment result", async () => {
  for (const value of [
    "Your page request is unrecognized. Please quote incident ID DEMO-42. No matching shipment was found.",
    "Access denied. No matching shipment was found.",
    "Request timed out. No matching shipment was found.",
  ]) {
    await assert.rejects(
      submitNotFound({ value, method: "HYBRID" }),
      /page\/request failure/,
    );
  }
});

async function submitNotFound(
  evidence: { value: string; method: "DOM" | "VISION" | "HYBRID" },
  blockingReason: PageSnapshot["blockingReason"] = null,
): Promise<AgentSubmission> {
  const browser = {
    wasVisited: (sourceUrl: string) => sourceUrl === SOURCE_URL,
    evidenceWasObserved: (
      sourceUrl: string,
      method: "DOM" | "VISION" | "HYBRID",
      value: string,
    ) => sourceUrl === SOURCE_URL && method === evidence.method && value === evidence.value,
    blockingReasonFor: (sourceUrl: string) => sourceUrl === SOURCE_URL ? blockingReason : null,
  } as unknown as BrowserSession;
  const toolSet = createBrowserTools(browser, () => undefined, {
    reference: "SYNTHETIC123",
    referenceType: "BILL_OF_LADING",
  });
  const submitTool = toolSet.tools.find((tool) => tool.name === "submit_tracking_result");
  assert(submitTool);
  const submission: AgentSubmission = {
    status: "NOT_FOUND",
    shipment: { bookingNumber: null, billOfLading: null, status: null },
    containers: [],
    evidence: [{
      field: "query.result",
      value: evidence.value,
      sourceUrl: SOURCE_URL,
      method: evidence.method,
    }],
    warnings: [],
    note: null,
  };
  await submitTool.execute("not-found-test", submission, undefined, undefined, {} as never);
  const accepted = toolSet.getSubmission();
  assert(accepted);
  return accepted;
}
