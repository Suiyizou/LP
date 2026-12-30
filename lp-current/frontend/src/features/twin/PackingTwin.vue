<script setup>
import { computed, ref, shallowRef, watch, onBeforeUnmount } from "vue";
import { Muxer, ArrayBufferTarget } from "./vendor/webm-muxer.mjs";
import { currentLocale } from "../../i18n";
import { accessMessage, placementRef } from "../../i18n/loadingAccessText.js";
import { twinText } from "../../i18n/twin.js";
import { buildBox, progressAt } from "./packingModel.js";
import { createStage } from "./stage.js";
import TwinShell from "./TwinShell.vue";
const props=defineProps(["box","container","access","evaluation","stale","busy"]);
const emit=defineEmits(["close","switch"]);
const tx=k=>twinText(currentLocale.value,k);
const canvas=ref(null),playing=ref(false),step=ref(0),speed=ref(1),picked=shallowRef(null),err=ref("");
const boxes=computed(()=>props.evaluation.packedBoxes);
// Solver progress can publish fresh objects for the same plan. Preserve the
// animation, selected unit and in-flight export until the displayed plan changes.
let planKey,displayedPlan;
const model=computed(()=>{
  const next=buildBox(props.box,props.container,props.access,boxes.value,props.stale);
  const key=JSON.stringify([props.box?.index,props.container?.id,next]);
  if(key!==planKey){planKey=key;displayedPlan=next}
  return displayedPlan;
});
const progress=computed(()=>model.value && progressAt(model.value,step.value));
const focus=computed(()=>picked.value || progress.value?.moving);
const pct=(a,b)=>b?100*a/b:0;
const num=(v,n=1)=>Number.isFinite(v)?Number(v.toFixed(n)).toLocaleString(currentLocale.value):"—";
const mass=computed(()=>model.value?.checks?.loads);
const recording=ref(false),saving=ref(false),download=shallowRef(null);
let epoch=0;
function discard(){
  if(download.value)URL.revokeObjectURL(download.value.url);
  download.value=null;
}
function save(){
  if(!download.value)return;
  const link=document.createElement("a");
  link.href=download.value.url;
  link.download=download.value.name;
  link.click();
}
const canRecord=typeof VideoEncoder!=="undefined" && typeof VideoFrame!=="undefined";
const fps=30;
let stage,raf,last,rec,video;
function capture() {
  if(!video)return;
  const {width:w,height:h}=video.canvas;
  const cv=canvas.value,scale=Math.min((w-44)/cv.width,(h-125)/cv.height);
  video.fillStyle="#05162e";video.fillRect(0,0,w,h);
  video.drawImage(cv,(w-scale*cv.width)/2,(h-scale*cv.height)/2,scale*cv.width,scale*cv.height);
  video.fillStyle="#081e38";video.fillRect(0,0,w,54);video.fillRect(0,h-60,w,60);
  video.textBaseline="middle";
  video.font="600 26px Segoe UI, Microsoft YaHei, sans-serif";
  video.fillStyle="#8bdbff";video.textAlign="left";
  video.fillText("LP   /   "+tx("packing")+"     ·     "+props.container.id.toUpperCase()+"   #"+props.box.index,24,27,w*.55);
  video.fillText(progress.value.moving?.name || tx("end"),24,h-29,w*.45);
  video.textAlign="right";video.fillStyle="#e1efff";
  video.fillText(tx(model.value.max?"doorMax":"doorMin")+"   ·   "+tx(model.value.status),w-24,27,w*.41);
  video.fillText(tx("loaded")+"  "+progress.value.count+" / "+model.value.count+"      "+num(progress.value.kg,2)+" kg",w-24,h-29,w*.5);
  video.fillStyle="#30caff";video.fillRect(0,h-62,w*progress.value.n/model.value.items.length,4);
}
function seek(n){
  playing.value=false;step.value=Math.max(0,Math.min(n,model.value.items.length));
  picked.value=null;stage?.clear();
}
function toggle(){
  if(step.value>=model.value.items.length)seek(0);
  playing.value=!playing.value;
}
function tick(time){
  const m=model.value;
  if(!m||!stage)return;
  const dt=last?Math.min(120,time-last):0;
  last=time;
  if(recording.value && rec.encoder.encodeQueueSize>8) {
    raf=requestAnimationFrame(tick);
    return;
  }
  if(recording.value){
    step.value=Math.min(m.items.length,rec.frame*rec.speed/fps);
  }else if(playing.value && !document.hidden){
    const next=step.value+dt/1000*speed.value;
    step.value=Math.min(m.items.length,next);
    if(step.value>=m.items.length)playing.value=false;
  }
  stage.draw(step.value);
  if(recording.value){
    try{
      capture();
      const frame=new VideoFrame(video.canvas,{timestamp:Math.round(rec.frame*1e6/fps),duration:Math.round(1e6/fps)});
      try{rec.encoder.encode(frame,{keyFrame:rec.frame%60===0})}finally{frame.close()}
      rec.frame++;
      if(step.value>=m.items.length && ++rec.hold>=fps)void finish();
    }catch{err.value="recordingFailed";void finish(true)}
  }
  raf=requestAnimationFrame(tick);
}
async function finish(cancel=false){
  const job=rec;
  if(!job)return;
  recording.value=false;playing.value=false;rec=null;video=null;
  try{
    if(cancel)return;
    saving.value=true;
    await job.encoder.flush();
    if(job.epoch!==epoch)return;
    if(job.failed)throw Error("Video encoder failed");
    job.mux.finalize();
    const buffer=job.mux.target.buffer;
    if(!buffer||buffer.byteLength<1024)throw Error("No video frames");
    download.value={name:job.name,url:URL.createObjectURL(new Blob([buffer],{type:"video/webm"}))};
  }catch{if(job.epoch===epoch)err.value="recordingFailed"}
  finally{if(job.epoch===epoch)saving.value=false;if(job.encoder.state!=="closed")job.encoder.close()}
}
function record(){
  if(rec)return finish();
  if(saving.value)return;
  discard();
  try{
    err.value="";seek(0);
    const surface=document.createElement("canvas");
    const width=surface.width=1920,height=surface.height=1080;
    video=surface.getContext("2d",{alpha:false,willReadFrequently:true});
    const mux=new Muxer({target:new ArrayBufferTarget(),video:{codec:"V_VP8",width,height,frameRate:fps}});
    const job={mux,epoch,frame:0,speed:speed.value,hold:0,name:"LP-"+props.container.id+"-"+props.box.index+".webm"};
    job.encoder=new VideoEncoder({output:(c,m)=>mux.addVideoChunk(c,m),
      error:()=>{job.failed=true;if(rec===job){err.value="recordingFailed";void finish(true)}}});
    rec=job;
    job.encoder.configure({codec:"vp8",hardwareAcceleration:"prefer-software",latencyMode:"realtime",width,height,framerate:fps,bitrate:6500000});
    playing.value=true;recording.value=true;
  }catch{void finish(true);video=null;err.value="recordingFailed"}
}
function cleanup(){epoch++;discard();saving.value=false;cancelAnimationFrame(raf);finish(true);stage?.dispose();stage=null;playing.value=false}
watch([canvas,model],([node,m])=>{
  cleanup();
  if(!node || !m)return;
  err.value="";last=0;picked.value=null;step.value=m.items.length;
  try{
    stage=createStage(node,m,item=>{picked.value=item;if(item && !recording.value)playing.value=false});
    raf=requestAnimationFrame(tick);
  }catch{err.value="webgl"}
},{flush:"post"});
onBeforeUnmount(cleanup);
</script>
<template>
<TwinShell kind="packing" @close="emit('close')">
 <template #actions>
  <span v-if="model" :class="['tw-tag',model.status]">{{tx('from')}} · {{container.id.toUpperCase()}} · {{tx(model.status)}}</span>
  <select v-if="boxes.length>1" data-twin-box :aria-label="tx('box')" :disabled="busy || recording || saving" :value="box.index" @change="emit('switch',Number($event.target.value))">
    <option v-for="b in boxes" :key="b.index" :value="b.index">{{tx('box')}} {{b.index}} · {{(b.container||evaluation.container).id.toUpperCase()}}</option>
  </select>
  <button v-if="download" @click="save" data-save class="on">↓ {{tx('saveClip')}}</button>
  <button v-if="canRecord && model?.playable" @click="record" :disabled="saving" data-record class="danger">● {{tx(saving?'encoding':recording?'stop':'record')}}</button>
  <button @click="stage?.reset()">{{tx('reset')}}</button>
 </template>
 <p v-if="!model" class="tw-message">{{tx('invalid')}}</p>
 <div v-else class="tw-shell" data-qa="packing-twin">
  <aside class="tw-panel">
   <div class="tw-card">
    <h2>{{tx("load")}}</h2>
    <div class="tw-stat">
     <div>{{tx("loaded")}}<b data-loaded>{{progress.count}} / {{model.count}}</b></div>
     <div>{{tx("volume")}}<b>{{num(pct(progress.m3,model.capacity),2)}}%</b></div>
     <div>{{tx("mass")}} · kg<b>{{num(progress.kg,2)}}</b></div>
     <div>{{tx("space")}} · m³<b>{{num(model.capacity-progress.m3,2)}}</b></div>
    </div>
    <div class="tw-line">{{tx("count")}}<b data-total>{{model.total}}</b></div>
    <small v-if="evaluation.estimatedBoxes || evaluation.validPartial">{{tx('partial')}}</small>
   </div>
   <div class="tw-card grow">
    <h2>{{tx("items")}}</h2>
    <div v-for="g in model.groups" :key="g.id" class="tw-row">
     <b><i class="tw-dot" :style="{background:g.color}"></i>{{g.name}}</b>
     <small>{{g.qty}} × {{num(g.kg/g.qty,2)}} kg</small>
     <div class="tw-bar" style="margin:8px 0 0"><i :style="{width:pct(g.qty,model.count)+'%',background:g.color}"/></div>
    </div>
   </div>
  </aside>
  <div class="tw-view">
    <canvas ref="canvas" :key="box.index" :aria-label="tx('packing')"></canvas>
    <div class="tw-focus">
     <span class="tw-tag">{{tx(model.max?'doorMax':'doorMin')}}</span>
     <span v-for="g in model.groups" :key="g.id" class="tw-tag"><i class="tw-dot" :style="{background:g.color}"/>{{g.name}} × {{g.qty}}</span>
    </div>
    <div class="tw-hud">
     <p v-if="err" class="danger">{{tx(err)}}</p>
     <template v-if="model.playable">
      <div class="tw-line"><b>{{tx("stage")}}</b><span class="ice">{{progress.moving?placementRef(progress.moving.index)+' · '+progress.moving.name:tx('end')}}</span></div>
      <input type="range" :aria-label="tx('stage')" min="0" :max="model.items.length" step="1" :value="progress.n" :disabled="recording" @input="seek(Number($event.target.value))"/>
      <div class="tw-controls">
       <button data-prev :disabled="recording || !step" @click="seek(Math.ceil(step)-1)">‹ {{tx('prev')}}</button>
       <button data-play class="on" :disabled="recording" @click="toggle">{{tx(playing?'pause':step>=model.items.length?'replay':'play')}}</button>
       <button data-next :disabled="recording || step>=model.items.length" @click="seek(Math.floor(step)+1)">{{tx("next")}} ›</button>
       <select :disabled="recording" v-model.number="speed" aria-label="×"><option v-for="rate in [0.5,1,2,4,8]" :key="rate" :value="rate">{{rate}}×</option></select>
       <small>{{progress.n}} / {{model.items.length}}</small>
      </div>
     </template>
     <p v-else class="tw-warn">{{tx(stale?'stalePlan':'static')}}</p>
    </div>
  </div>
  <aside class="tw-panel">
   <div class="tw-card"><h2>{{tx(picked?'picked':'step')}}</h2>
    <template v-if="focus">
     <b class="ice">{{placementRef(focus.index)}} · {{focus.name}}</b>
     <small>{{focus.order ? ' · #'+focus.order:''}}</small>
     <div>{{[focus.w,focus.d,focus.h].map(v=>num(v*100)).join(" × ")}} cm · {{num(focus.wt,2)}} kg</div>
     <small>{{tx('distance')}} {{num(focus.doorDistance*100)}} cm</small>
     <div class="tw-focus"><span v-for="flag in ['noRotate','keepUpright','nonStack'].filter(k=>focus[k])" :key="flag" class="tw-tag">{{tx(flag==='keepUpright'?'upright':flag)}}</span></div>
    </template>
    <small v-else>{{tx('inspect')}}</small>
   </div>
   <div class="tw-card"><h2>{{tx("balance")}}</h2>
     <template v-if="mass">
      <div v-for="pair in [['longitudinal','frontPercent','rearPercent'],['lateral','leftPercent','rightPercent']]" :key="pair[0]">
       <div class="tw-line"><span>{{tx(pair[0])}}</span><b>{{num(mass[pair[1]],2)}}% / {{num(mass[pair[2]],2)}}%</b></div>
       <div class="tw-bar"><i :style="{width:mass[pair[1]]+'%'}"/></div>
      </div>
      <small>{{tx("center")}} · cm</small><div v-if="model.checks.center">{{['xCm','yCm','zCm'].map(k=>num(model.checks.center[k])).join(' / ')}}</div>
     </template>
     <small v-else>—</small>
   </div>
   <div class="tw-card grow"><h2>{{tx('issues')}}</h2>
    <div :class="['tw-tag',model.status]">{{tx(model.status)}}</div>
    <div v-for="(issue,n) in model.issues" :key="n" :class="['tw-row',issue.severity==='blocked'?'danger':'tw-warn']">{{accessMessage(issue,currentLocale)}}</div>
    <small>{{tx('manual')}}</small>
   </div>
  </aside>
 </div>
 <template #foot v-if="model">
  <span>{{tx('box')}} {{box.index}} / {{boxes.length}}　·　{{container.name}}</span><span>{{container.lengthCm}} × {{container.widthCm}} × {{container.heightCm}} cm</span>
  <span>{{num(model.kg,2)}} kg　·　{{num(model.m3,3)}} / {{num(model.capacity,2)}} m³</span><span>{{tx("inspect")}}</span>
 </template>
</TwinShell>
</template>
