<script setup>
import { computed, onScopeDispose, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { MagicStick } from "@element-plus/icons-vue";
import { assignmentAssistant, toCustomerCodes } from "../../i18n/assignmentAssistant";
import { allocationTools } from "../lpAssistant/tools.js";
import { assignmentTransport } from "../../services/businessCustomerApi";
import { markApiErrorHandled } from "../../services/apiClient";

const props = defineProps({ selected: Array, customers: Array, disabled: Boolean, customerLabel: Function });
const emit = defineEmits(["assigned"]);
const { locale, t } = useI18n();
const tools=allocationTools(assignmentTransport);
const reviewed=ref(false);
const c = computed(() => locale.value.startsWith("en") ? assignmentAssistant.en : assignmentAssistant.zh);
const dialog = ref(false), clients = ref([]), instruction = ref("");
const owners = ref([]), error = ref(""), source = ref(""), preview = ref(null), busy = ref("");
const tickets = computed(() => [...props.selected].sort((a,b) =>
  (a.referenceNo || a.shipmentId).localeCompare(b.referenceNo || b.shipmentId, "en", {numeric:true})));
const options = computed(() => clients.value.map(id => props.customers.find(x => x.id === id)).filter(Boolean));
const valid = computed(() => !props.disabled && tickets.value.length > 0 && tickets.value.length <= 20);
const complete = computed(() => options.value.length > 0 && owners.value.length === tickets.value.length &&
  owners.value.every(id => clients.value.includes(id)) && new Set(owners.value).size === clients.value.length);
const letter = i => String.fromCharCode(65 + i);
const account = x => x.displayName + " · " + x.username;
let version = 0;
function discard() {
  reviewed.value=false;
  const current=preview.value;
  preview.value=null;
  if(current && busy.value!=="save") tools.cancel(current).catch(e=>{
    markApiErrorHandled(e);error.value=t("lpAssistant.cancelUnknown");
  });
}
function reset() {
  discard();
  version++;
  owners.value = [];
  error.value = source.value = "";
  preview.value = null;
}
function open() {
  reset();
  clients.value = [];
  instruction.value = "";
  dialog.value = true;
}
// A change of the customer list can give a letter a new meaning.
watch(clients, () => { instruction.value = ""; reset(); }, {deep:true, flush:"sync"});
watch(instruction, reset, {flush:"sync"});
watch([() => props.disabled, () => JSON.stringify([tickets.value.map(t => [t.shipmentId,t.referenceNo]),
  props.customers.map(x => [x.id,x.displayName,x.username])])], () => {
  if (dialog.value && busy.value !== "save") {
    reset();
    clients.value = [];
    error.value = c.value.expired;
  }
});
onScopeDispose(() => { version++;discard() });
watch(dialog, open => { if (!open) discard() },{flush:"sync"});
async function perform(step, fn) {
  if (busy.value || !valid.value || !dialog.value) return;
  busy.value = step;
  error.value = "";
  const id = version;
  try {
    const apply = await fn();
    if (version === id) apply();
  } catch (err) {
    markApiErrorHandled(err);
    if (version === id) {
      error.value = err?.message || c.value.fail;
      preview.value = null;
    }
  } finally { busy.value = ""; }
}
function interpret() {
  perform("parse", async () => {
    owners.value = [];
    source.value = "";
    const result = await tools.interpret(toCustomerCodes(instruction.value), tickets.value.length, clients.value.length);
    return () => {
      const mapped = tickets.value.map((_, i) => clients.value[result.assignments.find(x => x.ticket === i+1)?.customer - 1]);
      if (!mapped.every(Boolean) || new Set(mapped).size !== clients.value.length) {
        error.value = result.note?.replace(/\bC([1-8])\b/g, (_, n) => letter(Number(n)-1)) || c.value.invalid;
        return;
      }
      source.value = c.value.rules;
      owners.value = mapped;
    };
  });
}
function review() {
  if (!complete.value) return;
  perform("preview", async () => {
    const body = { items:tickets.value.map((t,i) => ({shipmentId:t.shipmentId,customerId:owners.value[i]})), publish:true };
    const result = await tools.preview(body);
    return () => { reviewed.value=false;preview.value=result; };
  });
}
function save() {
  if (!preview.value || !reviewed.value) return;
  perform("save", async () => {
    const r = await (preview.value.publish?tools.publish:tools.saveDraft)(preview.value,reviewed.value);
    return () => {
      dialog.value = false;
      reset();
      emit("assigned", [c.value.success, r.customerCount + " " + c.value.orgs, r.total + " " + c.value.units,
        c.value.visible + " " + r.visibleCount + " " + c.value.units].join("  ·  "));
    };
  });
}
</script>
<template>
  <el-button class="assist-open" type="primary" plain :icon="MagicStick" :title="valid ? c.open : c.limit" :disabled="!valid" @click="open">{{ c.open }}</el-button>
  <el-dialog v-model="dialog" append-to-body destroy-on-close class="workspace-el-dialog business-comp-dialog split-plan"
    :close-on-click-modal="false" :show-close="!busy" :close-on-press-escape="!busy" width="min(945px, 96vw)" top="6vh"
    :title="preview ? c.preview : c.title">
    <div class="split-layout">
      <div class="rule"><b>{{ tickets.length }} {{ c.units }}</b>{{ preview ? c.noWrite : c.summary }}</div>
      <div v-if="!preview" class="columns">
        <div class="scrollbox">
          <table>
            <thead><tr><th>#</th><th>{{ c.ticket }}</th><th>{{ c.customer }}</th></tr></thead>
            <tbody><tr v-for="(ticket,i) in tickets" :key="ticket.shipmentId">
              <td><b>T{{ i+1 }}</b></td>
              <td>{{ ticket.referenceNo || ticket.shipmentId }}<small>{{ [ticket.carrier, ticket.jobNumber].filter(Boolean).join(' · ') }}</small></td>
              <td>
                <select v-if="owners.length" v-model="owners[i]" :aria-label="c.customer+' T'+(i+1)" :disabled="!!busy" @change="source=c.updated">
                  <option v-for="(x,j) in options" :key="x.id" :value="x.id">{{ letter(j) }} · {{ x.username }}</option>
                </select>
                <small v-else>{{ c.assign }}</small>
              </td>
            </tr></tbody>
          </table>
        </div>
        <section class="input-area">
          <strong>01 &nbsp; {{ c.clients }}</strong>
          <el-select v-model="clients" multiple collapse-tags :max-collapse-tags="1" :multiple-limit="8" filterable clearable
            :placeholder="c.choose" :disabled="!!busy" :aria-label="c.clients">
            <el-option v-for="x in customers" :key="x.id" :label="customerLabel(x) + ' · ' + x.username" :value="x.id" />
          </el-select>
          <div class="aliases">
            <small v-if="!clients.length">{{ c.chooseFirst }}</small>
            <div v-for="(x,j) in options" :key="x.id"><b>{{ letter(j) }}</b>{{ account(x) }}</div>
          </div>
          <strong>02 &nbsp; {{ c.task }}</strong>
          <el-input v-model="instruction" type="textarea" :rows="3" maxlength="500" :disabled="!!busy" :placeholder="c.example" />
          <small>{{ clients.length > tickets.length ? c.incompatible : owners.length ? c.edit : c.privacy }}</small>
          <div class="parse-line">
            <el-button type="primary" plain :loading="busy==='parse'" :disabled="!!busy || !clients.length || clients.length > tickets.length || !instruction.trim()" @click="interpret">{{ owners.length ? c.retry : c.parse }}</el-button>
            <b v-if="source">{{ source }} {{ source === c.updated ? "" : c.parsed }}</b>
          </div>
        </section>
      </div>
      <div v-else class="scrollbox">
        <table>
          <thead><tr><th>#</th><th>{{ c.ticket }}</th><th>{{ c.customer }}</th><th>{{ c.login }}</th><th>{{ c.status }}</th></tr></thead>
          <tbody><tr v-for="(x,i) in preview.rows" :key="x.shipmentId">
            <td><b>T{{ i+1 }}</b></td><td>{{ x.referenceNo }} · {{ x.carrier }}</td>
            <td>{{ x.displayName }}</td><td><b>{{ x.username }}</b><small>{{ t("lpAssistant.agentAccount") }} · {{ x.agentUsername || "—" }}</small></td><td>{{ c[x.previous] }}</td>
          </tr></tbody>
        </table>
      </div>
      <el-checkbox v-if="preview" v-model="reviewed" :disabled="!!busy">
        {{ t(preview.publish?'lpAssistant.checkPublish':'lpAssistant.checkDraft',{count:preview.rows.length}) }}
      </el-checkbox>
      <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
      <div class="target-mode">
        <b>{{ c.publish }}</b>
      </div>
    </div>
    <template #footer>
      <el-button :disabled="!!busy" @click="preview ? discard() : dialog=false">{{ preview ? c.back : c.cancel }}</el-button>
      <el-button v-if="!preview" type="primary" :loading="busy==='preview'" :disabled="!!busy || !complete || !valid" @click="review">{{ c.next }}</el-button>
      <el-button v-else type="primary" :disabled="!!busy || !valid || !reviewed" :loading="busy==='save'" @click="save">{{ c.release }}</el-button>
    </template>
  </el-dialog>
</template>
<style scoped>
.assist-open { margin:0 }
.split-layout { display:grid; gap:12px; color:var(--color-foreground); font-size:var(--text-body); text-align:left; line-height:1.5; min-width:0 }
.rule,.target-mode,.parse-line { display:flex; gap:12px; align-items:center; flex-wrap:wrap }
.rule { padding:10px 12px; background:var(--color-sheet) }
.split-layout b { color:var(--color-accent); font-weight:500 }
.columns { display:grid; grid-template-columns:minmax(0,1.12fr) minmax(0,1fr); gap:var(--workspace-gap) }
.scrollbox { max-height:49vh; overflow:auto; align-self:start }
table { width:100%; text-align:left; border-spacing:0; font-size:var(--text-table); font-variant-numeric:tabular-nums }
th,td { padding:8px 10px; border-bottom:1px solid var(--color-border); overflow-wrap:anywhere }
th { position:sticky; top:0; font-weight: var(--weight-heading); color:var(--color-secondary); background:var(--color-table-head) }
th:first-child,td:first-child { width:48px; text-align:center }
tbody tr:hover { background:var(--color-row-hover) }
select { color:var(--color-foreground); background:var(--color-surface); border:1px solid var(--color-border-strong); height:var(--control-height); padding:0 8px; border-radius:var(--radius-control); max-width:145px }
.input-area { display:flex; flex-direction:column; gap:10px; min-width:0 }
.aliases { display:grid; gap:5px; max-height:16vh; overflow:auto; padding:6px 0 10px; border-bottom:1px solid var(--color-border) }
.aliases div { overflow-wrap:anywhere }
.aliases b { display:inline-block; text-align:center; background:var(--color-accent-soft); width:24px; margin-right:10px }
.split-layout small { display:block; font-size:var(--text-caption); color:var(--color-muted) }
.parse-line b { font-size:var(--text-caption) }
@media(max-width:740px) { .columns { grid-template-columns:1fr } .scrollbox { max-height:30vh } }
</style>
