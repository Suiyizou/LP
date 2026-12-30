<script setup>
import { ref,onMounted,onBeforeUnmount,onDeactivated } from "vue";
import { currentLocale } from "../../i18n";
import { twinText } from "../../i18n/twin.js";
import { identityView } from "../../services/identityCenter.js";
const props=defineProps({kind:String});
const emit=defineEmits(["close"]);
const panel=ref(null);
const owner=()=>{const v=identityView();return v&&JSON.stringify([v.subject,v.version,v.role,v.permissions]);};
const initial=owner();
let timer;
const close=()=>emit("close");
onMounted(()=>{
 if(!initial)return close();
 panel.value.showModal();
 timer=setInterval(()=>{if(owner()!==initial)close()},1000);
});
onBeforeUnmount(()=>{clearInterval(timer);panel.value?.close()});
onDeactivated(close);
</script>
<template>
 <Teleport to="body">
 <dialog ref="panel" data-i18n-ignore class="lp-twin" :aria-label="twinText(currentLocale,kind)" @cancel.prevent="close">
   <header class="tw-head"><strong><i>LP</i> LogisticsPlus <span>· {{ twinText(currentLocale,kind) }}</span></strong>
     <div class="tw-controls"><slot name="actions"/><button class="tw-close" @click="close">×　{{twinText(currentLocale,'close')}}</button></div>
   </header>
   <slot/>
   <footer class="tw-foot"><slot name="foot"/></footer>
 </dialog>
 </Teleport>
</template>
<style src="./twin.css"></style>
