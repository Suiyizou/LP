<template>
  <main class="agent-workbench" :class="{ 'is-embedded': embedded }">
    <header v-if="!embedded" class="agent-topbar">
      <RouterLink class="agent-brand" to="/workbenches" :aria-label="t('carrierAgent.back')">
        <span class="agent-brand-mark">AI</span>
        <span>
          <strong>DrewesLogistics</strong>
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
              <a :href="embeddedAgentWorkbenchUrl" target="_blank" rel="noopener noreferrer">{{ t("carrierAgent.openClassic") }}</a>
            </div>
          </form>
        </article>

        <article class="agent-panel agent-status-panel">
          <div class="agent-panel-heading">
            <span><small>02</small><strong>{{ t("carrierAgent.executionTitle") }}</strong></span>
            <b class="agent-state-badge" :data-state="run?.state || 'IDLE'" role="status" aria-live="polite" aria-atomic="true">{{ run?.state || "IDLE" }}</b>
          </div>
          <ol v-if="run?.events?.length" class="agent-events">
            <li v-for="event in run.events" :key="`${event.at}-${event.message}`">
              <time>{{ formatTime(event.at) }}</time>
              <span>{{ event.message }}</span>
            </li>
          </ol>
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
</template>

<script setup>
import { computed, onMounted, onUnmounted, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import LanguageSwitcher from "./LanguageSwitcher.vue";
import { markApiErrorHandled } from "../services/apiClient";
import {
  cancelCarrierAgentRun,
  createCarrierAgentRun,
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
let pollTimer = null;
let runEpoch = 0;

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
const rawResult = computed(() => JSON.stringify(result.value, null, 2));
const displayName = computed(() => props.currentUser?.displayName || props.currentUser?.username || t("portal.operator"));
const userInitial = computed(() => displayName.value.slice(0, 1).toUpperCase());
const roleLabel = computed(() => props.currentUser?.role === "ADMIN" ? t("portal.roleAdmin") : t("portal.roleBusiness"));
const trackingWorkbenchUrl = import.meta.env.VITE_TRACKING_WORKBENCH_URL || "/tracking/";
const embeddedAgentWorkbenchUrl = computed(() => carrierAgentUrl(trackingWorkbenchUrl));
const routeSummary = computed(() => {
  const shipment = result.value?.shipment;
  if (!shipment?.origin && !shipment?.destination) return "—";
  return `${shipment.origin || "—"} → ${shipment.destination || "—"}`;
});
const vesselVoyage = computed(() => {
  const shipment = result.value?.shipment;
  return [shipment?.vessel, shipment?.voyage].filter(Boolean).join(" / ") || "—";
});

onMounted(checkHealth);
onUnmounted(() => {
  runEpoch += 1;
  window.clearTimeout(pollTimer);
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
  run.value = null;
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
    run.value = nextRun;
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
    run.value = nextRun;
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
    run.value = nextRun;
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

function carrierAgentUrl(baseUrl) {
  try {
    const url = new URL(baseUrl, window.location.origin);
    url.hash = "carrier-agent";
    return url.href;
  } catch {
    return "/tracking/#carrier-agent";
  }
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
  return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(value));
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
.is-embedded .agent-grid { margin-top: 0; }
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
.agent-form-actions a { margin-left: auto; color: var(--blue); font-size: 12px; text-decoration: none; }

.agent-state-badge { padding: 5px 8px; border-radius: 3px; background: #eef3f7; }
.agent-state-badge[data-state="RUNNING"] { color: #0c7d78; background: #e8f8f6; }
.agent-state-badge[data-state="FAILED"] { color: #ad4545; background: #fff0f0; }
.agent-events { display: grid; gap: 0; margin: 20px 0 0; padding: 0; list-style: none; }
.agent-events li { display: grid; grid-template-columns: 74px 1fr; gap: 11px; padding: 13px 0; border-bottom: 1px solid #edf2f6; }
.agent-events time { color: #7890a5; font: 11px/1.5 ui-monospace, monospace; }
.agent-events span { color: #344f67; font-size: 13px; line-height: 1.55; }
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

@media (max-width: 980px) {
  .agent-runtime, .agent-user, .agent-message-button { display: none; }
  .agent-hero, .agent-grid, .agent-result-summary, .agent-detail-grid { grid-template-columns: 1fr; }
  .agent-result-summary > dl { grid-template-columns: repeat(2, minmax(0, 1fr)); }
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
  .agent-form-actions a { margin: 4px 0 0; }
  .agent-result-summary > dl, .agent-detail-list { grid-template-columns: 1fr; }
}
</style>
