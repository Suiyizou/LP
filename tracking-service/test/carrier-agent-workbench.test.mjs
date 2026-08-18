import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = resolve(root, "..");

test("tracking platform embeds a permission-gated native Carrier Agent view", async () => {
  const [html, app, workbench] = await Promise.all([
    readFile(resolve(root, "public/index.html"), "utf8"),
    readFile(resolve(root, "public/app.js"), "utf8"),
    readFile(resolve(root, "public/carrier-agent-workbench.js"), "utf8")
  ]);

  assert.match(html, /id="carrier-agent-nav-item"[\s\S]*data-view-target="carrier-agent"[\s\S]*hidden/);
  assert.match(html, /id="carrier-agent-view"[\s\S]*data-view="carrier-agent"/);
  assert.match(html, /src="\.\/carrier-agent-workbench\.js"/);
  assert.match(html, /id="carrier-agent-service-state"[\s\S]*role="status"[\s\S]*aria-live="polite"/);
  assert.match(html, /id="carrier-agent-run-state"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /id="carrier-agent-retry"[\s\S]*hidden/);
  assert.match(html, /id="carrier-agent-reference"[\s\S]*maxlength="40"[\s\S]*pattern="\^\[A-Za-z0-9\]\[A-Za-z0-9\._\/-\]\{3,39\}\$"/);
  assert.doesNotMatch(html, /<iframe[^>]+carrier-agent/i);

  assert.match(app, /function canUseCarrierAgent\([\s\S]*role === "BUSINESS" \|\| role === "ADMIN"/);
  assert.match(app, /\["overview", "shipments", "tracking", "carrier-agent", "profile"\]/);
  assert.match(app, /nextView === "carrier-agent" && !canUseCarrierAgent\(\)/);

  assert.match(workbench, /const API_ROOT = "\/api\/business\/carrier-agent"/);
  assert.match(workbench, /"X-Auth-Token": requestToken/);
  assert.match(workbench, /requestJson\("\/carriers",/);
  assert.match(workbench, /safeHttpUrl/);
  assert.match(workbench, /\.textContent =/);
  assert.doesNotMatch(workbench, /\/tracking\/api\//);
  assert.doesNotMatch(workbench, /127\.0\.0\.1:4317|localhost:4317/);
});

test("embedded workbench uses a compact business layout with accessible motion and form grouping", async () => {
  const [html, styles, workbench] = await Promise.all([
    readFile(resolve(root, "public/index.html"), "utf8"),
    readFile(resolve(root, "public/styles.css"), "utf8"),
    readFile(resolve(root, "public/carrier-agent-workbench.js"), "utf8")
  ]);

  assert.match(html, /class="carrier-agent-form-group carrier-agent-field-wide"/);
  assert.match(html, /<legend data-agent-i18n="referenceGroup">/);
  assert.match(html, /data-agent-i18n="coverageValue">13 carriers/);
  assert.match(html, /data-agent-i18n="normalizedRecord"/);
  assert.doesNotMatch(html, />DOM<|>VISION<|SCHEMA V1\.0|CARRIER BROWSER AGENT/);

  assert.match(styles, /\.carrier-agent-hero[\s\S]*border-top: 3px solid var\(--carrier-agent-navy\)/);
  assert.match(styles, /\.carrier-agent-actions button:focus-visible/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(styles, /@media \(max-width: 460px\)/);
  assert.match(styles, /\.carrier-agent-events li\.is-empty[\s\S]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(workbench, /referenceHelp: "请按运输单据原样录入/);
  assert.match(workbench, /browserNote: "查询将访问船司官方公开页面/);
  assert.match(workbench, /renderEvents\(Array\.isArray\(currentRun\?\.events\) \? currentRun\.events : \[\]\)/);
});

test("workbench guards asynchronous run state and keeps failed polling recoverable", async () => {
  const workbench = await readFile(resolve(root, "public/carrier-agent-workbench.js"), "utf8");

  assert.match(workbench, /let authEpoch = 0/);
  assert.match(workbench, /let runEpoch = 0/);
  assert.match(workbench, /new AbortController\(\)/);
  assert.match(workbench, /isCurrentRunRequest\(context, runId\)/);
  assert.match(workbench, /else renderEmptyResult\(\)/);
  assert.match(workbench, /POLL_RETRY_LIMIT/);
  assert.match(workbench, /pollingPaused = true/);
  assert.match(workbench, /function retryPoll\(\)/);
  assert.match(workbench, /response\.status === 401[\s\S]*handleSessionExpired/);
  assert.match(workbench, /elements\.customUrl\.required = custom/);
  assert.match(workbench, /!safeHttpUrl\(elements\.customUrl\.value\.trim\(\)\)/);
  assert.match(workbench, /payload\.customUrl = elements\.customUrl\.value\.trim\(\)/);

  const pollBlock = workbench.slice(
    workbench.indexOf("async function pollRun()"),
    workbench.indexOf("async function cancelRun()")
  );
  assert.doesNotMatch(pollBlock, /catch \(error\)[\s\S]*activeRunId = ""/);
});

test("Vue Agent entries derive the embedded hash from the configured tracking URL", async () => {
  const [portal, agentPage] = await Promise.all([
    readFile(resolve(repositoryRoot, "frontend/src/components/WorkbenchPortal.vue"), "utf8"),
    readFile(resolve(repositoryRoot, "frontend/src/components/CarrierAgentPage.vue"), "utf8")
  ]);

  for (const source of [portal, agentPage]) {
    assert.match(source, /VITE_TRACKING_WORKBENCH_URL/);
    assert.match(source, /new URL\(baseUrl, window\.location\.origin\)/);
    assert.match(source, /url\.hash = "carrier-agent"/);
    assert.doesNotMatch(source, /href="\/tracking\/#carrier-agent"/);
  }
  assert.match(agentPage, /const submitting = ref\(false\)/);
  assert.match(agentPage, /const pollingPaused = ref\(false\)/);
  assert.match(agentPage, /pollFailureCount\.value <= POLL_RETRY_LIMIT/);
  assert.match(agentPage, /function retryPoll\(\)/);
  assert.match(agentPage, /maxlength="40"/);
  assert.match(agentPage, /pattern="\^\[A-Za-z0-9\]\[A-Za-z0-9\._\/-\]\{3,39\}\$"/);
  assert.match(agentPage, /v-model\.trim="form\.customUrl"[^>]*required/);
  assert.match(agentPage, /if \(!isHttpUrl\(form\.customUrl\)\)/);
  assert.match(agentPage, /payload\.customUrl = form\.customUrl/);
});

test("workbench prepares all thirteen carriers without presetting a business reference", async () => {
  const [html, workbench, agentPage] = await Promise.all([
    readFile(resolve(root, "public/index.html"), "utf8"),
    readFile(resolve(root, "public/carrier-agent-workbench.js"), "utf8"),
    readFile(resolve(repositoryRoot, "frontend/src/components/CarrierAgentPage.vue"), "utf8")
  ]);
  for (const code of [
    "MAERSK", "OOCL", "CMA", "COSCO", "HAPAG_LLOYD", "MSC",
    "MATSON", "ONE", "HMM", "EVERGREEN", "YANG_MING", "WAN_HAI", "ZIM"
  ]) {
    assert.match(workbench, new RegExp(`code: "${code}"`));
  }
  const embeddedReferenceInput = html.match(/<input\b[^>]*\bid="carrier-agent-reference"[^>]*>/)?.[0] || "";
  assert.ok(embeddedReferenceInput);
  assert.doesNotMatch(embeddedReferenceInput, /\svalue\s*=/i);
  assert.doesNotMatch(workbench, /elements\.reference\.value\s*=\s*["'][^"']/);
  assert.match(agentPage, /reference:\s*""/);
});
