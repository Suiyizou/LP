<script setup>
import AssistantModes from "./AssistantModes.vue";
import { readTools } from "./tools.js";
import { normalizeCustomer, normalizeShipment, summarize } from "./lookup.js";
import { Clock, Delete, Close } from "@element-plus/icons-vue";
import { followUp } from "../../i18n/assistantPatterns.js";
import { readHistory, saveHistory, scopeFor, makeScope, resolveScope, topics, bookmarkScope, indexVisible, isSubset, breakdown } from "./queryHistory.js";
import { canUse, identityView } from "../../services/identityCenter.js";
import { intent } from "../../i18n/assistantPatterns.js";
import { computed, nextTick, onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { useI18n } from "vue-i18n";
import { currentLocale } from "../../i18n";
import { markApiErrorHandled } from "../../services/apiClient";
import {
  readAssistantShipments,
  readAssistantCustomers,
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

const shipments = computed(() => rawShipments.value.map(item => normalizeShipment(item, copy("unknownStatus"))));
const customers = computed(() =>
  rawCustomers.value
    .map(normalizeCustomer)
    .filter((customer) => String(customer.status).toUpperCase() !== "DELETED")
);
const shipmentCount = computed(() => Math.max(shipmentTotal.value || 0, shipments.value.length));
const customerCount = computed(() => Math.max(customerTotal.value || 0, customers.value.length));
const recentShipments = computed(() => shipments.value.slice(0, 6));
const unassignedShipments = computed(() => shipments.value.filter((item) => item.knownOwnership && !item.bound));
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
const partial = computed(() => shipments.value.length < shipmentCount.value);
const customerLabel = (item) => item.customer || (item.knownOwnership ? copy(item.bound ? "bound" : "noCustomer") : "—");
const pendingFailed = ref(false);
const shipmentsFailed = ref(false);
const customersFailed = ref(false);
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
].filter((action) => action.key !== "packing" || canUse("packing")));
const view = identityView();
const owner = scopeFor(view);
const valid = () => Boolean(owner) && scopeFor(identityView()) === owner;
const historyRows = ref(readHistory(view));
const historyDialog = ref(null);
const activeId = ref("");
const search = ref("");
const confirming = ref("");
const failedSave = ref(false);
const checkedAt = ref("");
const busy = computed(() => loading.value || thinking.value || refreshing.value);
const titleFor = row => copy(row.turns[0].key);
const recent = computed(() => historyRows.value.filter(row =>
  row.turns.some(turn => copy(turn.key).toLowerCase().includes(search.value.trim().toLowerCase()))));
const dateLabel = at => new Intl.DateTimeFormat(currentLocale.value, {
  month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"
}).format(new Date(at));
const lastBlock = computed(() => messages.value.at(-1)?.block);

function resetChat() {
  if (busy.value) return;
  historyDialog.value?.close();
  activeId.value = "";
  checkedAt.value = "";
  messages.value = [];
  input.value = "";
}
function openHistory() {
  search.value = "";
  confirming.value = "";
  historyDialog.value.showModal();
}
function persist(rows) {
  if (!valid()) return;
  historyRows.value = rows.slice(0,20);
  failedSave.value = !saveHistory(view,historyRows.value);
}
function deleteChat(row) {
  if (busy.value) return;
  persist(historyRows.value.filter(r => r.id !== row.id));
  confirming.value = "";
  if (activeId.value === row.id) {
    activeId.value = "";
    checkedAt.value = "";
    messages.value = [];
    input.value = "";
  }
}
function remember(turn) {
  const at = Date.now();
  if (!activeId.value) activeId.value = at.toString(36) + "-" + nextMessageId;
  const id = activeId.value;
  const previous = historyRows.value.find(row => row.id === id)?.turns ?? [];
  persist([{id,at,turns:[...previous,turn].slice(-20)},...historyRows.value.filter(row=>row.id!==id)]);
}
async function describe(value,block) {
  const key = topics.find(k => copy(k).toLowerCase() === value.toLowerCase()) || followUp(value);
  if (key) return {key};
  if (!block?.scope) return {key:"privateQuestion",raw:value};
  try { return {...await bookmarkScope(view,block.scope),raw:value}; }
  catch { return {key:"privateQuestion",raw:value}; }
}
function moreRows(block) {
  if (busy.value || lastBlock.value !== block || !valid()) return;
  const result = resolveScope(block.scope,shipments.value,customers.value);
  if (!result) return;
  block.items = result.items.slice(0,block.items.length + 12);
}
function present(result,text) {
  const clients = result.kind === "customers";
  if (clients ? customersFailed.value : shipmentsFailed.value) return {text:copy("missing")};
  const answer = summarize(result, text, copy, clients ? customers.value.length < customerCount.value : partial.value);
  if (answer.block) {
    answer.block.scope = makeScope(result.kind,result.items);
    if (result.items.length > answer.block.items.length) {
      answer.text = copy(clients ? "customerFound" : "shipmentFound",{count:result.items.length})
        + (result.duplicate ? " " + copy("sameName") : "");
    }
    answer.block.stats = breakdown(result.kind,result.items);
    answer.block.mixed = result.items.some(i=>i.publication==="MIXED");
    answer.block.time = updatedAt.value;
  }
  return answer;
}
function narrow(key,scope) {
  const result = resolveScope(scope,shipments.value,customers.value,key);
  if (!result) return {text:copy("needScope")};
  const answer = present(result,copy(key));
  if (answer.block) answer.text = copy("filtered")+" "+answer.text;
  else if (!result.items.length && !loadFailed.value && !partial.value && customers.value.length >= customerCount.value)
    answer.text = copy("subEmpty");
  return answer;
}
async function reopen(row) {
  if (!row || busy.value || !valid()) return;
  historyDialog.value?.close();
  thinking.value = true;
  messages.value = [];
  input.value = "";
  checkedAt.value = "";
  activeId.value = row.id;
  try {
    await loadSnapshot();
    if (!valid()) return;
    let scope;
    const list = [];
    const visible = new Map();
    for (const turn of row.turns) {
      const text = turn.raw || copy(turn.key);
      let response;
      if (isSubset(turn.key)) response = narrow(turn.key,scope);
      else if (turn.raw || topics.includes(turn.key)) response = await buildAnswer(text);
      else if (turn.hashes) {
        const kind = turn.key==="savedCustomers" ? "customers" : "shipments";
        if (!visible.has(kind)) visible.set(kind,await indexVisible(view,kind,
          kind==="customers" ? customers.value : shipments.value));
        const ids = turn.hashes.map(hash=>visible.get(kind).get(hash)).filter(Boolean);
        const result = resolveScope({kind,ids},shipments.value,customers.value) || {kind,items:[]};
        response = present(result,text);
        if (!result.items.length && !loadFailed.value) response = {text:copy("unavailable")};
      } else response = {text:copy("privateHint")};
      list.push({id:nextMessageId++,role:"user",text},{id:nextMessageId++,role:"assistant",...response});
      scope = response.block?.scope;
    }
    if (valid()) {
      messages.value = list;
      checkedAt.value = updatedAt.value;
    }
  } catch (cause) {
    markApiErrorHandled(cause);
    await pushAssistant(copy("missing"));
  } finally {
    thinking.value = false;
    await scrollToEnd();
  }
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

function verifiedList(response) {
  if (!Array.isArray(response) && !Array.isArray(response?.items) && !Array.isArray(response?.rows))
    throw Error("Incomplete business list");
  return response;
}
function listFrom(response) {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.items)) return response.items;
  if (Array.isArray(response?.rows)) return response.rows;
  return [];
}
async function loadSnapshot({ initial = false } = {}) {
  if (initial) loading.value = true;
  else refreshing.value = true;
  let anyFailed = false;
  const [shipmentResult, customerResult, pendingResult] = await Promise.allSettled([
    readTools.shipments(readAssistantShipments, thinking.value),
    readTools.customers(readAssistantCustomers),
    typeof fetchPendingClientMatches === "function"
      ? fetchPendingClientMatches().then(verifiedList)
      : Promise.resolve({ items: [] })
  ]);
  shipmentsFailed.value = shipmentResult.status === "rejected";
  customersFailed.value = customerResult.status === "rejected";
  pendingFailed.value = pendingResult.status === "rejected";
  if (shipmentResult.status === "fulfilled") {
    const list = listFrom(shipmentResult.value);
    rawShipments.value = list;
    const total = Number(shipmentResult.value?.total);
    shipmentTotal.value = Number.isFinite(total) && total > 0 ? total : list.length;
  } else {
    rawShipments.value = [];
    shipmentTotal.value = 0;
    markApiErrorHandled(shipmentResult.reason);
    anyFailed = true;
  }
  if (customerResult.status === "fulfilled") {
    const list = listFrom(customerResult.value);
    rawCustomers.value = list;
    const total = Number(customerResult.value?.total);
    customerTotal.value = Number.isFinite(total) && total > 0 ? total : list.length;
  } else {
    rawCustomers.value = [];
    customerTotal.value = 0;
    markApiErrorHandled(customerResult.reason);
    anyFailed = true;
  }
  if (pendingResult.status === "fulfilled") {
    pendingMatches.value = listFrom(pendingResult.value);
  } else {
    pendingMatches.value = [];
    markApiErrorHandled(pendingResult.reason);
    anyFailed = true;
  }
  loadFailed.value = anyFailed;
  stampUpdatedAt();
  loading.value = false;
  refreshing.value = false;
}
async function refreshData() {
  if (refreshing.value || thinking.value || loading.value) return;
  if (activeId.value) return reopen(historyRows.value.find(row=>row.id===activeId.value));
  await loadSnapshot();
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
  if (intent.unmatched.test(lower)) {
    if (pendingFailed.value) return { text: copy("missing") };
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
        actions: [
          { label: copy("goNewShipment"), to: { name: "business-shipments-new" } },
          { label: copy("goCustomers"), to: { name: "business-customers" } },
          { label: copy("goShipments"), to: { name: "business-shipments" } }
        ]
      }
    };
  }
  if (/\betd\b|\beta\b/.test(lower) && !/\d/.test(text)) return { text: copy("etdEta") };
  if (intent.demurrage.test(lower)) return { text: copy("demurrage") };
  if (intent.billRelease.test(lower)) return { text: copy("blAdvice") };
  if (intent.codeHelp.test(text)) {
    return { text: copy("clientCodeHelp") };
  }
  if (intent.advice.test(lower)) {
    if (loadFailed.value || pendingFailed.value) return { text: copy("missing") };
    if (partial.value || customers.value.length < customerCount.value) return {text: copy("incompleteLookup")};
    return { text: copy("suggestionsIntro"), block: { type: "suggestions", items: buildSuggestions() } };
  }
  const result = readTools.query(text, shipments.value, customers.value);
  if (result) {
    return present(result,text);
  }
  if (intent.greeting.test(lower)) return { text: copy("greeting") };
  return { text: copy("fallback") };
}
async function ask(prompt) {
  const value = String(prompt ?? input.value ?? "").trim();
  if (!value || thinking.value || loading.value || refreshing.value) return;
  input.value = "";
  thinking.value = true;
  const previous = lastBlock.value?.scope;
  const filter = topics.find(k => isSubset(k) && copy(k) === value) || followUp(value);
  checkedAt.value = "";
  await pushUser(value);
  try {
    await loadSnapshot();
    if (!valid()) return;
    const answer = filter ? narrow(filter,previous) : await buildAnswer(value);
    if (!valid()) return;
    const turn = await describe(value,answer.block);
    if (!valid()) return;
    remember(turn);
    await pushAssistant(answer.text, answer.block || null);
  } catch (cause) {
    markApiErrorHandled(cause);
    await pushAssistant(copy("missing"));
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
      <AssistantModes />
      <div class="lp-head-actions">
        <button type="button" class="lp-refresh open-history" :disabled="busy" @click="openHistory">
          <Clock /> {{ copy("history") }} <span v-if="historyRows.length">{{ historyRows.length }}</span>
        </button>
        <span class="lp-status" :data-partial="loadFailed">
          {{ loading ? copy("heroLoading") : loadFailed || pendingFailed ? copy("statusPartial") : copy("statusReady") }}
        </span>
        <button type="button" class="lp-refresh" :disabled="refreshing || loading || thinking" @click="refreshData">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>
          <span>{{ refreshing ? copy("refreshing") : copy("refresh") }}</span>
        </button>
      </div>
    </header>

    <dialog ref="historyDialog" class="history-pane" aria-labelledby="lp-history-title" @click.self="historyDialog.close()">
      <section>
        <header><h2 id="lp-history-title">{{ copy("history") }}</h2>
          <button type="button" :aria-label="copy('historyClose')" @click="historyDialog.close()"><Close /></button>
        </header>
        <input v-model="search" type="search" :placeholder="copy('historySearch')" :aria-label="copy('historySearch')" />
        <button class="start-query" type="button" :disabled="busy" @click="resetChat">＋ {{ copy("newChat") }}</button>
        <div class="history-list">
          <p v-if="!recent.length">{{ copy("historyEmpty") }}</p>
          <div v-for="row in recent" :key="row.id" class="history-item" :class="{selected:row.id===activeId}">
            <template v-if="confirming!==row.id">
              <button class="history-select" type="button" @click="reopen(row)" :disabled="busy">
                <b>{{ titleFor(row) }}</b>
                <span v-if="row.turns.length>1">{{ copy(row.turns.at(-1).key) }}</span>
                <small>{{ dateLabel(row.at) }} · {{ copy("historyTurns",{n:row.turns.length}) }}</small>
              </button>
              <button type="button" :aria-label="copy('historyDelete')" @click="confirming=row.id"><Delete /></button>
            </template>
            <template v-else>
              <button type="button" @click="confirming=''">{{ copy("historyCancel") }}</button>
              <button class="delete-query" type="button" @click="deleteChat(row)">{{ copy("historyConfirm") }}</button>
            </template>
          </div>
        </div>
        <footer>{{ copy(failedSave ? "historyFailed":"historyHint") }}</footer>
      </section>
    </dialog>
    <div v-if="checkedAt || failedSave" role="status" class="check-note">{{ failedSave ? copy("historyFailed") : copy("historyFresh",{time:checkedAt}) }}</div>
    <div class="lp-layout">
      <section class="lp-chat-card">
        <div ref="messagesEl" class="lp-messages" :class="{ 'is-empty': !started }" aria-live="polite">
          <div v-if="loading && !started" class="lp-loading">
            <span class="lp-loading-orb"></span>
            <span>{{ copy("heroLoading") }}</span>
          </div>

          <section v-else-if="!started" class="lp-hero">
            <header class="desk-banner">
              <h1>{{ copy("deskTitle") }}</h1>
              <p>{{ copy("deskHint") }}</p>
            </header>
            <div class="desk-links">
              <button type="button" @click="ask(copy('draftSearch'))">{{ copy("draftSearch") }}</button>
              <button type="button" @click="ask(copy('unassignedSearch'))">{{ copy("unassignedSearch") }}</button>
            </div>
            <div class="lp-suggestions-grid">
              <button
                v-for="item in heroSuggestions"
                :key="item.key"
                type="button"
                class="lp-suggestion-card"
                :disabled="thinking || refreshing || loading"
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
                  <div v-if="message.block?.stats" class="feedback">
                    <small>{{ copy("readAt",{time:message.block.time}) }} · {{ copy("filterBy") }}</small>
                    <button v-for="stat in message.block.stats" :key="stat.key" type="button"
                      :disabled="!stat.count || busy || lastBlock!==message.block" @click="ask(copy(stat.key))">
                      {{ copy(stat.key) }} <b>{{ stat.count }}</b>
                    </button>
                    <small v-if="message.block.mixed">{{ copy("mixedNote") }}</small>
                  </div>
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
                          <small>{{ [item.status, customerLabel(item), item.accountNames, item.publication && copy(item.publication), item.customerAgent].filter(Boolean).join(" · ") }}</small>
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
                          <small>{{ [item.username, roleLabel(item.partyRole), item.agent || copy("noAgent")].filter(Boolean).join(" · ") }}</small>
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
                  <div v-if="message.id===messages.at(-1)?.id && !busy" class="feedback">
                    <button v-if="message.block?.scope && message.block.items.length < message.block.scope.ids.length"
                      type="button" class="more-rows" @click="moreRows(message.block)">
                      {{ copy("showMoreRows",{count:Math.min(12,message.block.scope.ids.length-message.block.items.length)}) }}
                    </button>
                    <RouterLink v-if="message.block?.type==='shipments' && message.block.stats.some(s=>s.key==='withinFree' && s.count)"
                      :to="{name:'business-assistant'}">{{ copy("workNext") }}</RouterLink>
                    <button v-if="message.block?.type!=='shipments'" type="button" @click="ask(copy('chipShipmentsPrompt'))">{{ copy("suggestionShipmentTitle") }}</button>
                    <button v-if="message.block?.type!=='customers'" type="button" @click="ask(copy('chipCustomersPrompt'))">{{ copy("suggestionCustomerTitle") }}</button>
                    <button v-if="message.block?.type!=='suggestions'" type="button" @click="ask(copy('chipAdvicePrompt'))">{{ copy("suggestionAdviceTitle") }}</button>
                  </div>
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
          <p v-if="partial" class="limited">{{ copy("limited", { count: shipments.length }) }}</p>
          <form class="lp-composer-box" @submit.prevent="ask()">
            <span class="lp-composer-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7L12 3Z" /><path d="m18.5 15 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" /></svg>
            </span>
            <input
              v-model="input"
              type="text"
              :placeholder="copy('inputPlaceholder')"
              :disabled="thinking || refreshing || loading"
              autocomplete="off"
            />
            <button type="submit" class="lp-send" :disabled="thinking || refreshing || loading || !input.trim()" :aria-label="copy('send')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5m-6 6 6-6 6 6" /></svg>
            </button>
          </form>
          <div class="lp-composer-meta">
            <span>{{ copy("inputHint") }}</span>
            <button v-if="started" type="button" :disabled="thinking || refreshing" class="lp-new-chat" @click="resetChat">{{ copy("newChat") }}</button>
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
              <b>{{ loading || shipmentsFailed ? "—" : shipmentCount }}</b><span>{{ copy("overviewShipments") }}</span>
            </RouterLink>
            <RouterLink :to="{ name: 'business-customers' }">
              <b>{{ loading || customersFailed ? "—" : customerCount }}</b><span>{{ copy("overviewCustomers") }}</span>
            </RouterLink>
            <RouterLink :to="{ name: 'business-shipments', query: { pending: '1' } }" :class="{ 'has-pending': pendingMatches.length }">
              <b>{{ loading || pendingFailed ? "—" : pendingMatches.length }}</b><span>{{ copy("overviewPending") }}</span>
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
            <p v-if="!recentShipments.length" class="lp-side-empty">{{ copy(shipmentsFailed ? "missing" : "recentEmpty") }}</p>
            <RouterLink
              v-for="item in recentShipments"
              :key="item.shipmentId || item.reference"
              class="lp-recent-row"
              :to="{ name: 'business-shipments-detail', params: { shipmentId: item.shipmentId } }"
            >
              <div>
                <b>{{ item.reference }}</b>
                <small>{{ [item.carrier, customerLabel(item), item.publication && copy(item.publication)].filter(Boolean).join(" · ") }}</small>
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
.lp-head-actions {flex-wrap:wrap}
.lp-head-actions .open-history {display:inline-flex;align-items:center;gap:6px}
.open-history svg,.history-pane svg {width:16px;height:16px}
.history-pane {padding:0;border:0;margin:0 0 0 auto;max-height:none;height:100dvh;color:#172a45;width:min(380px,100vw);max-width:100vw;box-shadow:-10px 0 45px #0d233622}
.history-pane::backdrop {background:#152b4930}
.history-pane section {display:flex;flex-direction:column;gap:16px;padding:24px;height:100%;box-sizing:border-box}
.history-pane header,.history-item {display:flex;align-items:center;justify-content:space-between;gap:8px}
.history-pane h2 {margin:0;font-size:19px}
.history-pane button,.feedback button {display:inline-flex;align-items:center;justify-content:center;background:transparent;border:0;border-radius:5px;color:#30496a;font-size:13px;cursor:pointer;padding:9px}
.history-pane input {padding:10px 12px;border:1px solid #c9d5e3;border-radius:5px;font-size:14px}
.history-pane .start-query {background:#174f9b;color:#fff}
.history-pane .start-query:hover {background:#103d7e}
.history-list {overflow:auto;flex:1}
.history-item {min-height:68px;border-bottom:1px solid #e4eaf3;padding:0 8px}
.history-pane .history-select {align-items:start;flex:1;text-align:left;flex-direction:column;gap:6px}
.history-select span {font-size:12px;color:#476386}
.history-pane .delete-query {color:#a12a2a}
.history-item.selected,.history-item:hover,.history-pane button:hover {background:#f1f6fe}
.history-item small,.history-pane footer,.check-note,.feedback small {font-size:12px;color:#566c86;line-height:1.55}
.check-note {margin:0 0 -6px}
.feedback {display:flex;align-items:center;flex-wrap:wrap;gap:7px;margin:9px 0}
.feedback button,.feedback a {border:1px solid #d5e2f6;color:#154a96;background:#f4f8ff;font-size:13px;padding:6px 9px;border-radius:5px;text-decoration:none}
.feedback button b {margin-left:9px;font-size:14px;font-variant-numeric:tabular-nums}
.feedback button:disabled {opacity:.65;cursor:default}
.feedback button:enabled:hover,.feedback a:hover {border-color:#91b6e7;background:#e7f1ff}
.feedback small {display:block;flex-basis:100%}
@media(max-width:640px){.lp-head-actions .lp-status{display:none}.lp-head-actions{gap:5px}}
</style>

<style scoped src="./desk.css"></style>
