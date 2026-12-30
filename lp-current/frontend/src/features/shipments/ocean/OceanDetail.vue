<script setup>
import { ref, watchEffect, onBeforeUnmount } from "vue";
import { currentLocale } from "../../../i18n";
import { mountOceanDetail, clearOceanDetail } from "./ocean-detail.mjs";
import "./ocean-detail.css";

const props = defineProps({ shipment: { type: Object, required: true }, back: Function });
const root = ref(null);
watchEffect(() => {
  if (!root.value) return;
  const row = props.shipment;
  const snapshot = row.snapshot || {};
  mountOceanDetail(root.value, {
    ...snapshot,
    provider: { code: row.carrier, ...snapshot.provider },
    tracking: { number: row.referenceNo, ...snapshot.tracking },
    fetchedAt: snapshot.fetchedAt || row.lastTrackedAt
  }, { language: currentLocale.value === "en-US" ? "en" : "zh", back: props.back });
}, { flush: "post" });
onBeforeUnmount(() => { if (root.value) clearOceanDetail(root.value); });
</script>
<template>
  <section ref="root" class="oc-view" />
</template>
