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

test("embedded workbench uses a chat-first business layout with accessible controls", async () => {
  const [html, styles, workbench] = await Promise.all([
    readFile(resolve(root, "public/index.html"), "utf8"),
    readFile(resolve(root, "public/carrier-agent-chat.css"), "utf8"),
    readFile(resolve(root, "public/carrier-agent-workbench.js"), "utf8")
  ]);

  assert.match(html, /href="\.\/carrier-agent-chat\.css"/);
  assert.match(html, /class="carrier-agent-chat-shell"/);
  assert.match(html, /id="carrier-agent-new-conversation"/);
  assert.match(html, /id="carrier-agent-command"[\s\S]*<\/textarea>/);
  assert.match(html, /id="carrier-agent-demo"/);
  assert.match(html, /id="carrier-agent-trace"[\s\S]*id="carrier-agent-events"/);
  assert.match(html, /class="carrier-agent-result-pane"/);
  assert.match(html, /class="carrier-agent-form-group carrier-agent-field-wide"/);
  assert.match(html, /<legend data-agent-i18n="referenceGroup">/);
  assert.match(html, /data-agent-i18n="normalizedRecord"/);
  assert.doesNotMatch(html, />DOM<|>VISION<|SCHEMA V1\.0|CARRIER BROWSER AGENT/);
  assert.doesNotMatch(html, /chain[ -]of[ -]thought|hidden reasoning|private reasoning/i);

  assert.match(styles, /\.carrier-agent-chat-shell[\s\S]*grid-template-columns:/);
  assert.match(styles, /\.carrier-agent-session-rail[\s\S]*background: #132b40/);
  assert.match(styles, /\.carrier-agent-composer[\s\S]*box-shadow:/);
  assert.match(styles, /\.carrier-agent-composer :focus-visible/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(styles, /@media \(max-width: 720px\)/);
  assert.match(styles, /\.carrier-agent-events li\.is-tool-call > i/);
  assert.match(workbench, /welcomeMessage: "告诉我船司以及提单号/);
  assert.match(workbench, /traceSafe: "仅展示公开消息与工具步骤"/);
  assert.match(workbench, /renderEvents\(Array\.isArray\(currentRun\?\.events\) \? currentRun\.events : \[\]\)/);
});

test("chat commands become structured requests and typed traces stay safe to render", async () => {
  const workbench = await readFile(resolve(root, "public/carrier-agent-workbench.js"), "utf8");

  assert.match(workbench, /function parseTrackingCommand\(value\)/);
  assert.match(workbench, /function commandIncludesAlias\(normalizedMessage, alias\)/);
  assert.match(workbench, /references\.length === 1/);
  assert.match(workbench, /parsed\.ambiguous/);
  assert.match(workbench, /\["ONE", \["OCEAN NETWORK EXPRESS"/);
  assert.match(workbench, /提单[\s\S]*BILL_OF_LADING/);
  assert.match(workbench, /订舱[\s\S]*BOOKING/);
  assert.match(workbench, /箱号[\s\S]*CONTAINER/);
  assert.match(workbench, /const payload = \{[\s\S]*carrier: elements\.carrier\.value,[\s\S]*referenceType: elements\.referenceType\.value,[\s\S]*reference: elements\.reference\.value\.trim\(\)/);
  assert.doesNotMatch(workbench, /payload\.(?:message|userMessage|prompt)\s*=/);
  assert.match(workbench, /reference: "LABBOOKING123",[\s\S]*demo: true/);
  assert.match(workbench, /function isPrivateReasoningEvent\(entry\)/);
  assert.match(workbench, /"CHAIN_OF_THOUGHT"/);
  assert.match(workbench, /pre\.textContent = JSON\.stringify\(safeData, null, 2\)/);
  assert.match(workbench, /thinking\|reasoning\|chain\.\?of\.\?thought/);
  assert.doesNotMatch(workbench, /\.innerHTML\s*=/);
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

test("Vue Agent entry lives in the permission-gated business management panel", async () => {
  const [portal, agentPage, businessPage] = await Promise.all([
    readFile(resolve(repositoryRoot, "frontend/src/components/WorkbenchPortal.vue"), "utf8"),
    readFile(resolve(repositoryRoot, "frontend/src/components/CarrierAgentPage.vue"), "utf8"),
    readFile(resolve(repositoryRoot, "frontend/src/components/BusinessCustomerPage.vue"), "utf8")
  ]);

  assert.match(portal, /to="\/customers\?section=carrier-agent"/);
  assert.doesNotMatch(portal, /embeddedAgentWorkbenchUrl/);
  assert.match(agentPage, /VITE_TRACKING_WORKBENCH_URL/);
  assert.match(agentPage, /new URL\(baseUrl, window\.location\.origin\)/);
  assert.match(agentPage, /url\.hash = "carrier-agent"/);
  assert.doesNotMatch(agentPage, /href="\/tracking\/#carrier-agent"/);
  assert.match(agentPage, /embedded:\s*\{ type: Boolean, default: false \}/);
  assert.match(agentPage, /class="agent-workbench" :class="\{ 'is-embedded': embedded \}"/);

  assert.match(businessPage, /v-if="isManager"[^>]*menuItem === 'carrier-agent'/);
  assert.match(businessPage, /v-if="agentVisited"[\s\S]*v-show="menuItem === 'carrier-agent'"[\s\S]*<CarrierAgentPage[\s\S]*embedded/);
  assert.match(businessPage, /if \(item === "carrier-agent"\) agentVisited\.value = true/);
  assert.match(businessPage, /\["overview", "customers", "shipments", "carrier-agent", "agents", "handover"\]/);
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
