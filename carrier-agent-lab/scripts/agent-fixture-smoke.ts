import assert from "node:assert/strict";
import { createServer } from "node:http";
import { loadConfig } from "../src/config.js";
import type { CarrierResolution, TrackingRequest } from "../src/contracts.js";
import { runPiTrackingAgent } from "../src/agent/pi-runner.js";

const fixture = createServer((_request, response) => {
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(`<!doctype html><html lang="en"><head><title>Carrier Lab Fixture</title></head><body>
    <main>
      <h1>Public Shipment Tracking Fixture</h1>
      <label>Reference type
        <select aria-label="Reference type"><option value="booking">Booking</option><option value="container">Container</option></select>
      </label>
      <label>Booking number <input aria-label="Booking number" /></label>
      <button id="search">Track shipment</button>
      <section id="result" aria-live="polite"></section>
    </main>
    <script>
      document.querySelector('#search').addEventListener('click', () => {
        const reference = document.querySelector('input').value.trim();
        document.querySelector('#result').innerHTML = reference === 'LABBOOKING123'
          ? '<h2>Shipment found</h2><dl>'
            + '<dt>Booking</dt><dd>LABBOOKING123</dd>'
            + '<dt>Status</dt><dd>Empty Container Returned</dd>'
            + '<dt>Origin</dt><dd>Shanghai</dd>'
            + '<dt>Destination</dt><dd>Rotterdam</dd>'
            + '<dt>ETA</dt><dd>2026-09-01 08:00 UTC+2</dd>'
            + '<dt>Container</dt><dd>LABU1234567</dd>'
            + '<dt>Latest event</dt><dd>Empty return at Rotterdam Depot — 2026-09-03 14:20 UTC+2</dd>'
            + '</dl>'
          : '<p>No shipment found for ' + reference + '</p>';
      });
    </script>
  </body></html>`);
});

await new Promise<void>((resolve) => fixture.listen(0, "127.0.0.1", resolve));
const address = fixture.address();
assert(address && typeof address === "object");
const url = `http://127.0.0.1:${address.port}/`;
const request: TrackingRequest = {
  carrier: "OTHER",
  referenceType: "BOOKING",
  reference: "LABBOOKING123",
  customUrl: url,
  headed: false,
};
const resolution: CarrierResolution = {
  kind: "TRACK",
  carrier: "OTHER",
  carrierName: "Carrier Lab Fixture",
  trackingUrl: url,
  detectedBy: "CUSTOM_URL",
  confidence: 1,
  referenceType: "BOOKING",
  warnings: ["Local integration fixture"],
  candidates: [],
};
const baseConfig = loadConfig();
const config = {
  ...baseConfig,
  browser: {
    ...baseConfig.browser,
    headless: true,
    channel: "chrome",
    timeoutMs: 20_000,
  },
  model: {
    ...baseConfig.model,
    requireVision: true,
  },
};
const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), 180_000);
try {
  const submission = await runPiTrackingAgent({
    runId: "agent-fixture-smoke",
    request,
    resolution,
    config,
    signal: controller.signal,
    testAllowLocalhost: true,
    debugAgentText: true,
    onEvent: (message) => process.stderr.write(`[agent] ${message}\n`),
  });
  assert.equal(submission.status, "FOUND");
  assert.equal(submission.shipment?.bookingNumber, "LABBOOKING123");
  assert(submission.evidence.length > 0);
  process.stdout.write(`${JSON.stringify(submission, null, 2)}\n`);
} finally {
  clearTimeout(timeout);
  await new Promise<void>((resolve) => fixture.close(() => resolve()));
}
