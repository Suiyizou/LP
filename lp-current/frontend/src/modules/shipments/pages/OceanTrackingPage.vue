<script setup lang="ts">
import { computed, ref, onBeforeUnmount, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { Search, Refresh } from "@element-plus/icons-vue";
import { oceanMessages } from "../../../i18n/oceanMessages.js";
import { currentLocale } from "../../../i18n";
import { fetchAvailableBusinessShipments, fetchBusinessShipmentSnapshot } from "../../../services/businessCustomerApi.js";
import { requestBusinessTracking } from "../../../services/businessTrackingTransport.js";
import { TRACKING_CARRIERS, supportsShipmentReference } from "../../../services/trackingCarriers.js";
import { normalizeBusinessShipment } from "../../../features/shipments/shipmentModel.js";
import { allowedWorkspaceTarget } from "../../../components/workspace/trackingBridge.js";
import WorkspaceIcon from "../../../components/workspace/WorkspaceIcon.vue";
import OceanDetail from "../../../features/shipments/ocean/OceanDetail.vue";
import OceanSummary from "../../../features/shipments/ocean/OceanSummary.vue";
import { shipmentMilestones } from "../../../features/shipments/ocean/shipment-milestones.mjs";
import { portSearchTerms } from "../../../features/shipments/ocean/ocean-route.mjs";
import { progressLabels } from "../../../features/shipments/ocean/shipment-progress.mjs";
import { oceanQueryFields } from "../../../features/shipments/ocean/ocean-query.js";

interface OceanShipment {
  shipmentId: string;
  carrier?: string;
  referenceNo?: string;
  bookingNumber?: string;
  forwarderJobNumber?: string;
  simulated?: boolean;
  snapshot?: {containers?: {number?:string}[]} | null;
}
const props = defineProps<{ currentUser?: {id?:string|number; role?:string} }>();
const route = useRoute(), router = useRouter();
const zh = computed(() => currentLocale.value !== "en-US");
const lang = computed(() => zh.value ? "zh" : "en");
const copy = computed(() => oceanMessages[lang.value]);
const labels = computed<Record<string,string>>(() => progressLabels(lang.value));
const isQuery = computed(() => route.meta.trackingView === "query");
const canQuery = computed(() => ["ADMIN","BUSINESS"].includes(props.currentUser?.role || ""));
const rows = ref<OceanShipment[]>([]), selected = ref<OceanShipment|null>(null), total = ref(0), loading = ref(false), failure = ref("");
const search = ref(""), filter = ref("all"), carrier = ref("COSCO"), type = ref("BOOKING"), number = ref("");
const page = computed(() => Math.max(1, parseInt(String(route.query.page), 10) || 1));
const id = computed(() => typeof route.query.shipmentId === "string" ? route.query.shipmentId : "");
const showList = computed(() => !isQuery.value && !id.value);
const types = computed(() => [
  ["BOOKING", copy.value.booking],["BILLOFLADING",copy.value.bill],["CONTAINER",copy.value.container]
].filter(([code]) => supportsShipmentReference(carrier.value,code)));
watch(types, options => {
  if (!options.some(([key]) => key === type.value)) type.value = options[0]?.[0] || "";
});
const results = computed(() => {
  const term = search.value.trim().toLowerCase();
  return rows.value.map(row => ({row, progress: shipmentMilestones(row.snapshot)})).filter(({row,progress:p}) => {
    const boxes = Array.isArray(row.snapshot?.containers) ? row.snapshot.containers : [];
    const route = Array.isArray(p.routeNodes) ? p.routeNodes : [];
    return !term || [row.referenceNo,row.bookingNumber,row.forwarderJobNumber,row.carrier,p.vessel,p.voyage,
      p.origin,p.destination,p.seaDestination,p.finalDestination,
      ...portSearchTerms(p.origin),...portSearchTerms(p.destination),
      ...route.flatMap(node => [node.name,...portSearchTerms(node.name)]),
      ...boxes.map(box => box?.number)].join(" ").toLowerCase().includes(term);
  });
});
const counts = computed(() => {
  const groups:Record<string,number> = { all:results.value.length };
  for (const {progress:p} of results.value) groups[p.stage] = (groups[p.stage] || 0) + 1;
  return groups;
});
const cargoMetrics = computed(() => {
  const all = results.value.length;
  const stages = [
    { key:"all", icon:"shipments", label:copy.value.overviewScope },
    { key:"sailing", icon:"booking", label:copy.value.activeVoyages },
    { key:"returned", icon:"box", label:copy.value.closedVoyages }
  ];
  return stages.map(item => {
    const value = counts.value[item.key] || 0;
    const subset = results.value.filter(({progress}) => item.key === "all" || progress.stage === item.key);
    const containers = subset.reduce((sum, {progress}) => sum + (Number(progress.total) || 0), 0);
    return { ...item, value, containers, percent: all ? Math.round(value * 100 / all) : 0 };
  });
});
const displayed = computed(() => results.value.filter(({progress:p}) => filter.value === "all" || p.stage === filter.value));
watch(counts, value => { if (!value[filter.value]) filter.value = "all"; });

let serial = 0, pending:AbortController|undefined;
let queryResult: {shipmentId:string; snapshot:unknown} | undefined;
function cancel() { serial++; pending?.abort(); pending = undefined; }
onBeforeUnmount(cancel);
function back() {
  const target = allowedWorkspaceTarget(route.query.returnTo);
  if (target && target !== route.fullPath) return router.push(target);
  router.push({name:"tracking-overview",query:page.value > 1 ? {page:page.value} : {}});
}
function open(row:OceanShipment) {
  const destination = canQuery.value ? "tracking-query" : "tracking-overview";
  router.push({ name:destination, query:{shipmentId:row.shipmentId, returnTo:route.fullPath} });
}
function goPage(value:number) {
  search.value = ""; filter.value = "all";
  router.push({name:"tracking-overview",query:{page:value}});
}
function fillForm(row:unknown) {
  const fields = oceanQueryFields(row);
  carrier.value = fields.carrier;
  type.value = fields.type;
  number.value = fields.number;
}
function setShipment(payload:unknown) {
  const row = normalizeBusinessShipment(payload);
  if (!row?.dataAvailable || !row.snapshot || row.snapshot.noBusinessData || row.snapshot.sourceDetails?.noBusinessData) {
    failure.value = copy.value.noData;
    return;
  }
  selected.value = row;
  fillForm(row);
}
async function load() {
  cancel();
  const version = serial;
  loading.value = true;
  failure.value = "";
  selected.value = null;
  fillForm(null);
  try {
    if (showList.value) {
      const response = await fetchAvailableBusinessShipments({page:page.value,pageSize:20});
      if (version !== serial) return;
      rows.value = (response?.items || []).map(normalizeBusinessShipment).filter(Boolean)
        .map((row:OceanShipment & {dataAvailable?:boolean}) => row.dataAvailable ? row : {...row,snapshot:null});
      total.value = Number(response?.total) || 0;
    } else if (id.value) {
      const record = queryResult?.shipmentId === id.value ? queryResult : await fetchBusinessShipmentSnapshot(id.value);
      queryResult = undefined;
      if (version === serial) setShipment(record);
    } else {
      fillForm({
        carrier: typeof route.query.carrier === "string" ? route.query.carrier : "COSCO",
        referenceType: typeof route.query.type === "string" ? route.query.type : "BOOKING",
        referenceNo: typeof route.query.carrier === "string" && typeof route.query.number === "string" ? route.query.number : ""
      });
    }
  } catch {
    if (version === serial) {
      rows.value = []; total.value = 0;
      failure.value = copy.value.noAccess;
    }
  } finally { if (version === serial) loading.value = false; }
}
watch(() => [props.currentUser?.id, props.currentUser?.role], () => {
  queryResult = undefined;
  rows.value = []; total.value = 0; search.value = ""; filter.value = "all";
  load();
});
watch(() => route.fullPath, load, {immediate:true});
async function query() {
  if (loading.value || !number.value.trim() || !canQuery.value || !supportsShipmentReference(carrier.value,type.value)) return;
  cancel();
  const version = serial;
  pending = new AbortController();
  loading.value = true; failure.value = ""; selected.value = null;
  try {
    const {response,data} = await requestBusinessTracking({
      carrier:carrier.value, channel:"AUTO", type:type.value, number:number.value.trim()
    },pending.signal);
    if (version !== serial) return;
    if (!response.ok) failure.value = data.message || copy.value.badQuery;
    else if (data.shipmentId && data.shipmentId !== id.value) {
      queryResult = data.snapshot ? data : undefined;
      await router.replace({name:"tracking-query",query:{shipmentId:data.shipmentId,returnTo:route.query.returnTo}});
    } else setShipment(data);
  } catch {
    if (version === serial) failure.value = copy.value.unavailable;
  } finally { if (version === serial) loading.value = false; }
}
</script>

<template>
  <main class="ocean-workspace" v-loading="loading">
    <template v-if="showList">
      <div class="ocean-heading">
        <div class="ocean-title"><h1>{{ copy.title }}</h1><p>{{ copy.overviewHint }}</p></div>
        <el-input v-model="search" clearable :prefix-icon="Search" :placeholder="copy.search" />
        <el-button :icon="Refresh" :aria-label="copy.refresh" @click="load" />
        <el-button v-if="canQuery" type="primary" @click="router.push({name:'tracking-query'})">{{ copy.newQuery }}</el-button>
      </div>
      <div class="ocean-metrics" :aria-label="copy.routeSummary" role="group" v-if="!failure">
        <button v-for="metric in cargoMetrics" :key="metric.key" type="button"
          :class="['ocean-metric', 'ocean-metric--' + metric.key]"
          :aria-pressed="filter === metric.key" :disabled="!metric.value && metric.key !== 'all'"
          @click="filter = filter === metric.key ? 'all' : metric.key">
          <span class="ocean-metric-title"><WorkspaceIcon :name="metric.icon"/>{{ metric.label }}</span>
          <strong>{{ metric.value }}</strong>
          <span class="ocean-sub">{{ metric.containers ? metric.containers + ' ' + (metric.containers === 1 ? copy.singleContainer : copy.containerUnit) : '—' }}</span>
          <span v-if="metric.key !== 'all' && counts.all" class="ocean-share"
            :title="copy.stageShare">{{ metric.percent }}%</span>
          <svg class="ocean-share-dots" viewBox="0 0 119 35" aria-hidden="true">
            <circle v-for="dot in 75" :key="dot" :cx="4 + Math.floor((dot - 1) / 5) * 8"
              :cy="31 - ((dot - 1) % 5) * 7" r="1.85"
              :class="{ filled: dot <= Math.round(75 * metric.percent / 100) }" />
          </svg>
        </button>
      </div>
      <div class="ocean-rows">
        <div class="vp-filters">
          <span class="vp-scope">{{ copy.progressList }}</span>
          <button v-for="(n,stage) in counts" :key="stage" class="vp-filter" type="button"
            :aria-pressed="stage === filter" @click="filter = stage">{{ labels[stage] }} <span>{{ n }}</span></button>
        </div>
        <OceanSummary v-for="{row,progress} in displayed" :key="row.shipmentId" :row="row"
          :progress="progress" :language="lang" @open="open(row)" />
        <el-empty v-if="!loading && !displayed.length && !failure" :description="copy.noResults" />
      </div>
      <footer v-if="total" class="ocean-footer">
        <span>{{ copy.total.replace("{n}", String(total)) }}</span>
        <el-pagination background layout="prev, pager, next" :page-size="20" :current-page="page" :total="total" @current-change="goPage"/>
      </footer>
    </template>
    <template v-else>
      <el-alert v-if="selected?.simulated" :title="copy.preview" type="info" :closable="false" />
      <el-form v-else-if="canQuery" class="ocean-query" :disabled="loading" @submit.prevent="query">
        <el-select v-model="carrier" filterable :placeholder="copy.carrier" :aria-label="copy.carrier" @change="number = ''">
          <el-option v-for="option in TRACKING_CARRIERS" :key="option.code" :value="option.code" :label="option.name"/>
        </el-select>
        <el-select v-model="type" :placeholder="copy.refType" :disabled="!carrier" :aria-label="copy.refType" @change="number = ''">
          <el-option v-for="option in types" :key="option[0]" :value="option[0]" :label="option[1]"/>
        </el-select>
        <el-input v-model.trim="number" clearable :maxlength="80" :placeholder="copy.enterRef" />
        <el-button type="primary" native-type="submit" :icon="Search" :disabled="!number.trim() || !supportsShipmentReference(carrier,type)">{{ copy.query }}</el-button>
      </el-form>
      <OceanDetail v-if="selected" :shipment="selected" :back="back" />
      <template v-else-if="!loading">
        <el-button text @click="back">{{ copy.back }}</el-button>
        <el-empty v-if="!failure" :description="copy.chooseCarrier" />
      </template>
    </template>
    <el-alert v-if="failure" type="warning" show-icon :closable="false" :title="failure" />
  </main>
</template>

<style scoped>
.ocean-workspace {
  --vp-ink:var(--color-foreground); --vp-blue:var(--color-accent); --vp-muted:var(--color-muted);
  --vp-line:var(--color-border); --vp-soft:var(--color-accent-soft);
  padding:16px 20px; display:flex; flex-direction:column; gap:14px; min-height:100%; min-width:0;
  background:var(--color-background); color:var(--color-foreground); font:400 13px/1.5 var(--font-ui);
}
.ocean-heading,.ocean-footer { display:flex; align-items:center; gap:8px; flex-wrap:wrap }
.ocean-heading h1 { margin:0 auto 0 0; font-size:20px; font-weight:600; color:var(--color-primary) }
.ocean-heading .el-input { width:min(330px,100%) }
.ocean-heading .el-button { margin:0 }
.ocean-workspace .el-button.el-button--primary:not(.is-disabled) { color:white; background:var(--color-primary) }
.ocean-workspace .el-button.el-button--primary:not(.is-disabled):hover { color:white; background:var(--color-primary-hover) }
.ocean-rows { display:grid; gap:10px; container:voyages / inline-size; grid-template-columns:minmax(0,1fr) }
.vp-filters { border:1px solid var(--color-border); border-radius:var(--radius-card) }
.ocean-workspace .vp-filters button.vp-filter { border:0; padding:0 9px; height:40px; background:none; font-size:13px; color:var(--color-muted) }
.ocean-workspace .vp-filters button.vp-filter[aria-pressed=true] { box-shadow:inset 0 -3px var(--color-accent); color:var(--color-accent); font-weight:600 }
.ocean-workspace :deep(.ocean-summary button.vp-activity) { background:var(--color-sheet); border:0; border-top:1px solid var(--color-border); border-radius:0; color:var(--color-muted) }
.ocean-workspace :deep(.ocean-summary button.vp-open) { color:var(--color-accent); border-color:var(--color-border-strong) }
.ocean-workspace :deep(.ocean-summary button.vp-open:hover) { color:white; background:var(--color-accent) }
.ocean-query { display:grid; grid-template-columns:minmax(150px,1.1fr) minmax(130px,.7fr) minmax(180px,2fr) auto;
  gap:10px; padding:12px 16px; border:1px solid var(--color-border); background:white; border-radius:var(--radius-card) }
.ocean-footer { justify-content:space-between }
@media(max-width:1020px) {
  .ocean-workspace { padding:12px }
  .ocean-query { grid-template-columns:minmax(0,1fr) minmax(0,1fr); padding:10px }
}
@media(max-width:600px) {
  .ocean-heading h1 { width:100% }
  .ocean-heading .el-input { flex:1; min-width:120px }
}
</style>
