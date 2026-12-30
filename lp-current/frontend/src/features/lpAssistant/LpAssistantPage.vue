<script setup>
import { intent } from "../../i18n/assistantPatterns.js";
import { computed, nextTick, onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { useI18n } from "vue-i18n";
import { currentLocale } from "../../i18n";
import { markApiErrorHandled } from "../../services/apiClient";
import {
  fetchAvailableBusinessShipments,
  fetchBusinessCustomers,
  fetchPendingClientMatches
} from "../../services/businessCustomerApi";

const { t } = useI18n();
const copy = (key, params = {}) => t(`lpAssistant.${key}`, params);

const loading = ref(true);
const refreshing = ref(false);
const loadFailed = ref(false);
const updatedAt = ref("");
const rawShipments = ref([]);
const rawCustomers = ref([]);
const pendingMatches = ref([]);
const shipmentTotal = ref(0);
const customerTotal = ref(0);
const messages = ref([]);
const input = ref("");
const thinking = ref(false);
const messagesEl = ref(null);
let nextMessageId = 1;

function normalizeShipment(item) {
  const shipmentId = item?.shipmentId || item?.publicId || item?.id || "";
  return {
    shipmentId,
    reference:
      item?.referenceNo ||
      item?.displayNumber ||
      item?.bookingNumber ||
      item?.billOfLading ||
      item?.reference ||
      shipmentId ||
      "—",
    carrier: item?.carrier || item?.carrierCode || "",
    status:
      item?.trackingStatus ||
      item?.status ||
      item?.businessStatus ||
      item?.latestEventName ||
      copy("unknownStatus"),
    customer:
      item?.customerDisplayName ||
      item?.customerName ||
      item?.customer?.displayName ||
      item?.customerLabel ||
      "",
    customerClientCode: item?.customerClientCode || item?.clientCode || "",
    customerAgent:
      item?.customerAgentDisplayName ||
      item?.overseaAgentDisplayName ||
      item?.agentDisplayName ||
      "",
    partyRole: item?.customerPartyRole || item?.partyRole || "",
    vesselVoyage: item?.vesselVoyage || ""
  };
}
function normalizeCustomer(item) {
  return {
    id: item?.id || item?.publicId || item?.customerId || "",
    name: item?.displayName || item?.name || item?.username || item?.id || "—",
    clientCode: item?.clientCode || item?.client_code || "",
    partyRole: item?.partyRole || item?.party_role || "",
    username: item?.username || "",
    agent:
      item?.overseaAgentDisplayName ||
      item?.overseaAgentUsername ||
      item?.responsibleAgentDisplayName ||
      "",
    hasAgent: Boolean(
      item?.overseaAgentUserId ||
        item?.overseaAgentDisplayName ||
        item?.overseaAgentUsername ||
        item?.responsibleAgentDisplayName
    ),
    status: item?.status || "ACTIVE"
  };
}

const shipments = computed(() => rawShipments.value.map(normalizeShipment));
const customers = computed(() =>
  rawCustomers.value
    .map(normalizeCustomer)
    .filter((customer) => String(customer.status).toUpperCase() !== "DELETED")
);
const shipmentCount = computed(() => Math.max(shipmentTotal.value || 0, shipments.value.length));
const customerCount = computed(() => Math.max(customerTotal.value || 0, customers.value.length));
const recentShipments = computed(() => shipments.value.slice(0, 6));
const unassignedShipments = computed(() => shipments.value.filter((item) => !item.customer));
const customersWithoutAgent = computed(() =>
  customers.value.filter(
    (customer) =>
      !customer.hasAgent && ["SHIPPER", "CONSIGNEE"].includes(customer.partyRole.toUpperCase())
  )
);
const pendingTracking = computed(() =>
  shipments.value.filter(
    (item) => !item.status || intent.pending.test(item.status)
  )
);
const started = computed(() => messages.value.length > 0);
const currentHour = new Date().getHours();
const heroTitle = computed(() =>
  copy(
    currentHour < 12
      ? "heroTitleMorning"
      : currentHour < 18
        ? "heroTitleAfternoon"
        : "heroTitleEvening"
  )
);
const heroSuggestions = computed(() => [
  {
    key: "shipment",
    title: copy("suggestionShipmentTitle"),
    desc: copy("suggestionShipmentDesc"),
    prompt: copy("chipShipmentsPrompt")
  },
  {
    key: "customer",
    title: copy("suggestionCustomerTitle"),
    desc: copy("suggestionCustomerDesc"),
    prompt: copy("chipCustomersPrompt")
  },
  {
    key: "pending",
    title: copy("suggestionPendingTitle"),
    desc: copy("suggestionPendingDesc"),
    prompt: copy("chipPendingPrompt")
  },
  {
    key: "advice",
    title: copy("suggestionAdviceTitle"),
    desc: copy("suggestionAdviceDesc"),
    prompt: copy("chipAdvicePrompt")
  }
]);
const quickActions = computed(() => [
  { key: "new", icon: "plus", label: copy("quickNewShipment"), to: { name: "business-shipments-new" } },
  { key: "shipments", icon: "box", label: copy("quickShipments"), to: { name: "business-shipments" } },
  { key: "customers", icon: "users", label: copy("quickCustomers"), to: { name: "business-customers" } },
  { key: "packing", icon: "layers", label: copy("quickPacking"), to: "/planner/cargos" }
]);
function resetChat() {
  messages.value = [];
  input.value = "";
  thinking.value = false;
}

const roleLabel = (role) => {
  const key = { SHIPPER: "customers.roleShipper", CONSIGNEE: "customers.roleConsignee" }[
    String(role || "").toUpperCase()
  ];
  return key ? t(key) : role || "";
};
const pendingReasonLabel = (reason) => {
  const key = {
    NO_MATCH: "pendingReasonNoMatch",
    AMBIGUOUS: "pendingReasonAmbiguous",
    ROLE_CONFLICT: "pendingReasonRoleConflict"
  }[String(reason || "").toUpperCase()];
  return key ? copy(key) : reason || copy("pendingReasonNoMatch");
};
function stampUpdatedAt() {
  try {
    updatedAt.value = new Intl.DateTimeFormat(currentLocale.value, {
      hour: "2-digit",
      minute: "2-digit"
    }).format(new Date());
  } catch {
    updatedAt.value = "";
  }
}
async function scrollToEnd() {
  await nextTick();
  if (messagesEl.value) messagesEl.value.scrollTop = messagesEl.value.scrollHeight;
}
function pushAssistant(text, block = null) {
  messages.value.push({ id: nextMessageId++, role: "assistant", text, block });
  return scrollToEnd();
}
function pushUser(text) {
  messages.value.push({ id: nextMessageId++, role: "user", text });
  return scrollToEnd();
}

function listFrom(response) {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.items)) return response.items;
  if (Array.isArray(response?.rows)) return response.rows;
  return [];
}
async function loadAllShipments() {
  const collected = [];
  let total = Infinity;
  for (let page = 1; page <= 10; page++) {
    const response = await fetchAvailableBusinessShipments({ page, pageSize: 100 });
    const list = listFrom(response);
    collected.push(...list);
    const reported = Number(response?.total);
    if (Number.isFinite(reported) && reported >= 0) total = reported;
    if (!list.length || collected.length >= total) break;
    if (list.length < 100 && !Number.isFinite(Number(response?.total))) break;
  }
  return { items: collected, total: Number.isFinite(total) ? total : collected.length };
}
async function loadPendingMatches() {
  if (typeof fetchPendingClientMatches !== "function") return;
  try {
    const response = await fetchPendingClientMatches();
    pendingMatches.value = listFrom(response);
  } catch (cause) {
    markApiErrorHandled(cause);
  }
}
async function loadSnapshot({ initial = false } = {}) {
  if (initial) loading.value = true;
  else refreshing.value = true;
  let anyFailed = false;
  const [shipmentResult, customerResult, pendingResult] = await Promise.allSettled([
    typeof fetchAvailableBusinessShipments === "function"
      ? loadAllShipments()
      : Promise.resolve({ items: [] }),
    typeof fetchBusinessCustomers === "function"
      ? fetchBusinessCustomers()
      : Promise.resolve({ items: [] }),
    typeof fetchPendingClientMatches === "function"
      ? fetchPendingClientMatches()
      : Promise.resolve({ items: [] })
  ]);
  if (shipmentResult.status === "fulfilled") {
    const list = listFrom(shipmentResult.value);
    rawShipments.value = list;
    const total = Number(shipmentResult.value?.total);
    shipmentTotal.value = Number.isFinite(total) && total > 0 ? total : list.length;
  } else {
    markApiErrorHandled(shipmentResult.reason);
    anyFailed = true;
  }
  if (customerResult.status === "fulfilled") {
    const list = listFrom(customerResult.value);
    rawCustomers.value = list;
    const total = Number(customerResult.value?.total);
    customerTotal.value = Number.isFinite(total) && total > 0 ? total : list.length;
  } else {
    markApiErrorHandled(customerResult.reason);
    anyFailed = true;
  }
  if (pendingResult.status === "fulfilled") {
    pendingMatches.value = listFrom(pendingResult.value);
  } else {
    markApiErrorHandled(pendingResult.reason);
    anyFailed = true;
  }
  loadFailed.value = anyFailed;
  stampUpdatedAt();
  loading.value = false;
  refreshing.value = false;
}
async function refreshData() {
  if (refreshing.value) return;
  await loadSnapshot();
}

function extractReference(text) {
  const matches = String(text).toUpperCase().match(/[A-Z0-9][A-Z0-9./-]{3,30}/g) || [];
  return (
    matches.find(
      (token) => /\d/.test(token) && !/^(?:20\d{2}|ETD|ETA|COSCO|MAERSK|OOCL|MSC|CMA)$/.test(token)
    ) || ""
  );
}
function searchTerms(text) {
  const cleaned = String(text)
    .replace(/[？?，,。！!、；;：:]/g, " ")
    .replace(
      intent.stopWords,
      " "
    );
  return [
    ...new Set(
      cleaned
        .split(/\s+/)
        .map((value) => value.trim().toLowerCase())
        .filter((value) => value.length >= 2)
    )
  ];
}
function buildSuggestions() {
  const items = [];
  if (pendingMatches.value.length) {
    items.push({
      title: copy("suggestionPendingTitle"),
      detail: copy("suggestionPendingDetail", { count: pendingMatches.value.length }),
      action: { label: copy("goShipments"), to: { name: "business-shipments", query: { pending: "1" } } }
    });
  }
  if (unassignedShipments.value.length) {
    items.push({
      title: copy("suggestionNoCustomerTitle"),
      detail: copy("suggestionNoCustomerDetail", { count: unassignedShipments.value.length }),
      action: { label: copy("goShipments"), to: { name: "business-shipments" } }
    });
  }
  if (customersWithoutAgent.value.length) {
    items.push({
      title: copy("suggestionNoAgentTitle"),
      detail: copy("suggestionNoAgentDetail", { count: customersWithoutAgent.value.length }),
      action: { label: copy("goCustomers"), to: { name: "business-customers" } }
    });
  }
  if (pendingTracking.value.length) {
    items.push({
      title: copy("suggestionTrackingTitle"),
      detail: copy("suggestionTrackingDetail", { count: pendingTracking.value.length }),
      action: { label: copy("goShipments"), to: { name: "business-shipments" } }
    });
  }
  if (!items.length) {
    items.push({
      title: copy("suggestionHealthyTitle"),
      detail: copy("suggestionHealthyDetail"),
      action: { label: copy("goNewShipment"), to: { name: "business-shipments-new" } }
    });
  }
  return items.slice(0, 4);
}
function pendingBlockItems() {
  return pendingMatches.value.map((item) => ({
    id: item.id || `${item.clientCode}-${item.referenceNo}`,
    clientCode: item.clientCode || "",
    reference: item.referenceNo || item.shipmentId || "—",
    carrier: item.carrier || "",
    reason: item.reason || "NO_MATCH"
  }));
}
async function buildAnswer(raw) {
  const text = String(raw || "").trim();
  const lower = text.toLowerCase();
  const reference = extractReference(text);

  if (intent.unmatched.test(lower)) {
    await loadPendingMatches();
    const items = pendingBlockItems();
    if (!items.length) return { text: copy("pendingNone") };
    return {
      text: copy("pendingFound", { count: items.length }),
      block: { type: "pending", items: items.slice(0, 6) }
    };
  }
  if (intent.create.test(lower)) {
    return {
      text: copy("newShipmentHelp"),
      block: {
        type: "actions",
        actions: [{ label: copy("goNewShipment"), to: { name: "business-shipments-new" } }]
      }
    };
  }
  if (/\betd\b|\beta\b/.test(lower) && !reference) return { text: copy("etdEta") };
  if (intent.demurrage.test(lower)) return { text: copy("demurrage") };
  if (intent.billRelease.test(lower)) return { text: copy("blAdvice") };
  if (intent.clientCode.test(lower) && !intent.customerSearch.test(lower)) {
    return { text: copy("clientCodeHelp") };
  }
  if (intent.advice.test(lower)) {
    return { text: copy("suggestionsIntro"), block: { type: "suggestions", items: buildSuggestions() } };
  }
  if (intent.customer.test(lower)) {
    const terms = searchTerms(text);
    const matched = terms.length
      ? customers.value.filter((customer) =>
          terms.every((term) =>
            [customer.name, customer.clientCode, customer.username, customer.agent, customer.partyRole]
              .filter(Boolean)
              .join(" ")
              .toLowerCase()
              .includes(term)
          )
        )
      : customers.value;
    if (!matched.length) {
      return {
        text: copy("noCustomerFound", { query: terms.join(" ") || text }),
        block: {
          type: "actions",
          actions: [{ label: copy("goCustomers"), to: { name: "business-customers" } }]
        }
      };
    }
    const items = matched.slice(0, 6);
    return {
      text: copy(terms.length ? "customerFound" : "customerList", { count: items.length }),
      block: { type: "customers", items }
    };
  }
  if (reference || intent.shipment.test(lower)) {
    let terms = searchTerms(text);
    if (reference) {
      const lowerReference = reference.toLowerCase();
      terms = [lowerReference, ...terms.filter((term) => term !== lowerReference)];
    }
    let matched = shipments.value;
    if (terms.length) {
      matched = shipments.value.filter((item) =>
        terms.every((term) =>
          [
            item.reference,
            item.shipmentId,
            item.carrier,
            item.status,
            item.customer,
            item.customerClientCode,
            item.customerAgent,
            item.vesselVoyage
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(term)
        )
      );
    }
    if (!matched.length) {
      return {
        text: copy("noShipmentFound", { query: reference || terms.join(" ") || text }),
        block: {
          type: "actions",
          actions: [{ label: copy("goShipments"), to: { name: "business-shipments" } }]
        }
      };
    }
    const items = matched.slice(0, 5);
    return {
      text: copy(terms.length ? "shipmentFound" : "recentShipments", { count: items.length }),
      block: { type: "shipments", items }
    };
  }
  if (intent.greeting.test(lower)) return { text: copy("greeting") };
  return { text: copy("fallback") };
}
async function ask(prompt) {
  const value = String(prompt ?? input.value ?? "").trim();
  if (!value || thinking.value) return;
  input.value = "";
  await pushUser(value);
  thinking.value = true;
  try {
    await new Promise((resolve) => setTimeout(resolve, 120));
    const answer = await buildAnswer(value);
    await pushAssistant(answer.text, answer.block || null);
  } catch (cause) {
    markApiErrorHandled(cause);
    await pushAssistant(copy("fallback"));
  } finally {
    thinking.value = false;
    await scrollToEnd();
  }
}
onMounted(() => {
  void loadSnapshot({ initial: true });
});
</script>

<template>
  <section class="lp-assistant-page" :class="{ 'is-started': started }">
    <header class="lp-head">
      <div class="lp-head-main">
        <span class="lp-head-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
            <path d="M7 20c4.2-.5 5.8-6.8 10.4-6.8 2.7 0 4.1 1.6 6.2 3.7" />
            <circle cx="7" cy="20" r="1.8" fill="currentColor" stroke="none" />
            <circle cx="23.6" cy="16.9" r="1.8" fill="currentColor" stroke="none" />
            <path d="m15.7 7.8 1.3 3.5 3.5 1.3-3.5 1.3-1.3 3.5-1.3-3.5-3.5-1.3 3.5-1.3 1.3-3.5Z" fill="currentColor" stroke="none" />
          </svg>
        </span>
        <div>
          <h1>{{ copy("title") }}</h1>
          <p>{{ copy("subtitle") }}</p>
        </div>
      </div>
      <div class="lp-head-actions">
        <span class="lp-status" :data-partial="loadFailed">
          {{ loadFailed ? copy("statusPartial") : copy("statusReady") }}
        </span>
        <button type="button" class="lp-refresh" :disabled="refreshing" @click="refreshData">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>
          <span>{{ refreshing ? copy("refreshing") : copy("refresh") }}</span>
        </button>
      </div>
    </header>

    <div class="lp-layout">
      <section class="lp-chat-card">
        <div ref="messagesEl" class="lp-messages" :class="{ 'is-empty': !started }" aria-live="polite">
          <div v-if="loading && !started" class="lp-loading">
            <span class="lp-loading-orb"></span>
            <span>{{ copy("heroLoading") }}</span>
          </div>

          <section v-else-if="!started" class="lp-hero">
            <div class="lp-orb-stage" aria-hidden="true">
              <span class="lp-orb-ring"></span>
              <span class="lp-orb">
                <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M16 40c8-1 11-13 20-13 5 0 8 3 12 7" />
                  <circle cx="16" cy="40" r="3.2" fill="currentColor" stroke="none" />
                  <circle cx="48" cy="34" r="3.2" fill="currentColor" stroke="none" />
                  <path d="m31 17 2.4 6.2L40 26l-6.6 2.8L31 35l-2.4-6.2L22 26l6.6-2.8L31 17Z" fill="#ffffff" stroke="none" />
                </svg>
              </span>
            </div>
            <p class="lp-hero-eyebrow">{{ copy("heroEyebrow") }}</p>
            <h2 class="lp-hero-title">{{ heroTitle }}</h2>
            <p class="lp-hero-sub">{{ copy("heroSubtitle") }}</p>
            <p class="lp-hero-connected">
              <span class="lp-live-dot"></span>
              {{ copy("heroConnected", { shipments: shipmentCount, customers: customerCount, pending: pendingMatches.length }) }}
            </p>
            <div class="lp-suggestions-grid">
              <button
                v-for="item in heroSuggestions"
                :key="item.key"
                type="button"
                class="lp-suggestion-card"
                :disabled="thinking"
                @click="ask(item.prompt)"
              >
                <span class="lp-suggestion-icon" :data-kind="item.key">
                  <svg v-if="item.key === 'shipment'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5 12 4l9 4.5-9 4.5-9-4.5Z" /><path d="M3 8.5V15l9 4.5V13m9-4.5V15L12 19.5M7.2 6.2l9 4.5" /></svg>
                  <svg v-else-if="item.key === 'customer'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M16 19v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V19" /><circle cx="9" cy="6" r="3.5" /><path d="M22 19v-1.5a4 4 0 0 0-3-3.87M16 2.7a4 4 0 0 1 0 7.6" /></svg>
                  <svg v-else-if="item.key === 'pending'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2.8 19h18.4L12 3Z" /><path d="M12 9v4.5M12 16.5h.01" /></svg>
                  <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19V9m5 10V5m5 14v-7m5 7V8" /><path d="m3 5 4-2 4 2 4-2 5 2" /></svg>
                </span>
                <span class="lp-suggestion-copy">
                  <b>{{ item.title }}</b>
                  <small>{{ item.desc }}</small>
                </span>
                <span class="lp-suggestion-arrow" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-5-5 5 5-5 5" /></svg>
                </span>
              </button>
            </div>
          </section>

          <template v-else>
            <template v-for="message in messages" :key="message.id">
              <div v-if="message.role === 'user'" class="lp-message is-user">
                <div class="lp-bubble"><p>{{ message.text }}</p></div>
              </div>
              <div v-else class="lp-message is-assistant">
                <span class="lp-message-avatar" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7L12 3Z" /><path d="m18.5 15 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" /></svg>
                </span>
                <div class="lp-bubble">
                  <p>{{ message.text }}</p>
                  <template v-if="message.block?.type === 'shipments'">
                    <div class="lp-result-list">
                      <RouterLink
                        v-for="item in message.block.items"
                        :key="item.shipmentId || item.reference"
                        class="lp-result-row"
                        :to="{ name: 'business-shipments-detail', params: { shipmentId: item.shipmentId } }"
                      >
                        <span class="lp-result-badge" :data-kind="item.carrier ? 'carrier' : 'default'">{{ item.carrier || 'SHP' }}</span>
                        <div class="lp-result-main">
                          <b>{{ item.reference }}</b>
                          <small>{{ [item.status, item.customer || copy("noCustomer"), item.customerAgent || copy("noAgent")].filter(Boolean).join(" · ") }}</small>
                        </div>
                        <span class="lp-result-link">{{ copy("viewShipment") }} <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7" /></svg></span>
                      </RouterLink>
                    </div>
                  </template>
                  <template v-else-if="message.block?.type === 'customers'">
                    <div class="lp-result-list">
                      <RouterLink
                        v-for="item in message.block.items"
                        :key="item.id || item.name"
                        class="lp-result-row"
                        :to="{ name: 'business-customers-detail', params: { customerId: item.id } }"
                      >
                        <span class="lp-result-avatar">{{ (item.name || '?').slice(0, 1) }}</span>
                        <div class="lp-result-main">
                          <b>{{ item.name }} <em v-if="item.clientCode">{{ item.clientCode }}</em></b>
                          <small>{{ [roleLabel(item.partyRole), item.agent || copy("noAgent")].filter(Boolean).join(" · ") }}</small>
                        </div>
                        <span class="lp-result-link">{{ copy("viewCustomer") }} <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7" /></svg></span>
                      </RouterLink>
                    </div>
                  </template>
                  <template v-else-if="message.block?.type === 'pending'">
                    <div class="lp-result-list">
                      <div v-for="item in message.block.items" :key="item.id" class="lp-result-row is-static is-pending">
                        <span class="lp-result-badge">{{ (item.clientCode || '—').slice(0, 5) }}</span>
                        <div class="lp-result-main">
                          <b>{{ item.clientCode || "—" }} <em>{{ item.reference }}</em></b>
                          <small>{{ [item.carrier, pendingReasonLabel(item.reason)].filter(Boolean).join(" · ") }}</small>
                        </div>
                      </div>
                    </div>
                    <RouterLink class="lp-inline-action" :to="{ name: 'business-shipments', query: { pending: '1' } }">
                      {{ copy("pendingAction") }}
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-5-5 5 5-5 5" /></svg>
                    </RouterLink>
                  </template>
                  <template v-else-if="message.block?.type === 'suggestions'">
                    <div class="lp-suggestions">
                      <div v-for="(item, index) in message.block.items" :key="`${index}-${item.title}`" class="lp-suggestion">
                        <span class="lp-suggestion-index">{{ index + 1 }}</span>
                        <div class="lp-suggestion-copy">
                          <b>{{ item.title }}</b>
                          <small>{{ item.detail }}</small>
                        </div>
                        <RouterLink :to="item.action.to">{{ item.action.label }}</RouterLink>
                      </div>
                    </div>
                  </template>
                  <template v-else-if="message.block?.type === 'actions'">
                    <div class="lp-action-links">
                      <RouterLink v-for="action in message.block.actions" :key="action.label" class="lp-inline-action" :to="action.to">
                        {{ action.label }}
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-5-5 5 5-5 5" /></svg>
                      </RouterLink>
                    </div>
                  </template>
                </div>
              </div>
            </template>
            <div v-if="thinking" class="lp-thinking">
              <span class="lp-message-avatar" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7L12 3Z" /></svg>
              </span>
              <span class="lp-thinking-bubble">
                <span class="lp-thinking-dots"><i></i><i></i><i></i></span>
                {{ copy("thinking") }}
              </span>
            </div>
          </template>
        </div>

        <div class="lp-composer">
          <form class="lp-composer-box" @submit.prevent="ask()">
            <span class="lp-composer-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7L12 3Z" /><path d="m18.5 15 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" /></svg>
            </span>
            <input
              v-model="input"
              type="text"
              :placeholder="copy('inputPlaceholder')"
              :disabled="thinking"
              autocomplete="off"
            />
            <button type="submit" class="lp-send" :disabled="thinking || !input.trim()" :aria-label="copy('send')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5m-6 6 6-6 6 6" /></svg>
            </button>
          </form>
          <div class="lp-composer-meta">
            <span>{{ copy("inputHint") }}</span>
            <button v-if="started" type="button" class="lp-new-chat" @click="resetChat">{{ copy("newChat") }}</button>
          </div>
        </div>
      </section>

      <aside class="lp-side">
        <section class="lp-side-card lp-overview">
          <div class="lp-overview-glow" aria-hidden="true"></div>
          <header>
            <h2>{{ copy("overviewTitle") }}</h2>
            <small v-if="updatedAt">{{ copy("overviewUpdated", { time: updatedAt }) }}</small>
          </header>
          <div class="lp-overview-grid">
            <RouterLink :to="{ name: 'business-shipments' }">
              <b>{{ shipmentCount }}</b><span>{{ copy("overviewShipments") }}</span>
            </RouterLink>
            <RouterLink :to="{ name: 'business-customers' }">
              <b>{{ customerCount }}</b><span>{{ copy("overviewCustomers") }}</span>
            </RouterLink>
            <RouterLink :to="{ name: 'business-shipments' }" :class="{ 'has-pending': pendingMatches.length }">
              <b>{{ pendingMatches.length }}</b><span>{{ copy("overviewPending") }}</span>
            </RouterLink>
          </div>
        </section>

        <section class="lp-side-card lp-quick-actions">
          <h2>{{ copy("quickTitle") }}</h2>
          <div class="lp-quick-grid">
            <RouterLink v-for="action in quickActions" :key="action.key" :to="action.to">
              <span class="lp-quick-icon">
                <svg v-if="action.icon === 'plus'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
                <svg v-else-if="action.icon === 'box'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5 12 4l9 4.5-9 4.5-9-4.5Z" /><path d="M3 8.5V15l9 4.5V13m9-4.5V15L12 19.5" /></svg>
                <svg v-else-if="action.icon === 'users'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M16 19v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V19" /><circle cx="9" cy="6" r="3.5" /><path d="M22 19v-1.5a4 4 0 0 0-3-3.87M16 2.7a4 4 0 0 1 0 7.6" /></svg>
                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Z" /><path d="m3 12 9 4.5 9-4.5M3 16.5 12 21l9-4.5" /></svg>
              </span>
              <span>{{ action.label }}</span>
              <svg class="lp-quick-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-5-5 5 5-5 5" /></svg>
            </RouterLink>
          </div>
        </section>

        <section class="lp-side-card lp-recent">
          <header>
            <h2>{{ copy("recentTitle") }}</h2>
            <RouterLink :to="{ name: 'business-shipments' }">{{ copy("recentAll") }}</RouterLink>
          </header>
          <div class="lp-recent-list">
            <p v-if="!recentShipments.length" class="lp-side-empty">{{ copy("recentEmpty") }}</p>
            <RouterLink
              v-for="item in recentShipments"
              :key="item.shipmentId || item.reference"
              class="lp-recent-row"
              :to="{ name: 'business-shipments-detail', params: { shipmentId: item.shipmentId } }"
            >
              <div>
                <b>{{ item.reference }}</b>
                <small>{{ [item.carrier, item.customer || copy("noCustomer")].filter(Boolean).join(" · ") }}</small>
              </div>
              <span class="lp-recent-status">{{ item.status }}</span>
            </RouterLink>
          </div>
        </section>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.lp-assistant-page {
  position: relative;
  box-sizing: border-box;
  display: flex;
  overflow: hidden;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  max-width: 1480px;
  margin: 0 auto;
  padding: var(--workspace-gap) var(--workspace-content-padding);
  gap: 12px;
  isolation: isolate;
}
:global(.persistent-workspace__page:has(.lp-assistant-page)) {
  overflow: hidden !important;
}
.lp-head {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.lp-head-main {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.lp-head-mark {
  display: grid;
  flex: none;
  width: 40px;
  height: 40px;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: var(--radius-card);
  color: var(--color-surface);
  background: var(--color-primary);
}
.lp-head-mark svg {
  width: 24px;
  height: 24px;
}
.lp-head h1 {
  margin: 0;
  color: var(--color-primary);
  font-size: var(--text-page-title);
  font-weight: var(--weight-heading);
  line-height: 1.45;
}
.lp-head p {
  margin: 3px 0 0;
  color: var(--color-muted);
  font-size: var(--text-caption);
}
.lp-head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.lp-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  color: var(--color-success);
  background: rgba(255, 255, 255, 0.72);
  font-size: var(--text-caption);
  font-weight: var(--weight-label);
  backdrop-filter: blur(6px);
}
.lp-status::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-success);
}
.lp-status[data-partial="true"] {
  color: var(--color-warning-text);
  border-color: var(--el-color-warning-light-8);
}
.lp-status[data-partial="true"]::before {
  background: var(--color-warning);
}
.lp-refresh {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-card);
  color: var(--color-secondary);
  background: rgba(255, 255, 255, 0.85);
  font-size: var(--text-caption);
  font-weight: var(--weight-label);
  cursor: pointer;
  transition: border-color 160ms ease, background 160ms ease, transform 160ms ease;
}
.lp-refresh svg {
  width: 14px;
  height: 14px;
}
.lp-refresh:hover:not(:disabled) {
  border-color: var(--color-accent);
  background: var(--color-accent-soft);
}
.lp-refresh:active:not(:disabled) {
  transform: scale(0.98);
}
.lp-refresh:disabled {
  cursor: wait;
  opacity: 0.6;
}
.lp-layout {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr) 334px;
  gap: 14px;
  min-height: 0;
}
.lp-chat-card {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  border: 1px solid rgba(203, 218, 232, 0.9);
  border-radius: var(--radius-card);
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(10px);
}
.lp-messages {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 13px;
  min-height: 0;
  padding: 16px 18px 12px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--color-border-strong) transparent;
}
.lp-messages.is-empty {
  overflow: hidden;
  padding: 0 18px;
}
.lp-loading {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--color-muted);
  font-size: var(--text-body);
}
.lp-loading-orb {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 2px solid var(--color-border);
  border-top-color: var(--color-accent);
  animation: lp-spin 0.9s linear infinite;
}
.lp-hero {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 0;
  padding: 4px 4px 6px;
  text-align: center;
  animation: lp-rise 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.lp-orb-stage {
  position: relative;
  display: grid;
  width: 68px;
  height: 68px;
  margin-bottom: 10px;
  place-items: center;
}
.lp-orb-ring {
  position: absolute;
  inset: 0;
  border-radius: 24px;
  background: conic-gradient(from 210deg, rgba(42, 164, 201, 0), rgba(42, 164, 201, 0.45), rgba(27, 108, 168, 0.12), rgba(42, 164, 201, 0));
  filter: blur(6px);
  animation: lp-spin 9s linear infinite;
}
.lp-orb {
  position: relative;
  display: grid;
  width: 60px;
  height: 60px;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.38);
  border-radius: var(--radius-card);
  color: #eaf8ff;
  background: var(--color-primary);
  animation: lp-float 5.6s ease-in-out infinite;
}
.lp-orb svg {
  width: 38px;
  height: 38px;
}
.lp-hero-eyebrow {
  margin: 0;
  color: var(--color-link);
  font-size: var(--text-caption);
  font-weight: var(--weight-heading);
}
.lp-hero-title {
  margin: 5px 0 0;
  color: var(--color-primary);
  font-size: 18px;
  font-weight: var(--weight-heading);
  line-height: 1.45;
}
.lp-hero-sub {
  margin: 6px 0 0;
  color: var(--color-muted);
  font-size: var(--text-body);
}
.lp-hero-connected {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin: 10px 0 0;
  padding: 5px 11px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  color: #3d6486;
  background: var(--color-sheet);
  font-size: var(--text-caption);
  font-weight: var(--weight-label);
  font-variant-numeric: tabular-nums;
}
.lp-live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-success);
}
.lp-suggestions-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
  width: min(100%, 660px);
  margin-top: 16px;
  text-align: left;
}
.lp-suggestion-card {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 66px;
  padding: 11px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  color: inherit;
  background: var(--color-surface);
  cursor: pointer;
  text-align: left;
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms ease, box-shadow 180ms ease, background 180ms ease;
}
.lp-suggestion-card:hover:not(:disabled) {
  transform: translateY(-2px);
  border-color: var(--color-border-hover);
  background: var(--color-surface);
}
.lp-suggestion-card:active:not(:disabled) {
  transform: translateY(0);
}
.lp-suggestion-card:disabled {
  cursor: wait;
  opacity: 0.6;
}
.lp-suggestion-icon {
  display: grid;
  flex: none;
  width: 34px;
  height: 34px;
  place-items: center;
  border-radius: var(--radius-card);
  color: var(--color-link);
  background: var(--color-selected);
}
.lp-suggestion-icon[data-kind="pending"] {
  color: var(--color-warning-text);
  background: var(--color-warning-soft);
}
.lp-suggestion-icon[data-kind="advice"] {
  color: var(--color-primary);
  background: var(--el-color-primary-light-9);
}
.lp-suggestion-icon[data-kind="customer"] {
  color: var(--color-success);
  background: var(--color-success-soft);
}
.lp-suggestion-icon svg {
  width: 18px;
  height: 18px;
}
.lp-suggestion-copy {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}
.lp-suggestion-copy b {
  color: var(--color-primary);
  font-size: var(--text-body);
  font-weight: var(--weight-heading);
}
.lp-suggestion-copy small {
  color: var(--color-muted);
  font-size: var(--text-caption);
  line-height: 1.45;
}
.lp-suggestion-arrow {
  display: grid;
  flex: none;
  width: 22px;
  height: 22px;
  place-items: center;
  color: var(--color-border-hover);
  transition: transform 180ms ease, color 180ms ease;
}
.lp-suggestion-arrow svg {
  width: 14px;
  height: 14px;
}
.lp-suggestion-card:hover .lp-suggestion-arrow {
  color: var(--color-accent);
  transform: translateX(2px);
}
.lp-message {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  max-width: 100%;
  animation: lp-rise 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.lp-message.is-user {
  justify-content: flex-end;
}
.lp-message-avatar {
  display: grid;
  flex: none;
  width: 28px;
  height: 28px;
  margin-top: 2px;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.36);
  border-radius: var(--radius-card);
  color: var(--color-surface);
  background: var(--color-primary);
}
.lp-message-avatar svg {
  width: 16px;
  height: 16px;
}
.lp-bubble {
  max-width: min(84%, 800px);
  padding: 10px 13px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  color: var(--color-secondary);
  background: var(--color-sheet);
  font-size: var(--text-body);
  line-height: 1.58;
}
.lp-message.is-user .lp-bubble {
  max-width: min(74%, 620px);
  padding: 10px 14px;
  border: 0;
  border-radius: var(--radius-card);
  color: var(--color-surface);
  background: var(--color-primary);
}
.lp-bubble > p {
  margin: 0;
  white-space: pre-wrap;
}
.lp-result-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 9px;
}
.lp-result-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  color: inherit;
  background: var(--color-surface);
  text-decoration: none;
  transition: border-color 160ms ease, box-shadow 160ms ease, transform 160ms ease;
}
.lp-result-row:hover {
  border-color: var(--color-border-hover);
  transform: translateY(-1px);
}
.lp-result-row.is-static:hover {
  border-color: var(--color-border);
  transform: none;
}
.lp-result-row.is-pending {
  border-left: 3px solid var(--color-warning);
}
.lp-result-badge {
  display: grid;
  flex: none;
  min-width: 38px;
  height: 26px;
  padding: 0 7px;
  place-items: center;
  border-radius: var(--radius-card);
  color: var(--color-primary);
  background: var(--color-selected);
  font-size: var(--text-caption);
  font-weight: var(--weight-heading);
}
.lp-result-avatar {
  display: grid;
  flex: none;
  width: 30px;
  height: 30px;
  place-items: center;
  border-radius: var(--radius-card);
  color: #215f8d;
  background: var(--color-accent-soft);
  font-size: var(--text-caption);
  font-weight: var(--weight-heading);
}
.lp-result-main {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}
.lp-result-main b {
  color: var(--color-primary);
  font-size: var(--text-body);
  font-weight: var(--weight-heading);
}
.lp-result-main em {
  margin-left: 4px;
  color: var(--color-link);
  font-style: normal;
  font-weight: var(--weight-label);
}
.lp-result-main small {
  color: var(--color-muted);
  font-size: var(--text-caption);
  overflow-wrap: anywhere;
}
.lp-result-link {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 2px;
  color: var(--color-link);
  font-size: var(--text-caption);
  font-weight: var(--weight-label);
}
.lp-result-link svg {
  width: 12px;
  height: 12px;
}
.lp-inline-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  margin-top: 9px;
  padding: 0 12px;
  border-radius: var(--radius-card);
  color: var(--color-surface);
  background: var(--color-primary);
  font-size: var(--text-caption);
  font-weight: var(--weight-label);
  text-decoration: none;
  transition: transform 160ms ease, box-shadow 160ms ease;
}
.lp-inline-action:hover {
  transform: translateY(-1px);
}
.lp-inline-action svg {
  width: 13px;
  height: 13px;
}
.lp-action-links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.lp-suggestions {
  display: grid;
  gap: 6px;
  margin-top: 9px;
}
.lp-suggestion {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  background: var(--color-surface);
}
.lp-suggestion-index {
  display: grid;
  flex: none;
  width: 22px;
  height: 22px;
  place-items: center;
  border-radius: var(--radius-card);
  color: var(--color-link);
  background: var(--color-selected);
  font-size: var(--text-caption);
  font-weight: var(--weight-heading);
}
.lp-suggestion .lp-suggestion-copy {
  flex: 1;
}
.lp-suggestion b {
  color: var(--color-primary);
  font-size: var(--text-caption);
  font-weight: var(--weight-heading);
}
.lp-suggestion small {
  display: block;
  margin-top: 1px;
  color: var(--color-muted);
  font-size: var(--text-caption);
}
.lp-suggestion > a {
  flex: none;
  color: var(--color-link);
  font-size: var(--text-caption);
  font-weight: var(--weight-label);
  text-decoration: none;
}
.lp-suggestion > a:hover {
  text-decoration: underline;
}
.lp-thinking {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  color: var(--color-muted);
  font-size: var(--text-caption);
}
.lp-thinking-bubble {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  background: var(--color-sheet);
}
.lp-thinking-dots {
  display: inline-flex;
  gap: 3px;
}
.lp-thinking-dots i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #3d84b8;
  animation: lp-bounce 1.1s ease-in-out infinite;
}
.lp-thinking-dots i:nth-child(2) {
  animation-delay: 0.15s;
}
.lp-thinking-dots i:nth-child(3) {
  animation-delay: 0.3s;
}
.lp-composer {
  flex: none;
  padding: 8px 14px 9px;
  border-top: 1px solid var(--color-surface-subtle);
  background: var(--color-surface);
}
.lp-composer-box {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 46px;
  padding: 5px 6px 5px 12px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-card);
  background: var(--color-surface);
  transition: border-color 180ms ease, box-shadow 180ms ease;
}
.lp-composer-box:focus-within {
  border-color: var(--color-ring);
  box-shadow: var(--focus-halo);
}
.lp-composer-icon {
  display: grid;
  flex: none;
  width: 24px;
  height: 24px;
  place-items: center;
  color: var(--color-accent);
}
.lp-composer-icon svg {
  width: 18px;
  height: 18px;
}
.lp-composer-box input {
  flex: 1;
  min-width: 0;
  height: 34px;
  padding: 0;
  border: 0;
  color: var(--color-primary);
  background: transparent;
  font-size: var(--text-body);
  outline: none;
}
.lp-composer-box input::placeholder {
  color: var(--color-placeholder);
}
.lp-send {
  display: grid;
  flex: none;
  width: 36px;
  height: 36px;
  place-items: center;
  border: 0;
  border-radius: var(--radius-card);
  color: var(--color-surface);
  background: var(--color-primary);
  cursor: pointer;
  transition: transform 160ms ease, box-shadow 160ms ease, filter 160ms ease;
}
.lp-send svg {
  width: 17px;
  height: 17px;
}
.lp-send:hover:not(:disabled) {
  filter: brightness(1.07);
}
.lp-send:active:not(:disabled) {
  transform: scale(0.95);
}
.lp-send:disabled {
  cursor: not-allowed;
  filter: saturate(0.3);
  opacity: 0.45;
}
.lp-composer-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 5px;
  padding: 0 2px;
  color: var(--color-muted);
  font-size: var(--text-caption);
}
.lp-composer-meta > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lp-new-chat {
  flex: none;
  padding: 0;
  border: 0;
  color: var(--color-link);
  background: transparent;
  font-size: var(--text-caption);
  font-weight: var(--weight-label);
  cursor: pointer;
}
.lp-new-chat:hover {
  text-decoration: underline;
}
.lp-side {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
}
.lp-side-card {
  position: relative;
  flex: none;
  padding: 14px 15px;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  background: rgba(255, 255, 255, 0.95);
}
.lp-side-card h2 {
  margin: 0;
  color: var(--color-primary);
  font-size: var(--text-section-title);
  font-weight: var(--weight-heading);
}
.lp-overview {
  color: var(--color-surface);
  border-color: rgba(255, 255, 255, 0.12);
  background: var(--color-primary);
}
.lp-overview-glow { display: none; }
.lp-overview header {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 11px;
}
.lp-overview h2 {
  color: #f1f8ff;
}
.lp-overview header small {
  color: rgba(220, 236, 250, 0.85);
  font-size: var(--text-caption);
}
.lp-overview-grid {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.lp-overview-grid a {
  display: grid;
  gap: 3px;
  padding: 9px 10px;
  border-radius: var(--radius-card);
  color: inherit;
  background: transparent;
  text-decoration: none;
  transition: background 160ms ease, border-color 160ms ease;
}
.lp-overview-grid a:hover {
  background: rgba(255, 255, 255, 0.13);
}
.lp-overview-grid b {
  color: var(--color-surface);
  font-size: var(--text-kpi);
  font-weight: var(--weight-heading);
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
}
.lp-overview-grid span {
  color: rgba(214, 232, 247, 0.78);
  font-size: var(--text-caption);
}
.lp-overview-grid a.has-pending b {
  color: #ffd28b;
}
.lp-side-card header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 10px;
}
.lp-side-card header a {
  color: var(--color-muted);
  font-size: var(--text-caption);
  text-decoration: none;
}
.lp-side-card header a:hover {
  color: var(--color-link);
}
.lp-quick-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 10px;
}
.lp-quick-grid a {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 9px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  color: var(--color-secondary);
  background: var(--color-surface);
  font-size: var(--text-caption);
  font-weight: var(--weight-label);
  text-decoration: none;
  transition: border-color 160ms ease, box-shadow 160ms ease, transform 160ms ease;
}
.lp-quick-grid a:hover {
  transform: translateY(-1px);
  border-color: var(--color-border-hover);
}
.lp-quick-icon {
  display: grid;
  flex: none;
  width: 24px;
  height: 24px;
  place-items: center;
  border-radius: var(--radius-card);
  color: var(--color-link);
  background: var(--color-selected);
}
.lp-quick-icon svg {
  width: 14px;
  height: 14px;
}
.lp-quick-grid a > span:not(.lp-quick-icon) {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lp-quick-arrow {
  flex: none;
  width: 12px;
  height: 12px;
  color: var(--color-border-hover);
}
.lp-recent {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}
.lp-recent header {
  flex: none;
  margin-bottom: 6px;
}
.lp-recent-list {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
}
.lp-recent-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 2px;
  border-bottom: 1px solid var(--color-surface-subtle);
  color: inherit;
  text-decoration: none;
  transition: background 140ms ease;
}
.lp-recent-row:hover {
  background: #f7fbff;
}
.lp-recent-row:last-child {
  border-bottom: 0;
}
.lp-recent-row div {
  display: grid;
  gap: 1px;
  min-width: 0;
}
.lp-recent-row b {
  color: var(--color-primary);
  font-size: var(--text-caption);
  font-weight: var(--weight-heading);
}
.lp-recent-row small {
  overflow: hidden;
  color: var(--color-muted);
  font-size: var(--text-caption);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lp-recent-status {
  flex: none;
  max-width: 44%;
  overflow: hidden;
  padding: 2px 7px;
  border-radius: var(--radius-card);
  color: var(--color-link);
  background: var(--color-accent-soft);
  font-size: var(--text-caption);
  font-weight: var(--weight-label);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lp-side-empty {
  margin: 8px 0;
  color: var(--color-muted);
  font-size: var(--text-caption);
}
@keyframes lp-spin {
  to {
    transform: rotate(360deg);
  }
}
@keyframes lp-float {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-4px);
  }
}
@keyframes lp-rise {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
@keyframes lp-bounce {
  0%,
  80%,
  100% {
    opacity: 0.35;
    transform: translateY(0);
  }
  40% {
    opacity: 1;
    transform: translateY(-3px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .lp-orb,
  .lp-orb-ring,
  .lp-thinking-dots i,
  .lp-loading-orb {
    animation: none;
  }
  .lp-hero,
  .lp-message {
    animation: none;
  }
}
@media (max-width: 1000px) {
  :global(.persistent-workspace__page:has(.lp-assistant-page)) {
    overflow: auto !important;
  }
  .lp-assistant-page {
    height: auto;
    min-height: 100%;
    padding: 16px;
    overflow: visible;
  }
  .lp-layout {
    grid-template-columns: 1fr;
  }
  .lp-chat-card {
    min-height: 560px;
  }
  .lp-recent {
    max-height: 260px;
  }
}
</style>
