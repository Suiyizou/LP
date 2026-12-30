<script setup>
import {ref,shallowRef,computed,watch,onMounted,onBeforeUnmount} from "vue";
import {RouterLink} from "vue-router";
import {currentLocale} from "../../i18n";
import {twinText} from "../../i18n/twin.js";
import {fetchAvailableBusinessShipments} from "../../services/businessCustomerApi.js";
import {identityView} from "../../services/identityCenter.js";
import {markApiErrorHandled} from "../../services/apiClient";
import {readPage,shipment} from "./routes.js";
import {globe} from "./globe.js";
import TwinShell from "./TwinShell.vue";
const props=defineProps(["filters","initialPage","pageSize"]);
const emit=defineEmits(["close"]);
const tx=k=>twinText(currentLocale.value,k);
const canvas=ref(null),pending=ref(true),failed=ref(false),data=shallowRef([]),page=ref(1),pages=ref(1),total=ref(0);
const selected=ref(""),filter=ref("all"),query=ref(""),boxes=ref(false);
const mapped=computed(()=>data.value.filter(r=>r.mapped));
const rows=computed(()=>data.value.filter(r=>(filter.value==="all"||filter.value===r.state) &&
  [r.ref,r.carrier,r.pol,r.pod,r.vessel,...r.boxes.map(c=>c.no)].join(" ").toLowerCase().includes(query.value.toLowerCase().trim())));
const current=computed(()=>rows.value.find(s=>s.id===selected.value));
const alerts=computed(()=>data.value.filter(s=>["delayed","stale"].includes(s.state)));
const colors={transit:"#3dcfff",pending:"#b997ff",arrived:"#ffcb6c",delivered:"#38dab2",delayed:"#ff828b",stale:"#94a8c1"};
const states=computed(()=>["all",...Object.keys(colors)].map(k=>({key:k,n:k==="all"?data.value.length:data.value.filter(s=>s.state===k).length})).filter(s=>s.n));
const breakdown=computed(()=>["carrier","lane"].map(key=>{
 const grouped=new Map();
 for(const r of data.value){
   const name=key==="carrier"?r.carrier:r.pol&&r.pod?r.pol+" → "+r.pod:"";
   if(name)grouped.set(name,(grouped.get(name)||0)+1);
 }
 return {key,entries:[...grouped].sort((a,b)=>b[1]-a[1]).slice(0,5)};
}));
const format=s=>s?String(s).replace("T"," ").slice(0,16):"—";
const owner=()=>{const v=identityView();return v&&JSON.stringify([v.version,v.subject,v.role,v.permissions])};
const initial=owner();
let scene,timer,generation=0;
function select(id){selected.value=id;boxes.value=false}
function setFilter(k){select("");filter.value=k;}
function repaint(){scene?.update(current.value?[current.value]:rows.value,selected.value)}
watch([rows,current],repaint);
watch(query,()=>select(""),{flush:"sync"});

async function load(target,background=false){
 const id=++generation;
 const verify=()=>initial && owner()===initial && generation===id;
 if(!verify())return emit("close");
 if(!background){pending.value=true;data.value=[];select("");filter.value="all";query.value=""}
 failed.value=false;
 try{
   const result=await readPage(fetchAvailableBusinessShipments,props.filters,target);
   if(!verify())return;
   const now=Date.now();
   data.value=result.items.map(s=>shipment(s,currentLocale.value,now));
   if(selected.value&&!current.value)select("");
   total.value=result.total;page.value=result.page;pages.value=result.pages;
   if(!states.value.some(s=>s.key===filter.value))setFilter("all");
 }catch(e){
   if(id!==generation)return;
   markApiErrorHandled(e);data.value=[];total.value=0;pages.value=1;failed.value=true;select("");
 }finally{if(id===generation)pending.value=false}
}
onMounted(()=>{
 scene=globe(canvas.value,select);
 load(Math.floor(((Number(props.initialPage)||1)-1)*(Number(props.pageSize)||20)/100)+1);
 timer=setInterval(()=>{if(!document.hidden&&!pending.value)load(page.value,true)},90000);
});
onBeforeUnmount(()=>{generation++;clearInterval(timer);scene?.dispose()});
</script>
<template>
<TwinShell kind="routes" @close="emit('close')">
 <template #actions>
   <span class="tw-tag" v-if="!failed">{{tx("source")}} · {{tx("total")}} {{total}}</span>
   <button @click="load(page)" :disabled="pending">{{tx('refresh')}}</button>
   <button @click="scene?.reset()">{{tx('reset')}}</button>
 </template>
 <div class="tw-shell" data-qa="route-twin">
  <aside class="tw-panel">
   <div class="tw-card">
    <h2>{{tx("stats")}}</h2>
    <div class="tw-stat">
     <div>{{tx('tickets')}}<b data-tickets>{{data.length}}</b></div>
     <div>{{tx('map')}}<b data-mapped>{{mapped.length}}</b></div>
     <div>{{tx('transit')}}<b>{{data.filter(r=>r.state==='transit').length}}</b></div>
     <div>{{tx('arrived')}} / {{tx('delivered')}}<b>{{data.filter(r=>['arrived','delivered'].includes(r.state)).length}}</b></div>
    </div>
    <div v-if="data.length>mapped.length" class="tw-line tw-warn">{{tx('unknown')}} <b>{{data.length-mapped.length}}</b></div>
   </div>
   <div v-for="g in breakdown" :key="g.key" class="tw-card grow">
    <h2>{{tx(g.key)}}</h2>
    <div v-for="[name,n] in g.entries" :key="name">
     <div class="tw-line"><small>{{name}}</small><b>{{n}}</b></div>
     <div class="tw-bar"><i :style="{width:n/data.length*100+'%'}"/></div>
    </div>
   </div>
  </aside>
  <div class="tw-view">
   <canvas ref="canvas" :aria-label="tx('routes')"></canvas>
   <div class="tw-focus">
    <button v-for="s in states" :key="s.key" :class="{on:filter===s.key}" @click="setFilter(s.key)">
     <i class="tw-dot" :style="{background:colors[s.key]||'#fff'}"/>{{tx(s.key)}} {{s.n}}
    </button>
   </div>
   <p class="tw-hud" v-if="failed||pending||!rows.length||!rows.some(r=>r.mapped)||current&&!current.mapped" data-map-message>
    {{tx(failed?'retry':pending?'loading':!rows.length?'empty':'emptyMap')}}
   </p>
   <div class="tw-hud">
    <div v-if="current" class="tw-line"><b>{{current.ref}}</b><span>{{current.pol||'—'}} → {{current.pod||'—'}}</span></div>
    <div v-else class="ice">{{tx("pick")}}</div>
    <small>{{current?.mapped && current.u===null ? tx("noPosition") : tx("estimate")}}</small>
   </div>
  </div>
  <aside class="tw-panel">
   <div v-if="current" class="tw-card grow" data-active-shipment>
    <button @click="select('')">‹ {{tx('back')}}</button>
    <div class="tw-line"><b class="ice">{{current.ref}}</b><b :style="{color:colors[current.state]}">{{tx(current.state)}}</b></div>
    <small>{{current.carrier}} · {{current.vessel||'—'}}</small>
    <div v-for="n in current.nodes" :key="n.type+n.raw" class="tw-line"><small>{{n.role}}</small><b>{{n.raw}}</b></div>
    <div v-for="k in ['etd','atd','eta','ata']" :key="k" class="tw-line"><small>{{k.toUpperCase()}}</small><b>{{format(current[k])}}</b></div>
    <p>{{current.event}}</p><small>{{tx('snapshot')}} · {{format(current.updated)}}</small>
    <div class="tw-line"><button @click="boxes=!boxes">{{tx("boxes")}} · {{current.boxes.length}} {{boxes?'−':'+'}}</button>
     <RouterLink class="tw-link" :to="{name:'business-shipments-detail',params:{shipmentId:current.id}}" @click="emit('close')">{{tx("view")}} ↗</RouterLink>
    </div>
    <template v-if="boxes">
     <small v-if="!current.boxes.length">{{tx("noBoxes")}}</small>
     <div v-for="(c,i) in current.boxes" :key="i" class="tw-row"><b>{{c.no}}　{{c.type}}</b><small>{{c.location}} {{c.event}}</small></div>
    </template>
   </div>
   <template v-else>
    <div class="tw-card">
     <h2>{{tx("routeList")}} · {{rows.length}}</h2>
     <input v-model="query" type="search" :placeholder="tx('search')" :aria-label="tx('search')"/>
     <div v-if="pages>1" class="tw-line">
      <button :disabled="page<=1||pending" @click="load(page-1)">{{tx('first')}}</button>
      <span>{{page}} / {{pages}}</span>
      <button :disabled="page>=pages||pending" @click="load(page+1)">{{tx('last')}}</button>
     </div>
     <div style="max-height:43vh;overflow:auto">
      <button v-for="r in rows" :key="r.id" class="tw-row" data-shipment @click="select(r.id)">
       <b>{{r.ref}}</b>　<span :style="{color:colors[r.state]}">{{tx(r.state)}}</span>
       <small>{{r.carrier}} · {{r.pol||'—'}} → {{r.pod||'—'}}</small>
       <small>{{r.ata?'ATA':'ETA'}} {{format(r.ata||r.eta)}}</small>
      </button>
     </div>
    </div>
    <div class="tw-card grow" v-if="data.length">
      <h2>{{tx('exceptions')}} · {{alerts.length}}</h2>
      <small v-if="!alerts.length">{{tx("noAlerts")}}</small>
      <button v-for="r in alerts" :key="r.id" class="tw-row" @click="query='';setFilter('all');select(r.id)">
       <b>{{r.ref}}</b><small>{{tx(r.state)}} · ETA {{format(r.eta)}}</small>
      </button>
    </div>
   </template>
  </aside>
 </div>
 <template #foot><span>{{tx("visible")}}　{{total}}　·　{{tx("stats")}}　{{page}} / {{pages}}</span><span>{{tx("estimate")}}</span></template>
</TwinShell>
</template>
