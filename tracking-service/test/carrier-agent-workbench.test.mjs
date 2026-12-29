import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = resolve(root, "..");

test("tracking platform no longer exposes the standalone Carrier Agent view", async () => {
  const [html, app, workbench] = await Promise.all([
    readFile(resolve(root, "public/index.html"), "utf8"),
    readFile(resolve(root, "public/app.js"), "utf8"),
    readFile(resolve(root, "public/carrier-agent-workbench.js"), "utf8")
  ]);

  assert.doesNotMatch(html, /id="carrier-agent-nav-item"|data-view-target="carrier-agent"/);
  assert.doesNotMatch(html, /id="carrier-agent-view"|data-view="carrier-agent"/);
  assert.doesNotMatch(html, /src="\.\/carrier-agent-workbench\.js"/);
  assert.doesNotMatch(html, /href="\.\/carrier-agent-chat\.css"/);
  assert.doesNotMatch(html, /carrier-agent-(?:chat-shell|form|result-pane)/);
  assert.doesNotMatch(html, /<iframe[^>]+carrier-agent/i);

  assert.doesNotMatch(app, /function canUseCarrierAgent\(/);
  assert.doesNotMatch(app, /\["overview", "shipments", "tracking", "carrier-agent", "profile"\]/);
  assert.match(app, /requestedView && requestedView !== nextView[\s\S]*showView\(nextView, \{ updateLocation: true \}\)/);

  assert.match(workbench, /const API_ROOT = "\/api\/business\/carrier-agent"/);
  assert.match(workbench, /"X-Auth-Token": requestToken/);
  assert.match(workbench, /requestJson\("\/carriers",/);
  assert.match(workbench, /safeHttpUrl/);
  assert.match(workbench, /\.textContent =/);
  assert.doesNotMatch(workbench, /\/tracking\/api\//);
  assert.doesNotMatch(workbench, /127\.0\.0\.1:4317|localhost:4317/);
});

test("retired standalone workbench assets remain inert and preserve their safe API contract", async () => {
  const [styles, workbench] = await Promise.all([
    readFile(resolve(root, "public/carrier-agent-chat.css"), "utf8"),
    readFile(resolve(root, "public/carrier-agent-workbench.js"), "utf8")
  ]);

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
  const [portal, agentPage, businessPage, router, operationsEntry, applicationEntry] = await Promise.all([
    readFile(resolve(repositoryRoot, "frontend/src/components/WorkbenchPortal.vue"), "utf8"),
    readFile(resolve(repositoryRoot, "frontend/src/components/CarrierAgentPage.vue"), "utf8"),
    readFile(resolve(repositoryRoot, "frontend/src/components/BusinessCustomerPage.vue"), "utf8"),
    readFile(resolve(repositoryRoot, "frontend/src/router.js"), "utf8"),
    readFile(resolve(repositoryRoot, "frontend/src/OperationsEntry.vue"), "utf8"),
    readFile(resolve(repositoryRoot, "frontend/src/ApplicationEntry.vue"), "utf8")
  ]);

  assert.match(portal, /to="\/customers\?section=carrier-agent"/);
  assert.doesNotMatch(portal, /embeddedAgentWorkbenchUrl/);
  assert.doesNotMatch(agentPage, /VITE_TRACKING_WORKBENCH_URL|embeddedAgentWorkbenchUrl|carrierAgentUrl\(/);
  assert.doesNotMatch(agentPage, /\/tracking\/#carrier-agent|openClassic/);
  assert.match(agentPage, /embedded:\s*\{ type: Boolean, default: false \}/);
  assert.match(agentPage, /class="agent-workbench" :class="\{ 'is-embedded': embedded \}"/);

  assert.match(businessPage, /v-if="isManager"[^>]*menuItem === 'carrier-agent'/);
  assert.match(businessPage, /v-if="agentVisited"[\s\S]*v-show="menuItem === 'carrier-agent'"[\s\S]*<CarrierAgentPage[\s\S]*embedded/);
  assert.match(businessPage, /if \(item === "carrier-agent"\) agentVisited\.value = true/);
  assert.match(businessPage, /\["overview", "customers", "shipments", "carrier-agent", "agents", "handover"\]/);
  assert.match(router, /path: "\/carrier-agent", redirect: "\/customers\?section=carrier-agent"/);
  assert.doesNotMatch(operationsEntry, /activePage === ['"]carrier-agent['"]|loadCarrierAgentPage|const CarrierAgentPage/);
  assert.doesNotMatch(applicationEntry, /operationsRoutes = new Set\([^\n]*carrier-agent/);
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

test("Vue Agent execution area renders a redacted public audit trail with protected screenshots", async () => {
  const [agentPage, api, apiClient, authSession, messages] = await Promise.all([
    readFile(resolve(repositoryRoot, "frontend/src/components/CarrierAgentPage.vue"), "utf8"),
    readFile(resolve(repositoryRoot, "frontend/src/services/carrierAgentApi.js"), "utf8"),
    readFile(resolve(repositoryRoot, "frontend/src/services/apiClient.js"), "utf8"),
    readFile(resolve(repositoryRoot, "frontend/src/services/authSession.js"), "utf8"),
    readFile(resolve(repositoryRoot, "frontend/src/i18n/messages.js"), "utf8")
  ]);

  assert.match(agentPage, /class="agent-audit-card"/);
  for (const field of [
    "decisionSummary", "toolName", "toolCallId", "toolInput", "toolOutput",
    "durationMs", "outcome", "attachments", "artifactId", "stage", "rationale",
    "action", "observation", "nextStep", "retry"
  ]) {
    assert.match(agentPage, new RegExp(`\\b${field}\\b`));
  }
  assert.match(agentPage, /source\.decisionSummary \?\? source\.summary \?\? source\.message/);
  assert.match(agentPage, /source\.toolOutput \?\? source\.output \?\? source\.result \?\? source\.data/);
  assert.match(agentPage, /PRIVATE_EVENT_PATTERN/);
  assert.match(agentPage, /BASE64_PAYLOAD_PATTERN/);
  assert.match(agentPage, /isRawContentKey/);
  assert.match(agentPage, /fetchCarrierAgentArtifact\(runId, artifactId\)/);
  assert.match(agentPage, /response\.blob\(\)/);
  assert.match(agentPage, /URL\.createObjectURL\(blob\)/);
  assert.match(agentPage, /URL\.revokeObjectURL\(url\)/);
  assert.match(agentPage, /ARTIFACT_RETRY_DELAYS_MS = \[1_500, 3_000, 6_000\]/);
  assert.match(agentPage, /function scheduleArtifactRetry\(/);
  assert.match(agentPage, /artifactRetryTimers\.has\(key\)/);
  assert.match(agentPage, /for \(const timer of artifactRetryTimers\.values\(\)\) window\.clearTimeout\(timer\)/);
  assert.match(agentPage, /@click="retryAuditAttachment\(attachment\)"/);
  assert.match(agentPage, /artifactIdFromAuditUrl/);
  assert.match(agentPage, /url\.origin !== origin/);
  assert.match(agentPage, /\/api\/business\/carrier-agent\/runs\/\$\{encodeURIComponent\(runId\)\}\/artifacts\//);
  assert.match(agentPage, /const url = managedUrl/);
  assert.match(agentPage, /hasDecisionSummary[^\n]*source\.decisionSummary/);
  assert.match(agentPage, /class="agent-audit-reasoning"/);
  assert.match(agentPage, /function normalizeAuditRetry\(/);
  assert.match(agentPage, /value: sanitizeAuditValue\(source\[key\], key\)/);
  assert.match(agentPage, /sanitizeAuditValue\(value\.reason, "reason"\)/);
  assert.match(agentPage, /htmlTags\.length >= 1/);
  assert.match(agentPage, /TOKEN_LIKE_PATTERN/);
  assert.match(agentPage, /visibleText\|elements\|rawDOM\|outerHTML\|innerHTML/);
  assert.match(agentPage, /function maskEmbeddedAuditReferences\(/);
  assert.match(agentPage, /function safeDisplayUrl[\s\S]*?return url\.origin;/);
  assert.match(agentPage, /auditStageLabel\(stage\)/);
  assert.doesNotMatch(agentPage, /\bv-html\b|\.innerHTML\s*=/);
  assert.doesNotMatch(agentPage, /VITE_TRACKING_WORKBENCH_URL|\/tracking\/#carrier-agent/);

  assert.match(api, /fetchWithApiFallback/);
  assert.match(api, /runs\/\$\{encodeURIComponent\(runId\)\}\/artifacts\/\$\{encodeURIComponent\(artifactId\)\}/);
  assert.match(apiClient, /headers:\s*\{ \.\.\.authHeaders\(\), \.\.\.\(options\.headers \|\| \{\}\) \}/);
  assert.match(authSession, /"X-Auth-Token": token/);
  assert.match(messages, /auditDecision:\s*"决策摘要"/);
  assert.match(messages, /auditRationale:\s*"判断依据（公开）"/);
  assert.match(messages, /auditObservation:\s*"观察结果"/);
  assert.match(messages, /auditNextStep:\s*"下一步"/);
  assert.match(messages, /auditRetryPlan:\s*"重试策略"/);
  assert.match(messages, /auditRedacted:/);
  assert.match(messages, /auditAttachmentFailed:/);
  assert.match(messages, /auditAttachmentRetrying:/);
  assert.match(messages, /auditAttachmentRetry:/);

  const retryBlock = agentPage.slice(
    agentPage.indexOf("function retryAuditAttachment("),
    agentPage.indexOf("function cancelArtifactRetry(")
  );
  assert.match(retryBlock, /beginArtifactLoad\(runId, artifactId, key, artifactEpoch\)/);
  assert.doesNotMatch(retryBlock, /hydrateArtifactPreviews|startRun|createCarrierAgentRun/);
});

test("workbench prepares all thirteen carriers without presetting a business reference", async () => {
  const [workbench, agentPage] = await Promise.all([
    readFile(resolve(root, "public/carrier-agent-workbench.js"), "utf8"),
    readFile(resolve(repositoryRoot, "frontend/src/components/CarrierAgentPage.vue"), "utf8")
  ]);
  for (const code of [
    "MAERSK", "OOCL", "CMA", "COSCO", "HAPAG_LLOYD", "MSC",
    "MATSON", "ONE", "HMM", "EVERGREEN", "YANG_MING", "WAN_HAI", "ZIM"
  ]) {
    assert.match(workbench, new RegExp(`code: "${code}"`));
  }
  assert.doesNotMatch(workbench, /elements\.reference\.value\s*=\s*["'][^"']/);
  assert.match(agentPage, /reference:\s*""/);
});
