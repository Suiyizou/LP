<script setup lang="ts">
import { onMounted, onScopeDispose, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useCustomerModuleApi } from "../customer-space/customerContext.js";

const { t } = useI18n();
const api = useCustomerModuleApi();
const embedRoot = "/api/customer/booking/embed/";
const frameUrl = ref("");
const loading = ref(false);
const failed = ref(false);
let request: AbortController | undefined;
let recoveredExpiredSession = false;
let activeBookingPage = "";
let detachFrameListeners: (() => void) | undefined;

function embeddedPath(value: string) {
  const url = new URL(value, window.location.origin);
  return url.origin === window.location.origin && url.pathname.startsWith(embedRoot)
    ? url.pathname + url.search
    : "";
}

function clearFrameListeners() {
  detachFrameListeners?.();
  detachFrameListeners = undefined;
}

async function openBooking(resumePage = "") {
  request?.abort();
  clearFrameListeners();
  const pending = new AbortController();
  request = pending;
  frameUrl.value = "";
  loading.value = true;
  failed.value = false;
  try {
    const session = await api.request("/customer/booking/ui-session", {
      method: "POST",
      signal: pending.signal
    });
    if (pending.signal.aborted) return;
    const entry = embeddedPath(session?.url || "");
    if (!entry) throw Error(t("customerSurface.invalidResponse"));
    frameUrl.value = resumePage || entry;
  } catch {
    if (!pending.signal.aborted) failed.value = true;
  } finally {
    if (!pending.signal.aborted) loading.value = false;
  }
}

function recoverExpiredSession() {
  if (!frameUrl.value) return;
  if (recoveredExpiredSession) {
    clearFrameListeners();
    frameUrl.value = "";
    failed.value = true;
    return;
  }
  recoveredExpiredSession = true;
  void openBooking(activeBookingPage);
}

function handleFrameLoad(event: Event) {
  clearFrameListeners();
  const document = (event.currentTarget as HTMLIFrameElement).contentDocument;
  const page = document && embeddedPath(document.URL);
  if (!document || !page) return;
  if (document.querySelector('meta[name="booking-embed-status"][content="expired"]')) {
    recoverExpiredSession();
    return;
  }

  activeBookingPage = page;
  recoveredExpiredSession = false;
  const handleResponse = (event: Event) => {
    const response = (event as CustomEvent<{ response?: Response }>).detail?.response;
    if (response?.status !== 401 || !embeddedPath(response.url)) return;
    // Keep the native page instead of swapping an expiry error into its results or drawer.
    if (event.cancelable) event.preventDefault();
    recoverExpiredSession();
  };
  document.addEventListener("htmx:beforeSwap", handleResponse);
  document.addEventListener("htmx:afterRequest", handleResponse);
  detachFrameListeners = () => {
    document.removeEventListener("htmx:beforeSwap", handleResponse);
    document.removeEventListener("htmx:afterRequest", handleResponse);
  };
}

function retryBooking() {
  recoveredExpiredSession = false;
  activeBookingPage = "";
  void openBooking();
}

onMounted(() => void openBooking());
onScopeDispose(() => {
  request?.abort();
  clearFrameListeners();
});
</script>

<template>
  <div class="auto-booking-host" :aria-busy="loading">
    <p v-if="loading" role="status">{{ t("bookingQuote.opening") }}</p>
    <div v-else-if="failed" class="auto-booking-error">
      <p role="alert">{{ t("bookingQuote.openFailed") }}</p>
      <el-button @click="retryBooking">{{ t("app.retry") }}</el-button>
    </div>
    <iframe
      v-else-if="frameUrl"
      class="auto-booking-frame"
      :src="frameUrl"
      :title="t('bookingQuote.frameTitle')"
      @load="handleFrameLoad"
    />
  </div>
</template>

<style scoped>
.auto-booking-host {
  min-width: 0;
  height: 100%;
}
.auto-booking-frame {
  display: block;
  width: 100%;
  height: 100%;
  min-height: 400px;
  border: 0;
  background: var(--color-surface);
}
.auto-booking-error {
  padding: 16px 0;
}
</style>
