<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from "vue";
import { useI18n } from "vue-i18n";
import { customerTracking } from "./customerTracking.js";

const props = defineProps<{ rows: { shipmentId: string }[] }>();
const { t } = useI18n();
const journeys = computed(() => props.rows.map(customerTracking));
const OceanDetail = defineAsyncComponent(() => import("../../features/shipments/ocean/OceanDetail.vue"));
const opened = ref(new Set<string>());
const modes = new Set(["sea", "rail", "truck", "inland", "barge", "intermodal"]);
function viaText(mode?: string) {
  return mode && modes.has(mode) ? t("customerSurface." + mode) : "";
}
function toggleJourney(event: Event, id: string) {
  const element = event.currentTarget as HTMLDetailsElement;
  if (element.open) {
    opened.value.add(id);
    if (element.getBoundingClientRect().top > window.innerHeight / 3)
      element.scrollIntoView({ block: "start" });
  } else opened.value.delete(id);
}
</script>

<template>
  <div class="customer-tracking-list">
    <details v-for="item in journeys" :key="item.id" class="journey" @toggle="toggleJourney($event, item.id)">
      <summary>
        <span class="reference">
          <small>{{ item.carrier || t("customerSurface.reference") }}</small>
          <strong>{{ item.reference }}</strong>
        </span>
        <span>
          <small>{{ t("customerSurface.route") }}</small>
          <span v-if="item.route?.length" class="route-chain">
            <template v-for="(node, index) in item.route" :key="index">
              <template v-if="index">
                <small v-if="viaText(node.viaMode)" class="via-mode">{{ viaText(node.viaMode) }}</small>
                <b aria-hidden="true">→</b>
              </template>
              <span>{{ node.name }}</span>
              <small v-if="node.role === 'transit'" class="transit">({{ t("customerSurface.transit") }})</small>
            </template>
          </span>
          <template v-else>{{ item.origin || "—" }} <b aria-hidden="true">→</b> {{ item.destination || "—" }}</template>
        </span>
        <span>
          <small>{{ t("customerSurface.latest") }}</small>
          {{ item.latest || item.status || t("customerSurface.noTracking") }}
          <template v-if="item.place"> · {{ item.place }}</template>
        </span>
        <span>
          <small>{{ t(item.arrival ? "customerSurface.arrival" : "customerSurface.eta") }}</small>
          <strong>{{ (item.arrival || item.eta || "—").replace("T", " ") }}</strong>
        </span>
      </summary>
      <div v-if="item.ocean" class="journey-ocean">
        <OceanDetail v-if="opened.has(item.id)" :shipment="item.ocean" />
      </div>
      <div v-else class="journey-body">
        <dl>
          <div v-if="item.vessel">
            <dt>{{ t("customerSurface.vessel") }}</dt><dd>{{ item.vessel }}</dd>
          </div>
          <div v-if="item.containers">
            <dt>{{ t("customerSurface.containers") }}</dt><dd>{{ item.containers }}</dd>
          </div>
          <div v-if="item.lastTracked">
            <dt>{{ t("customerSurface.lastTracked") }}</dt><dd>{{ item.lastTracked }}</dd>
          </div>
        </dl>
        <ol v-if="item.events?.length" :aria-label="t('customerSurface.events')">
          <li v-for="(event, index) in item.events" :key="index">
            <span>{{ event.time }}</span>
            <strong>{{ event.name }}</strong>
            <span>{{ event.place }}</span>
          </li>
        </ol>
        <p v-else>{{ t(item.available ? "customerSurface.noEvents" : "customerSurface.noTracking") }}</p>
      </div>
    </details>
  </div>
</template>

<style scoped>
.customer-tracking-list {
  background: var(--color-surface);
  border-radius: var(--radius-card);
  overflow-wrap: anywhere;
  font-size: 14px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}
.journey + .journey { border-top: 1px solid var(--color-border); }
.journey-ocean { padding: 10px 16px 1px; }
.journey-ocean :deep(.oc-title .oc-carrier),
.journey-ocean :deep(.oc-title .oc-reference) { display: none; }
summary {
  display: grid;
  position: relative;
  grid-template-columns: 1.05fr 1.4fr 1.2fr 1fr;
  gap: 18px;
  cursor: pointer;
  padding: 16px 48px 16px 18px;
  color: var(--color-foreground);
  align-items: start;
  list-style: none;
}
summary::-webkit-details-marker { display: none; }
summary:hover, .journey[open] summary { background: var(--color-surface-subtle); }
summary::after {
  content: "";
  position: absolute;
  right: 20px;
  top: calc(50% - 6px);
  height: 7px;
  width: 7px;
  border-bottom: 2px solid var(--color-primary);
  border-right: 2px solid var(--color-primary);
  transform: rotate(45deg);
}
.journey[open] summary::after { transform: rotate(225deg); }
small,dt {
  display: block;
  color: var(--color-muted);
  font-size: 12px;
  margin-bottom: 4px;
}
.reference strong,b { color: var(--color-primary); }
.route-chain { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 2px 5px; }
.route-chain small { display: inline; margin: 0; }
.route-chain .via-mode { padding: 0 4px; border-radius: 3px; background: var(--color-accent-soft, #edf2f7); color: var(--color-accent); font-size: 11px; }
.journey-body { padding: 0 18px 16px; color: var(--color-foreground); }
dl { display: flex; flex-wrap: wrap; gap: 12px 32px; margin: 0; }
dl div { margin-top: 14px; }
dd { margin: 0; }
ol {
  list-style: none;
  border-left: 1px solid var(--color-border);
  margin: 18px 0 0 6px;
  padding-left: 15px;
}
li { position: relative; display: flex; flex-wrap: wrap; gap: 4px 20px; padding-block: 5px; }
li::before {
  content: "";
  position: absolute;
  width: 8px; height: 8px; left: -20px; top: 12px;
  border-radius: 50%;
  background: var(--color-muted);
}
li:first-child::before { background: var(--color-primary); }
li span,p { color: var(--color-muted); }
p { margin: 14px 0 0; }
@media (max-width: 1080px) {
  summary { grid-template-columns: 1fr 1fr; gap: 14px; padding: 14px 36px 14px 14px; }
  summary::after { right: 14px; top: 19px; }
}
</style>
