<script setup>
import { computed, nextTick, onScopeDispose, ref, shallowRef, useId, watch } from "vue";
import { Calendar, Search } from "@element-plus/icons-vue";
import { currentLocale } from "../../i18n";
import { sailingCopy, sailingDirectOnly, sailingRouteFrom } from "../../i18n/copilotSailings.js";
import { canUse, identityView } from "../../services/identityCenter.js";
import { findSailings, portIdentity } from "../../services/sailingScheduleApi.js";
import { formatCarrier, formatVoyage, scheduleTime } from "../../utils/sailingScheduleResults.js";
import SailingPortField from "../../components/SailingPortField.vue";

const props = defineProps({ job: { type: Object, required: true }, disabled: Boolean });
const emit = defineEmits(["align"]);
const t = computed(() => sailingCopy(currentLocale.value));
const uid = useId();
const owner = identityView();
let disposed = false;
let request;

function allowed() {
  const user = identityView();
  return !disposed && !!owner && !!user && user.subject === owner.subject && owner.version === user.version
    && owner.role === user.role && canUse("business") && canUse("schedules");
}

const origin = ref(null);
const destination = ref(null);
const directOnly = ref(false);
const day = 86400000;
const dateFrom = ref("");
const dateTo = ref("");
const rows = shallowRef([]);
const shown = ref(4);
const total = ref(0);
const page = ref(0);
const partial = ref(false);
const pending = ref(false);
const loading = ref(false);
const error = ref("");

function reset() {
  request?.abort();
  rows.value = [];
  shown.value = 4;
  page.value = total.value = 0;
  loading.value = pending.value = partial.value = false;
  error.value = "";
}
watch([origin, destination, directOnly, dateFrom, dateTo], reset, { flush: "sync" });
watch(() => props.job.command, (command) => {
  reset();
  const text = String(command || "").slice(0, 1000);
  const pair = sailingRouteFrom(text);
  origin.value = pair[0] || null;
  destination.value = pair[1] || null;
  directOnly.value = sailingDirectOnly(text);
  dateFrom.value = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date());
  dateTo.value = new Date(Date.parse(dateFrom.value) + 27 * day).toISOString().slice(0, 10);
}, { immediate: true });
watch(() => props.disabled, (disabled) => {
  if (disabled) {
    request?.abort();
    loading.value = false;
  }
}, { flush: "sync" });
onScopeDispose(() => {
  disposed = true;
  request?.abort();
});

function align() {
  nextTick(() => { if (!disposed) emit("align"); });
}

// Every search, pending update and additional results page needs an explicit user action.
async function search(more = false) {
  if (props.disabled || loading.value || !allowed()) return;
  if (more && shown.value < rows.value.length) {
    shown.value += 4;
    align();
    return;
  }
  const span = (Date.parse(dateTo.value) - Date.parse(dateFrom.value)) / day + 1;
  if (!origin.value?.id || !destination.value?.id) error.value = "selectPorts";
  else if (portIdentity(origin.value) === portIdentity(destination.value)) error.value = "distinctPorts";
  else if (!Number.isInteger(span) || span < 1 || span > 70) error.value = "dateRange";
  else error.value = "";
  if (error.value) return align();

  const query = { origin: origin.value, destination: destination.value, dateFrom: dateFrom.value,
    dateTo: dateTo.value, directOnly: directOnly.value };
  const controller = new AbortController();
  request = controller;
  loading.value = true;
  try {
    const next = more ? page.value + 1 : 1;
    const result = await findSailings(query, next, controller.signal);
    if (controller.signal.aborted || props.disabled || !allowed()) return;
    const count = result.pagination?.total ?? result.data.length;
    if (more && (result.done === false || count !== total.value || !result.data.length)) {
      reset();
      error.value = "changed";
      align();
      return;
    }
    rows.value = more ? rows.value.concat(result.data) : result.data;
    page.value = next;
    total.value = count;
    shown.value = more ? shown.value + 4 : 4;
    pending.value = result.done === false;
    partial.value = result.providers?.some((p) => ["error", "unavailable"].includes(p.status)) || false;
  } catch (e) {
    if (!controller.signal.aborted && allowed()) error.value = e.status === 429 ? "rateLimited" : "searchError";
  } finally {
    if (!controller.signal.aborted) {
      loading.value = false;
      align();
    }
  }
}
</script>

<template>
  <section class="sailing-card">
    <h3><el-icon><Calendar /></el-icon>{{ t.title }}</h3>
    <p v-if="!allowed()" role="alert">{{ t.denied }}</p>
    <template v-else>
      <fieldset :disabled="disabled || loading" :inert="disabled || loading">
        <SailingPortField :id="uid + '-origin'" v-model="origin" :label="t.origin" />
        <SailingPortField :id="uid + '-destination'" v-model="destination" :label="t.destination" />
        <label>{{ t.dateFrom }}<input v-model="dateFrom" type="date" /></label>
        <label>{{ t.dateTo }}<input v-model="dateTo" type="date" :min="dateFrom" /></label>
        <div class="query">
          <label><input v-model="directOnly" type="checkbox" />{{ t.directOnly }}</label>
          <button type="button" class="primary" :disabled="disabled || loading" @click="search()">
            <el-icon><Search /></el-icon>{{ loading ? t.loading : pending ? t.update : page ? t.refresh : t.search }}
          </button>
        </div>
      </fieldset>
      <p v-if="error" role="alert" class="warning">{{ t[error] }}</p>
      <div v-if="page" class="results" aria-live="polite">
        <p v-if="pending">{{ t.pending }}</p>
        <p v-else-if="partial" class="warning">{{ rows.length ? t.partialError : t.noConfirmed }}</p>
        <p v-else-if="!rows.length">{{ t.noResults }}</p>
        <template v-if="rows.length">
          <div class="head"><strong>{{ t.resultCount(total) }}</strong><small>{{ t.localTime }}</small></div>
          <article v-for="(row, i) in rows.slice(0, shown)" :key="row.id || i">
            <div><strong>{{ formatCarrier(row) || "—" }}</strong><span>{{ formatVoyage(row) || "—" }}</span></div>
            <div><small>{{ t.departure }}</small>{{ scheduleTime(row.etd, row.etdTimeKnown !== false) || "—" }}</div>
            <div><small>{{ t.arrival }}</small>{{ scheduleTime(row.eta, row.etaTimeKnown !== false) || "—" }}</div>
            <div><strong>{{ row.direct === true ? t.direct : row.direct === false ? t.transfer : t.unknownRouting }}</strong>
              <span v-if="Number.isFinite(row.transitDays)">{{ t.days(row.transitDays) }}</span>
            </div>
          </article>
          <div v-if="shown < rows.length || (!pending && total > rows.length)" class="foot">
            <span>{{ t.shortlist(Math.min(shown, rows.length), total) }}</span>
            <button type="button" :disabled="disabled || loading" @click="search(true)">{{ t.more }}</button>
          </div>
        </template>
      </div>
    </template>
  </section>
</template>

<style scoped>
.sailing-card {
  container-type:inline-size; width:100%; max-width:820px; min-width:0; box-sizing:border-box; padding:16px;
  background:white; border:1px solid #dbe4ee; border-radius:12px; text-align:left; color:#193656;
  font-size:13px; line-height:1.5; font-variant-numeric:tabular-nums; white-space:normal;
}
h3,.query,.head,.foot {display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap}
h3 {justify-content:flex-start; margin:0 0 14px; font-size:16px}
h3 .el-icon {color:#245fc4}
fieldset {display:grid; grid-template-columns:repeat(2,minmax(0,1.35fr)) repeat(2,minmax(136px,1fr)); gap:12px; padding:0; margin:0; min-width:0; border:0}
fieldset > label {display:grid; gap:6px; min-width:0}
fieldset > label,.sailing-card :deep(.sailing-port-field label) {font-weight:600; color:#46617c}
.sailing-card :deep(.el-select__wrapper),input[type=date] {min-height:40px; font-size:13px; padding:6px 9px; border-radius:6px; box-sizing:border-box}
input[type=date] {background:#fff; border:1px solid #ced9e5; font:inherit; font-weight:400; color:#193656; min-width:0; width:100%}
.query {grid-column:1/-1; margin-top:2px}
.query label {display:flex; align-items:center; gap:6px}
input[type=checkbox] {accent-color:#245fc4; margin:0; width:15px; height:15px}
.sailing-card button {display:inline-flex; justify-content:center; align-items:center; gap:6px; border:0; border-radius:6px; padding:7px 12px; font:inherit; color:#245fc4; background:#ecf3ff; cursor:pointer}
.sailing-card button.primary {background:#195bbf; color:#fff; padding:8px 18px; font-weight:600}
.sailing-card button:enabled:hover {background:#104993; color:white}
.sailing-card button:disabled {opacity:.55; cursor:default}
p {margin:10px 0 0; color:#486683}
.warning {color:#a24a0b}
.results {margin-top:14px; border-top:1px solid #dae4ef}
.head,.foot {margin-top:12px}
small,.foot span {color:#58718b; font-size:12px}
article {display:grid; grid-template-columns:1.45fr 1fr 1fr .55fr; align-items:start; padding:10px 0; gap:12px; border-bottom:1px solid #e6edf5}
article div {display:grid; gap:3px; overflow-wrap:anywhere}
article div:last-child {color:#195bbf; text-align:right}
@container (max-width:690px) {
  fieldset {grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container (max-width:540px) {
  fieldset {gap:9px}
  .sailing-card :deep(.sailing-port-field) {grid-column:1/-1}
  article {grid-template-columns:1fr 1fr; gap:6px}
  article div:first-child {grid-column:1/-1; display:flex; flex-wrap:wrap; gap:6px}
  article div:last-child {grid-column:1/-1; display:flex; gap:8px}
}
@container (max-width:292px) {
  fieldset {grid-template-columns:minmax(0,1fr)}
  .query button {width:100%}
}
</style>

