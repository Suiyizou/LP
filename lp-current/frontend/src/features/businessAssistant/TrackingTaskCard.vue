<script setup>
import { computed, watch, onMounted, onScopeDispose, ref } from "vue";
import { useI18n } from "vue-i18n";
import { Upload, Ship, DocumentCopy, Refresh, ArrowRight, Plus } from "@element-plus/icons-vue";
import { fetchBusinessCustomerShipments, fetchBusinessCustomers, fetchShipmentBatchTask, cancelShipmentBatchTask } from "../../services/businessCustomerApi";
import { requestJson, markApiErrorHandled } from "../../services/apiClient";
import { canUse, identityView } from "../../services/identityCenter";
import { wantsImport } from "../../i18n/customerTracking";
import { matchCustomer, customerRows, checkList, summarizeTask, finished, inlineNumbers, taskText,
  selectedRows, yesterdayRows, trackingDelta, retryIds } from "./trackingRows";
import { parseTrackingInput, isTrackingImage, suggestImageCorrections } from "./trackingInput";
import { trackingReview } from "../../i18n/trackingReview";
import { ALL_TRACKING_CARRIERS, TRACKING_ADAPTER_MODE } from "../../services/trackingCarriers";

const props=defineProps({job:{type:Object,required:true},c:{type:Object,required:true},disabled:Boolean});
const emit=defineEmits(["align","again","retry"]);
const {locale}=useI18n();
const state=props.job;
const labels=computed(()=>trackingReview[locale.value.startsWith("en")?"en":"zh"]);
// Consume the one-shot instruction before any await. History views cannot resubmit the command.
let pendingFile=state.file;
const {t:toolText}=useI18n();
const reviewed=ref(false);
state.autoRun=false;
state.file=null;
if(pendingFile)state.mode="import";
const imageUrl=ref(""), imageBusy=ref(false);
const suggestions=computed(()=>state.ocr?suggestImageCorrections(state.text||"",existing.value):{proposals:[]});
const restricted=computed(()=>!!state.compareYesterday||!!state.attached?.length);
const rerun=computed(()=>retryIds(state.task));
const controller=new AbortController();
let misses=0;
const api=(path,options={})=>requestJson("/business/shipments/assistant/tracking"+path,options,import.meta.env.VITE_API_BASE_URL);
const owner={...identityView()};
function live(){
 const current=identityView();
 return !!current&&["ADMIN","BUSINESS"].includes(owner.role)&&current.version===owner.version
   &&current.subject===owner.subject&&current.role===owner.role
   &&canUse("business")&&canUse("tracking");
}
const clients=ref([]), existing=ref([]), busy=ref(false), error=ref(""), copied=ref(false);
const file=ref(null), reading=ref(false);
let gone=false, timer, tick=0, copyTimer;
const lang=()=>props.c;
const invalid=()=>gone||!live();
const task=computed(()=>state.task);
const done=computed(()=>finished(task.value));
const replay=computed(()=>task.value?.items.some(x=>x.replay));
const active=computed(()=>clients.value.find(x=>x.id===state.customerId));
const mode=computed(()=>state.mode||"current");
const imported=computed(()=>mode.value==="import");
const candidates=computed(()=>imported.value?(state.parsed?.rows||[]):existing.value);
const rows=computed(()=>candidates.value.filter((_,i)=>state.checked?.includes(i)));
const extra=computed(()=>rows.value.some(x=>!x.shipmentId));
const submitting=computed(()=>busy.value||state.sending||reading.value||props.disabled);
const all=computed(()=>candidates.value.length>0&&rows.value.length===candidates.value.length);
const canRun=computed(()=>!submitting.value&&!!active.value&&rows.value.length>0&&rows.value.length<=60
  && (!imported.value||!state.parsed?.errors?.length)&&(!extra.value||state.allow)&&!state.task);
const typeName=t=>({BOOKING:props.c.bkg,BILLOFLADING:props.c.bl,CONTAINER:props.c.box}[t]||props.c.noType);
const identify=x=>[x?.displayName,x?.username,x?.clientCode].filter(Boolean).join(" · ");
const taskStatus=computed(()=>({STOPPED:props.c.cancelled,STOPPING:props.c.stopping,COMPLETED:props.c.complete,
 FAILED:props.c.failed,PAUSED:props.c.cancelled}[task.value?.status]||props.c.querying));
function issue(r){
 if(!/^[A-Z0-9-]{4,35}$/.test(r.number)||!ALL_TRACKING_CARRIERS.some(x=>x.code===r.carrier)
    ||!["BOOKING","BILLOFLADING","CONTAINER"].includes(r.type))return props.c.invalid;
 if(r.type==="CONTAINER"&&!/^[A-Z]{3}[UJZ][0-9]{7}$/.test(r.number))return props.c.invalid;
 if(r.type==="BILLOFLADING"&&(r.carrier==="CMA"||(r.carrier==="COSCO"&&TRACKING_ADAPTER_MODE==="LEGACY")))return props.c.bookingOnly;
 if(r.type==="CONTAINER"&&(TRACKING_ADAPTER_MODE==="LEGACY"||["KMTC","HEDE"].includes(r.carrier)))return props.c.other;
 return "";
}
const hasIssues=computed(()=>candidates.value.some(r=>issue(r)));
function select(i,v){
 state.checked=v?[...state.checked,i]:state.checked.filter(x=>x!==i);
 state.allow=false;
}
function toggleAll(v){
 state.checked=v?candidates.value.map((_,i)=>i).filter(i=>!issue(candidates.value[i])).slice(0,60):[];
 state.allow=false;
}
const eligible=computed(()=>candidates.value.filter(x=>!issue(x)).length);
function changeMode(next){
 state.mode=next;state.parsed=null;state.checked=[];state.allow=false;state.fileName="";error.value="";
 if(next==="current"){
   clearImage();state.text="";
   if(existing.value.length<=60)toggleAll(true);
 }
}
function editing(){changeMode("import")}
async function loadClients(){
 if(invalid())return;
 busy.value=true;error.value="";
 try{
   const data=await fetchBusinessCustomers();
   if(invalid())return;
   clients.value=(data.items||data).filter(x=>x.status==="ACTIVE"&&["SHIPPER","CONSIGNEE"].includes(x.partyRole));
   const match=matchCustomer(state.command,clients.value);
   const conflict=!state.customerId&&match?.id&&state.initialId&&match.id!==state.initialId;
   const id=conflict?"":(state.customerId||match?.id||state.initialId);
   if(id&&clients.value.some(x=>x.id===id)){
     state.customerId=id;
     await loadRows(true);
   }else{
     state.customerId="";
     if(state.command!==lang().start)error.value=lang().missing;
   }
 }catch(e){fail(e)}
 finally{if(!gone){busy.value=false;emit("align")}}
}
async function loadRows(initial=false){
 const id=state.customerId;
 const n=++tick;
 existing.value=[];error.value="";busy.value=true;
 if(!initial&&state.loaded){
   state.text="";state.mode=undefined;state.command="";state.person=null;
   state.previous=null;state.requestId=null;pendingFile=null;clearImage();
 }
 state.loaded=true;
 state.checked=[];state.parsed=null;state.allow=false;
 try{
   const data=await fetchBusinessCustomerShipments(id);
   if(invalid()||id!==state.customerId||n!==tick)return;
   let current=customerRows(data.items);
   const attached=state.attached||[];
   if(attached.length){
     current=selectedRows(current,attached);
     if(!current){error.value=lang().partial;return}
   }
   if(state.compareYesterday){
     const past=await api("/yesterday/"+encodeURIComponent(id),{signal:controller.signal});
     if(invalid()||id!==state.customerId||n!==tick)return;
     if(past.customerId!==id||!Array.isArray(past.items)){error.value=lang().partial;return}
     const subset=attached.length?past.items.filter(x=>attached.includes(x.shipmentId)):past.items;
     if(!subset.length){error.value=labels.value.noHistory;return}
     current=yesterdayRows(subset,current);
     if(!current||attached.length&&current.length!==attached.length){
       error.value=labels.value.unavailableHistory;return;
     }
     state.previous=subset;
     state.previousDate=past.date;
     state.mode="current";
   }
   existing.value=current;
   if(!state.text&&!state.mode&&!restricted.value)state.text=inlineNumbers(state.command,active.value);
   const importing=!!pendingFile||state.mode==="import"||!!state.text||!restricted.value&&
     (wantsImport(state.command)||!current.length);
   changeMode(importing?"import":"current");
   if(pendingFile){
     const document=pendingFile;pendingFile=null;
     if(typeof document.arrayBuffer!=="function"){error.value=labels.value.unsupportedFile;return}
     await parse(document);
   }else if(importing&&state.text&&!state.ocr)await parse(state.text);
 }catch(e){if(n===tick){fail(e);state.customerId=""}}
 finally{if(n===tick&&!gone){busy.value=false;emit("align")}}
}
function fail(e){
 markApiErrorHandled(e);
 if(gone)return;
 const c=lang();
 error.value=({CUSTOMER_TRACKING_MISMATCH:c.partial,INVALID_TRACKING_LIST:c.invalid,
   TRACKING_REQUEST_CHANGED:labels.value.conflict,OCR_UNAVAILABLE:labels.value.unavailable,
   OCR_UNREADABLE:labels.value.unreadable,OCR_BUSY:labels.value.busy})[e.code]
   ||(e.status===403?c.denied:e.status===409?c.taskBusy:e.status===404?c.invalidScope:c.err);
}
function clearImage(){
 if(imageUrl.value)URL.revokeObjectURL(imageUrl.value);
 imageUrl.value="";
 state.ocr=false;
}
async function readImage(doc){
 const l=labels.value;
 if(doc.size>5*1024*1024){error.value=l.tooLarge;return}
 const body=new FormData();
 body.append("file",doc);
 imageBusy.value=true;
 state.text="";
 try{
   const result=await api("/image",{method:"POST",body,headers:{},signal:controller.signal});
   if(invalid())return;
   if(result?.source!=="LOCAL_RAPIDOCR"||result.requiresReview!==true||!result.text){
     error.value=l.unreadable;return;
   }
   state.fileName=doc.name;state.text=result.text;state.ocr=true;
   imageUrl.value=URL.createObjectURL(doc);
 }catch(e){
   fail(e);
   if(e.status===400||e.status===413)error.value=l.unreadable;
 }finally{imageBusy.value=false}
}
async function parse(input){
 if(!active.value||!input||invalid())return;
 reading.value=true;error.value="";state.checked=[];state.parsed=null;state.allow=false;
 try{
   if(typeof input!=="string"){
     clearImage();
     if(isTrackingImage(input)){await readImage(input);return}
   }
   const source=await parseTrackingInput(input,locale.value);
   if(invalid())return;
   if(typeof input!=="string"){state.fileName=input.name;state.text=""}
   state.parsed=checkList(source,existing.value,lang());
   if(!state.parsed.errors.length&&state.parsed.rows.length<=60)toggleAll(true);
 }catch(e){fail(e)}
 finally{reading.value=false;if(!gone)emit("align")}
}
function acceptFiles(event){
 const files=(event.dataTransfer||event.clipboardData)?.files;
 if(!files?.length)return;
 event.preventDefault();event.stopPropagation();
 if(submitting.value||!active.value||state.task||restricted.value)return;
 if(files.length!==1){error.value=labels.value.imageOnly;return}
 editing();
 parse(files[0]);
}
function upload(event){
 const doc=event.target.files?.[0];event.target.value="";
 if(doc)parse(doc);
}
function update(result){
 if(!live())return;
 const summary=summarizeTask(result,state.submitted,state.task?.taskId);
 if(!summary){error.value=lang().taskError;return}
 state.task=summary;error.value="";misses=0;
 if(finished(summary)&&!gone)emit("align");
 if(!finished(summary)&&!gone)timer=setTimeout(()=>poll(false),1700);
}
async function poll(stop=false){
 if(invalid()||!task.value||done.value)return;
 clearTimeout(timer);
 const n=++tick;
 try{
   const next=await (stop?cancelShipmentBatchTask:fetchShipmentBatchTask)(task.value.taskId);
   if(!invalid()&&n===tick)update(next);
 }catch(e){
   markApiErrorHandled(e);
   if(n!==tick||invalid())return;
   if(!stop&&(!e.status||e.status>=500)&&++misses<=3){
     error.value=labels.value.retryProgress;
     timer=setTimeout(()=>poll(),1000*(2**misses));return;
   }
   error.value=e.status===403?lang().denied:e.status===404?lang().invalidScope:lang().disconnect;
 }
}
watch(()=>JSON.stringify([state.customerId,state.allow,rows.value]),()=>{reviewed.value=false},{flush:"sync"});
async function submit(){
 if(!reviewed.value||!canRun.value||invalid()||rows.value.some(issue))return;
 reviewed.value=false;
 state.sending=true;error.value="";
 state.clientLabel=identify(active.value);
 const {id,username,displayName,clientCode,responsibleAgentId,partyRole,status}=active.value;
 state.person={id,username,displayName,clientCode,responsibleAgentId,partyRole,status};
 state.submitted=rows.value.map(({shipmentId,carrier,type,number})=>({shipmentId,carrier,type,number}));
 try{
   const body={customerId:state.customerId,items:state.submitted,allowUnbound:!!(extra.value&&state.allow)};
   const signature=JSON.stringify(body);
   if(!state.requestId||state.requestSignature!==signature){
     state.requestId=crypto.randomUUID();
     state.requestSignature=signature;
   }
   const result=await api("",{method:"POST",body:{...body,requestId:state.requestId}});
   update(result);
   if(state.task){
     clearImage();state.text="";state.parsed=null;state.checked=[];existing.value=[];clients.value=[];
     state.requestSignature="";
   }
 }catch(e){
   fail(e);
   if(!e.status||e.status>=500)error.value=lang().unknown;
 }finally{state.sending=false;if(!gone)emit("align")}
}
function outcome(row){
 const c=lang();
 if(row.status==="SUCCEEDED")return row.event||c.noStatus;
 if(row.status==="FAILED")return row.code==="INVALID_REFERENCE"?c.invalid:c.sourceFail;
 if(done.value)return c.stopped;
 return row.status==="RUNNING"?c.processing:c.pending;
}
const route=r=>[r.origin,r.destination].filter(Boolean).join(" → ");
async function copy(){
 const c=lang();
 const parts=[c.report+" · "+state.clientLabel,replay.value?c.history:taskStatus.value,
   taskText(state,c)];
 try{
   await navigator.clipboard.writeText(parts.join("\n"));copied.value=true;
   clearTimeout(copyTimer);copyTimer=setTimeout(()=>copied.value=false,1800);
 }catch{error.value=c.copyFail}
}
onMounted(()=>{
 if(state.task){if(!done.value)poll();return}
 if(!state.sending)loadClients();
});
onScopeDispose(()=>{
 gone=true;controller.abort();
 if(imageUrl.value)URL.revokeObjectURL(imageUrl.value);
 clearTimeout(timer);clearTimeout(copyTimer);
});
</script>

<template>
 <section class="tracking-task" :aria-label="c.title">
  <header>
   <div class="task-brand"><span><el-icon><Ship/></el-icon></span><strong>{{c.title}}</strong></div>
   <span class="task-flag" :class="{replay}">{{replay ? c.history : c.readOnly}}</span>
  </header>
  <template v-if="!task">
   <div class="task-body" @dragover.prevent @drop.prevent.stop="acceptFiles" @paste="acceptFiles">
    <div class="choose">
     <label>{{c.customer}}</label>
     <el-select filterable :aria-label="c.customer" v-model="state.customerId" :placeholder="c.pick" :disabled="submitting || (restricted && state.loaded && !!state.customerId)" :no-data-text="c.none" @change="loadRows(false)">
      <el-option v-for="client in clients" :key="client.id" :label="identify(client)" :value="client.id"/>
     </el-select>
    </div>
    <p v-if="busy" class="explain">{{imageBusy?labels.scan:c.loading}}</p>
    <p v-else-if="!clients.length&&!error" class="explain">{{c.none}}</p>
    <template v-else-if="active">
     <div v-if="restricted" class="scope-line">
      <span>{{state.compareYesterday?labels.latest:labels.restricted}}</span>
      <strong>{{state.previousDate||labels.selected}} · {{existing.length}} {{c.amount}}</strong>
     </div>
     <nav class="modes" v-else>
      <button :aria-pressed="!imported" @click="changeMode('current')" :disabled="submitting">{{c.current}} · {{existing.length}}</button>
      <button :aria-pressed="imported" @click="editing" :disabled="submitting">{{c.import}}</button>
      <small v-if="state.parsed?.duplicates">{{c.repeat(state.parsed.duplicates)}}</small>
     </nav>
     <div class="paste" v-if="imported&&(!state.parsed||state.parsed.errors.length)">
      <div class="upload-line">
       <input hidden ref="file" type="file" accept=".xlsx,.xls,.txt,.csv,.png,.jpg,.jpeg" @change="upload">
       <el-button :icon="Upload" :disabled="submitting" @click="file.click()">{{c.file}}</el-button>
       <small>{{imageBusy?labels.scan:labels.format}}</small>
      </div>
      <div v-if="state.ocr" class="ocr">
       <p>{{labels.review}}</p>
       <div v-if="imageUrl" class="image-source"><img :src="imageUrl" :alt="labels.source"></div>
       <template v-if="suggestions.proposals.length">
        <strong>{{labels.correction}}</strong>
        <ul><li v-for="fix in suggestions.proposals" :key="fix.row">{{c.row(fix.row)}} · {{fix.raw}} → {{fix.number}}</li></ul>
        <el-button size="small" :disabled="submitting" @click="state.text=suggestions.revised;state.parsed=null">{{labels.fix}}</el-button>
       </template>
      </div>
      <el-input type="textarea" v-model="state.text" :rows="3" :aria-label="c.placeholder" :placeholder="c.placeholder"
        :disabled="submitting" @input="state.parsed=null"/>
      <div class="upload-line"><small>{{c.hint}}</small><el-button type="primary" :loading="reading" :disabled="submitting||!state.text.trim()" @click="parse(state.text)">{{c.parse}}</el-button></div>
      <div v-if="state.parsed?.errors.length" class="issues" role="alert"><p v-for="(msg,i) in state.parsed.errors" :key="i">{{msg}}</p></div>
     </div>
     <template v-else-if="candidates.length">
      <div v-if="imported" class="import-title"><span>{{state.fileName||c.found}}</span>
       <button :disabled="submitting" @click="editing">{{c.edit}}</button></div>
      <div class="matrix">
       <table>
        <thead><tr><th><el-checkbox :aria-label="c.all" :disabled="submitting||!eligible" :model-value="all||rows.length===eligible&&eligible>0"
         :indeterminate="rows.length>0&&rows.length<eligible" @change="toggleAll"/></th><th>{{c.label}}</th><th>{{c.carrier}}</th><th>{{c.ref}}</th></tr></thead>
        <tbody><tr v-for="(row,i) in candidates" :key="i" :class="{blocked:issue(row)}">
         <td><el-checkbox  :model-value="state.checked.includes(i)" :aria-label="row.number"
          :disabled="submitting||!!issue(row)||(!state.checked.includes(i)&&rows.length>=60)" @change="v=>select(i,v)"/></td>
         <td><strong>{{row.number||'—'}}</strong> <small v-if="!row.shipmentId">{{c.unbound}}</small><small v-if="row.draft">{{c.draft}}</small></td>
         <td>{{row.carrier}}</td><td>{{issue(row)||typeName(row.type)}}</td>
        </tr></tbody>
       </table>
      </div>
      <p class="warn" v-if="hasIssues">{{c.unsupported}}</p>
      <p class="warn" v-if="candidates.length>60">{{c.max}}</p>
      <div class="new-confirm" v-if="extra"><small>{{c.newHint}}</small><el-checkbox v-model="state.allow" :disabled="submitting">{{c.consent}}</el-checkbox></div>
      <el-checkbox v-model="reviewed" :disabled="!canRun">{{toolText("lpAssistant.checkTracking",{count:rows.length})}}</el-checkbox>
      <footer>
       <span>{{c.selected}} <b>{{rows.length}}</b> / {{candidates.length}} {{c.amount}}</span>
       <el-button type="primary" size="large" :disabled="!canRun || !reviewed" :loading="!!state.sending" @click="submit">{{c.lookup}} <el-icon><ArrowRight/></el-icon></el-button>
      </footer>
     </template>
     <p v-else-if="!error" class="explain">{{c.empty}}</p>
    </template>
   </div>
  </template>
  <div v-else class="task-body result">
   <div class="report-head"><strong>{{state.clientLabel}}</strong><span>{{taskStatus}} · {{task.processed}} / {{task.items.length}}</span></div>
   <div class="progress"><i :style="{width:100*task.processed/task.items.length+'%'}"></i></div>
   <div class="matrix">
    <table>
     <thead><tr><th>{{c.label}} / {{c.carrier}}</th><th>{{c.path}}</th><th>{{c.status}}</th><th v-if="state.compareYesterday">{{labels.previous}}</th></tr></thead>
     <tbody><tr v-for="(row,i) in task.items" :key="i">
      <td><strong>{{i+1}}. {{row.number}}</strong><small>{{row.carrier}} · {{typeName(row.type)}}</small></td>
      <td>{{route(row)||'—'}}<small v-if="row.eta">{{c.eta}} {{row.eta}}</small><small v-else-if="row.containers">{{row.containers}} {{c.count}}</small></td>
      <td>
       <span class="status" :class="row.status">{{outcome(row)}}</span><small v-if="row.asOf">{{row.asOf}}</small>
       <details v-if="row.timeline?.length" class="steps">
        <summary>{{c.event}} · {{row.timeline.length}}</summary>
        <ol><li v-for="(step,k) in row.timeline" :key="k">
         {{step.name}}<small>{{[step.time,step.place].filter(Boolean).join(" · ")}}</small>
        </li></ol>
       </details>
      </td>
      <td v-if="state.compareYesterday"><span class="status">{{done?trackingDelta(row,state.previous,labels):'—'}}</span></td>
     </tr></tbody>
    </table>
   </div>
   <footer>
    <span><b>{{task.succeeded}}</b> {{c.loaded}} · {{task.failed}} {{c.failed}}</span>
    <div v-if="done" class="actions">
     <el-button v-if="rerun.length" :icon="Refresh" :disabled="disabled" :title="labels.retry"
        @click="emit('retry',{customer:state.person,selection:rerun})">{{labels.retryCount(rerun.length)}}</el-button>
     <el-button :icon="DocumentCopy" @click="copy">{{copied?c.copied:c.copy}}</el-button>
     <el-button type="primary" :disabled="disabled" :icon="Plus" @click="emit('again')">{{c.again}}</el-button>
    </div>
    <el-button v-else :disabled="task.status==='STOPPING'" @click="poll(true)">{{c.cancel}}</el-button>
   </footer>
   <details class="receipt">
    <summary>{{labels.taskId}}</summary>
    <code>{{task.taskId}}</code>
   </details>
  </div>
  <div class="issues error" v-if="error" role="alert">{{error}}
   <el-button v-if="task&&!done" :icon="Refresh" @click="poll()">{{c.refresh}}</el-button>
   <el-button v-else-if="!task&&!clients.length" :icon="Refresh" @click="loadClients">{{c.retry}}</el-button>
  </div>
 </section>
</template>
<style scoped src="./trackingTask.css"></style>
