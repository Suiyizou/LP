<script setup>
import { computed, nextTick, onMounted, onScopeDispose, ref } from "vue";
import { useI18n } from "vue-i18n";
import { Connection } from "@element-plus/icons-vue";
import { identityView } from "../../services/identityCenter.js";
import { markApiErrorHandled } from "../../services/apiClient.js";
import {
  fetchPendingClientMatches, fetchBusinessCustomers, fetchBusinessShipmentSnapshot
} from "../../services/businessCustomerApi.js";
import { canManageCustomers, eligibleCustomers } from "./copilotChange.js";
import { matchCopy } from "../../i18n/copilotMatch.js";

const props = defineProps({ job: { type: Object, required: true }, disabled: Boolean });
const emit = defineEmits(["align"]);
const { locale } = useI18n();
const c = computed(() => matchCopy[locale.value.startsWith("en") ? "en" : "zh"]);
const owner = identityView(), job = props.job;
let live = true, revision = 0;
onScopeDispose(() => { live = false; revision++; });
function current() {
  const view = identityView();
  return live && props.job === job && job.action === "pending" && canManageCustomers(owner) &&
    canManageCustomers(view) && owner.version === view.version && owner.subject === view.subject &&
    owner.role === view.role;
}
const adjust = () => nextTick(() => { if (live) emit("align"); });
const rows = ref([]), search = ref(""), picked = ref(null);
const clients = ref([]), clientId = ref("");
const status = ref(current() ? "load" : "denied");
const busy = computed(() => ["load", "review"].includes(status.value));
const disabled = computed(() => props.disabled || busy.value);
const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return rows.value.filter(r => !q ||
    [r.carrier, r.referenceNo, r.clientCode].some(s => String(s || "").toLowerCase().includes(q)));
});
const client = computed(() => clients.value.find(x => x.id === clientId.value));
const normalize = s => String(s || "").trim().toUpperCase();
const sameCode = computed(() => !!normalize(picked.value?.clientCode) &&
  normalize(picked.value.clientCode) === normalize(client.value?.clientCode));
const label = x => [x.displayName, x.username, x.clientCode, c.value[x.partyRole]].filter(Boolean).join(" · ");
const reason = r => ["NO_MATCH", "AMBIGUOUS", "ROLE_CONFLICT"].includes(r.reason) ?
  c.value[r.reason] : c.value.pending;
const sameRecord = (a,b) => ["id","shipmentId","clientCode","carrier","referenceType","referenceNo","updatedAt","reason"]
  .every(key => a[key] === b[key]);
function clearSelection() {
  picked.value = null;
  clients.value = [];
  clientId.value = "";
  status.value = "ready";
}
function deny() {
  rows.value = [];
  search.value = "";
  clearSelection();
  status.value = "denied";
}
async function queue() {
  const data = await fetchPendingClientMatches();
  if (!Array.isArray(data?.items) || data.items.some(r => !r?.shipmentId || !r.id) ||
    new Set(data.items.map(r => r.id)).size !== data.items.length) throw new Error("Invalid queue");
  return data.items;
}
async function load() {
  if (!current()) return deny();
  const id = ++revision;
  rows.value = [];
  search.value = "";
  clearSelection();
  status.value = "load";
  try {
    const items = await queue();
    if (revision !== id) return;
    if (!current()) return deny();
    rows.value = items;
    status.value = "ready";
  } catch (e) {
    markApiErrorHandled(e);
    if (revision !== id) return;
    if (!current() || [401,403].includes(e.status)) return deny();
    status.value = "failed";
  } finally { adjust(); }
}

// Read only. The legacy resolve endpoint can reset a published link to DRAFT.
// A snapshot includes only active customers and cannot prove there are no other grants.
async function inspect(row) {
  if (disabled.value) return;
  if (!current()) return deny();
  const id = ++revision;
  clearSelection();
  picked.value = row;
  status.value = "review";
  try {
    const [latest, response] = await Promise.all([queue(), fetchBusinessShipmentSnapshot(row.shipmentId)]);
    if (revision !== id) return;
    if (!current()) return deny();
    const ticket = response?.item || response;
    if (!latest.some(r => sameRecord(r,row)) || ticket?.shipmentId !== row.shipmentId ||
      !row.referenceNo || row.referenceNo !== ticket.referenceNo || ticket.carrier !== row.carrier ||
      ticket.referenceType !== row.referenceType) {
      status.value = "stale";
      return;
    }
    if (!Array.isArray(ticket.boundCustomers) || !Number.isInteger(ticket.customerCount)) {
      status.value = "unavailable";
      return;
    }
    if (ticket.boundCustomers.length || ticket.customerCount !== 0 || row.reason === "ROLE_CONFLICT") {
      status.value = "conflict";
      return;
    }
    const data = await fetchBusinessCustomers();
    if (revision !== id) return;
    if (!current()) return deny();
    clients.value = eligibleCustomers(owner, data.items);
    status.value = clients.value.length ? "compare" : "noActive";
  } catch (e) {
    markApiErrorHandled(e);
    if (revision !== id) return;
    if (!current() || [401,403].includes(e.status)) return deny();
    status.value = "unavailable";
  } finally { adjust(); }
}
onMounted(load);
</script>

<template>
  <section class="lp-change match" :aria-label="c.title" :aria-busy="busy" @keydown.stop>
    <header>
      <el-icon><Connection/></el-icon>
      <strong>{{ c.title }}</strong>
      <small>{{ c.scope }}</small>
      <button v-if="status !== 'denied'" type="button" :disabled="disabled" @click="load">{{ c.refresh }}</button>
    </header>
    <p v-if="status === 'denied' || status === 'failed'" role="alert">{{ c[status] }}</p>
    <p v-else-if="status === 'load'" role="status">{{ c.load }}</p>
    <p v-else-if="!rows.length">{{ c.empty }}</p>
    <template v-else>
      <label v-if="rows.length > 1" class="lookup">
        <input v-model="search" type="search" :aria-label="c.search" :placeholder="c.search"
          :disabled="disabled" @input="clearSelection"/>
        <span>{{ c.count(filtered.length) }}</span>
      </label>
      <p v-if="rows.length >= 200">{{ c.limit }}</p>
      <p v-if="!filtered.length">{{ c.none }}</p>
      <div v-else class="queue" role="group" :aria-label="c.pick">
        <div class="row captions"><span>{{ c.ticket }}</span><span>{{ c.code }}</span><span>{{ c.reason }}</span></div>
        <button v-for="r in filtered" :key="r.id" type="button" class="row" :aria-pressed="r.id === picked?.id"
          :disabled="disabled" @click="inspect(r)">
          <b>{{ r.carrier }} · {{ r.referenceNo || c.noReference }}</b>
          <span>{{ r.clientCode || c.missing }}</span><span>{{ reason(r) }}</span>
        </button>
      </div>
      <template v-if="picked">
        <strong>{{ picked.carrier }} · {{ picked.referenceNo || c.noReference }} / {{ picked.clientCode || c.missing }}</strong>
        <p v-if="status === 'review'" role="status">{{ c.review }}</p>
        <p v-else-if="status !== 'compare'" role="alert">{{ c[status] }}</p>
        <template v-else>
          <div class="fields">
            <div>
              <span>{{ c.candidate }}</span>
              <el-select v-model="clientId" filterable clearable :aria-label="c.candidate"
                :placeholder="c.choose" :disabled="disabled" @change="adjust">
                <el-option v-for="x in clients" :key="x.id" :value="x.id" :label="label(x)"/>
              </el-select>
            </div>
            <div v-if="client"><span>{{ c.current }}</span><b>{{ client.clientCode || c.missing }}</b></div>
          </div>
          <template v-if="client">
            <b>{{ label(client) }}</b>
            <p :class="{ warn: !sameCode }" role="status">{{ sameCode ? c.match : c.mismatch }}</p>
          </template>
        </template>
        <p v-if="['compare','conflict','noActive'].includes(status)">{{ c.path }}</p>
      </template>
    </template>
    <footer v-if="!disabled && status !== 'denied'">
      <RouterLink :to="{ name: 'business-shipments' }">{{ c.list }} ↗</RouterLink>
      <button v-if="picked && status !== 'stale'" type="button" @click="inspect(picked)">{{ c.retry }}</button>
      <RouterLink v-if="picked && ['compare','conflict','noActive'].includes(status)"
        :to="{ name: 'business-shipments-detail', params: { shipmentId: picked.shipmentId } }">{{ c.open }} ↗</RouterLink>
    </footer>
  </section>
</template>

<style scoped src="./copilotChange.css"></style>
<style scoped>
.lookup { display:flex; align-items:center; gap:12px; font-size:13px; color:#526988 }
.lookup input { flex:1; border:1px solid #ccd9ed; min-width:0; background:#fff; color:#193456; border-radius:7px; font:inherit; padding:9px 11px }
.queue { max-height:240px; overflow:auto; border:1px solid #e0e8f4; border-radius:8px }
.queue .row { display:grid; width:100%; grid-template-columns:minmax(0,1.5fr) minmax(0,1fr) minmax(0,1fr); text-align:left;
  gap:10px; align-items:center; padding:9px 11px; border:none; border-radius:0; border-bottom:1px solid #e6ecf6; font-size:13px; white-space:normal }
.queue .captions { color:#587199; background:#f5f8fe; position:sticky; top:0 }
.queue .row[aria-pressed=true] { box-shadow:inset 3px 0 #2060ce }
.match footer { gap:16px }
.match footer a:first-child { margin-right:auto }
@container change (max-width:480px) {
  .match small { order:3; width:100% }
  .match header button { margin-left:auto }
  .queue .row { gap:6px; font-size:12px; padding:8px }
}
</style>
