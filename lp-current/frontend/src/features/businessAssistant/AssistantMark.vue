<template>
  <svg v-if="!large" class="lp-mark" aria-hidden="true" viewBox="0 0 36 36" fill="none">
    <path d="M16 2C18.6 13 21.4 15.2 32 18C21 20.3 18.6 23 16 34C13.5 23 11 20.4 1 18C11.3 15.7 13.6 13 16 2Z" fill="currentColor"/>
    <path d="M29 0Q30 5 35 6Q30 7 29 12Q28 7 23 6Q28 5 29 0Z" fill="#78caff"/>
  </svg>
  <svg v-else class="lp-prism" viewBox="0 0 220 186" aria-hidden="true" fill="none">
    <defs>
      <linearGradient id="lp-edge" x1="14%" y1="18%" x2="92%" y2="85%">
       <stop stop-color="#53dcff"/><stop offset=".3" stop-color="#1279ff"/><stop offset=".58" stop-color="#473de9"/><stop offset=".85" stop-color="#9167ff"/><stop offset="1" stop-color="#90d7ff"/>
      </linearGradient>
      <linearGradient id="lp-silk" x1=".25" y1=".1" x2=".69" y2=".91">
       <stop stop-color="#318aff"/><stop offset=".3" stop-color="#e0fdff"/><stop offset=".45" stop-color="#76d8ff"/><stop offset=".65" stop-color="#205aff"/><stop offset="1" stop-color="#7742fd"/>
      </linearGradient>
      <radialGradient id="lp-pearl" cx="35%" cy="25%" r="77%">
       <stop stop-color="#fff"/><stop offset=".37" stop-color="#d7faff"/><stop offset=".82" stop-color="#6a8af9"/><stop offset="1" stop-color="#3143e7"/>
      </radialGradient>
      <radialGradient id="lp-glow"><stop stop-color="#339bff" stop-opacity=".38"/><stop offset="1" stop-color="#6fabff" stop-opacity="0"/></radialGradient>
    </defs>
    <ellipse cx="110" cy="171" rx="69" ry="9" fill="url(#lp-glow)"/>
    <g class="lp-loop">
      <path v-for="(d,i) in ribbons" :key="i" :d="d" :stroke="i<57?'url(#lp-edge)':'url(#lp-silk)'" :stroke-width="i%9===0?1.4:.94" :opacity="i%7===0?.85:.46"/>
      <path d="M106 55C111 78 118 85 138 90C117 95 111 102 106 124C101 102 95 95 74 90C95 85 101 78 106 55Z" fill="url(#lp-edge)"/>
      <path d="M130 52Q132 64 142 65Q132 67 130 78Q128 67 118 65Q128 63 130 52Z" fill="url(#lp-silk)"/>
      <circle cx="180" cy="42" r="6" fill="url(#lp-pearl)"/><circle cx="33" cy="122" r="4.5" fill="url(#lp-pearl)"/>
    </g>
  </svg>
</template>
<script setup>
const props = defineProps({large:Boolean});
const ribbons=Array.from({length:props.large?92:0},(_,i)=>{
  const a=i*Math.PI*2/92;
  const coords=[];
  for(let q=0;q<=132;q++){
    const t=q*Math.PI/66;
    const r=58+9*Math.sin(3*t+a)+5*Math.cos(2*t-a)+3*Math.sin(5*t+2*a);
    const z=12*Math.sin(a-2*t);
    coords.push((q?'L':'M')+(110+1.05*r*Math.cos(t)+.44*z).toFixed(1)+','+(89+r*Math.sin(t)+.32*z).toFixed(1));
  }
  return coords.join('')+'Z';
});
</script>
<style scoped>
.lp-mark{display:block;width:1.25em;height:1.25em}
.lp-prism{display:block;width:clamp(154px,20vh,202px);margin:0 auto;filter:drop-shadow(0 9px 15px #3a65ff24)}
.lp-loop{animation:drift 6s ease-in-out infinite}
@keyframes drift{0%,100%{transform:translateY(1px)}50%{transform:translateY(-5px)}}
@media(prefers-reduced-motion:reduce){.lp-loop{animation:none}}
</style>
