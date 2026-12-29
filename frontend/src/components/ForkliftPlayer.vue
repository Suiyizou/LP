<script setup>
import {ref,computed,watch,onMounted,onBeforeUnmount,nextTick} from 'vue'
import {buildMotion,sampleMotion} from '../services/forkliftMotion.js'
import {forkliftCopy} from '../i18n/forkliftText.js'
import {placementRef,accessMessage} from '../i18n/loadingAccessText.js'

const props=defineProps({plan:Object,locale:String,rail:Boolean,boxIndex:Number,initial:Number})
const emit=defineEmits(['close'])
const t=computed(()=>forkliftCopy(props.locale))
const model=buildMotion(props.plan)
const {cycles,settings,hit}=model
const index=ref(hit?cycles.length-1:Math.min(Math.max(0,cycles.length-1),props.initial||0))
const cycle=computed(()=>cycles[index.value])
const clock=ref(0),running=ref(false),continuous=ref(true),speed=ref(1.5),mode=ref('follow'),guides=ref(true)
const dialog=ref(null),host=ref(null),list=ref(null),ready=ref(false),failed=ref(false)
const frame=computed(()=>sampleMotion(cycle.value,clock.value))
const contact=computed(()=>!!cycle.value?.hit&&clock.value>=cycle.value.duration-.00001)
const atEnd=computed(()=>clock.value>=cycle.value?.duration-.00001)
const unit=computed(()=>cycle.value?.unit)
const phases=computed(()=>cycle.value?.phases.filter(p=>p.start<cycle.value.duration)||[])
const distance=computed(()=>props.plan.lengthCm-frame.value.loadX-unit.value.l)
const supports=computed(()=>props.plan.steps?.find(r=>r.index===unit.value?.index)?.supportIndices?.map(placementRef).join(' / '))
const fmt=n=>Number(Number(n).toFixed(1))
const viewNames=['follow','all','side','top','door']
const placed=computed(()=>index.value+(['release','extract','reset','center','reverse','park','done'].includes(frame.value?.phase)?1:0))
const pair=computed(()=>hit?[placementRef(hit.index),t.value[hit.part],t.value.on,t.value[hit.obstacle],Number.isInteger(hit.otherIndex)?placementRef(hit.otherIndex):''].join(' '):'')
let viewer,id,tick,dead=false
function render(){if(viewer&&frame.value)viewer.update(index.value,frame.value)}
function pause(){running.value=false;cancelAnimationFrame(id)}
function seek(v){pause();clock.value=Math.max(0,Math.min(cycle.value.duration,v));render()}
function scrollToItem(){nextTick(()=>list.value?.querySelector('[aria-current="step"]')?.scrollIntoView({block:'nearest'}))}
function choose(i){
 if(i<0||i>=cycles.length)return
 index.value=i;seek(0);scrollToItem()
 if(mode.value==='contact')camera('follow')
}
function camera(v){mode.value=v;viewer?.view(v)}
function move(ts){
 if(!running.value||dead)return
 const d=cycle.value.duration
 clock.value=Math.min(d,clock.value+Math.min(.18,Math.max(0,(ts-tick)/1000))*speed.value)
 tick=ts
 if(atEnd.value){
   if(continuous.value&&index.value+1<cycles.length&&!contact.value){index.value++;clock.value=0;scrollToItem()}
   else pause()
 }
 render()
 if(running.value)id=requestAnimationFrame(move)
}
function play(){
 if(!ready.value||failed.value)return
 if(running.value){pause();return}
 if(atEnd.value)choose(!hit&&continuous.value&&index.value===cycles.length-1?0:index.value)
 tick=performance.now();running.value=true;id=requestAnimationFrame(move)
}
function showHit(){if(!hit)return;choose(cycles.length-1);seek(cycle.value.duration);camera('contact')}
function shortcut(e){
 if(e.target.closest('button,input,select')||!ready.value)return
 if(e.key===' '){e.preventDefault();play()}
 if(e.key==='ArrowRight')seek(clock.value+.2)
 if(e.key==='ArrowLeft')seek(clock.value-.2)
}
function stopHidden(){if(document.hidden)pause()}
function fail(){failed.value=true;pause()}
onMounted(async()=>{
 dialog.value.showModal()
 if(!cycles.length)return
 document.addEventListener('visibilitychange',stopHidden)
 try{
   const {createForkliftViewer}=await import('../visualization/forkliftViewer.js')
   if(dead)return
   viewer=createForkliftViewer(host.value,props.plan,model,props.rail,fail)
   render();ready.value=true;scrollToItem()
 }catch(err){console.error('Forklift viewer',err);fail()}
})
watch(()=>props.plan,()=>emit('close'))
onBeforeUnmount(()=>{dead=true;pause();document.removeEventListener('visibilitychange',stopHidden);viewer?.dispose();dialog.value?.close()})
</script>
<template>
<Teleport to="body">
 <dialog ref="dialog" class="forklift-dialog" data-i18n-ignore :aria-label="t.title" @cancel.prevent="emit('close')" @keydown="shortcut">
 <section class="fl-frame" :data-hit="contact">
  <header class="fl-head">
   <svg viewBox="0 0 32 32" class="fl-icon" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M3 21V12h5V5h8l4 10v6M8 12h6l4 4M23 4v19h7M7 21h11"/><circle cx="7" cy="23" r="3"/><circle cx="17" cy="23" r="3"/></svg>
   <h2>{{t.title}}</h2><span class="fl-tag">{{rail?t.rail:t.sea}}　/　{{t.box}} {{boxIndex||1}}</span>
   <span class="fl-verdict" :class="{danger:hit||plan.status==='blocked',caution:model.estimated||plan.status==='review'}">{{hit||plan.status==='blocked'?t.blocked:model.estimated?t.sim:plan.status==='review'?t.review:t.tested}}</span>
   <button class="fl-close" type="button" :aria-label="t.close" @click="emit('close')">×</button>
  </header>
  <div v-if="!cycles.length" class="fl-empty">{{t.noMotion}}<p v-for="msg in plan.issues" :key="msg.code">{{accessMessage(msg,locale)}}</p></div>
  <template v-else>
   <main class="fl-view">
    <div class="fl-stage">
      <nav class="fl-views">
       <button v-for="v in viewNames" type="button" :data-view="v" :aria-pressed="mode===v" :key="v" @click="camera(v)">{{t[v]}}</button>
       <label><input type="checkbox" v-model="guides" @change="viewer?.toggle(guides)"/>{{t.guides}}</label>
      </nav>
      <div ref="host" class="fl-webgl" @dblclick="camera(mode)"></div>
      <div class="fl-hud"><span>{{plan.doorEnd==='min'?t.left:t.right}}</span><b>{{fmt(plan.lengthCm)}} × {{fmt(plan.widthCm)}} × {{fmt(plan.heightCm)}} cm</b></div>
      <div class="fl-tip">{{t.hint}}</div>
      <div v-if="!ready||failed" class="fl-empty">{{failed?t.fallback:t.loading}}</div>
      <div v-if="hit" class="fl-interrupt" :class="{halted:contact}">
       <div><strong>{{contact?t.stop:t.willStop}}</strong><span>{{pair}}</span></div>
       <button type="button" class="fl-jump" @click="showHit">{{contact?t.contact:t.jump}} ↗</button>
      </div>
    </div>
    <aside class="fl-detail">
      <div class="fl-summary">
       <div class="fl-current"><b>{{placementRef(unit.index)}}</b><strong>{{unit.name||t.load}}</strong></div>
       <p>{{unit.l}} × {{unit.w}} × {{unit.h}} cm　·　{{fmt(unit.weightKg)}} kg</p>
       <div class="fl-stats">
        <div><span>{{t.toDoor}}</span><strong>{{distance<-.001?t.out:fmt(distance)+' cm'}}</strong></div>
        <div><span>{{t.z}}</span><strong>{{fmt(frame.z)}} cm</strong></div>
        <div><span>{{t.shiftValue}}</span><strong>{{fmt(frame.shift)}} cm</strong></div>
        <div><span>{{t.base}}</span><strong>{{supports|| (unit.z>0? '—':t.floor)}}</strong></div>
       </div>
      </div>
      <h3>{{hit?t.lead:t.order}}<span>{{t.placed}} {{placed}} / {{model.units.length}}</span></h3>
      <div class="fl-list" ref="list">
       <button v-for="(c,i) in cycles" type="button" :key="c.order" :data-cycle="i+1" :aria-current="index===i?'step':undefined" @click="choose(i)">
        <b :class="{loaded:i<placed,risk:c.hit}">{{c.hit?'!':String(c.order).padStart(2,'0')}}</b>
        <strong>{{placementRef(c.index)}}</strong><span>{{c.unit.name||t.load}}</span>
       </button>
      </div>
      <div class="fl-specs">
        <div>{{t.doorSize}} <b>{{fmt(plan.doorWidthCm)}} × {{fmt(plan.doorHeightCm)}} cm</b></div>
        <div>{{t.truck}} <b>{{settings.truckWidthCm}} / {{settings.truckHeightCm}} cm</b></div>
        <div>{{t.arm}} <b>{{settings.forkLengthCm}} cm</b></div>
      </div>
    </aside>
   </main>
   <div class="fl-deck">
    <div class="fl-scrub">
     <strong :class="{red:contact}" :data-phase="frame.phase">{{contact?t.stop:t[frame.phase]}}</strong>
     <input type="range" min="0" :max="cycle.duration" step="any" :value="clock" :aria-label="t.seek" @input="seek(Number($event.target.value))"/>
     <output>{{clock.toFixed(1)}} / {{cycle.duration.toFixed(1)}} s</output>
    </div>
    <div class="fl-actions">
     <button class="fl-play" type="button" :disabled="!ready||failed" @click="play">
      <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path :d="running?'M3 2h4v12H3zM10 2h4v12h-4z':'M3 1l11 7-11 7z'"/></svg>
      {{running?t.pause:atEnd?t.replay:t.run}}</button>
     <button type="button" :aria-label="t.prev" :disabled="index===0" class="fl-prev" @click="choose(index-1)">‹</button>
     <strong>{{index+1}} / {{cycles.length}}</strong>
     <button type="button" :aria-label="t.next" :disabled="index+1===cycles.length" class="fl-next" @click="choose(index+1)">›</button>
     <button type="button" class="fl-repeat" :aria-label="t.repeat" :title="t.repeat" @click="seek(0)">↺</button>
     <select :aria-label="t.speed" v-model.number="speed"><option v-for="s in [.5,1,1.5,2,3,4]" :key="s" :value="s">{{s}}×</option></select>
     <label class="fl-auto"><input type="checkbox" v-model="continuous"/>{{t.continuous}}</label>
    </div>
    <div class="fl-phases">
     <button v-for="(p,i) in phases" :key="i" type="button" :data-segment="p.key" :class="{past:clock>=p.end,current:clock>=p.start&&clock<p.end}" @click="seek(p.start)">{{t[p.key]}}</button>
    </div>
   </div>
   <footer>{{hit?t.preview:''}} {{model.estimated?t.pending:''}} {{t.scope}}</footer>
  </template>
 </section>
 </dialog>
</Teleport>
</template>
<style scoped src="./forkliftPlayer.css"></style>
