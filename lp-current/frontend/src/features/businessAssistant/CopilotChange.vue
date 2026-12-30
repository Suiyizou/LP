<script setup>
import { computed, nextTick, onMounted, onScopeDispose, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { CircleCheck, EditPen, Lock } from "@element-plus/icons-vue";
import * as api from "../../services/businessCustomerApi.js";
import { markApiErrorHandled, requestJson } from "../../services/apiClient.js";
import { identityView } from "../../services/identityCenter.js";
import { allocationTools } from "../lpAssistant/tools.js";
import { changeCopy } from "../../i18n/copilotChange.js";
import {
  canChange, candidateRows, ChangeError, checkPending, commitChange, createChange,
  eligibleAgents, eligibleCustomers, noteDraft
} from "./copilotChange.js";

const props = defineProps({ job: { type: Object, required: true }, disabled: Boolean });
const emit = defineEmits(["align"]);
const { locale,t } = useI18n();
const tools=allocationTools(api.assignmentTransport);
const publication=ref(null);
const c = computed(() => changeCopy[locale.value.startsWith("en") ? "en" : "zh"]);
const job = props.job;
const { action } = job;
const transfer = action === "handover";
const owner = identityView();
const allowed = canChange(owner, action);
const context = () => JSON.stringify([job.action, job.customer?.id, job.index, job.command,
  job.rows?.map(t => [t.shipmentId, t.referenceNo, t.carrier])]);
const initial = context();
let disposed = false;
let revision = 0;
onScopeDispose(() => { disposed = true; revision++; discardPublication(); });
watch(()=>job.cancelled,stopped=>{if(stopped)discardPublication()});
function discardPublication() {
  const p=publication.value;
  publication.value=null;
  if(p)tools.cancel(p).catch(markApiErrorHandled);
}
function current() {
  const now = identityView();
  return !disposed && !job.cancelled && owner && canChange(now, action) && now.subject === owner.subject &&
    now.version === owner.version && now.role === owner.role && props.job === job &&
    initial === context();
}

// Each message owns its final receipt, so navigating away and back cannot submit it again.
job.changeState ||= {};
const state = job.changeState;
const busy = ref(false), saving = ref(false), review = ref(null), checked = ref(false), error = ref("");
const data = ref({ clients: [], agents: [], bound: [] });
const form = reactive({
  customerId: job.customer?.id || "", shipmentId: "", agentId: "", reason: "",
  ...noteDraft(job.command)
});
const selected = computed(() => data.value.clients.find(x => x.id === form.customerId));
const tickets = computed(() => candidateRows(job, data.value.bound));
const ticket = computed(() => tickets.value.find(x => x.shipmentId === form.shipmentId));
const permissionLink = computed(() => canChange(owner, "note"));
const blocked = computed(() => props.disabled || job.cancelled || busy.value || saving.value || state.attempted);
const fieldIssue = computed(() => {
  if (!selected.value || busy.value || error.value) return "";
  if (transfer && !data.value.agents.length) return "noAgents";
  if (!transfer && !tickets.value.length) return "noTickets";
  try { createChange(owner, job, data.value, form); return ""; }
  catch (e) { return e instanceof ChangeError ? e.message : "failed"; }
});
const label = client => [client.displayName || client.name, client.username, client.clientCode || client.code].filter(Boolean).join(" · ");
const record = t => [t.carrier, t.referenceNo || t.shipmentId].filter(Boolean).join(" · ");
const finalNote = computed(() => form.append && ticket.value?.note?.trim()
  ? ticket.value.note.trim() + "\n" + form.text.trim() : form.text.trim());
const adjust = () => nextTick(() => { if (!disposed) emit("align"); });

async function read(customerId) {
  if (!current()) throw new ChangeError("changedScope");
  const dir = await api.fetchBusinessCustomers();
  const clients = eligibleCustomers(owner, dir.items);
  if (!customerId) return { clients, bound: [], agents: [] };
  const client = clients.find(x => x.id === customerId);
  if (!current() || !client || (job.customer && job.customer.id !== customerId)) throw new ChangeError("stale");
  const [links, staff, pending] = await Promise.all([
    api.fetchBusinessCustomerShipments(customerId),
    transfer ? api.fetchBusinessHandoverAgents() : null,
    transfer ? api.fetchBusinessHandoverRequests({ status: "PENDING", page: 0, size: 100 }) : null
  ]);
  if (!Array.isArray(links.items) || links.total !== links.items.length) throw new ChangeError("stale");
  if (transfer) checkPending(pending, customerId);
  return { clients, bound: links.items, agents: transfer ? eligibleAgents(owner, staff.items) : [], pending };
}
function fail(e) {
  markApiErrorHandled(e);
  if (state.attempted) {
    state.issue = !state.acknowledged && e.status >= 400 && e.status < 500 ? "rejected" : "unknown";
  } else {
    error.value = e instanceof ChangeError ? e.message : "failed";
  }
}
async function load() {
  if (busy.value || saving.value || state.attempted || !allowed) return;
  const id = ++revision;
  busy.value = true;
  error.value = "";
  review.value = null;
  checked.value = false;
  form.shipmentId = "";
  form.agentId = "";
  data.value = { clients: data.value.clients, agents: [], bound: [] };
  try {
    const latest = await read(form.customerId);
    if (id !== revision) return;
    if (!current()) throw new ChangeError("changedScope");
    data.value = latest;
    if (job.rows?.length && tickets.value.length === 1 && (job.index != null || job.rows.length === 1))
      form.shipmentId = tickets.value[0].shipmentId;
  } catch (e) { if (id === revision) fail(e); }
  finally { if (!disposed) { busy.value = false; adjust(); } }
}
function resetDraft() {
  form.text = noteDraft(job.command).text;
  form.reason = "";
  form.append = noteDraft(job.command).append;
  checked.value = false;
}
function changeCustomer() {
  resetDraft();
  void load();
}
async function preview() {
  if (blocked.value || review.value || error.value) return;
  if (!current()) { error.value = "changedScope"; return; }
  try {
    const plan=createChange(owner,job,data.value,form);
    if(action==="publish"){
      busy.value=true;
      const {shipmentId,customerId}=plan;
      publication.value=await tools.preview({items:[{shipmentId,customerId}],publish:true});
      const row=publication.value.rows[0];
      if(!current()||row.previous!=="DRAFT"||row.username!==plan.username||
         row.referenceNo!==plan.referenceNo||row.displayName!==plan.name){
        discardPublication();
        throw new ChangeError("stale");
      }
    }
    review.value=plan;
    checked.value=false;
    adjust();
  } catch(e){ fail(e); }
  finally{ busy.value=false; }
}
async function applyVisibility(customerId,shipmentId,publish){
  if(action==="unpublish" && publish===false)
    return api.setBusinessShipmentPublication(customerId,shipmentId,false);
  const p=publication.value;
  if(action!=="publish" || publish!==true || !p || !current() ||
     p.items[0].customerId!==customerId || p.items[0].shipmentId!==shipmentId) throw new ChangeError("stale");
  publication.value=null;
  const receipt=await tools.publish(p,checked.value);
  return receipt.receipts[0];
}
async function confirm() {
  if (blocked.value || !checked.value || !review.value) return;
  const plan = review.value;
  saving.value = job.saving = true;
  state.target = { customer: [plan.name,plan.username].join(" · "), shipment: transfer ? "" : record(plan), agent: plan.agent };
  try {
    await commitChange({
      plan, checked: checked.value, state,
      api:{...api, setBusinessShipmentPublication:applyVisibility, visibility:id=>requestJson("/business/shipments/assistant/visibility/"+encodeURIComponent(id),{},import.meta.env.VITE_API_BASE_URL)},
      current: () => current() && job.saving && review.value === plan && checked.value,
      refresh: async () => createChange(identityView(), job, await read(plan.customerId), form)
    });
  } catch (e) { fail(e); }
  finally {
    saving.value = job.saving = false;
    discardPublication();
    review.value = null;
    checked.value = false;
    adjust();
  }
}
onMounted(() => { if (allowed && !state.attempted) void load(); });
</script>

<template>
  <section class="lp-change" :aria-label="c.title[action]" :aria-busy="busy || saving">
    <header>
      <el-icon><CircleCheck v-if="state.done"/><Lock v-else-if="review || state.attempted"/><EditPen v-else/></el-icon>
      <strong>{{ c.title[action] }}</strong>
      <small>{{ state.done ? c.saved : state.attempted && !saving ? c.locked : review ? c.confirmation : c.edit }}</small>
    </header>
    <p v-if="!allowed" role="alert">{{ transfer && permissionLink ? c.noPermission : c.denied }}</p>
    <p v-else-if="job.cancelled&&!state.attempted" role="status">{{ c.cancelled }}</p>
    <div v-else-if="state.attempted && !saving" role="status" class="receipt">
      <b>{{ state.target.customer }}</b>
      <span>{{ state.target.shipment || state.target.agent }}</span>
      <strong :class="{ warn:!state.done }">{{ state.done ? c.success[action] : c[state.issue || 'unknown'] }}</strong>
      <span v-if="state.done">{{ c.verified }} · {{ state.receipt.requestId || state.receipt.updatedAt || c.visibility }}</span>
      <span v-if="state.done && action==='publish' && !state.receipt.visible" class="warn">{{ c.menuOff }}</span>
    </div>
    <template v-else-if="review">
      <dl>
        <dt>{{ c.customer }}</dt><dd>{{ label(review) }}</dd>
        <template v-if="transfer">
          <dt>{{ c.oldOwner }}</dt><dd>{{ review.owner }}</dd>
          <dt>{{ c.newOwner }}</dt><dd>{{ review.agent }} · {{ review.agentLogin }}</dd>
          <dt>{{ c.affected }}</dt><dd>{{ review.ids.length }}</dd>
          <dt>{{ c.reason }}</dt><dd>{{ review.reason }}</dd>
        </template>
        <template v-else>
          <dt>{{ c.ticket }}</dt><dd>{{ record(review) }}</dd>
          <template v-if="publication"><dt>{{t("lpAssistant.agentAccount")}}</dt><dd>{{ publication.rows[0].agentUsername || "—" }}</dd></template>
          <template v-if="action==='note'">
            <dt>{{ c.previous }}</dt><dd>{{ review.before || c.noNote }}</dd>
            <dt>{{ c.after }}</dt><dd>{{ review.note }}</dd>
          </template>
          <template v-else>
            <dt>{{ c.visibility }}</dt>
            <dd>{{ review.published ? c.draft : c.visible }} → {{ review.published ? c.visible : c.draft }}</dd>
          </template>
        </template>
      </dl>
      <p :class="{ warn:transfer }">{{ c.impact[action] }}</p>
      <label class="check-line">
        <input type="checkbox" v-model="checked" :disabled="blocked" />
        {{ transfer ? c.confirmOwner : c.confirm }}
      </label>
      <footer>
        <button type="button" :disabled="blocked" @click="discardPublication();review=null;checked=false;adjust()">{{ c.back }}</button>
        <button type="button" class="go" :disabled="blocked || !checked" @click="confirm">{{ saving ? c.save : c.final[action] }}</button>
      </footer>
    </template>
    <template v-else>
      <div class="fields">
        <div>
          <span>{{ c.customer }}</span>
          <el-select v-model="form.customerId" filterable :aria-label="c.customer" :placeholder="c.pickCustomer"
            :disabled="blocked || !!job.customer" @change="changeCustomer">
            <el-option v-for="x in data.clients" :key="x.id" :label="label(x)" :value="x.id"/>
          </el-select>
        </div>
        <div v-if="!transfer">
          <span>{{ c.ticket }}</span>
          <el-select v-model="form.shipmentId" filterable :aria-label="c.ticket" :placeholder="c.pickTicket"
            :disabled="blocked || !selected || !tickets.length || (!!job.rows?.length && job.index!=null && !!ticket)" @change="resetDraft">
            <el-option v-for="x in tickets" :key="x.shipmentId" :label="record(x)" :value="x.shipmentId"/>
          </el-select>
        </div>
        <div v-else>
          <span>{{ c.newOwner }}</span>
          <el-select v-model="form.agentId" filterable :aria-label="c.newOwner" :placeholder="c.pickAgent"
            :disabled="blocked || !selected || !data.agents.length">
            <el-option v-for="x in data.agents" :key="x.id" :label="label(x)" :value="x.id"/>
          </el-select>
        </div>
      </div>
      <span v-if="busy" role="status">{{ c.loading }}</span>
      <p v-else-if="error" role="alert">{{ c[error] }}</p>
      <p v-else-if="!data.clients.length">{{ c.none }}</p>
      <template v-else-if="selected">
        <p v-if="transfer">{{ c.oldOwner }} · {{ selected.responsibleAgentDisplayName || owner.session.user.displayName }}　{{ c.affected }} · {{ data.bound.length }}</p>
        <template v-if="ticket && action==='note'">
          <p class="prior">{{ c.previous }} · {{ ticket.note || c.noNote }}</p>
          <div class="modes">
            <button type="button" :aria-pressed="form.append" :disabled="blocked" @click="form.append=true">{{ c.append }}</button>
            <button type="button" :aria-pressed="!form.append" :disabled="blocked" @click="form.append=false">{{ c.replace }}</button>
            <small>{{ finalNote.length }}/2000</small>
          </div>
          <textarea v-model="form.text" :disabled="blocked" rows="3" :aria-label="c.content" :placeholder="c.placeholder" maxlength="2000" />
        </template>
        <textarea v-else-if="transfer && form.agentId" v-model="form.reason" :disabled="blocked" rows="2"
          :aria-label="c.reason" :placeholder="c.reasonRequired" maxlength="500"/>
        <p v-if="transfer || ticket" :class="{ warn: transfer }">{{ c.impact[action] }}</p>
        <p v-if="fieldIssue && !['pickTicket','pickAgent','noteRequired','reasonRequired'].includes(fieldIssue)" class="warn" role="status">{{ c[fieldIssue] }}</p>
      </template>
      <footer>
        <button v-if="error || selected" type="button" :disabled="blocked" @click="load">{{ c.reload }}</button>
        <button type="button" class="go" :disabled="blocked || !selected || !!fieldIssue || !!error" @click="preview">{{ c.review }}</button>
      </footer>
    </template>
    <RouterLink v-if="transfer && permissionLink && !review && !state.done && !job.cancelled" :to="{name:'business-handover'}">{{ c.openHandover }} ↗</RouterLink>
  </section>
</template>

<style scoped src="./copilotChange.css"></style>
