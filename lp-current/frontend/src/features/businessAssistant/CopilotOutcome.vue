<script setup>
import { computed, defineAsyncComponent, ref } from "vue";
import { ArrowRight, DocumentCopy, Download, CircleCheckFilled, Tickets, Search } from "@element-plus/icons-vue";
import { requestJson, markApiErrorHandled } from "../../services/apiClient";
import { identityView } from "../../services/identityCenter";
import { useBookingEntry } from "../../services/bookingEntry.js";
import { identityText } from "../../i18n/identityMessages.js";
import { permitted } from "./deskState";
import { forecastCopy } from "../../i18n/forecastMessages";
import { useI18n } from "vue-i18n";
import { changes } from "./deskState";
const Editor=defineAsyncComponent(()=>import("./CopilotChange.vue"));
const Packing=defineAsyncComponent(()=>import("./CopilotPacking.vue"));
const NewClient=defineAsyncComponent(()=>import("./CopilotNewClient.vue"));
const Sailing=defineAsyncComponent(()=>import("./CopilotSailings.vue"));
const RefreshJobs=defineAsyncComponent(()=>import("./RefreshJobs.vue"));
const Pending=defineAsyncComponent(()=>import("./CopilotMatch.vue"));
const props=defineProps({part:Object,d:Object,disabled:Boolean});
const emit=defineEmits(["act","align"]);
const {locale}=useI18n(),copyState=ref(""),downloading=ref(false),search=ref(""),picked=ref("");
const current=identityView();
const { showBookingConsent, openBooking } = useBookingEntry();
const sameUser=()=>current?.version===identityView()?.version&&current?.subject===identityView()?.subject;
const max=computed(()=>Math.max(1,...(props.part.bars||[]).map(x=>x.created)));
const person=client=>[client.displayName,client.username,client.clientCode].filter(Boolean).join(" · ");
const filtered=computed(()=>{
 const part=props.part;
 const query=search.value.trim().toLowerCase();
 return (part.grid?.rows||[]).map((row,i)=>({row,i})).filter(x=>!query||person(part.people[x.i]).toLowerCase().includes(query));
});
const allowed=id=>permitted(id,identityView());
async function recheck(){
 const {rows,customerId}=props.part;
 if(!rows?.length)return true;
 if(rows.some(x=>!x.shipmentId))return false;
 try{
   const ids=rows.map(x=>x.shipmentId);
   const result=await requestJson("/business/shipments/assistant/insights",{method:"POST",
     body:{customerId,filters:[],shipmentIds:ids}},import.meta.env.VITE_API_BASE_URL);
   if(!sameUser()||result.items?.length!==ids.length||result.items.some((r,i)=>r.shipmentId!==ids[i]||r.referenceNo!==rows[i].referenceNo))return false;
   if(props.part.draft){
     const proof=await requestJson("/business/shipments/assistant/visibility/"+encodeURIComponent(customerId),{},import.meta.env.VITE_API_BASE_URL);
     const visible=new Set(proof.items?.filter(x=>x.visible&&x.publicationStatus==="PUBLISHED").map(x=>x.shipmentId));
     return sameUser()&&proof.customerId===customerId&&proof.active&&proof.trackingMenu&&ids.every(id=>visible.has(id));
   }
   return true;
 } catch(e){markApiErrorHandled(e);return false}
}
async function copy(){
 if(!sameUser())return;
 if(!await recheck()){copyState.value=props.d.stale;return}
 try{await navigator.clipboard.writeText(props.part.draft);copyState.value=props.d.copied}
 catch{copyState.value=props.d.copyFailed}
}
const timeline=ref(null);
function events(row){
 const entries=[[props.d.depart,row.actualDeparture,row.portOfLoading],[props.d.status,row.asOf,row.trackingStatus],
 [props.d.arrival,row.actualArrival,row.portOfDischarge],[props.d.eta,row.estimatedArrival,row.portOfDischarge]];
 return entries.filter(e=>e[1]).sort((a,b)=>String(a[1]).localeCompare(String(b[1])));
}
async function download(pdf=false){
 if(!sameUser()||!allowed("export")||downloading.value)return;
 downloading.value=true;
 try{
   const part=props.part;
   const grid=props.part.download;
   if(!sameUser()||!grid.rows.length)return;
   if(!await recheck()){copyState.value=props.d.stale;return}
   if(pdf){
     const {gridPdf}=await import("./gridPdf");
     const blob=await gridPdf(grid,[props.d.sheet,part.title,part.rows?.some(r=>r.replay)?props.d.replay:""].filter(Boolean).join(" · "),sameUser);
     if(!sameUser())return;
     const link=document.createElement("a");
     link.href=URL.createObjectURL(blob);link.download="LP-"+props.d.sheet+".pdf";link.click();
     setTimeout(()=>URL.revokeObjectURL(link.href),30000);
     copyState.value=props.d.done;return;
   }
   const x=await import("xlsx");
   if(!sameUser())return;
   // Explicit strings only. No formulas, macros, external links or raw customer objects.
   const values=[grid.headers,...grid.rows].map(row=>row.map(cell=>String(cell??"")));
   if(part.rows?.some(r=>r.replay))values.forEach((r,i)=>r.push(i?props.d.replay:props.d.date));
   const sheet=x.utils.aoa_to_sheet(values);
   sheet["!cols"]=grid.headers.map((_,i)=>({wch:Math.min(55,Math.max(14,...values.slice(0,100).map(row=>Array.from(row[i]||"").length*1.6+2)))}));
   sheet["!autofilter"]={ref:sheet["!ref"]};
   const book=x.utils.book_new();
   x.utils.book_append_sheet(book,sheet,props.d.sheet);
   x.writeFile(book,"LP-"+props.d.sheet+"-"+new Date().toISOString().slice(0,10)+".xlsx");
   copyState.value=props.d.done;
 }catch{copyState.value=props.d.failed}finally{downloading.value=false}
}
function choose(){
 const part=props.part;
 const person=part.people.find(x=>x.id===picked.value);
 if(person)emit('act',part.actions,person);
}
</script>
<template>
 <section v-if="part.type==='choose'" class="op-card">
   <div class="op-hd"><strong>{{d.choose}}</strong></div>
   <div class="op-pick">
    <el-select v-model="picked" filterable :placeholder="d.find" :no-data-text="d.noClients" :disabled="disabled">
     <el-option v-for="p in part.people" :key="p.id" :label="person(p)" :value="p.id"/>
    </el-select>
    <el-button type="primary" :disabled="!picked||disabled" @click="choose">{{d.run}}</el-button>
   </div>
 </section>
 <template v-else-if="part.form">
   <p v-if="part.form.cancelled" class="op-note">{{d.cancelled}}</p>
   <RefreshJobs v-else-if="part.type==='refreshJobs'" :job="part.form" :disabled="disabled" @align="emit('align')"/>
   <NewClient v-else-if="part.type==='newClient'" :job="part.form" :disabled="disabled" @align="emit('align')"/>
   <Pending v-else-if="part.type==='pending'" :job="part.form" :disabled="disabled" @align="emit('align')"/>
   <Sailing v-else-if="part.type==='schedule'" :job="part.form" :disabled="disabled" @align="emit('align')"/>
   <Editor v-else-if="changes.includes(part.type)" :job="part.form" :disabled="disabled" @align="emit('align')"/>
   <Packing v-else :job="part.form" :disabled="disabled" @align="emit('align')"/>
 </template>
 <section v-else class="op-card" :class="'op-'+part.type">
   <div class="op-hd">
    <strong><el-icon><Tickets/></el-icon>{{d.tools[part.type]}}</strong>
    <span v-if="part.title" class="subject">{{part.title}}</span>
    <span v-if="part.replay" class="replay">{{d.replay}}</span>
    <span v-if="part.grid">{{d.rows(part.grid.rows.length)}}</span>
   </div>
   <div v-if="part.stats" class="op-stats">
    <div v-for="([title,value],i) in part.stats" :key="i">
     <small>{{title}}</small><strong>{{value}}</strong>
    </div>
   </div>
   <div v-if="part.bars?.length" class="op-trend">
    <div class="op-bars"><div v-for="x in part.bars" :key="x.date">
     <b>{{x.created}}</b><i :style="{height:Math.max(3,50*x.created/max)+'px'}"></i><small>{{x.date.slice(-5)}}</small>
    </div></div>
    <div class="count-list"><p>{{d.trend}}</p><div v-for="item in part.metrics" :key="item[0]">{{item[0]}}<b>{{item[1]}}</b></div></div>
   </div>
   <div v-if="part.people" class="op-filter"><el-input v-model="search" :prefix-icon="Search" :placeholder="d.find" clearable/></div>
   <div v-if="part.grid&&filtered.length" class="op-table">
    <table>
     <thead><tr><th v-if="part.rows">#</th><th v-for="(h,i) in part.grid.headers" :key="i">{{h}}</th><th v-if="part.people">{{d.view}}</th></tr></thead>
     <tbody><tr v-for="{row,i} in filtered" :key="i">
      <td v-if="part.rows" data-label="#"><button class="op-link" :title="d.snapshotTitle" @click="timeline=part.rows[i]">{{i+1}} · {{d.details}}</button></td>
      <td v-for="(v,j) in row" :key="j" :data-label="part.grid.headers[j]">
       <RouterLink v-if="j===0&&part.rows?.[i]?.shipmentId" :to="{name:'business-shipments-detail',params:{shipmentId:part.rows[i].shipmentId}}">{{v}}</RouterLink>
       <span v-else-if="part.type==='visibility'&&j===row.length-1" :class="['tag',{ok:part.rows[i].visible}]">{{v}}</span>
       <span v-else>{{v}}</span>
      </td>
      <td v-if="part.people" :data-label="d.view"><button :disabled="disabled" class="op-link" @click="emit('act','customerBills',part.people[i])">{{d.tools.customerBills}}<el-icon><ArrowRight/></el-icon></button></td>
     </tr></tbody>
    </table>
   </div>
   <div v-if="timeline" class="op-note">
     <el-button link type="primary" @click="timeline=null">{{timeline.referenceNo}} · {{d.snapshotTitle}} ×</el-button>
     <el-timeline v-if="events(timeline).length" class="op-timeline">
       <el-timeline-item v-for="[label,time,detail] in events(timeline)" :key="label" :timestamp="String(time).slice(0,10)" :type="label===d.eta?'info':'primary'">{{label}} · {{detail||d.na}}</el-timeline-item>
     </el-timeline><p v-else>{{d.noNew}}</p>
   </div>
   <p v-if="part.grid&&!filtered.length&&!part.note" class="op-note">{{d.empty}}</p>
   <div v-if="part.download" class="op-save">
    <span>{{d.rows(part.download.rows.length)}} · {{d.exportHint}}</span>
    <el-button type="primary" :icon="Download" :loading="downloading" :disabled="!part.download.rows.length" @click="download(false)">{{d.download}}</el-button>
    <el-button :icon="Download" :loading="downloading" :disabled="!part.download.rows.length" @click="download(true)">{{d.downloadPdf}}</el-button>
   </div>
   <div v-if="part.draft" class="op-compose">
    <el-input type="textarea" v-model="part.draft" :aria-label="d.draftOnly" :autosize="{minRows:4,maxRows:10}" resize="none" @input="copyState=''"/>
    <div class="op-save"><span>{{d.draftOnly}}</span><el-button :icon="DocumentCopy" @click="copy">{{d.copy}}</el-button></div>
   </div>
   <div v-if="part.link&&allowed(part.link)" class="op-save">
     <template v-if="part.link==='booking'">
       <span v-if="showBookingConsent">{{ identityText("bookingConsent",locale) }}</span>
       <a href="/oidc/booking" target="_blank" rel="noopener noreferrer" @click="openBooking">{{ d.tools.booking }}</a>
     </template>
     <a v-else :href="forecastCopy(locale).href" target="_blank" rel="noopener noreferrer">{{d.tools[part.link]}}</a>
   </div>
   <p v-if="copyState" class="op-note" role="status">{{copyState}}</p>
   <p v-if="part.note||part.subset" class="op-note">{{part.note}} {{part.subset?d.subset:''}}</p>
   <p v-if="part.focused" class="op-note">{{part.focused}}</p>
 </section>
</template>
<style scoped>
.op-timeline{margin:14px 0 0 8px;padding:0}.op-card{border-radius:14px;border:1px solid #d9e4f5;background:white;box-shadow:0 5px 20px #14346d08;overflow:hidden;margin-top:13px;font-size:14px;line-height:1.6}
.op-hd,.op-save,.op-pick,.op-link,.op-hd strong{display:flex;align-items:center;gap:9px}
.op-hd{padding:14px 20px;background:linear-gradient(110deg,#eef5ff,#f7f9ff);flex-wrap:wrap;gap:10px;font-size:13px;color:var(--muted)}
.op-hd strong{font-size:15px;color:var(--ink);margin-right:auto}.op-hd .el-icon{font-size:18px;color:#2861df}
.subject{font-weight:500;overflow-wrap:anywhere}.replay{color:#8e4b0c}
.op-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;padding:18px 20px}
.op-stats>div+div{border-left:1px solid #e1eaf5;padding-left:16px}
.op-stats strong{font-size:21px;display:block;color:#173980;font-weight:600;font-variant-numeric:tabular-nums}
small{font-size:12px;color:#52688d}.op-stats small{font-size:13px}
.op-trend{display:grid;grid-template-columns:2fr 1fr;padding:0 20px 20px;gap:25px}
.op-bars{display:flex;gap:6px;align-items:flex-end;background:repeating-linear-gradient(to top,#f0f5fb 0px,#f0f5fb 1px,#fff 1px,#fff 25px) left bottom 22px / 100% calc(100% - 22px) no-repeat}
.op-bars>div{flex:1;display:flex;align-items:center;flex-direction:column;gap:3px}
.op-bars b{font-size:12px;color:#506994}.op-bars i{width:60%;max-width:42px;border-radius:3px 3px 0 0;background:linear-gradient(160deg,#518bff,#3359e0)}
.count-list{font-size:13px;color:#415982}.count-list p{margin:0 0 4px;color:#315be2;font-weight:600}.count-list div{display:flex;justify-content:space-between;line-height:1.85}
.op-table{overflow:auto;max-height:318px;scrollbar-width:thin}table{width:100%;text-align:left;border-spacing:0}
th,td{padding:11px 15px;border-bottom:1px solid #ecf1f9;font-size:13px}
th{font-weight:500;font-size:12px;color:#536786;background:#f8fafd;position:sticky;top:0;white-space:nowrap}
td:first-child{font-weight:600;white-space:nowrap}td{max-width:320px;overflow-wrap:anywhere}
tr:last-child td{border-bottom:none}tr:hover td{background:#f6faff}
a,.op-link{color:#1855ca;text-decoration:none}.op-link{background:none;border:0;padding:0;cursor:pointer;white-space:nowrap;font:inherit}
.tag{display:inline-block;white-space:nowrap;border-radius:5px;background:#fff3dd;color:#965509;font-size:12px;padding:1px 7px}.tag.ok{background:#e8f1ff;color:#1e50bb}
.op-note,.op-save,.op-pick,.op-compose,.op-filter{padding:13px 19px;margin:0;line-height:1.7;font-size:13px;color:var(--muted)}
.op-save{justify-content:space-between;flex-wrap:wrap}.op-compose .op-save{padding:10px 0 0}.op-compose:has(+p){padding-bottom:0}
.op-compose :deep(textarea){font-size:14px;line-height:1.8;padding:12px;background:#fcfdff}
.op-save a{font-weight:600}.op-note{white-space:pre-line}
@media(max-width:680px){
 .op-stats{grid-template-columns:1fr 1fr;padding:12px}.op-stats>div:nth-child(3){border:0;padding-left:0}.op-trend{grid-template-columns:1fr;padding:0 12px 12px;gap:10px}.op-bars{gap:2px}.op-bars small{font-size:10px}.op-table td,.op-table th{padding:8px}.op-table td{min-width:79px}.op-hd,.op-save,.op-filter,.op-pick{padding:12px}.op-pick{flex-wrap:wrap}
}
@media(max-width:560px){
 .op-table table,.op-table tbody,.op-table tr{display:block;width:100%}
 .op-table thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
 .op-table tr{border-top:1px solid #e1eaf5;padding:8px 0}
 .op-table td{display:grid;grid-template-columns:85px minmax(0,1fr);padding:3px 12px;min-width:0;max-width:none;gap:8px;white-space:normal;border:0}
 .op-table td::before{content:attr(data-label);color:#60759a;font-size:12px;font-weight:400}
 .op-table .tag{justify-self:start}
 .op-table{max-height:300px}
 .op-note{padding:9px 12px}
 .op-stats{padding:8px 12px}
 .op-hd{gap:5px}.op-hd .subject{order:2;width:100%;font-size:12px}
}
</style>
