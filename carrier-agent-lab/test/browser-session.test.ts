import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { BrowserSession } from "../src/browser/browser-session.js";
import { createBrowserTools } from "../src/agent/tools.js";

test("real browser adapter fills, clicks, reads DOM, and captures visual evidence", async (t) => {
  const server = createServer((request, response) => {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    if (request.url === "/blocked") {
      response.end("<!doctype html><html><title>Access Denied</title><body>You don't have permission to access this page.</body></html>");
      return;
    }
    response.end(`<!doctype html><html><body>
      <label>Booking <input aria-label="Booking number" /></label>
      <button id="search">Search</button><div id="result"></div>
      <script>
        document.querySelector('#search').onclick = () => {
          const value = document.querySelector('input').value;
          document.querySelector('#result').textContent = 'Status: Loaded | Booking: ' + value;
        };
      </script>
    </body></html>`);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert(address && typeof address === "object");
  const artifactDir = await mkdtemp(join(tmpdir(), "carrier-agent-browser-"));
  const browser = new BrowserSession({
    headless: true,
    channel: null,
    timeoutMs: 15_000,
    artifactDir,
    navigation: { mode: "public-https", allowLocalhost: true },
  });
  t.after(async () => {
    await browser.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(artifactDir, { recursive: true, force: true });
  });
  await browser.launch();
  await browser.open(`http://127.0.0.1:${address.port}/`);
  const first = await browser.snapshot();
  const input = first.elements.find((element) => element.name === "Booking number");
  const button = first.elements.find((element) => element.text === "Search");
  assert(input && button);
  await browser.fill(input.ref, "OOLU1234567890");
  await browser.click(button.ref);
  const second = await browser.snapshot();
  assert.match(second.text, /Status: Loaded \| Booking: OOLU1234567890/);
  const screenshot = await browser.screenshot("fixture-result");
  assert.equal(screenshot.mimeType, "image/jpeg");
  assert(screenshot.data.length > 1000);
  const toolSet = createBrowserTools(browser, () => undefined, {
    reference: "OOLU1234567890",
    referenceType: "BOOKING",
  });
  const screenshotTool = toolSet.tools.find((tool) => tool.name === "browser_screenshot");
  assert(screenshotTool);
  const visualResult = await screenshotTool.execute(
    "visual-test",
    { label: "vision-tool" },
    undefined,
    undefined,
    {} as never,
  );
  assert(visualResult.content.some((content) => content.type === "image" && content.data.length > 1000));
  await browser.open(`http://127.0.0.1:${address.port}/blocked`);
  const blocked = await browser.snapshot();
  assert.equal(blocked.challengeDetected, true);
  assert.equal(blocked.blockingReason, "ACCESS_DENIED");
});
