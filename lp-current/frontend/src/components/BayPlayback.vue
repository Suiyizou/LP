<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { replaySteps } from '../visualization/loadingMotion';
import { bayCopy } from '../i18n/bayCopy';
const props = defineProps({ plan:Object, active:Number, locale:String, seek:Number });
const emit = defineEmits(['advance','fallback']);
const t=computed(()=>bayCopy(props.locale));
const canvas=ref(null),playing=ref(false),speed=ref(1),side=ref(false),ready=ref(false);
const progress=ref(0),index=ref(props.active);
const steps=computed(()=>replaySteps(props.plan));
const current=computed(()=>steps.value[index.value]);
const final=computed(()=>index.value===steps.value.length-1 && progress.value===1);
const settled=computed(()=>index.value+Number(progress.value===1));
let scene,observer,sizeObserver,frame,previous,visible=false,retired=false,version=0;
const draw=()=>scene?.draw(index.value,progress.value);
function resize() {scene?.resize(side.value); draw();}
function pause() { playing.value=false; cancelAnimationFrame(frame); previous=0; }
function go(i) {
  index.value=i;
  progress.value=0;
  emit('advance',i+1);
  draw();
}
function tick(now) {
  if(!playing.value)return;
  const elapsed=previous ? Math.min(80,now-previous) : 0;
  previous=now;
  if(progress.value===1){
    if(final.value) {pause();return;}
    go(index.value+1);
  }
  progress.value=Math.min(1,progress.value+elapsed*speed.value/1550);
  draw();
  frame=requestAnimationFrame(tick);
}
function toggle(){
  if(playing.value){pause();return;}
  if(!visible || !ready.value)return;
  if(final.value)go(0);
  playing.value=true;frame=requestAnimationFrame(tick);
}
function restart(){ pause();go(0); }
function hide(){ if(document.hidden)pause(); }
async function load(){
  if(!visible||scene||retired)return;
  if(!steps.value.length){emit('fallback');return;}
  const token=++version;
  try {
    const {createLoadingBay}=await import('../visualization/loadingBay');
    if(retired||token!==version)return;
    scene=createLoadingBay(canvas.value,props.plan,steps.value);
    resize();ready.value=true;
  } catch (e) {
    console.warn("Loading preview unavailable",e);
    emit('fallback');
  }
}
watch(()=>props.seek,()=>{pause();index.value=props.active;progress.value=0;draw();});
watch(()=>props.plan,()=>{
  version++;pause();scene?.dispose();scene=null;ready.value=false;
  index.value=0;progress.value=0;load();
});
onMounted(()=>{
  observer=new IntersectionObserver(entries=>{
    visible=entries[0].isIntersecting;
    if(visible)load();else pause();
  });
  observer.observe(canvas.value);
  sizeObserver=new ResizeObserver(resize);sizeObserver.observe(canvas.value);
  document.addEventListener('visibilitychange',hide);
});
onBeforeUnmount(()=>{
  retired=true;pause();observer?.disconnect();sizeObserver?.disconnect();scene?.dispose();
  document.removeEventListener('visibilitychange',hide);
});
</script>

<template>
  <div class="bay" data-i18n-ignore>
    <div class="bay-top">
      <b>{{ plan.doorEnd==='min'?t.fromLeft:t.fromRight }}</b>
      <span>{{ current?.locateOnly?t.locate:t.preview }}</span>
      <button type="button" @click="side=!side;resize()">{{ side?t.iso:t.side }}</button>
    </div>
    <canvas ref="canvas" data-bay-scene :aria-label="t.preview" @webglcontextlost.prevent="emit('fallback')"></canvas>
    <div class="bay-footer">
      <button class="play" type="button" data-bay-play :disabled="!ready" @click="toggle">
        {{ playing?t.pause:final?t.replay:t.play }}
      </button>
      <button type="button" @click="restart">{{ t.start }}</button>
      <select v-model.number="speed" :aria-label="t.speed">
        <option v-for="rate in [0.5,1,2,4]" :key="rate" :value="rate">{{rate}}×</option>
      </select>
      <span class="meter"><i :style="{width:(100*settled/steps.length)+'%'}"></i></span>
      <strong data-bay-count>{{ t.settled }} {{ settled }} / {{ steps.length }}</strong>
    </div>
  </div>
</template>
<style scoped>
.bay{background:linear-gradient(172deg,#fff,#ecf3f9);border:1px solid #d4e0eb;display:flex;flex-direction:column;flex:1;min-width:0;color:#113b5d}
.bay-top,.bay-footer{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:9px 12px;font-size:13px}
.bay-top span{font-size:12px;color:#566d85}
.bay-top button{margin-inline-start:auto}
.bay canvas{display:block;width:100%;height:clamp(245px,33cqw,450px);margin:auto}
.bay button,.bay select{border:1px solid #c5d5e3;background:white;padding:5px 11px;min-height:30px;color:#143857;font:inherit;cursor:pointer}
.bay .play{background:#104c80;border-color:#104c80;color:#fff;min-width:78px}
.bay .play:disabled{opacity:.5}
.bay-footer{background:#f8fbfe;border-top:1px solid #dae6ee}
.meter{flex:1;height:4px;background:#dee9f2;min-width:15px}
.meter i{display:block;background:#028581;height:100%}
</style>
