<script setup>
import {lex} from "../../i18n/copilotIntent.js";
import {computed,ref,onScopeDispose} from "vue";
import {requestJson,markApiErrorHandled} from "../../services/apiClient";
import {identityView} from "../../services/identityCenter";
import {permitted} from "./deskState";
import {useI18n} from "vue-i18n";
const props=defineProps({job:Object,disabled:Boolean});
const emit=defineEmits(["align"]);
const {locale}=useI18n();
const text=computed(()=>locale.value.startsWith("en")?
 ["Daily refresh","Start / resume","Pause","Review","Confirm","Cancel","Scheduler off. Saving a schedule does not run it.","No change verified. Refresh and review eligibility.","Verified","Status","Next run","Not scheduled","Active","Paused"]:
 lex.jobs);
const job=props.job,actor=identityView();
const ticket=ref(job.rows.length===1?job.rows[0].shipmentId:""),enabled=ref(!lex.pause.test(job.command)),preview=ref(null),error=ref("");
let gone=false;
const active=()=>!gone&&actor?.version===identityView()?.version&&permitted("refreshJobs",identityView());
const api=(op,body)=>requestJson("/business/shipments/assistant/refresh/"+op,{method:"POST",body},import.meta.env.VITE_API_BASE_URL);
function cancel(){
 const prior=preview.value;preview.value=null;
 if(prior&&active())void api("cancel",{token:prior.token}).catch(markApiErrorHandled);
}
onScopeDispose(()=>{if(!job.saving)cancel();gone=true});
async function run(){
 if(!active()||job.saving||job.receipt||props.disabled||!ticket.value)return;
 const proof=preview.value;
 job.saving=true;error.value="";
 try{
   const result=await api(proof?"confirm":"preview",{shipmentId:ticket.value,enabled:enabled.value,token:proof?.token});
   if(!active()||result.shipmentId!==ticket.value||result.enabled!==enabled.value)throw Error("scope");
   if(proof){job.receipt=result;preview.value=null}else preview.value=result;
 }catch(e){markApiErrorHandled(e);preview.value=null;error.value=e.status===409?e.message:text.value[7]}
 finally{job.saving=false;emit("align")}
}
const detail=computed(()=>job.receipt||preview.value);
</script>
<template>
<section class="refresh-job">
 <b>{{text[0]}}</b>
 <el-select v-model="ticket" filterable :disabled="disabled||!!detail"><el-option v-for="r in job.rows" :key="r.shipmentId" :value="r.shipmentId" :label="r.carrier+' · '+r.referenceNo"/></el-select>
 <el-radio-group v-model="enabled" :disabled="disabled||!!detail"><el-radio :value="true">{{text[1]}}</el-radio><el-radio :value="false">{{text[2]}}</el-radio></el-radio-group>
 <template v-if="detail">
  <div>{{text[9]}} · {{text[detail.status==='NONE'?11:detail.status==='ACTIVE'?12:13]}} · {{detail.dailyTime}} {{detail.zone}}</div>
  <div v-if="detail.next">{{text[10]}} · {{new Date(detail.next).toLocaleString()}}</div>
  <el-alert v-if="!detail.scheduler" type="warning" :title="text[6]" :closable="false"/>
 </template>
 <el-alert v-if="error" :title="error" type="error" :closable="false"/>
 <p v-if="job.receipt">{{text[8]}} · {{detail.receipt}}</p>
 <div v-else><el-button v-if="preview" :disabled="disabled" @click="cancel">{{text[5]}}</el-button><el-button type="primary" :disabled="disabled||!ticket" :loading="job.saving" @click="run">{{preview?text[4]:text[3]}}</el-button></div>
</section>
</template>
<style scoped>.refresh-job{display:grid;gap:12px;padding:20px;border:1px solid var(--line);border-radius:14px;background:white}</style>
