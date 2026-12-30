<script setup>
import { computed, ref, watchEffect } from "vue";
import { oceanMessages } from "../../../i18n/oceanMessages.js";
import { createProgressSummary } from "./shipment-progress.mjs";
import { recentMovements } from "./shipment-milestones.mjs";
import { localTime } from "./ocean-map.mjs";
import "./shipment-progress.css";

const props = defineProps({ row: Object, progress: Object, language: String });
const emit = defineEmits(["open"]);
const host = ref(null);
const expanded = ref(false);
const toggleButton = ref(null);
const copy = computed(() => oceanMessages[props.language]);
const events = computed(() => recentMovements(props.row.snapshot || {}, {
  actualDeparture: copy.value.departed, actualArrival: copy.value.arrived
}));
watchEffect(() => {
  if (!host.value) return;
  const row = props.row;
  const types = {BOOKING:copy.value.booking, BILLOFLADING:copy.value.bill, CONTAINER:copy.value.container};
  const { head, toggle } = createProgressSummary({
    entry: { query: row, snapshot: row.snapshot || {} },
    progress: props.progress, language: props.language,
    reference: row.referenceNo || row.shipmentId, type: types[row.referenceType] || "",
    business: row.forwarderJobNumber, onOpen: () => emit("open")
  });
  toggleButton.value = toggle;
  toggle.onclick = () => {
    expanded.value = !expanded.value;
    toggle.setAttribute("aria-expanded", String(expanded.value));
  };
  host.value.replaceChildren(head,toggle);
}, { flush: "post" });
watchEffect(() => toggleButton.value?.setAttribute("aria-expanded",String(expanded.value)));
</script>
<template>
  <article class="ocean-summary">
    <div ref="host" />
    <div v-if="expanded" class="ocean-events">
      <div v-for="(event,i) in events" :key="i">
        <time>{{ localTime(event.time) }}</time> · {{ event.name }} · {{ event.location || "—" }}
      </div>
      <span v-if="!events.length">{{ copy.noTime }}</span>
    </div>
  </article>
</template>
<style scoped>
.ocean-summary { background:white; border:1px solid var(--color-border); border-radius:var(--radius-card); overflow:hidden }
.ocean-summary:hover { border-color:var(--color-border-hover) }
.ocean-events { border-top:1px solid var(--color-border); padding:10px 20px; color:var(--color-secondary); font-size:13px; line-height:1.9 }
</style>
