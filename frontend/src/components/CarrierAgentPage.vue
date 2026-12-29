<template>
  <main class="agent-workbench" :class="{ 'is-embedded': embedded }">
    <header v-if="!embedded" class="agent-topbar">
      <RouterLink class="agent-brand" to="/workbenches" :aria-label="t('carrierAgent.back')">
        <span class="agent-brand-mark">AI</span>
        <span>
          <strong>LogisticsPlus</strong>
          <small>{{ t("carrierAgent.productLine") }}</small>
        </span>
      </RouterLink>

      <div class="agent-topbar-actions">
        <span class="agent-runtime" :data-state="serviceState" role="status" aria-live="polite" aria-atomic="true">
          <i aria-hidden="true"></i>
          <span class="agent-runtime-label agent-runtime-label--checking">{{ t("carrierAgent.serviceChecking") }}</span>
          <span class="agent-runtime-label agent-runtime-label--online">{{ t("carrierAgent.serviceOnline") }}</span>
          <span class="agent-runtime-label agent-runtime-label--offline">{{ t("carrierAgent.serviceOffline") }}</span>
        </span>
        <LanguageSwitcher />
        <button class="agent-message-button" type="button" @click="emit('open-announcements')">
          {{ t("carrierAgent.messages") }}
          <b v-if="announcementCount">{{ announcementCount > 99 ? "99+" : announcementCount }}</b>
        </button>
        <div class="agent-user">
          <span>{{ userInitial }}</span>
          <div><strong>{{ displayName }}</strong><small>{{ roleLabel }}</small></div>
        </div>
        <button class="agent-logout" type="button" @click="emit('logout')">{{ t("portal.logout") }}</button>
      </div>
    </header>

    <section class="agent-shell">
      <div v-if="!embedded" class="agent-breadcrumbs">
        <RouterLink to="/workbenches">{{ t("carrierAgent.workbenches") }}</RouterLink>
        <span>/</span>
        <strong>{{ t("carrierAgent.pageTitle") }}</strong>
      </div>

      <section v-if="!embedded" class="agent-hero">
        <div>
          <p>{{ t("carrierAgent.eyebrow") }}</p>
          <h1>{{ t("carrierAgent.title") }}</h1>
          <span>{{ t("carrierAgent.description") }}</span>
        </div>
        <aside>
          <small>{{ t("carrierAgent.previewLabel") }}</small>
          <strong>{{ t("carrierAgent.previewTitle") }}</strong>
          <p>{{ t("carrierAgent.previewNote") }}</p>
        </aside>
      </section>

      <section v-else class="agent-embedded-header">
        <div>
          <p>{{ t("carrierAgent.eyebrow") }}</p>
          <h1>{{ t("carrierAgent.title") }}</h1>
          <span>{{ t("carrierAgent.description") }}</span>
        </div>
        <span class="agent-runtime agent-runtime--embedded" :data-state="serviceState" role="status" aria-live="polite" aria-atomic="true">
          <i aria-hidden="true"></i>
          <span class="agent-runtime-label agent-runtime-label--checking">{{ t("carrierAgent.serviceChecking") }}</span>
          <span class="agent-runtime-label agent-runtime-label--online">{{ t("carrierAgent.serviceOnline") }}</span>
          <span class="agent-runtime-label agent-runtime-label--offline">{{ t("carrierAgent.serviceOffline") }}</span>
        </span>
      </section>

      <section class="agent-grid">
        <article class="agent-panel agent-query-panel">
          <div class="agent-panel-heading">
            <span><small>01</small><strong>{{ t("carrierAgent.queryTitle") }}</strong></span>
            <b>{{ t("carrierAgent.privateRoute") }}</b>
          </div>

          <form class="agent-form" @submit.prevent="startRun">
            <label>
              <span>{{ t("carrierAgent.carrier") }}</span>
              <select v-model="form.carrier">
                <option v-for="option in carrierOptions" :key="option.value" :value="option.value">
                  {{ option.label }}
                </option>
              </select>
            </label>
            <label>
              <span>{{ t("carrierAgent.referenceType") }}</span>
              <select v-model="form.referenceType">
                <option value="BOOKING">{{ t("carrierAgent.booking") }}</option>
                <option value="BILL_OF_LADING">{{ t("carrierAgent.billOfLading") }}</option>
                <option value="CONTAINER">{{ t("carrierAgent.container") }}</option>
                <option value="AUTO">{{ t("carrierAgent.autoDetect") }}</option>
              </select>
            </label>
            <label class="agent-field-wide">
              <span>{{ t("carrierAgent.reference") }}</span>
              <input
                v-model.trim="form.reference"
                 autocomplete="off"
                 minlength="4"
                 maxlength="40"
                 pattern="^[A-Za-z0-9][A-Za-z0-9._/-]{3,39}$"
                 :placeholder="t('carrierAgent.referencePlaceholder')"
                 :title="t('carrierAgent.referenceFormat')"
                 required
              />
            </label>
            <template v-if="form.carrier === 'OTHER'">
              <label>
                <span>{{ t("carrierAgent.otherCarrier") }}</span>
                <input v-model.trim="form.carrierName" maxlength="160" :placeholder="t('carrierAgent.otherCarrierPlaceholder')" required />
              </label>
              <label>
                <span>{{ t("carrierAgent.officialUrl") }}</span>
                <input v-model.trim="form.customUrl" type="url" maxlength="2048" placeholder="https://carrier.example/track" required />
              </label>
            </template>

            <div class="agent-browser-note agent-field-wide">
              <span class="agent-browser-icon" aria-hidden="true">◎</span>
              <div>
                <strong>{{ t("carrierAgent.browserTitle") }}</strong>
                <p>{{ t("carrierAgent.browserNote") }}</p>
              </div>
            </div>

            <p v-if="errorMessage" class="agent-error agent-field-wide" role="alert">{{ errorMessage }}</p>
            <div class="agent-form-actions agent-field-wide">
              <button class="agent-primary" type="submit" :disabled="busy || form.reference.length < 4">
                {{ busy ? t("carrierAgent.running") : t("carrierAgent.start") }}
              </button>
              <button class="agent-secondary" type="button" :disabled="!activeRun || cancelling" @click="cancelRun">
                {{ t("carrierAgent.cancel") }}
              </button>
              <button v-if="pollingPaused" class="agent-secondary" type="button" @click="retryPoll">
                {{ t("carrierAgent.retryStatus") }}
              </button>
            </div>
          </form>
        </article>

        <article class="agent-panel agent-status-panel">
          <div class="agent-panel-heading">
            <span><small>02</small><strong>{{ t("carrierAgent.executionTitle") }}</strong></span>
            <b class="agent-state-badge" :data-state="run?.state || 'IDLE'" role="status" aria-live="polite" aria-atomic="true">{{ run?.state || "IDLE" }}</b>
          </div>
          <template v-if="auditEvents.length">
            <div class="agent-audit-overview" :aria-label="t('carrierAgent.auditOverview')">
              <dl>
                <div v-for="item in auditStats" :key="item.label">
                  <dt>{{ item.label }}</dt>
                  <dd>{{ item.value }}</dd>
                </div>
              </dl>
              <p>{{ t("carrierAgent.auditPublicOnly") }}</p>
            </div>

            <ol class="agent-events">
              <li v-for="event in auditEvents" :key="event.key">
                <div class="agent-event-rail">
                  <time>{{ formatTime(event.at) }}</time>
                  <i aria-hidden="true"></i>
                </div>
                <article class="agent-audit-card" :data-tone="event.tone">
                  <header>
                    <div class="agent-audit-title">
                      <span>{{ event.kindLabel }}</span>
                      <small v-if="event.turnLabel">{{ event.turnLabel }}</small>
                      <small v-if="event.stageLabel" class="agent-audit-stage">{{ event.stageLabel }}</small>
                      <strong>{{ event.title }}</strong>
                    </div>
                    <div class="agent-audit-meta">
                      <b v-if="event.status" :data-tone="event.tone">{{ event.status }}</b>
                      <time v-if="event.duration">{{ event.duration }}</time>
                    </div>
                  </header>

                  <div v-if="event.summary" class="agent-audit-summary">
                    <strong v-if="event.hasDecisionSummary">{{ t("carrierAgent.auditDecision") }}</strong>
                    <p>{{ event.summary }}</p>
                  </div>

                  <dl v-if="event.reasoningSteps.length" class="agent-audit-reasoning">
                    <div v-for="step in event.reasoningSteps" :key="step.key" :data-step="step.key">
                      <dt>{{ step.label }}</dt>
                      <dd>{{ step.value }}</dd>
                    </div>
                  </dl>

                  <div v-if="event.retry" class="agent-audit-retry" :data-retry="event.retry.willRetry ? 'yes' : 'no'">
                    <strong>{{ t("carrierAgent.auditRetryPlan") }}</strong>
                    <span>{{ event.retry.summary }}</span>
                    <small v-if="event.retry.detail">{{ event.retry.detail }}</small>
                  </div>

                  <dl v-if="event.tool || event.callId" class="agent-audit-tool">
                    <div v-if="event.tool">
                      <dt>{{ t("carrierAgent.auditTool") }}</dt>
                      <dd><code>{{ event.tool }}</code></dd>
                    </div>
                    <div v-if="event.callId">
                      <dt>{{ t("carrierAgent.auditCallId") }}</dt>
                      <dd><code>{{ event.callId }}</code></dd>
                    </div>
                  </dl>

                  <div v-if="event.inputDetails.length || event.outputDetails.length" class="agent-audit-details">
                    <section v-if="event.inputDetails.length">
                      <h3>{{ t("carrierAgent.auditInput") }}</h3>
                      <dl>
                        <div v-for="detail in event.inputDetails" :key="detail.id">
                          <dt>{{ detail.key }}</dt>
                          <dd>{{ detail.value }}</dd>
                        </div>
                      </dl>
                    </section>
                    <section v-if="event.outputDetails.length">
                      <h3>{{ t("carrierAgent.auditOutput") }}</h3>
                      <dl>
                        <div v-for="detail in event.outputDetails" :key="detail.id">
                          <dt>{{ detail.key }}</dt>
                          <dd>{{ detail.value }}</dd>
                        </div>
                      </dl>
                    </section>
                  </div>

                  <section v-if="event.attachments.length" class="agent-audit-attachments">
                    <h3>{{ t("carrierAgent.auditAttachments") }}</h3>
                    <ul>
                      <li v-for="attachment in event.attachments" :key="attachment.key">
                        <button
                          v-if="attachment.previewable && attachment.url"
                          type="button"
                          @click="openAuditAttachment(attachment)"
                        >
                          <img
                            :src="attachment.url"
                            :alt="attachment.label"
                            loading="lazy"
                            referrerpolicy="no-referrer"
                          />
                          <span>{{ attachment.label }}</span>
                          <small>{{ t("carrierAgent.auditEnlarge") }}</small>
                        </button>
                        <button
                          v-else-if="attachment.previewable && attachment.state === 'failed'"
                          class="agent-audit-attachment-state agent-audit-attachment-retry"
                          data-state="failed"
                          type="button"
                          @click="retryAuditAttachment(attachment)"
                        >
                          <span>{{ attachment.label }}</span>
                          <small>{{ attachment.stateLabel }}</small>
                          <b>{{ t("carrierAgent.auditAttachmentRetry") }}</b>
                        </button>
                        <div v-else class="agent-audit-attachment-state" :data-state="attachment.state">
                          <span>{{ attachment.label }}</span>
                          <small>{{ attachment.stateLabel }}</small>
                        </div>
                      </li>
                    </ul>
                  </section>
                </article>
              </li>
            </ol>
          </template>
          <div v-else class="agent-empty">
            <span>↗</span>
            <strong>{{ t("carrierAgent.waitingTitle") }}</strong>
            <p>{{ t("carrierAgent.waitingNote") }}</p>
          </div>
        </article>
      </section>

      <article class="agent-panel agent-result-panel">
        <div class="agent-panel-heading">
          <span><small>03</small><strong>{{ t("carrierAgent.resultTitle") }}</strong></span>
          <b>{{ result?.schemaVersion ? `schema v${result.schemaVersion}` : t("carrierAgent.noResult") }}</b>
        </div>

        <div v-if="result" class="agent-result-content">
          <section class="agent-result-summary">
            <div class="agent-result-status" :data-status="result.status">
              <small>{{ t("carrierAgent.resultStatus") }}</small>
              <strong>{{ result.status }}</strong>
              <p>{{ result.note || t("carrierAgent.evidenceBacked") }}</p>
            </div>
            <dl>
              <div><dt>{{ t("carrierAgent.resultCarrier") }}</dt><dd>{{ result.carrier?.name || result.carrier?.code || "—" }}</dd></div>
              <div><dt>{{ t("carrierAgent.resultReference") }}</dt><dd>{{ result.query?.reference || "—" }}</dd></div>
              <div><dt>{{ t("carrierAgent.resultRoute") }}</dt><dd>{{ routeSummary }}</dd></div>
              <div><dt>ETA</dt><dd>{{ formatDateTime(result.shipment?.eta) }}</dd></div>
              <div><dt>{{ t("carrierAgent.resultContainers") }}</dt><dd>{{ result.containers?.length || 0 }}</dd></div>
              <div><dt>{{ t("carrierAgent.resultEvidence") }}</dt><dd>{{ result.evidence?.length || 0 }}</dd></div>
            </dl>
          </section>

          <div class="agent-detail-grid">
            <section>
              <h2>{{ t("carrierAgent.shipmentData") }}</h2>
              <dl class="agent-detail-list">
                <div><dt>{{ t("carrierAgent.booking") }}</dt><dd>{{ result.shipment?.bookingNumber || "—" }}</dd></div>
                <div><dt>{{ t("carrierAgent.billOfLading") }}</dt><dd>{{ result.shipment?.billOfLading || "—" }}</dd></div>
                <div><dt>{{ t("carrierAgent.currentStatus") }}</dt><dd>{{ result.shipment?.status || "—" }}</dd></div>
                <div><dt>{{ t("carrierAgent.vesselVoyage") }}</dt><dd>{{ vesselVoyage }}</dd></div>
              </dl>
            </section>
            <section>
              <h2>{{ t("carrierAgent.evidenceTitle") }}</h2>
              <ul class="agent-evidence-list">
                <li v-for="item in (result.evidence || []).slice(0, 4)" :key="`${item.field}-${item.sourceUrl}`">
                  <span>{{ item.method }}</span>
                  <div><strong>{{ item.field }}</strong><p>{{ item.value }}</p></div>
                </li>
                <li v-if="!result.evidence?.length">{{ t("carrierAgent.noEvidence") }}</li>
              </ul>
            </section>
          </div>

          <details>
            <summary>{{ t("carrierAgent.rawResult") }}</summary>
            <pre>{{ rawResult }}</pre>
          </details>
        </div>

        <div v-else class="agent-empty agent-result-empty">
          <span>{ }</span>
          <strong>{{ t("carrierAgent.noResultTitle") }}</strong>
          <p>{{ t("carrierAgent.noResultNote") }}</p>
        </div>
      </article>
    </section>
  </main>

  <Teleport to="body">
    <div
      v-if="previewAttachment"
      class="agent-audit-lightbox"
      role="dialog"
      aria-modal="true"
      :aria-label="t('carrierAgent.auditScreenshotPreview')"
      @click.self="closeAuditAttachment"
    >
      <section>
        <header>
          <div>
            <small>{{ t("carrierAgent.auditScreenshot") }}</small>
            <strong>{{ previewAttachment.label }}</strong>
          </div>
          <button type="button" :aria-label="t('carrierAgent.auditClosePreview')" @click="closeAuditAttachment">
            {{ t("carrierAgent.auditClose") }}
          </button>
        </header>
        <img :src="previewAttachment.url" :alt="previewAttachment.label" referrerpolicy="no-referrer" />
      </section>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onMounted, onUnmounted, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import LanguageSwitcher from "./LanguageSwitcher.vue";
import { markApiErrorHandled } from "../services/apiClient";
import {
  cancelCarrierAgentRun,
  createCarrierAgentRun,
  fetchCarrierAgentArtifact,
  fetchCarrierAgentHealth,
  fetchCarrierAgentRun
} from "../services/carrierAgentApi";

const props = defineProps({
  currentUser: { type: Object, default: null },
  announcementCount: { type: Number, default: 0 },
  embedded: { type: Boolean, default: false }
});
const emit = defineEmits(["logout", "user-updated", "open-announcements"]);
const { t } = useI18n();
const POLL_RETRY_LIMIT = 4;
const POLL_RETRY_BASE_MS = 1_500;
const PRIVATE_EVENT_PATTERN = /chain[\s_.-]*of[\s_.-]*thought|hidden[\s_.-]*reasoning|private[\s_.-]*reasoning|internal[\s_.-]*reasoning|thinking[\s_.-]*trace/i;
const SENSITIVE_KEY_PATTERN = /password|passwd|passcode|secret|token|authorization|cookie|session|credential|api[\s_.-]*key|captcha|otp|email|phone|address/i;
const REFERENCE_KEY_PATTERN = /reference|booking|bill[\s_.-]*of[\s_.-]*lading|container|(?:^|[_.-])b\/?l(?:$|[_.-])|tracking[\s_.-]*(?:number|no)/i;
const BASE64_PAYLOAD_PATTERN = /[A-Za-z0-9+/]{240,}={0,2}/;
const TOKEN_LIKE_PATTERN = /\b(?:sk|pk|rk|ghp|gho|github_pat|xox[baprs])[-_][A-Za-z0-9_-]{12,}\b|\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]{8,})?\b/i;
const MAX_AUDIT_DETAILS = 8;
const MAX_AUDIT_ATTACHMENTS = 6;
const ARTIFACT_RETRY_DELAYS_MS = [1_500, 3_000, 6_000];

const form = reactive({
  carrier: "AUTO",
  referenceType: "BILL_OF_LADING",
  reference: "",
  carrierName: "",
  customUrl: ""
});
const serviceState = ref("checking");
const run = ref(null);
const errorMessage = ref("");
const submitting = ref(false);
const cancelling = ref(false);
const pollingPaused = ref(false);
const pollFailureCount = ref(0);
const previewAttachment = ref(null);
const artifactPreviewUrls = reactive({});
const artifactFailures = reactive({});
const artifactRetryPending = reactive({});
const artifactLoadKeys = new Set();
const artifactRetryCounts = new Map();
const artifactRetryTimers = new Map();
let pollTimer = null;
let runEpoch = 0;
let artifactEpoch = 0;

const carrierOptions = computed(() => [
  { value: "AUTO", label: t("carrierAgent.autoCarrier") },
  { value: "MAERSK", label: "Maersk" },
  { value: "OOCL", label: "OOCL" },
  { value: "CMA", label: "CMA CGM" },
  { value: "COSCO", label: "COSCO" },
  { value: "HAPAG_LLOYD", label: "Hapag-Lloyd" },
  { value: "MSC", label: "MSC" },
  { value: "MATSON", label: "Matson" },
  { value: "ONE", label: "ONE" },
  { value: "HMM", label: "HMM" },
  { value: "EVERGREEN", label: "Evergreen" },
  { value: "YANG_MING", label: "Yang Ming" },
  { value: "WAN_HAI", label: "Wan Hai" },
  { value: "ZIM", label: "ZIM" },
  { value: "OTHER", label: t("carrierAgent.otherCarrierOption") }
]);
const activeRun = computed(() => ["QUEUED", "RUNNING"].includes(run.value?.state));
const busy = computed(() => submitting.value || cancelling.value || activeRun.value);
const result = computed(() => run.value?.result || null);
const auditEvents = computed(() => normalizeAuditEvents(run.value?.events, run.value?.id));
const auditStats = computed(() => buildAuditStats(auditEvents.value, run.value));
const rawResult = computed(() => JSON.stringify(redactAuditTree(result.value), null, 2) || "{}");
const displayName = computed(() => props.currentUser?.displayName || props.currentUser?.username || t("portal.operator"));
const userInitial = computed(() => displayName.value.slice(0, 1).toUpperCase());
const roleLabel = computed(() => props.currentUser?.role === "ADMIN" ? t("portal.roleAdmin") : t("portal.roleBusiness"));
const routeSummary = computed(() => {
  const shipment = result.value?.shipment;
  if (!shipment?.origin && !shipment?.destination) return "—";
  return `${shipment.origin || "—"} → ${shipment.destination || "—"}`;
});
const vesselVoyage = computed(() => {
  const shipment = result.value?.shipment;
  return [shipment?.vessel, shipment?.voyage].filter(Boolean).join(" / ") || "—";
});

onMounted(() => {
  checkHealth();
  window.addEventListener("keydown", handleAuditKeydown);
});
onUnmounted(() => {
  runEpoch += 1;
  window.clearTimeout(pollTimer);
  window.removeEventListener("keydown", handleAuditKeydown);
  clearArtifactPreviews();
});

async function checkHealth() {
  try {
    const health = await fetchCarrierAgentHealth();
    serviceState.value = health?.ok === false ? "offline" : "online";
  } catch (error) {
    markApiErrorHandled(error);
    serviceState.value = "offline";
  }
}

async function startRun() {
  if (busy.value) return;
  window.clearTimeout(pollTimer);
  errorMessage.value = "";
  pollFailureCount.value = 0;
  pollingPaused.value = false;
  replaceRun(null);
  submitting.value = true;
  const epoch = ++runEpoch;
  const payload = {
    carrier: form.carrier,
    referenceType: form.referenceType,
    reference: form.reference
  };
  if (form.carrier === "OTHER") {
    payload.carrierName = form.carrierName;
    if (!isHttpUrl(form.customUrl)) {
      errorMessage.value = t("carrierAgent.customUrlRequired");
      submitting.value = false;
      return;
    }
    payload.customUrl = form.customUrl;
  }
  try {
    const nextRun = await createCarrierAgentRun(payload);
    if (epoch !== runEpoch) return;
    replaceRun(nextRun);
    serviceState.value = "online";
    if (activeRun.value) schedulePoll();
  } catch (error) {
    if (epoch !== runEpoch) return;
    markApiErrorHandled(error);
    errorMessage.value = error?.message || t("carrierAgent.startFailed");
    if (error?.status >= 500) serviceState.value = "offline";
  } finally {
    if (epoch === runEpoch) submitting.value = false;
  }
}

async function pollRun() {
  const runId = run.value?.id;
  if (!runId || !activeRun.value || pollingPaused.value) return;
  const epoch = runEpoch;
  try {
    const nextRun = await fetchCarrierAgentRun(runId);
    if (epoch !== runEpoch || run.value?.id !== runId) return;
    replaceRun(nextRun);
    pollFailureCount.value = 0;
    pollingPaused.value = false;
    errorMessage.value = "";
    if (activeRun.value) schedulePoll();
  } catch (error) {
    if (epoch !== runEpoch || run.value?.id !== runId) return;
    markApiErrorHandled(error);
    pollFailureCount.value += 1;
    if (pollFailureCount.value <= POLL_RETRY_LIMIT) {
      const delay = Math.min(POLL_RETRY_BASE_MS * (2 ** (pollFailureCount.value - 1)), 12_000);
      errorMessage.value = t("carrierAgent.pollRetrying", { seconds: Math.ceil(delay / 1000) });
      schedulePoll(delay);
    } else {
      pollingPaused.value = true;
      errorMessage.value = t("carrierAgent.pollPaused");
    }
  }
}

function schedulePoll(delay = 1000) {
  window.clearTimeout(pollTimer);
  if (!activeRun.value || pollingPaused.value) return;
  pollTimer = window.setTimeout(pollRun, delay);
}

async function cancelRun() {
  const runId = run.value?.id;
  if (!runId || !activeRun.value || cancelling.value) return;
  window.clearTimeout(pollTimer);
  const epoch = ++runEpoch;
  cancelling.value = true;
  pollingPaused.value = false;
  try {
    const nextRun = await cancelCarrierAgentRun(runId);
    if (epoch !== runEpoch) return;
    replaceRun(nextRun);
    pollFailureCount.value = 0;
    errorMessage.value = "";
  } catch (error) {
    if (epoch !== runEpoch) return;
    markApiErrorHandled(error);
    errorMessage.value = error?.message || t("carrierAgent.cancelFailed");
    pollFailureCount.value = 0;
    if (activeRun.value) schedulePoll();
  } finally {
    if (epoch === runEpoch) cancelling.value = false;
  }
}

function retryPoll() {
  if (!activeRun.value) return;
  pollFailureCount.value = 0;
  pollingPaused.value = false;
  errorMessage.value = "";
  schedulePoll(0);
}

function replaceRun(nextRun) {
  const currentRunId = String(run.value?.id || "");
  const nextRunId = String(nextRun?.id || "");
  if (currentRunId && currentRunId !== nextRunId) clearArtifactPreviews();
  run.value = nextRun;
  if (nextRun) void hydrateArtifactPreviews(nextRun);
}

async function hydrateArtifactPreviews(runSnapshot) {
  const runId = normalizeArtifactSegment(runSnapshot?.id);
  if (!runId || !Array.isArray(runSnapshot?.events)) return;
  const epoch = artifactEpoch;

  for (const entry of runSnapshot.events) {
    if (!entry || typeof entry !== "object" || isPrivateAuditEvent(entry)) continue;
    const attachments = Array.isArray(entry.attachments) ? entry.attachments : [];
    for (const attachment of attachments.slice(0, MAX_AUDIT_ATTACHMENTS)) {
      if (!isPreviewableAttachment(attachment)) continue;
      const artifactId = normalizeArtifactSegment(attachment?.artifactId)
        || artifactIdFromAuditUrl(attachment?.url, runId);
      if (!artifactId) continue;
      const key = artifactCacheKey(runId, artifactId);
      if (artifactPreviewUrls[key] || artifactFailures[key] || artifactLoadKeys.has(key) || artifactRetryTimers.has(key)) continue;
      beginArtifactLoad(runId, artifactId, key, epoch);
    }
  }
}

function beginArtifactLoad(runId, artifactId, key, epoch) {
  if (epoch !== artifactEpoch || String(run.value?.id || "") !== runId) return;
  if (artifactPreviewUrls[key] || artifactLoadKeys.has(key) || artifactRetryTimers.has(key)) return;
  artifactLoadKeys.add(key);
  void loadArtifactPreview(runId, artifactId, key, epoch);
}

async function loadArtifactPreview(runId, artifactId, key, epoch) {
  try {
    const response = await fetchCarrierAgentArtifact(runId, artifactId);
    const contentType = (response.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
    if (!new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]).has(contentType)) {
      throw new Error("INVALID_AUDIT_ARTIFACT");
    }
    const blob = await response.blob();
    const objectUrl = window.URL.createObjectURL(blob);
    if (epoch !== artifactEpoch || String(run.value?.id || "") !== runId) {
      window.URL.revokeObjectURL(objectUrl);
      return;
    }
    artifactPreviewUrls[key] = objectUrl;
    delete artifactFailures[key];
    delete artifactRetryPending[key];
    artifactRetryCounts.delete(key);
  } catch (error) {
    markApiErrorHandled(error);
    if (epoch === artifactEpoch && String(run.value?.id || "") === runId) {
      const retryScheduled = scheduleArtifactRetry(runId, artifactId, key, epoch);
      if (!retryScheduled) artifactFailures[key] = true;
    }
  } finally {
    artifactLoadKeys.delete(key);
  }
}

function scheduleArtifactRetry(runId, artifactId, key, epoch) {
  const usedRetries = artifactRetryCounts.get(key) || 0;
  if (artifactRetryTimers.has(key)) return true;
  if (usedRetries >= ARTIFACT_RETRY_DELAYS_MS.length) return false;
  const retryNumber = usedRetries + 1;
  artifactRetryCounts.set(key, retryNumber);
  artifactRetryPending[key] = retryNumber;
  const timer = window.setTimeout(() => {
    artifactRetryTimers.delete(key);
    delete artifactRetryPending[key];
    if (epoch !== artifactEpoch || String(run.value?.id || "") !== runId) return;
    beginArtifactLoad(runId, artifactId, key, epoch);
  }, ARTIFACT_RETRY_DELAYS_MS[usedRetries]);
  artifactRetryTimers.set(key, timer);
  return true;
}

function retryAuditAttachment(attachment) {
  const runId = normalizeArtifactSegment(run.value?.id);
  const artifactId = normalizeArtifactSegment(attachment?.artifactId);
  if (!runId || !artifactId || !attachment?.previewable) return;
  const key = artifactCacheKey(runId, artifactId);
  cancelArtifactRetry(key);
  delete artifactFailures[key];
  artifactRetryCounts.delete(key);
  beginArtifactLoad(runId, artifactId, key, artifactEpoch);
}

function cancelArtifactRetry(key) {
  const timer = artifactRetryTimers.get(key);
  if (timer !== undefined) window.clearTimeout(timer);
  artifactRetryTimers.delete(key);
  delete artifactRetryPending[key];
}

function clearArtifactPreviews() {
  artifactEpoch += 1;
  previewAttachment.value = null;
  for (const timer of artifactRetryTimers.values()) window.clearTimeout(timer);
  artifactRetryTimers.clear();
  for (const url of Object.values(artifactPreviewUrls)) {
    if (typeof url === "string" && url.startsWith("blob:")) window.URL.revokeObjectURL(url);
  }
  for (const key of Object.keys(artifactPreviewUrls)) delete artifactPreviewUrls[key];
  for (const key of Object.keys(artifactFailures)) delete artifactFailures[key];
  for (const key of Object.keys(artifactRetryPending)) delete artifactRetryPending[key];
  artifactLoadKeys.clear();
  artifactRetryCounts.clear();
}

function normalizeAuditEvents(entries, runIdValue) {
  if (!Array.isArray(entries)) return [];
  const normalizedRunId = normalizeArtifactSegment(runIdValue);
  let inferredTurn = 0;

  return entries.map((entry, index) => {
    const source = typeof entry === "string" ? { message: entry } : entry;
    if (!source || typeof source !== "object" || isPrivateAuditEvent(source)) return null;

    const kind = normalizeAuditKind(source);
    const explicitTurn = normalizePositiveInteger(source.turn ?? source.round ?? source.iteration);
    if (explicitTurn) inferredTurn = Math.max(inferredTurn, explicitTurn);
    if (!explicitTurn && isTurnKind(kind)) inferredTurn += 1;
    const turn = explicitTurn || (isTurnKind(kind) ? inferredTurn : null);
    const rawTool = source.toolName ?? (typeof source.tool === "object" ? source.tool?.name : source.tool);
    const tool = safeToolName(rawTool);
    const status = normalizeAuditStatus(source.outcome ?? source.status);
    const kindLabel = auditKindLabel(kind);
    const title = safePublicText(source.title, "", 140) || tool || kindLabel;
    const summary = safePublicText(
      source.decisionSummary ?? source.summary ?? source.message,
      "",
      640
    );
    const stage = safeCode(source.stage).slice(0, 48);
    const durationMs = normalizeDuration(source.durationMs ?? source.elapsedMs);
    const input = source.toolInput ?? source.input ?? source.arguments ?? source.params;
    const output = source.toolOutput ?? source.output ?? source.result ?? source.data;

    return {
      key: `${safePublicText(source.id ?? source.eventId, "event", 80)}-${index}`,
      kind,
      kindLabel,
      turn,
      turnLabel: turn ? t("carrierAgent.auditTurnNumber", { number: turn }) : "",
      stage,
      stageLabel: auditStageLabel(stage),
      title,
      summary,
      hasDecisionSummary: source.decisionSummary !== undefined && source.decisionSummary !== null,
      reasoningSteps: buildAuditReasoningSteps(source),
      retry: normalizeAuditRetry(source.retry),
      tool,
      callId: safePublicText(source.toolCallId ?? source.callId, "", 96),
      status,
      tone: auditTone(status, kind),
      at: source.at ?? source.timestamp ?? source.createdAt,
      durationMs,
      duration: durationMs === null ? "" : formatAuditDuration(durationMs),
      inputDetails: buildAuditDetailRows(input, "input"),
      outputDetails: buildAuditDetailRows(output, "output"),
      attachments: normalizeAuditAttachments(source.attachments, normalizedRunId, index)
    };
  }).filter(Boolean);
}

function buildAuditReasoningSteps(source) {
  return [
    ["rationale", t("carrierAgent.auditRationale")],
    ["action", t("carrierAgent.auditAction")],
    ["observation", t("carrierAgent.auditObservation")],
    ["nextStep", t("carrierAgent.auditNextStep")]
  ].map(([key, label]) => ({
    key,
    label,
    value: sanitizeAuditValue(source[key], key)
  })).filter((item) => item.value);
}

function normalizeAuditRetry(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const willRetry = value.willRetry === true;
  const attempt = normalizePositiveInteger(value.attempt);
  const maxAttempts = normalizePositiveInteger(value.maxAttempts);
  const reason = value.reason === undefined || value.reason === null
    ? ""
    : sanitizeAuditValue(value.reason, "reason");
  const mode = safeCode(value.mode).slice(0, 48);
  const attemptText = attempt && maxAttempts
    ? t("carrierAgent.auditRetryAttempt", { attempt, max: maxAttempts })
    : "";
  return {
    willRetry,
    summary: t(willRetry ? "carrierAgent.auditWillRetry" : "carrierAgent.auditNoRetry"),
    detail: [attemptText, mode, reason].filter(Boolean).join(" · ")
  };
}

function auditStageLabel(stage) {
  if (!stage) return "";
  const labels = {
    QUEUE: "auditStageQueue",
    ROUTING: "auditStageRouting",
    MODEL_SETUP: "auditStageModelSetup",
    MODEL_ANALYSIS: "auditStageModelAnalysis",
    NAVIGATION: "auditStageNavigation",
    PAGE_INSPECTION: "auditStagePageInspection",
    VISUAL_INSPECTION: "auditStageVisualInspection",
    FORM_INTERACTION: "auditStageFormInteraction",
    RESULT_VALIDATION: "auditStageResultValidation",
    RETRY: "auditStageRetry",
    COMPLETION: "auditStageCompletion",
    ERROR: "auditStageError"
  };
  const key = labels[stage];
  return key ? t(`carrierAgent.${key}`) : stage;
}

function normalizeAuditKind(source) {
  const supplied = safeCode(source.kind ?? source.type ?? source.category);
  if (supplied) return supplied;
  if (source.decisionSummary) return "DECISION";
  if (source.toolName || source.tool) return source.toolOutput !== undefined || source.output !== undefined ? "TOOL_RESULT" : "TOOL_CALL";
  if (source.status === "ERROR" || source.outcome === "ERROR") return "ERROR";
  return "LEGACY";
}

function auditKindLabel(kind) {
  if (kind.includes("DECISION")) return t("carrierAgent.auditDecision");
  if (isTurnKind(kind)) return t("carrierAgent.auditTurn");
  if (kind.includes("TOOL") && (kind.includes("RESULT") || kind.includes("OUTPUT"))) return t("carrierAgent.auditToolResult");
  if (kind.includes("TOOL")) return t("carrierAgent.auditToolCall");
  if (kind.includes("SCREENSHOT") || kind.includes("ATTACHMENT")) return t("carrierAgent.auditScreenshot");
  if (kind.includes("ERROR") || kind.includes("FAIL")) return t("carrierAgent.auditFailure");
  if (kind.includes("RESULT") || kind.includes("FINAL")) return t("carrierAgent.auditResult");
  return t("carrierAgent.auditProgress");
}

function buildAuditStats(events, runValue) {
  const turns = events.reduce((maximum, event) => Math.max(maximum, event.turn || 0), 0);
  const toolCalls = events.filter((event) => event.kind.includes("TOOL_CALL") || (event.tool && !event.kind.includes("RESULT"))).length;
  const screenshots = events.reduce(
    (count, event) => count + event.attachments.filter((attachment) => attachment.previewable).length,
    0
  );
  const explicitDuration = normalizeDuration(runValue?.durationMs ?? runValue?.elapsedMs);
  const eventDuration = events.reduce((total, event) => total + (event.durationMs || 0), 0);
  const elapsed = explicitDuration ?? (eventDuration > 0 ? eventDuration : null);
  return [
    { label: t("carrierAgent.auditRecords"), value: String(events.length) },
    { label: t("carrierAgent.auditTurns"), value: String(turns) },
    { label: t("carrierAgent.auditTools"), value: String(toolCalls) },
    { label: t("carrierAgent.auditScreenshots"), value: String(screenshots) },
    { label: t("carrierAgent.auditElapsed"), value: elapsed === null ? "—" : formatAuditDuration(elapsed) }
  ];
}

function buildAuditDetailRows(value, direction) {
  if (value === undefined || value === null || value === "") return [];
  if (!isPlainObject(value)) {
    return [{
      id: `${direction}-value`,
      key: t("carrierAgent.auditValue"),
      value: sanitizeAuditValue(value, direction)
    }];
  }

  const entries = Object.entries(value);
  const rows = entries.slice(0, MAX_AUDIT_DETAILS).map(([key, detail], index) => ({
    id: `${direction}-${index}-${String(key).slice(0, 40)}`,
    key: isSensitiveKey(key) || isRawContentKey(key)
      ? t("carrierAgent.auditProtectedField")
      : cleanAuditText(key, t("carrierAgent.auditValue"), 80),
    value: sanitizeAuditValue(detail, key)
  }));
  if (entries.length > MAX_AUDIT_DETAILS) {
    rows.push({
      id: `${direction}-remaining`,
      key: t("carrierAgent.auditAdditionalFields"),
      value: t("carrierAgent.auditAdditionalFieldCount", { count: entries.length - MAX_AUDIT_DETAILS })
    });
  }
  return rows;
}

function sanitizeAuditValue(value, key = "", depth = 0) {
  if (isSensitiveKey(key)) return t("carrierAgent.auditRedacted");
  if (isRawContentKey(key)) return t("carrierAgent.auditOmitted");
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean" || typeof value === "number") return String(value);
  if (typeof value === "string") {
    if (isUrlKey(key)) return safeDisplayUrl(value) || t("carrierAgent.auditBlockedUrl");
    if (looksLikeForbiddenPayload(value)) return t("carrierAgent.auditOmitted");
    const cleaned = cleanAuditText(value, "—", 420);
    return REFERENCE_KEY_PATTERN.test(key) || looksLikeTrackingReference(cleaned)
      ? maskAuditReference(cleaned)
      : maskEmbeddedAuditReferences(cleaned);
  }
  if (depth >= 3) return t("carrierAgent.auditNestedValue");
  const sanitized = redactAuditTree(value, key, depth + 1, 10);
  return cleanAuditText(JSON.stringify(sanitized), t("carrierAgent.auditNestedValue"), 520);
}

function redactAuditTree(value, key = "", depth = 0, maxEntries = 40) {
  if (isSensitiveKey(key)) return t("carrierAgent.auditRedacted");
  if (isRawContentKey(key)) return t("carrierAgent.auditOmitted");
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === "string") {
    if (isUrlKey(key)) return safeDisplayUrl(value) || t("carrierAgent.auditBlockedUrl");
    if (looksLikeForbiddenPayload(value)) return t("carrierAgent.auditOmitted");
    const cleaned = cleanAuditText(value, "", 900);
    return REFERENCE_KEY_PATTERN.test(key) ? maskAuditReference(cleaned) : maskEmbeddedAuditReferences(cleaned);
  }
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (depth >= 6) return t("carrierAgent.auditNestedValue");
  if (Array.isArray(value)) {
    const items = value.slice(0, 24).map((item) => redactAuditTree(item, key, depth + 1, maxEntries));
    if (value.length > 24) items.push(t("carrierAgent.auditAdditionalFieldCount", { count: value.length - 24 }));
    return items;
  }
  if (!isPlainObject(value)) return cleanAuditText(String(value), "", 160);
  return Object.fromEntries(
    Object.entries(value)
      .slice(0, maxEntries)
      .map(([childKey, childValue]) => [
        childKey,
        redactAuditTree(childValue, childKey, depth + 1, maxEntries)
      ])
  );
}

function normalizeAuditAttachments(value, runId, eventIndex) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, MAX_AUDIT_ATTACHMENTS).map((entry, attachmentIndex) => {
    const attachment = typeof entry === "string" ? { url: entry } : (entry || {});
    const artifactId = normalizeArtifactSegment(attachment.artifactId)
      || artifactIdFromAuditUrl(attachment.url, runId);
    const cacheKey = runId && artifactId ? artifactCacheKey(runId, artifactId) : "";
    const managedUrl = cacheKey ? artifactPreviewUrls[cacheKey] || "" : "";
    const url = managedUrl;
    const previewable = isPreviewableAttachment(attachment);
    const failed = Boolean(cacheKey && artifactFailures[cacheKey]);
    const retryNumber = cacheKey ? Number(artifactRetryPending[cacheKey] || 0) : 0;
    const state = url
      ? "ready"
      : failed
        ? "failed"
        : retryNumber
          ? "retrying"
          : artifactId && previewable
            ? "loading"
            : "unavailable";
    const fallbackLabel = previewable
      ? t("carrierAgent.auditScreenshotNumber", { number: attachmentIndex + 1 })
      : t("carrierAgent.auditAttachmentNumber", { number: attachmentIndex + 1 });
    return {
      key: `${eventIndex}-${artifactId || attachmentIndex}`,
      label: safePublicText(attachment.label, fallbackLabel, 120),
      type: safeCode(attachment.type ?? attachment.mimeType),
      artifactId,
      url,
      previewable,
      state,
      stateLabel: state === "retrying"
        ? t("carrierAgent.auditAttachmentRetrying", { attempt: retryNumber, total: ARTIFACT_RETRY_DELAYS_MS.length })
        : state === "loading"
        ? t("carrierAgent.auditAttachmentLoading")
        : state === "failed"
          ? t("carrierAgent.auditAttachmentFailed")
          : t("carrierAgent.auditAttachmentUnavailable")
    };
  });
}

function isPrivateAuditEvent(entry) {
  if (entry.public === false || entry.hidden === true) return true;
  if (["PRIVATE", "INTERNAL", "HIDDEN"].includes(String(entry.visibility || "").toUpperCase())) return true;
  const classifier = [entry.kind, entry.type, entry.category, entry.title].filter(Boolean).join(" ");
  return PRIVATE_EVENT_PATTERN.test(classifier);
}

function isPreviewableAttachment(attachment) {
  if (!attachment || typeof attachment !== "object") return false;
  const type = String(attachment.type || "").toLowerCase();
  const mimeType = String(attachment.mimeType || "").toLowerCase();
  const url = String(attachment.url || "");
  return /screenshot|image/.test(type) || mimeType.startsWith("image/") || /\.(?:png|jpe?g|webp|gif)(?:[?#]|$)/i.test(url);
}

function safeAuditUrl(value, runId) {
  if (typeof value !== "string" || !value.trim() || value.length > 4096 || typeof window === "undefined") return "";
  try {
    const origin = window.location.origin;
    const url = new URL(value, origin);
    if (!new Set(["http:", "https:"]).has(url.protocol)) return "";
    if (url.username || url.password) return "";
    if (url.origin !== origin) return "";
    const expectedPrefix = `/api/business/carrier-agent/runs/${encodeURIComponent(runId)}/artifacts/`;
    if (!runId || !url.pathname.startsWith(expectedPrefix)) return "";
    return url.href;
  } catch {
    return "";
  }
}

function safeDisplayUrl(value) {
  const safeUrl = safeHttpDisplayUrl(value);
  if (!safeUrl) return "";
  const url = new URL(safeUrl);
  return url.origin;
}

function safeHttpDisplayUrl(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 4096 || typeof window === "undefined") return "";
  try {
    const url = new URL(value, window.location.origin);
    if (!new Set(["http:", "https:"]).has(url.protocol) || url.username || url.password) return "";
    return url.href;
  } catch {
    return "";
  }
}

function artifactIdFromAuditUrl(value, runId) {
  const safeUrl = safeAuditUrl(value, runId);
  if (!safeUrl) return "";
  try {
    const artifactId = decodeURIComponent(new URL(safeUrl).pathname.split("/").pop() || "");
    return normalizeArtifactSegment(artifactId);
  } catch {
    return "";
  }
}

function openAuditAttachment(attachment) {
  if (!attachment?.previewable || !attachment.url) return;
  const managed = Object.values(artifactPreviewUrls).includes(attachment.url);
  if (!managed) return;
  previewAttachment.value = { label: attachment.label, url: attachment.url };
}

function closeAuditAttachment() {
  previewAttachment.value = null;
}

function handleAuditKeydown(event) {
  if (event.key === "Escape" && previewAttachment.value) closeAuditAttachment();
}

function auditTone(status, kind) {
  if (/ERROR|FAILED|FAILURE|NOT_FOUND/.test(status) || /ERROR|FAIL/.test(kind)) return "failed";
  if (/HUMAN_REQUIRED|CANCELLED|WARNING|BLOCKED/.test(status)) return "warning";
  if (/SUCCESS|SUCCEEDED|COMPLETED|FOUND|OK/.test(status)) return "success";
  if (/RUNNING|PENDING|QUEUED|STARTED/.test(status)) return "running";
  if (kind.includes("DECISION")) return "decision";
  return "neutral";
}

function normalizeAuditStatus(value) {
  return safeCode(value).slice(0, 48);
}

function normalizeDuration(value) {
  const duration = Number(value);
  return Number.isFinite(duration) && duration >= 0 ? Math.round(duration) : null;
}

function formatAuditDuration(value) {
  if (value < 1_000) return t("carrierAgent.auditDurationMs", { value });
  if (value < 60_000) {
    return t("carrierAgent.auditDurationSeconds", { value: new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value / 1_000) });
  }
  return t("carrierAgent.auditDurationMinutes", { value: new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value / 60_000) });
}

function safePublicText(value, fallback = "", maxLength = 320) {
  if (value === undefined || value === null || typeof value === "object") return fallback;
  const text = String(value);
  if (looksLikeForbiddenPayload(text)) return t("carrierAgent.auditOmitted");
  return cleanAuditText(text, fallback, maxLength);
}

function cleanAuditText(value, fallback = "", maxLength = 320) {
  const cleaned = String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return fallback;
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength)}…` : cleaned;
}

function looksLikeForbiddenPayload(value) {
  const text = String(value || "");
  if (
    PRIVATE_EVENT_PATTERN.test(text)
    || /^data:/i.test(text)
    || BASE64_PAYLOAD_PATTERN.test(text)
    || TOKEN_LIKE_PATTERN.test(text)
    || /"(?:visibleText|elements|rawDOM|outerHTML|innerHTML)"\s*:/i.test(text)
  ) return true;
  const htmlTags = text.match(/<\/?[a-z][^>]*>/gi);
  return Boolean(htmlTags && htmlTags.length >= 1);
}

function isSensitiveKey(value) {
  return SENSITIVE_KEY_PATTERN.test(String(value || ""));
}

function isRawContentKey(value) {
  const compact = String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if ([
    "rawdom", "dom", "html", "markup", "base64", "imagedata", "screenshotdata", "rawoutput",
    "pagecontent", "reasoning", "hiddenreasoning", "privatereasoning", "chainofthought", "prompt",
    "systemprompt", "messages"
  ].includes(compact)) return true;
  return /(?:rawdom|domsnapshot|htmlsource|pagehtml|base64|imagedata|screenshotdata|pagecontent|rawoutput|reasoning|chainofthought|systemprompt)/.test(compact);
}

function isUrlKey(value) {
  const compact = String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return ["url", "uri", "href", "src"].some((suffix) => compact === suffix || compact.endsWith(suffix));
}

function looksLikeTrackingReference(value) {
  const text = String(value || "");
  return /^(?:[A-Z]{3,5}[A-Z0-9]{6,}|\d{9,})$/i.test(text) && /\d/.test(text);
}

function maskEmbeddedAuditReferences(value) {
  return String(value || "").replace(
    /\b(?=[A-Z0-9]{9,}\b)(?=[A-Z0-9]*\d)[A-Z]{3,5}[A-Z0-9]{6,}\b|\b\d{9,}\b/gi,
    (reference) => maskAuditReference(reference)
  );
}

function maskAuditReference(value) {
  const text = String(value || "");
  if (text.length <= 8) return t("carrierAgent.auditRedacted");
  return `${text.slice(0, 4)}••••${text.slice(-4)}`;
}

function safeToolName(value) {
  return String(value || "").replace(/[^A-Za-z0-9_.:/-]/g, "").slice(0, 120);
}

function safeCode(value) {
  return String(value || "")
    .trim()
    .replace(/[^A-Za-z0-9_.-]/g, "_")
    .replace(/_+/g, "_")
    .toUpperCase();
}

function normalizePositiveInteger(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function isTurnKind(kind) {
  return kind === "TURN" || kind.includes("MODEL_TURN") || kind.includes("AGENT_TURN");
}

function normalizeArtifactSegment(value) {
  const segment = String(value || "");
  return /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,198}[A-Za-z0-9])?$/.test(segment) ? segment : "";
}

function artifactCacheKey(runId, artifactId) {
  return `${runId}:${artifactId}`;
}

function isPlainObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function formatTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(date);
}

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}
</script>

<style scoped>
.agent-workbench {
  --navy: #0d2741;
  --muted: #61788e;
  --line: #d9e4ed;
  --blue: #0369a1;
  --cyan: #0f9f9a;
  min-height: 100vh;
  color: var(--navy);
  background: #f3f7fa;
}

.agent-workbench.is-embedded {
  min-height: 0;
  background: transparent;
}

.agent-topbar,
.agent-brand,
.agent-topbar-actions,
.agent-user,
.agent-panel-heading,
.agent-panel-heading > span,
.agent-form-actions,
.agent-runtime,
.agent-message-button {
  display: flex;
  align-items: center;
}

.agent-topbar {
  position: sticky;
  z-index: 10;
  top: 0;
  justify-content: space-between;
  min-height: 72px;
  padding: 0 clamp(22px, 4vw, 64px);
  border-bottom: 1px solid var(--line);
  background: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(16px);
}

.agent-brand { gap: 12px; color: inherit; text-decoration: none; }
.agent-brand-mark {
  display: grid;
  width: 42px;
  height: 42px;
  place-items: center;
  border-radius: 4px;
  color: #fff;
  background: linear-gradient(145deg, var(--blue), var(--cyan));
  font: 800 13px/1 ui-monospace, monospace;
}
.agent-brand > span:last-child { display: grid; gap: 2px; }
.agent-brand small, .agent-user small { color: var(--muted); font-size: 10px; letter-spacing: 0.11em; text-transform: uppercase; }
.agent-topbar-actions { gap: 10px; }
.agent-runtime { gap: 7px; color: var(--muted); font-size: 12px; }
.agent-runtime i { width: 8px; height: 8px; border-radius: 50%; background: #d79f3b; }
.agent-runtime[data-state="online"] i { background: #19a474; }
.agent-runtime[data-state="offline"] i { background: #d15b5b; }
.agent-runtime-label { display: none; }
.agent-runtime[data-state="checking"] .agent-runtime-label--checking,
.agent-runtime[data-state="online"] .agent-runtime-label--online,
.agent-runtime[data-state="offline"] .agent-runtime-label--offline { display: inline; }
.agent-message-button,
.agent-logout {
  min-height: 38px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: #fff;
  cursor: pointer;
}
.agent-message-button { gap: 7px; }
.agent-message-button b { color: #fff; background: #d14f4f; border-radius: 9px; padding: 1px 5px; font-size: 10px; }
.agent-user { gap: 9px; padding-left: 4px; }
.agent-user > span { display: grid; width: 36px; height: 36px; place-items: center; border-radius: 50%; color: #fff; background: var(--navy); }
.agent-user div { display: grid; }

.agent-shell { width: min(1320px, calc(100% - 40px)); margin: 0 auto; padding: 28px 0 56px; }
.is-embedded .agent-shell { width: 100%; padding: 0; }
.agent-breadcrumbs { display: flex; gap: 9px; margin-bottom: 20px; color: var(--muted); font-size: 12px; }
.agent-breadcrumbs a { color: var(--blue); text-decoration: none; }
.agent-hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 330px;
  gap: 36px;
  padding: 42px 46px;
  border-radius: 6px;
  color: #eaf6ff;
  background: linear-gradient(125deg, #0b253d 0%, #0c3551 62%, #0b4c58 100%);
  box-shadow: 0 18px 42px rgba(21, 57, 82, 0.16);
}
.agent-hero p { margin: 0 0 12px; color: #6ed8df; font: 750 11px/1.2 ui-monospace, monospace; letter-spacing: 0.18em; }
.agent-hero h1 { margin: 0 0 14px; color: #f2f8fc; font-size: clamp(32px, 4vw, 52px); letter-spacing: -0.04em; }
.agent-hero > div > span { color: #a9c2d5; line-height: 1.8; }
.agent-hero aside { align-self: stretch; padding: 22px; border: 1px solid rgba(150, 210, 224, 0.22); border-radius: 4px; background: rgba(5, 23, 38, 0.35); }
.agent-hero aside small { color: #71d7df; letter-spacing: 0.12em; }
.agent-hero aside strong { display: block; margin: 12px 0 8px; color: #edf8fb; font-size: 18px; }
.agent-hero aside p { color: #9fb9ca; font: inherit; letter-spacing: 0; line-height: 1.65; }

.agent-embedded-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 18px;
  padding: 24px 26px;
  border: 1px solid var(--line);
  border-left: 4px solid var(--blue);
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 8px 24px rgba(30, 66, 92, 0.045);
}
.agent-embedded-header p {
  margin: 0 0 8px;
  color: var(--cyan);
  font: 750 10px/1.2 ui-monospace, monospace;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}
.agent-embedded-header h1 { margin: 0 0 8px; color: var(--navy); font-size: 25px; letter-spacing: -0.025em; }
.agent-embedded-header > div > span { color: var(--muted); font-size: 13px; line-height: 1.65; }
.agent-runtime--embedded {
  flex: 0 0 auto;
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: #f8fbfd;
}

.agent-grid { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(330px, 0.75fr); gap: 18px; margin-top: 18px; }
.is-embedded .agent-grid {
  grid-template-columns: minmax(500px, 0.92fr) minmax(580px, 1.08fr);
  margin-top: 0;
}
.agent-panel { border: 1px solid var(--line); border-radius: 6px; background: #fff; box-shadow: 0 8px 24px rgba(30, 66, 92, 0.055); }
.agent-query-panel, .agent-status-panel, .agent-result-panel { padding: 24px; }
.agent-panel-heading { justify-content: space-between; padding-bottom: 18px; border-bottom: 1px solid #e5edf3; }
.agent-panel-heading > span { gap: 10px; }
.agent-panel-heading small { color: var(--cyan); font: 800 11px/1 ui-monospace, monospace; }
.agent-panel-heading strong { font-size: 17px; }
.agent-panel-heading > b { color: var(--muted); font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; }

.agent-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; padding-top: 20px; }
.agent-form label { display: grid; gap: 8px; color: #496178; font-size: 12px; font-weight: 700; }
.agent-form input, .agent-form select { width: 100%; height: 44px; padding: 0 12px; border: 1px solid #cbd9e4; border-radius: 4px; color: var(--navy); background: #fbfdff; outline: none; }
.agent-form input:focus, .agent-form select:focus { border-color: #48a4c4; box-shadow: 0 0 0 3px rgba(32, 139, 177, 0.12); }
.agent-field-wide { grid-column: 1 / -1; }
.agent-browser-note { display: flex; gap: 12px; padding: 14px; border: 1px solid #cfe1e7; border-radius: 4px; background: #f3fbfb; }
.agent-browser-icon { display: grid; min-width: 34px; height: 34px; place-items: center; border-radius: 50%; color: #fff; background: var(--cyan); }
.agent-browser-note p { margin: 4px 0 0; color: var(--muted); font-size: 12px; line-height: 1.6; }
.agent-error { margin: 0; padding: 11px 13px; border-left: 3px solid #d75858; color: #a93e3e; background: #fff4f4; }
.agent-form-actions { gap: 10px; }
.agent-form-actions button { height: 42px; padding: 0 18px; border-radius: 4px; font-weight: 800; cursor: pointer; }
.agent-primary { border: 1px solid var(--blue); color: #fff; background: var(--blue); }
.agent-secondary { border: 1px solid var(--line); color: var(--navy); background: #fff; }
.agent-form-actions button:disabled { opacity: 0.45; cursor: not-allowed; }

.agent-state-badge { padding: 5px 8px; border-radius: 3px; background: #eef3f7; }
.agent-state-badge[data-state="RUNNING"] { color: #0c7d78; background: #e8f8f6; }
.agent-state-badge[data-state="FAILED"] { color: #ad4545; background: #fff0f0; }
.agent-audit-overview { margin-top: 18px; padding: 14px; border: 1px solid #dbe6ed; border-radius: 5px; background: #f7fafc; }
.agent-audit-overview > dl { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 1px; margin: 0; overflow: hidden; border: 1px solid #e2eaf0; background: #e2eaf0; }
.agent-audit-overview > dl div { min-width: 0; padding: 10px; background: #fff; }
.agent-audit-overview dt { color: #7890a5; font-size: 9px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; }
.agent-audit-overview dd { margin: 5px 0 0; color: #173a56; font: 800 13px/1.2 ui-monospace, monospace; overflow-wrap: anywhere; }
.agent-audit-overview > p { margin: 10px 0 0; color: #637b90; font-size: 11px; line-height: 1.5; }

.agent-events { display: grid; gap: 12px; margin: 18px 0 0; padding: 0; list-style: none; }
.agent-events > li { display: grid; grid-template-columns: 72px minmax(0, 1fr); gap: 12px; position: relative; }
.agent-event-rail { display: grid; align-content: start; justify-items: end; gap: 7px; padding-top: 15px; }
.agent-event-rail time { color: #7890a5; font: 10px/1.4 ui-monospace, monospace; }
.agent-event-rail i { width: 10px; height: 10px; margin-right: -17px; border: 2px solid #fff; border-radius: 50%; background: #7b91a5; box-shadow: 0 0 0 1px #c7d6e1; }
.agent-events > li:not(:last-child) .agent-event-rail::after { position: absolute; top: 36px; bottom: -13px; right: calc(100% - 84px); width: 1px; content: ""; background: #d9e5ed; }

.agent-audit-card { min-width: 0; padding: 15px 16px; border: 1px solid #dce7ee; border-left: 4px solid #8298aa; border-radius: 5px; background: #fff; box-shadow: 0 5px 16px rgba(33, 67, 91, 0.045); }
.agent-audit-card[data-tone="decision"] { border-left-color: #3b7eb2; background: #f8fbff; }
.agent-audit-card[data-tone="running"] { border-left-color: #179891; }
.agent-audit-card[data-tone="success"] { border-left-color: #1c9b6c; }
.agent-audit-card[data-tone="warning"] { border-left-color: #d19738; background: #fffdf8; }
.agent-audit-card[data-tone="failed"] { border-left-color: #d35757; background: #fffafa; }
.agent-audit-card > header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.agent-audit-title { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; min-width: 0; }
.agent-audit-title > span { padding: 3px 6px; color: #0c706d; border-radius: 3px; background: #e9f6f5; font: 800 9px/1.2 ui-monospace, monospace; letter-spacing: 0.05em; text-transform: uppercase; }
.agent-audit-title > small { padding: 3px 6px; color: #315f85; border-radius: 3px; background: #edf5fb; font-size: 9px; font-weight: 800; }
.agent-audit-title > .agent-audit-stage { color: #6d4f11; background: #fff3d7; }
.agent-audit-title > strong { color: #163a56; font-size: 13px; line-height: 1.45; overflow-wrap: anywhere; }
.agent-audit-meta { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 6px; flex: 0 0 auto; }
.agent-audit-meta b { padding: 4px 6px; color: #62798d; border-radius: 3px; background: #edf2f6; font: 800 9px/1 ui-monospace, monospace; }
.agent-audit-meta b[data-tone="success"] { color: #11724d; background: #e7f6ef; }
.agent-audit-meta b[data-tone="running"] { color: #0c7772; background: #e6f7f5; }
.agent-audit-meta b[data-tone="warning"] { color: #96651b; background: #fff3d9; }
.agent-audit-meta b[data-tone="failed"] { color: #a83f3f; background: #ffecec; }
.agent-audit-meta time { color: #71879a; font: 10px/1.3 ui-monospace, monospace; }
.agent-audit-summary { display: grid; gap: 4px; margin: 11px 0 0; }
.agent-audit-summary > strong { color: #3b7eb2; font-size: 9px; letter-spacing: 0.05em; text-transform: uppercase; }
.agent-audit-summary > p { margin: 0; color: #425f75; font-size: 12px; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.agent-audit-reasoning { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1px; margin: 12px 0 0; overflow: hidden; border: 1px solid #dce7ee; border-radius: 4px; background: #dce7ee; }
.agent-audit-reasoning > div { min-width: 0; padding: 10px 11px; background: #fbfdfe; }
.agent-audit-reasoning > div[data-step="observation"] { background: #f4faf8; }
.agent-audit-reasoning > div[data-step="nextStep"] { background: #f7f9fd; }
.agent-audit-reasoning dt { color: #668096; font-size: 9px; font-weight: 850; letter-spacing: 0.05em; text-transform: uppercase; }
.agent-audit-reasoning dd { margin: 5px 0 0; color: #304f68; font-size: 11px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.agent-audit-retry { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 10px; margin-top: 11px; padding: 10px 11px; border: 1px solid #ebd6ae; border-radius: 4px; color: #795715; background: #fffaf0; }
.agent-audit-retry[data-retry="no"] { color: #963f3f; border-color: #efcccc; background: #fff7f7; }
.agent-audit-retry strong { font-size: 9px; letter-spacing: 0.05em; text-transform: uppercase; }
.agent-audit-retry span { font-size: 11px; font-weight: 750; }
.agent-audit-retry small { grid-column: 2; color: currentColor; font-size: 9px; opacity: 0.78; overflow-wrap: anywhere; }

.agent-audit-tool { display: flex; flex-wrap: wrap; gap: 16px; margin: 12px 0 0; padding: 9px 11px; border: 1px solid #e2eaf0; border-radius: 4px; background: #f8fafc; }
.agent-audit-tool div { display: flex; align-items: center; gap: 7px; min-width: 0; }
.agent-audit-tool dt { color: #7890a5; font-size: 9px; font-weight: 800; text-transform: uppercase; }
.agent-audit-tool dd { min-width: 0; margin: 0; }
.agent-audit-tool code { color: #154c71; font-size: 10px; overflow-wrap: anywhere; }

.agent-audit-details { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 12px; }
.agent-audit-details > section { min-width: 0; padding: 11px; border: 1px solid #e2eaf0; border-radius: 4px; }
.agent-audit-details h3, .agent-audit-attachments h3 { margin: 0 0 8px; color: #5d758a; font-size: 10px; letter-spacing: 0.05em; text-transform: uppercase; }
.agent-audit-details dl { display: grid; gap: 6px; margin: 0; }
.agent-audit-details dl div { display: grid; grid-template-columns: minmax(70px, 0.42fr) minmax(0, 1fr); gap: 8px; }
.agent-audit-details dt { color: #7890a5; font: 9px/1.5 ui-monospace, monospace; overflow-wrap: anywhere; }
.agent-audit-details dd { margin: 0; color: #344f67; font: 10px/1.55 ui-monospace, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }

.agent-audit-attachments { margin-top: 12px; }
.agent-audit-attachments ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(128px, 1fr)); gap: 9px; margin: 0; padding: 0; list-style: none; }
.agent-audit-attachments button, .agent-audit-attachment-state { display: grid; width: 100%; min-height: 92px; padding: 7px; align-content: start; gap: 5px; border: 1px solid #d9e5ed; border-radius: 4px; color: #234b68; background: #f7fafc; text-align: left; }
.agent-audit-attachments button { cursor: zoom-in; }
.agent-audit-attachments button:hover, .agent-audit-attachments button:focus-visible { border-color: #64a5c2; outline: 2px solid rgba(56, 151, 186, 0.16); }
.agent-audit-attachments img { width: 100%; height: 74px; border-radius: 3px; object-fit: cover; background: #e8eef3; }
.agent-audit-attachments span { font-size: 10px; font-weight: 750; line-height: 1.35; overflow-wrap: anywhere; }
.agent-audit-attachments small { color: #7890a5; font-size: 9px; }
.agent-audit-attachment-state { place-content: center; text-align: center; }
.agent-audit-attachment-state[data-state="loading"], .agent-audit-attachment-state[data-state="retrying"] { background: linear-gradient(100deg, #f3f7fa 20%, #e7eff4 40%, #f3f7fa 60%); background-size: 220% 100%; animation: agent-audit-loading 1.5s linear infinite; }
.agent-audit-attachment-state[data-state="failed"] { color: #a04444; border-color: #efcdcd; background: #fff7f7; }
.agent-audit-attachment-retry { cursor: pointer !important; }
.agent-audit-attachment-retry b { color: #9b3838; font-size: 9px; letter-spacing: 0.02em; }

.agent-audit-lightbox { position: fixed; z-index: 4000; inset: 0; display: grid; padding: 28px; place-items: center; background: rgba(5, 20, 32, 0.82); backdrop-filter: blur(7px); }
.agent-audit-lightbox > section { display: grid; width: min(1120px, 94vw); max-height: 92vh; overflow: hidden; border: 1px solid rgba(206, 228, 239, 0.28); border-radius: 6px; background: #071827; box-shadow: 0 28px 80px rgba(0, 0, 0, 0.42); }
.agent-audit-lightbox header { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 14px 16px; color: #e9f5fb; background: #0b2538; }
.agent-audit-lightbox header div { display: grid; gap: 4px; }
.agent-audit-lightbox header small { color: #6fd3d6; font-size: 9px; letter-spacing: 0.08em; text-transform: uppercase; }
.agent-audit-lightbox header strong { font-size: 13px; overflow-wrap: anywhere; }
.agent-audit-lightbox button { min-height: 34px; padding: 0 12px; border: 1px solid rgba(190, 219, 232, 0.34); border-radius: 4px; color: #e9f5fb; background: rgba(255, 255, 255, 0.06); cursor: pointer; }
.agent-audit-lightbox > section > img { display: block; max-width: 100%; max-height: calc(92vh - 64px); margin: auto; object-fit: contain; }

@keyframes agent-audit-loading {
  to { background-position-x: -220%; }
}
.agent-empty { display: grid; min-height: 230px; place-content: center; justify-items: center; color: var(--muted); text-align: center; }
.agent-empty > span { display: grid; width: 52px; height: 52px; margin-bottom: 14px; place-items: center; border: 1px solid #c9dce7; border-radius: 50%; color: var(--blue); background: #eff8fc; }
.agent-empty p { max-width: 300px; margin: 7px 0 0; font-size: 12px; line-height: 1.6; }

.agent-result-panel { margin-top: 18px; }
.agent-result-content { padding-top: 20px; }
.agent-result-summary { display: grid; grid-template-columns: 300px 1fr; gap: 18px; }
.agent-result-status { padding: 20px; border-left: 4px solid var(--cyan); background: #eff9f8; }
.agent-result-status[data-status="HUMAN_REQUIRED"], .agent-result-status[data-status="AMBIGUOUS"] { border-color: #d69935; background: #fff8eb; }
.agent-result-status[data-status="ERROR"], .agent-result-status[data-status="NOT_FOUND"] { border-color: #d15b5b; background: #fff3f3; }
.agent-result-status small { color: var(--muted); }
.agent-result-status strong { display: block; margin: 8px 0; font: 800 22px/1 ui-monospace, monospace; }
.agent-result-status p { margin: 0; color: #4d657a; line-height: 1.6; }
.agent-result-summary > dl { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 0; border: 1px solid #e2eaf0; }
.agent-result-summary > dl div { padding: 15px; border-right: 1px solid #e2eaf0; border-bottom: 1px solid #e2eaf0; }
.agent-result-summary dt, .agent-detail-list dt { color: var(--muted); font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; }
.agent-result-summary dd, .agent-detail-list dd { margin: 7px 0 0; font-weight: 750; overflow-wrap: anywhere; }
.agent-detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; margin-top: 18px; }
.agent-detail-grid > section { padding: 20px; border: 1px solid #e2eaf0; }
.agent-detail-grid h2 { margin: 0 0 14px; font-size: 15px; }
.agent-detail-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin: 0; }
.agent-evidence-list { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
.agent-evidence-list li { display: flex; gap: 10px; }
.agent-evidence-list li > span { height: fit-content; padding: 3px 5px; color: #0b7772; background: #eaf7f5; font: 750 9px/1 ui-monospace, monospace; }
.agent-evidence-list p { margin: 3px 0 0; color: var(--muted); font-size: 12px; line-height: 1.45; }
.agent-result-content details { margin-top: 18px; border: 1px solid #dce6ed; }
.agent-result-content summary { padding: 13px 16px; cursor: pointer; font-weight: 750; }
.agent-result-content pre { max-height: 520px; margin: 0; padding: 18px; overflow: auto; color: #cde6f3; background: #071827; font: 12px/1.65 ui-monospace, monospace; }
.agent-result-empty { min-height: 280px; }

@media (max-width: 1280px) {
  .is-embedded .agent-grid { grid-template-columns: 1fr; }
}

@media (max-width: 980px) {
  .agent-runtime, .agent-user, .agent-message-button { display: none; }
  .agent-hero, .agent-grid, .is-embedded .agent-grid, .agent-result-summary, .agent-detail-grid { grid-template-columns: 1fr; }
  .agent-result-summary > dl { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .agent-audit-overview > dl { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}

@media (max-width: 640px) {
  .agent-topbar { padding: 0 14px; }
  .agent-brand > span:last-child, .agent-logout { display: none; }
  .agent-shell { width: min(100% - 24px, 1320px); padding-top: 18px; }
  .is-embedded .agent-shell { width: 100%; padding-top: 0; }
  .agent-embedded-header { align-items: flex-start; flex-direction: column; padding: 20px; }
  .agent-hero { padding: 28px 22px; }
  .agent-query-panel, .agent-status-panel, .agent-result-panel { padding: 18px; }
  .agent-form { grid-template-columns: 1fr; }
  .agent-field-wide { grid-column: auto; }
  .agent-form-actions { align-items: stretch; flex-direction: column; }
  .agent-result-summary > dl, .agent-detail-list { grid-template-columns: 1fr; }
  .agent-audit-overview > dl { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .agent-events > li { grid-template-columns: 1fr; gap: 6px; }
  .agent-event-rail { display: flex; align-items: center; justify-content: flex-start; padding-top: 0; }
  .agent-event-rail i { order: -1; margin: 0; }
  .agent-events > li:not(:last-child) .agent-event-rail::after { display: none; }
  .agent-audit-card > header { align-items: stretch; flex-direction: column; }
  .agent-audit-meta { justify-content: flex-start; }
  .agent-audit-reasoning { grid-template-columns: 1fr; }
  .agent-audit-details { grid-template-columns: 1fr; }
  .agent-audit-lightbox { padding: 12px; }
}

@media (prefers-reduced-motion: reduce) {
  .agent-audit-attachment-state[data-state="loading"], .agent-audit-attachment-state[data-state="retrying"] { animation: none; }
}
</style>
