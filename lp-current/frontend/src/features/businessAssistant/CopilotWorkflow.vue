<script setup>
import { computed, onMounted, onScopeDispose, onDeactivated, ref, watch, nextTick } from "vue";
import { useI18n } from "vue-i18n";
import { CircleCheck, Lock, Tickets } from "@element-plus/icons-vue";
import { workflowCopy } from "../../i18n/copilotWorkflow.js";
import { copilot } from "../../i18n/copilot.js";
import { identityView } from "../../services/identityCenter.js";
import { requestJson, markApiErrorHandled } from "../../services/apiClient.js";
import { fetchBusinessCustomers } from "../../services/businessCustomerApi.js";
import { ALL_TRACKING_CARRIERS } from "../../services/trackingCarriers.js";
import { canManageCustomers, eligibleCustomers } from "./copilotChange.js";
import { allocationInput, allocationProblem, editInput, groupTickets, reusableTickets, suggestedEach, ticketInput } from "./workflowInput.js";
import { parseTrackingInput } from "./trackingInput.js";
import RecordPicker from "./RecordPicker.vue";

const props=defineProps({job:{type:Object,required:true},disabled:Boolean});
const emit=defineEmits(["align"]);
const job=props.job, action=job.action, owner=identityView();
const allocation=action==="allocateClients", create=action==="createShipment", edit=action==="editShipment";
const {locale}=useI18n();
const lang=computed(()=>locale.value.startsWith("en")?"en":"zh");
const c=computed(()=>workflowCopy[lang.value]);
const directory=ref([]), recipients=ref([]), publish=ref(false), each=ref(""), editForm=ref({});
const allocationDraft=ref(null);
const tickets=ref([]), additions=ref([]), text=ref(""), dirty=ref(false), duplicates=ref(0), pending=ref(null);
const busy=ref(false), loaded=ref(false), error=ref(""), checked=ref(false), picking=ref(false);
const file=ref(), secrets=ref([]);
const fresh=computed(()=>recipients.value.filter(x=>!x.id));
const completed=computed(()=>!!(job.receipt||job.creationUnknown||job.cancelled));
const blocked=computed(()=>!!(completed.value||props.disabled||job.saving||busy.value));
const step=computed(()=>job.receipt?c.value.done:job.saving?c.value.saving:busy.value?c.value.loading:pending.value?c.value.review:c.value.ready);
const rows=computed(()=>job.receipt?.changes||pending.value?.changes||[]);
const contextRows=computed(()=>job.rows?.length<=20 && job.rows.every(x=>x?.shipmentId) ? job.rows : []);
const allocationIssue=computed(()=>allocationDraft.value ?
  allocationProblem(allocationDraft.value,recipients.value,tickets.value,each.value) : "");
const hint=computed(()=>{
  const draft=allocationDraft.value;
  if (!draft) return "";
  if (dirty.value) return c.value.unverified;
  if (draft.repeat && (!tickets.value.length || !each.value || allocationIssue.value==="needCustomers")) return c.value.noRepeat;
  if (!tickets.value.length && draft.total && contextRows.value.length && draft.total!==contextRows.value.length)
    return c.value.totalMismatch(draft.total,contextRows.value.length);
  if (allocationIssue.value==="totalMismatch") return c.value.totalMismatch(draft.total,tickets.value.length);
  return c.value[allocationIssue.value]||"";
});
const allowed=canManageCustomers(owner);
const api=(path,body)=>requestJson("/business/shipments/assistant/workflow/"+path,{method:"POST",body},import.meta.env.VITE_API_BASE_URL);
const label=row=>[row.displayName,row.username].filter(Boolean).join(" · ");
let gone=false;
const current=()=>!gone && props.job===job && identityView()?.version===owner?.version &&
  identityView()?.subject===owner?.subject && canManageCustomers(identityView());
const align=()=>nextTick(()=>{ if(current()) emit("align"); });
function wipe() { for (const field of secrets.value||[]) if(field) field.value=""; }
function fail(e) {
  markApiErrorHandled(e);
  if (current()) error.value=[401,403].includes(e?.status)?c.value.denied:e.message||c.value.error;
}
function discard() {
  const previous=pending.value;
  pending.value=null;
  checked.value=false;
  wipe();
  if (previous && current() && !job.saving) api("cancel",{token:previous.token}).catch(markApiErrorHandled);
}
function cancel() {
  if (job.receipt||job.saving||job.creationUnknown) return;
  discard();
  recipients.value=[];
  job.cancelled=true;
}
watch(()=>job.cancelled,value=>{ if(value) cancel(); });
onDeactivated(discard);
onScopeDispose(()=>{ discard(); gone=true; });

async function initialize() {
  if (!current()||blocked.value) return;
  busy.value=true; error.value="";
  try {
    if (allocation) {
      const initial=allocationInput(job.command,[],job.clients);
      if (initial.inconsistent) {
        allocationDraft.value=initial;
        error.value=c.value[initial.issue];
        return;
      }
    }
    if (allocation || action==="editClient") {
      const result=await fetchBusinessCustomers();
      if (!current()||completed.value) return;
      directory.value=eligibleCustomers(owner,result.items||result);
    }
    if (allocation) {
      const draft=allocationInput(job.command,directory.value,job.clients);
      allocationDraft.value=draft;
      recipients.value=draft.rows;
      publish.value=draft.publish;
      // A file or pasted list overrides the earlier context even if parsing fails.
      tickets.value=job.file || /\n\s*\S/.test(job.command) ? [] : reusableTickets(draft,contextRows.value);
      each.value=suggestedEach(draft,recipients.value,tickets.value);
    } else if (create) additions.value=[ticketInput(job.command)];
    else {
      tickets.value=(job.rows||[]).filter(x=>x?.shipmentId);
      editForm.value=editInput(job,directory.value);
    }
    loaded.value=true;
    const list=String(job.command||"").split(/\r?\n/).slice(1).join("\n").trim();
    if ((create||allocation||edit) && job.file) {
      const file=job.file;
      job.file=null;
      await checkInput(file);
    } else if ((create||allocation) && list) {
      text.value=list; dirty.value=true;
      await checkInput(list);
    }
  } catch(e) { fail(e); }
  finally { busy.value=false;align(); }
}
onMounted(initialize);
async function checkInput(input) {
  if (!current()||completed.value||!input) return;
  busy.value=true;dirty.value=true;error.value="";
  try {
    const parsed=await parseTrackingInput(input,lang.value);
    if (parsed.errors.length) throw Error(parsed.errors.slice(0,3).join(" · "));
    if (!parsed.items.length || parsed.items.length>20) throw Error(c.value.tooMany);
    const items=parsed.items.map(({number,carrier,type})=>({number,carrier,type}));
    const found=create?items:await api("resolve",items);
    if (!current()||completed.value) return;
    if (create) additions.value=items.map(x=>({...x,origin:"",destination:""}));
    else {
      tickets.value=found;
      if (allocation && !each.value) each.value=suggestedEach(allocationDraft.value,recipients.value,found);
      if (edit) editForm.value.targetId=found.length===1?found[0].shipmentId:"";
    }
    duplicates.value=parsed.duplicates;
    text.value="";dirty.value=false;
  } catch(e) { fail(e); }
  finally { busy.value=false;align(); }
}
function pick(rows) {
  if (!current()||blocked.value) return;
  tickets.value=rows.slice(); picking.value=false; dirty.value=false; text.value="";duplicates.value=0;
  if (edit) editForm.value.targetId=rows.length===1?rows[0].shipmentId:"";
  if (allocation&&!each.value) each.value=suggestedEach(allocationDraft.value,recipients.value,rows);
}
function prepare() {
  if (dirty.value) throw Error(c.value.unverified);
  if (allocation) {
    if (allocationIssue.value) throw Error(hint.value);
    const groups=groupTickets(recipients.value,tickets.value,each.value);
    if (!groups || !Number.isInteger(each.value) || each.value<1) throw Error(c.value.count);
    if (groups.some(x=>!x.id && !(x.displayName&&x.username&&x.partyRole&&x.clientCode))) throw Error(c.value.invalid);
    return {action,recipients:groups,publish:publish.value};
  }
  if (create) {
    if (additions.value.some(x=>!x.carrier||!x.type||!x.number)) throw Error(c.value.invalid);
    return {action,tickets:additions.value.map(x=>({...x}))};
  }
  const {field,targetId,value}=editForm.value;
  if (!targetId||!field||!value) throw Error(c.value.invalid);
  return {action,targetId,field,value};
}
async function preview() {
  if (!current()||blocked.value||pending.value) return;
  busy.value=true;error.value="";
  try {
    const request=prepare(), p=await api("preview",request);
    if (!current()||completed.value) return;
    if (!p.token||!p.changes?.length) throw Error(c.value.error);
    pending.value={...p, request};
    checked.value=false;
  } catch(e) { fail(e); }
  finally { busy.value=false;align(); }
}
async function confirm() {
  if (!current()||blocked.value||!pending.value||!checked.value) return;
  const {token,expiresAt,request}=pending.value;
  if (Date.now()>=expiresAt) { discard();error.value=c.value.expired;return; }
  // DOM order matches the fixed preview order. Do not serialize credentials into the job.
  const passwords=fresh.value.map((_,i)=>secrets.value.find(field=>field.dataset.index===String(i))?.value);
  if (passwords.some(s=>typeof s!=="string" || s.length<6 || s.length>128 || !/\S/.test(s))) {
    error.value=c.value.password;return;
  }
  job.saving=true; error.value="";
  try {
    const result=await api("confirm",{token,approved:true,request,passwords});
    if (!result.receiptId || result.action!==action || !result.changes?.length ||
        (create && result.shipmentIds?.length!==request.tickets.length) ||
        (allocation && result.scopes?.length!==request.recipients.length)) throw Error(c.value.unknown);
    job.receipt=result;
    recipients.value=[];
    if (create && current()) {
      // A second read is only for the next conversational turn. Its failure cannot
      // turn a committed, verified receipt into a retryable create operation.
      try {
        const shipmentIds=result.shipmentIds;
        const response=await requestJson("/business/shipments/assistant/insights",{
          method:"POST",body:{shipmentIds,filters:[]}
        },import.meta.env.VITE_API_BASE_URL);
        if (!current() || response.items?.length!==shipmentIds.length ||
            response.items.some((row,i)=>row.shipmentId!==shipmentIds[i])) throw Error(c.value.expired);
        job.createdRows=response.items;
      } catch(e) { markApiErrorHandled(e); job.scopeUnavailable=true; }
    }
  } catch(e) {
    if (![400,401,403,404,409,422].includes(e?.status)) job.creationUnknown=true;
    fail(e);
  } finally {
    passwords.fill(""); wipe(); pending.value=null; checked.value=false; job.saving=false; align();
  }
}
</script>

<template>
  <section class="lp-change workflow" :aria-busy="busy||!!job.saving" @keydown.stop>
    <header>
      <el-icon><CircleCheck v-if="job.receipt"/><Lock v-else-if="pending"/><Tickets v-else/></el-icon>
      <strong>{{ c[action] }}</strong><small v-if="!job.cancelled">{{ step }}</small>
    </header>
    <p v-if="!allowed" role="alert">{{ c.denied }}</p>
    <p v-else-if="job.receipt" class="verified">{{ c.receipt }} · {{ job.receipt.receiptId }}</p>
    <p v-else-if="job.creationUnknown" role="alert">{{ c.unknown }}</p>
    <p v-else-if="job.cancelled">{{ c.cancelled }}</p>
    <fieldset v-else-if="!pending&&loaded" :disabled="blocked">
      <template v-if="allocation">
        <p v-if="hint" class="warn" role="status">{{ hint }}</p>
        <p>{{ c.directory }}</p>
        <div v-for="(row,i) in recipients" :key="i" class="item">
          <b>{{ String.fromCharCode(65+i) }}</b>
          <select v-model="row.id" :aria-label="c.client+' '+(i+1)">
            <option value="">{{ c.new }}</option>
            <option v-for="customer in directory" :key="customer.id" :value="customer.id">{{ label(customer) }}</option>
          </select>
          <button v-if="recipients.length>1" type="button" :aria-label="c.remove" @click="recipients.splice(i,1)">×</button>
          <div v-if="!row.id" class="pair wide">
            <input v-model.trim="row.displayName" maxlength="80" :placeholder="c.name" :aria-label="c.name"/>
            <input v-model.trim="row.username" maxlength="64" autocomplete="off" :placeholder="c.login" :aria-label="c.login"/>
            <select v-model="row.partyRole" :aria-label="c.role"><option value="">{{ c.role }}</option>
              <option value="SHIPPER">{{ c.shipper }}</option><option value="CONSIGNEE">{{ c.consignee }}</option></select>
            <input v-model.trim="row.clientCode" maxlength="10" autocomplete="off" :placeholder="c.code" :aria-label="c.code"/>
          </div>
        </div>
        <div class="modes">
          <button v-if="recipients.length<8" type="button" @click="recipients.push(allocationInput('').rows[0])">+ {{ c.addClient }}</button>
          <label>{{ c.each }} <input v-model.number="each" type="number" min="1" max="20" class="count"/></label>
          <small>{{ c.per }}</small>
        </div>
      </template>
      <template v-if="create||allocation||edit">
        <div class="modes">
          <strong>{{ c.tickets }} · {{ create?additions.length:tickets.length }}</strong>
          <button v-if="allocation&&!tickets.length&&!dirty&&contextRows.length" type="button"
            @click="pick(contextRows)">{{ c.adopt(contextRows.length) }}</button>
          <button v-if="!create" type="button" @click="picking=true">{{ c.pick }}</button>
          <button type="button" @click="file.click()">{{ c.attach }}</button>
          <input ref="file" hidden type="file" accept=".xlsx,.xls,.csv,.txt" @change="checkInput($event.target.files[0]);$event.target.value=''"/>
        </div>
        <details :open="!create&&!tickets.length||dirty">
          <summary>{{ c.format }}</summary>
          <textarea v-model="text" rows="3" :aria-label="c.tickets" @input="dirty=!!text.trim()"/>
          <button type="button" :disabled="!text.trim()" @click="checkInput(text)">{{ c.read }}</button>
        </details>
        <p v-if="duplicates">{{ c.cleared }} · {{ duplicates }}</p>
      </template>
      <template v-if="allocation">
        <div v-if="tickets.length" class="ordered"><span v-for="(t,k) in tickets" :key="k"><b>{{ k+1 }}</b> {{ t.referenceNo }} → {{ !allocationIssue&&recipients[Math.floor(k/each)]?String.fromCharCode(65+Math.floor(k/each)):"?" }}</span></div>
        <label class="check-line"><input v-model="publish" type="checkbox"/>{{ c.publish }}</label>
        <p v-if="!publish">{{ c.draft }}</p>
      </template>
      <template v-else-if="create">
        <p>{{ c.createHint }}</p>
        <div v-for="(t,i) in additions" :key="i" class="item">
          <b>{{ i+1 }}</b>
          <div class="pair">
            <select v-model="t.carrier" :aria-label="c.carrier"><option value="">{{ c.carrier }}</option>
              <option v-for="x in ALL_TRACKING_CARRIERS" :key="x.code" :value="x.code">{{ x.code }}</option></select>
            <select v-model="t.type" :aria-label="c.type"><option value="">{{ c.type }}</option>
              <option value="BOOKING">{{ c.booking }}</option><option value="BILLOFLADING">{{ c.bill }}</option></select>
            <input v-model.trim="t.number" class="wide" maxlength="35" :placeholder="c.number" :aria-label="c.number"/>
            <input v-model.trim="t.origin" maxlength="160" :placeholder="c.origin" :aria-label="c.origin"/>
            <input v-model.trim="t.destination" maxlength="160" :placeholder="c.destination" :aria-label="c.destination"/>
          </div>
          <button v-if="additions.length>1" type="button" :aria-label="c.remove" @click="additions.splice(i,1)">×</button>
        </div>
        <button v-if="additions.length<20" type="button" @click="additions.push(ticketInput(''))">+ {{ c.addTicket }}</button>
      </template>
      <template v-else>
        <label>{{ c.target }}
          <select v-model="editForm.targetId">
            <option value="">{{ c.choose }}</option>
            <template v-if="edit"><option v-for="x in tickets" :key="x.shipmentId" :value="x.shipmentId">{{ x.carrier }} · {{ x.referenceNo }}</option></template>
            <template v-else><option v-for="x in directory" :key="x.id" :value="x.id">{{ label(x) }}</option></template>
          </select>
        </label>
        <div class="pair">
          <select v-model="editForm.field" :aria-label="c.field"><option value="">{{ c.field }}</option>
            <option v-for="field in (edit?['job','po']:['contactEmail','remark'])" :key="field" :value="field">{{ c[field] }}</option>
          </select>
          <input v-model.trim="editForm.value" :placeholder="c.value" :aria-label="c.value" maxlength="500"/>
        </div>
      </template>
    </fieldset>
    <template v-if="pending||job.receipt">
      <div class="scroll">
        <table><thead><tr><th>{{ c.target }}</th><th>{{ c.field }}</th><th>{{ c.before }}</th><th>{{ c.after }}</th></tr></thead>
          <tbody><tr v-for="(row,i) in rows" :key="i"><td>{{ row.target }}</td><td>{{ row.field }}</td><td>{{ row.before||"—" }}</td><td>{{ row.after }}</td></tr></tbody>
        </table>
      </div>
      <template v-if="job.receipt?.scopes?.length">
        <strong>{{ c.summary }}</strong>
        <div v-for="scope in job.receipt.scopes" :key="scope.customerId" class="scope">
          <b>{{ scope.name }}</b><span>{{ scope.references.join(" · ") }}</span>
          <small>{{ c.batch }} {{ scope.batchVisible }} / {{ scope.references.length }} · {{ c.all }} {{ scope.totalVisible }}</small>
          <p v-if="!scope.menu" class="warn">{{ c.noMenu }}</p>
        </div>
      </template>
      <template v-if="pending">
        <p>{{ c.expiry }}</p>
        <label v-for="(row,i) in fresh" :key="i">{{ row.displayName }} · {{ c.password }}
          <input ref="secrets" :data-index="i" type="password" autocomplete="new-password" maxlength="128" :disabled="blocked"/>
        </label>
        <label class="check-line"><input v-model="checked" type="checkbox" :disabled="blocked"/>{{ c.approve }}</label>
      </template>
    </template>
    <p v-if="error&&!completed" role="alert">{{ error }}</p>
    <p v-if="job.receipt&&job.scopeUnavailable" class="warn">{{ c.noAuto }}</p>
    <footer v-if="allowed&&!completed">
      <button type="button" :disabled="blocked" @click="cancel">{{ c.cancel }}</button>
      <button v-if="!loaded" type="button" :disabled="blocked||!!allocationDraft?.inconsistent" @click="initialize">{{ c.refresh }}</button>
      <template v-else-if="pending">
        <button type="button" :disabled="blocked" @click="discard();error=''">{{ c.back }}</button>
        <button type="button" class="go" :disabled="blocked||!checked" @click="confirm">{{ c.confirm }}</button>
      </template>
      <button v-else type="button" class="go" :disabled="blocked||dirty||!!allocationIssue" @click="preview">{{ c.preview }}</button>
    </footer>
    <RecordPicker v-if="picking" :initial="{tickets,clients:[]}" :c="copilot[lang]" focus="bills" @apply="pick" @close="picking=false"/>
  </section>
</template>
<style scoped src="./copilotChange.css"></style>
<style scoped>
.workflow fieldset,.pair,.item{display:grid;min-width:0;border:0;padding:0;margin:0;gap:9px;grid-template-columns:minmax(0,1fr)}
.workflow .pair{grid-template-columns:repeat(2,minmax(0,1fr))}
.workflow .item{grid-template-columns:22px minmax(0,1fr) auto;align-items:center}
.workflow .item b,.workflow .ordered b,.workflow .verified{color:#126d68}
.workflow .wide{grid-column:1/-1}
.workflow :is(input:not([type=checkbox]):not([hidden]),select){box-sizing:border-box;width:100%;min-width:0;border:1px solid #c2d3e8;border-radius:7px;padding:8px 9px;background:#fff;color:#18365a;font:inherit}
.workflow input.count{max-width:72px}
.workflow summary{font-size:13px;color:#48607d;cursor:pointer}
.workflow .ordered,.workflow .scope{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap}
.workflow .ordered span{font-size:12px;color:#364c6d;background:#f0f5fc;border-radius:6px;padding:4px 8px}
.workflow .scroll{overflow:auto;max-height:340px}
.workflow table{border-collapse:collapse;width:100%;font-size:13px;min-width:390px}
.workflow td,.workflow th{text-align:left;border-bottom:1px solid #e5eaf2;padding:8px;max-width:230px;white-space:pre-wrap}
.workflow th{color:#516687;background:#f2f6fa;position:sticky;top:0}
.workflow td:last-child{color:#16685d}
.workflow :is(input,select,summary):focus-visible{outline:2px solid #6d9cfc;outline-offset:2px}
@container change (max-width:420px){.workflow .pair{grid-template-columns:minmax(0,1fr)}.workflow .scope small{margin:0}}
</style>
