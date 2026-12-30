<script setup>
import { computed, onMounted, ref } from "vue";
import { Check, Search, Refresh } from "@element-plus/icons-vue";
import { fetchAvailableBusinessShipments, fetchBusinessCustomers } from "../../services/businessCustomerApi";
import { markApiErrorHandled } from "../../services/apiClient";
import { letter, bill } from "../../i18n/copilot";
import { normalizeBusinessShipment } from "../shipments/shipmentModel";
const props=defineProps({c:Object, initial:Object, focus:String});
const emit=defineEmits(["close","apply"]);
const tickets=ref(props.initial.tickets.slice()), clients=ref(props.initial.clients.slice());
const tab=ref(props.focus), search=ref(""), ticketRows=ref([]), clientRows=ref([]), page=ref(1), last=ref(1);
const loading=ref(false), error=ref("");
const isBills=computed(()=>tab.value==="bills");
const selected=computed(()=>isBills.value?tickets.value:clients.value);
function label(row){return isBills.value?bill(row):row.displayName || row.username}
function info(row){return (isBills.value?[row.carrier,row.forwarderJobNumber,row.portOfLoading,row.portOfDischarge]:[row.username,row.clientCode]).filter(Boolean).join(" · ")}
const rows=computed(()=> (isBills.value ? ticketRows.value : clientRows.value).filter(x=>(label(x)+" "+info(x)).toLowerCase().includes(search.value.trim().toLowerCase())));
const key=row=>row.shipmentId||row.id;
const index=row=>selected.value.findIndex(v=>key(v)===key(row));
function toggle(row){
  const pos=index(row);
  if(pos>=0)selected.value.splice(pos,1);
  else if(selected.value.length<(isBills.value?20:8))selected.value.push(row);
}
function setTab(t){tab.value=t;search.value=""}
async function load(n=1,all=false) {
 loading.value=true;error.value="";
 try{
   const [s,dir]=await Promise.all([fetchAvailableBusinessShipments({page:n,pageSize:50}),all?fetchBusinessCustomers():null]);
   if(all)clientRows.value=(dir.items || dir).filter(x=>x.status==="ACTIVE"&&["SHIPPER","CONSIGNEE"].includes(x.partyRole));
   ticketRows.value=s.items.map(normalizeBusinessShipment);
   last.value=Math.max(1,Math.ceil(s.total/50));page.value=n;
 }catch(e){markApiErrorHandled(e);error.value=e.message||props.c.failed}
 finally{loading.value=false}
}
onMounted(()=>load(1,true));
</script>
<template>
 <el-dialog :model-value="true" append-to-body class="copilot-pick" :title="c.choose" width="min(690px,95vw)" @close="emit('close')">
  <div class="lp-pick">
    <div class="pick-tabs">
      <button type="button" :aria-pressed="isBills" @click="setTab('bills')">{{ c.tickets }} · {{ tickets.length }}/20</button>
      <button type="button" :aria-pressed="!isBills" @click="setTab('clients')">{{ c.customers }} · {{ clients.length }}/8</button>
    </div>
    <el-input v-model="search" clearable :prefix-icon="Search" :placeholder="isBills?c.searchBills:c.searchClients" />
    <div v-if="selected.length" class="current">
      <el-tag v-for="(item,j) in selected" :key="key(item)" closable @close="toggle(item)">{{ isBills ? bill(item) : letter(j)+' · '+item.username }}</el-tag>
    </div>
    <div class="records">
      <el-skeleton v-if="loading" :rows="5" animated />
      <div v-else-if="error" role="alert">{{ error }} <el-button :icon="Refresh" @click="load(page,true)">{{c.reload}}</el-button></div>
      <div class="nothing" v-else-if="!rows.length">{{c.noRecords}}</div>
      <button v-else v-for="x in rows" :key="key(x)" type="button" :aria-pressed="index(x)>=0" :disabled="index(x)<0 && selected.length>=(isBills?20:8)" @click="toggle(x)">
        <span class="check"><el-icon v-if="index(x)>=0"><Check/></el-icon></span>
        <span><strong>{{label(x)}}</strong><small>{{info(x)}}</small></span>
        <b v-if="!isBills && index(x)>=0">{{letter(index(x))}}</b>
      </button>
    </div>
    <div class="paging" v-if="isBills&&last>1">
      <el-button text :disabled="loading||page<=1" @click="load(page-1)">{{c.prev}}</el-button>
      <span>{{ page }} / {{ last }}</span>
      <el-button text :disabled="loading||page>=last" @click="load(page+1)">{{c.next}}</el-button>
    </div>
    <small>{{ clients.length>tickets.length?c.bad:c.need }}</small>
  </div>
  <template #footer>
   <el-button text @click="tickets=[];clients=[]">{{c.reset}}</el-button>
   <el-button @click="emit('close')">{{c.cancel}}</el-button>
   <el-button type="primary" v-if="isBills && tickets.length && !clients.length" @click="setTab('clients')">{{c.customers}}</el-button>
   <el-button type="primary" v-else :disabled="loading||!!error||clients.length>tickets.length" @click="emit('apply',tickets,clients)">{{c.apply}}</el-button>
  </template>
 </el-dialog>
</template>
<style scoped>
.lp-pick{display:grid;gap:12px;color:#24365a;font-size:14px;text-align:left;min-width:0;grid-template-columns:minmax(0,1fr)}
.pick-tabs,.current,.paging{display:flex;align-items:center;gap:8px}
.current{flex-wrap:wrap;overflow:auto;max-height:68px}
.paging{justify-content:center}
.records{overflow:auto;max-height:clamp(170px,37dvh,410px);min-height:130px}
.lp-pick button:not(.el-button){font:inherit;color:inherit;cursor:pointer;display:flex;align-items:center;gap:14px;background:white;border:1px solid #e1e8f4;padding:10px 13px;min-height:44px;border-radius:8px;text-align:left;overflow-wrap:anywhere}
.lp-pick .records button{width:100%;margin-bottom:5px}
.lp-pick button[aria-pressed=true], .lp-pick button:not(.el-button):hover{border-color:#94b4ff;color:#185cd5;background:#f2f6ff}
.lp-pick button:disabled{opacity:.6;cursor:not-allowed}
.lp-pick b{margin-left:auto}
.lp-pick small{color:#52678c;display:block;font-size:12px;line-height:1.65}
.check{display:grid;place-items:center;border:1px solid #c5d3e7;border-radius:5px;width:20px;height:20px;flex:none}
[aria-pressed=true] .check{background:#2560ef;color:white;border-color:#2560ef}
.nothing{padding:42px;text-align:center;color:#55678a}
</style>
