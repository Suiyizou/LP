<template>
  <div class="schedule-results-content">
    <dl class="schedule-metrics">
      <div><dt>{{ copy.overviewTotal }}</dt><dd>{{ integer.format(filtered.length) }}</dd></div>
      <div><dt>{{ copy.overviewDirect }}</dt><dd>{{ integer.format(directCount) }}</dd></div>
      <div><dt>{{ copy.overviewFastest }}</dt><dd>{{ transitText(fastest) }}</dd></div>
    </dl>

    <div class="results-tools">
      <el-radio-group v-model="view" :aria-label="copy.viewMode">
        <el-radio-button v-for="(option, index) in views" :key="option" :value="option">
          <el-icon><component :is="viewIcons[index]" /></el-icon>
          {{ copy.views[index] }}
        </el-radio-button>
      </el-radio-group>
      <div class="tool-actions">
        <el-select v-model="sort" class="sort-select" :aria-label="copy.sortBy">
          <el-option v-for="(option, index) in sorts" :key="option" :label="copy.sortOptions[index]" :value="option" />
        </el-select>
        <el-button :icon="Operation" :type="filterCount ? 'primary' : undefined" plain @click="filtersOpen = true">
          {{ copy.filters }}<span v-if="filterCount" class="filter-count">{{ filterCount }}</span>
        </el-button>
        <el-button :icon="Download" :disabled="!filtered.length" :loading="exporting" @click="exportRows">
          {{ copy.exportExcel(filtered.length) }}
        </el-button>
      </div>
    </div>
    <p v-if="filterCount" class="active-filter-row">
      <span>{{ copy.resultCount(filtered.length) }}</span>
      <el-button link type="primary" @click="clearFilters">{{ copy.clearFilters }}</el-button>
    </p>
    <p v-if="exportFailed" class="schedule-alert" role="alert">{{ copy.exportError }}</p>

    <details v-if="filtered.length" class="route-summary">
      <summary>{{ copy.summary }} <span>{{ copy.weeklyDepartures }}</span></summary>
      <div class="schedule-scroll" role="region" tabindex="0" :aria-label="copy.summary">
        <table class="schedule-table summary-table">
          <thead>
            <tr>
              <th scope="col">{{ copy.routing }}</th>
              <th scope="col">{{ copy.weekday }}</th>
              <th scope="col">{{ copy.carrier }} / {{ copy.service }}</th>
              <th scope="col">{{ copy.transitDays }}</th>
              <th scope="col">{{ copy.departures }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="group in weeklyGroups" :key="group.key">
              <td>{{ routingLabel(group.routing) }}</td>
              <td>{{ copy.weekdays[group.weekday] || copy.unknownDate }}</td>
              <td><strong>{{ group.carrier || missing }}</strong><small v-if="group.service">{{ group.service }}</small></td>
              <td>{{ groupTransit(group) }}</td>
              <td>
                <span v-for="date in group.dates" :key="date" class="date-chip">{{ date }}</span>
                <span v-if="!group.dates.length">{{ missing }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>

    <div v-if="!filtered.length && !loading" class="schedule-filter-empty">
      <p>{{ copy.noFiltered }}</p>
      <el-button v-if="filterCount" :icon="Close" @click="clearFilters">{{ copy.clearFilters }}</el-button>
    </div>

    <template v-else>
      <p class="time-note">{{ copy.localTime }}</p>
      <SailingScheduleCalendar
        v-if="view === 'calendar'"
        v-model="day"
        :rows="filtered"
        :departure-date="departureDate"
        :date-to="dateTo"
      />
      <h3 v-if="view === 'calendar'" class="calendar-day-heading">{{ copy.daySailings(day, viewRows.length) }}</h3>
      <p v-if="view === 'calendar' && !viewRows.length" class="schedule-filter-empty">{{ copy.noDayResults }}</p>

      <div v-if="view === 'table' && pageRows.length" class="schedule-scroll" role="region" tabindex="0" :aria-label="copy.views[0]">
        <table class="schedule-table details-table">
          <thead>
            <tr>
              <th scope="col">{{ copy.carrier }}</th>
              <th scope="col">{{ copy.vesselVoyage }}</th>
              <th scope="col">{{ copy.route }}</th>
              <th scope="col">{{ copy.departure }}</th>
              <th scope="col">{{ copy.arrival }}</th>
              <th scope="col">{{ copy.transitDays }}</th>
              <th v-for="field in optionalColumns" :key="field.key" scope="col">{{ copy[field.label] }}</th>
              <th scope="col">{{ copy.actions }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in pageRows" :key="row.id" :class="{ 'is-compared': isComparing(row) }">
              <td><strong>{{ formatCarrier(row) || missing }}</strong></td>
              <td>
                <strong>{{ row.vesselName || missing }}</strong>
                <small v-if="row.voyageNumber" class="voyage-code">{{ row.voyageNumber }}</small>
              </td>
              <td>
                <span class="route-codes">{{ row.originPortCode || row.originPort || missing }} → {{ row.destinationPortCode || row.destinationPort || missing }}</span>
                <small v-if="row.serviceName || row.routeName">{{ row.serviceName || row.routeName }}</small>
              </td>
              <td class="date-value">{{ scheduleTime(row.etd, row.etdTimeKnown !== false) || missing }}</td>
              <td class="date-value">{{ scheduleTime(row.eta, row.etaTimeKnown !== false) || missing }}</td>
              <td>
                <el-tag size="small" :type="row.direct === true ? 'success' : 'info'" effect="plain">{{ routingText(row) }}</el-tag>
                <small v-if="Number.isFinite(row.transitDays)">{{ transitText(row.transitDays) }}</small>
              </td>
              <td v-for="field in optionalColumns" :key="field.key">{{ optionalValue(row, field) || missing }}</td>
              <td>
                <div class="row-actions">
                  <el-button link type="primary" @click="emit('details', row)">{{ copy.details }}</el-button>
                  <el-button :icon="isFavorite(row) ? StarFilled : Star" :type="isFavorite(row) ? 'primary' : undefined" text
                    :title="favoriteLabel(row)" :aria-label="favoriteLabel(row)" :aria-pressed="isFavorite(row)" @click="toggleFavorite(row)" />
                  <el-button :icon="Files" :type="isComparing(row) ? 'primary' : undefined" text
                    :title="compareLabel(row)" :aria-label="compareLabel(row)" :aria-pressed="isComparing(row)" @click="toggleCompare(row)" />
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-else-if="view !== 'table' && pageRows.length" class="schedule-cards">
        <article v-for="row in pageRows" :key="row.id" class="schedule-card" :class="{ 'is-compared': isComparing(row) }">
          <div class="schedule-card-head">
            <span>{{ formatCarrier(row) || missing }}</span>
            <el-tag size="small" :type="row.direct === true ? 'success' : 'info'" effect="plain">{{ routingText(row) }}</el-tag>
          </div>
          <h3>{{ formatVoyage(row) || missing }}</h3>
          <p v-if="row.serviceName || row.routeName" class="schedule-service">{{ row.serviceName || row.routeName }}</p>
          <div class="card-route">
            <div>
              <strong>{{ formatPort(row.originPort, row.originPortCode) || missing }}</strong>
              <small>{{ copy.departure }}</small>
              <time>{{ scheduleTime(row.etd, row.etdTimeKnown !== false) || missing }}</time>
            </div>
            <el-icon aria-hidden="true"><ArrowRight /></el-icon>
            <div>
              <strong>{{ formatPort(row.destinationPort, row.destinationPortCode) || missing }}</strong>
              <small>{{ copy.arrival }}</small>
              <time>{{ scheduleTime(row.eta, row.etaTimeKnown !== false) || missing }}</time>
            </div>
          </div>
          <div class="schedule-card-footer">
            <span class="card-transit">{{ copy.transitDays }} <strong>{{ transitText(row.transitDays) }}</strong></span>
            <div class="row-actions">
              <el-button :icon="isFavorite(row) ? StarFilled : Star" :type="isFavorite(row) ? 'primary' : undefined" text
                :title="favoriteLabel(row)" :aria-label="favoriteLabel(row)" :aria-pressed="isFavorite(row)" @click="toggleFavorite(row)" />
              <el-button :icon="Files" :type="isComparing(row) ? 'primary' : undefined" text
                :title="compareLabel(row)" :aria-label="compareLabel(row)" :aria-pressed="isComparing(row)" @click="toggleCompare(row)" />
              <el-button link type="primary" @click="emit('details', row)">{{ copy.details }}</el-button>
            </div>
          </div>
        </article>
      </div>

      <nav v-if="pageTotal > 1" class="results-pagination" :aria-label="copy.viewMode">
        <el-button :icon="ArrowLeft" :aria-label="copy.previous" :disabled="page <= 1" @click="page -= 1">{{ copy.previous }}</el-button>
        <span>{{ copy.page(page, pageTotal) }}</span>
        <el-button :aria-label="copy.next" :disabled="page >= pageTotal" @click="page += 1">{{ copy.next }} <el-icon><ArrowRight /></el-icon></el-button>
      </nav>
    </template>

    <div v-if="comparedRows.length" class="comparison-tray">
      <strong>{{ copy.compareSelection(comparedRows.length) }}</strong>
      <div class="comparison-selection">
        <el-tag v-for="row in comparedRows" :key="row.id" closable effect="plain" @close="toggleCompare(row)">
          {{ [formatCarrier(row), formatVoyage(row)].filter(Boolean).join(" · ") || missing }}
        </el-tag>
      </div>
      <div class="tool-actions">
        <el-button @click="clearComparison">{{ copy.clearCompare }}</el-button>
        <el-button type="primary" :icon="Files" @click="compareOpen = true">{{ copy.compare }}</el-button>
      </div>
    </div>

    <el-drawer v-model="filtersOpen" :title="copy.filters" size="min(440px, 100%)" append-to-body>
      <div class="filter-fields">
        <label for="schedule-filter-carriers">{{ copy.carrier }}</label>
        <el-select id="schedule-filter-carriers" v-model="filters.carriers" multiple filterable clearable collapse-tags collapse-tags-tooltip :placeholder="copy.any">
          <el-option v-for="carrier in carriers" :key="carrier" :label="carrier" :value="carrier" />
        </el-select>
        <label for="schedule-filter-mode">{{ copy.routing }}</label>
        <el-select id="schedule-filter-mode" v-model="filters.routing" clearable :placeholder="copy.any">
          <el-option v-for="mode in ['direct', 'transfer', 'unknown']" :key="mode" :label="routingLabel(mode)" :value="mode" />
        </el-select>
        <label for="schedule-filter-stops">{{ copy.stops }}</label>
        <el-select id="schedule-filter-stops" v-model="filters.stops" clearable :placeholder="copy.any">
          <el-option v-for="(label, index) in copy.stopOptions" :key="label" :label="label" :value="String(index)" />
        </el-select>
        <label for="schedule-filter-departure">{{ copy.earliestDeparture }}</label>
        <el-date-picker id="schedule-filter-departure" v-model="filters.departure" type="date" value-format="YYYY-MM-DD" format="YYYY-MM-DD" :placeholder="copy.any" />
        <label for="schedule-filter-transit">{{ copy.transitDays }}</label>
        <el-select id="schedule-filter-transit" v-model="filters.transitDays" clearable :placeholder="copy.any">
          <el-option v-for="(range, index) in transitRanges" :key="range" :label="copy.transitOptions[index]" :value="range" />
        </el-select>
        <label for="schedule-filter-service">{{ copy.service }}</label>
        <el-input id="schedule-filter-service" v-model="filters.service" clearable />
        <label for="schedule-filter-vessel">{{ copy.vessel }}</label>
        <el-input id="schedule-filter-vessel" v-model="filters.vessel" clearable />
        <label for="schedule-filter-terminal">{{ copy.terminal }}</label>
        <el-input id="schedule-filter-terminal" v-model="filters.terminal" clearable />
        <el-checkbox v-model="filters.favorites">{{ copy.favoritesOnly }}</el-checkbox>
      </div>
      <template #footer>
        <div class="filter-footer">
          <span>{{ copy.resultCount(filtered.length) }}</span>
          <el-button :disabled="!filterCount" @click="clearFilters">{{ copy.clearFilters }}</el-button>
        </div>
      </template>
    </el-drawer>

    <el-drawer v-model="compareOpen" :title="copy.compare" size="min(960px, 100%)" append-to-body>
      <div class="schedule-scroll" role="region" tabindex="0" :aria-label="copy.compare">
        <table class="schedule-table compare-table">
          <thead>
            <tr>
              <th scope="col">{{ copy.field }}</th>
              <th v-for="row in comparedRows" :key="row.id" scope="col">{{ formatVoyage(row) || formatCarrier(row) || missing }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="field in comparisonFields" :key="field.label">
              <th scope="row">{{ field.label }}</th>
              <td v-for="row in comparedRows" :key="row.id">{{ field.value(row) || missing }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </el-drawer>
  </div>
</template>

<script setup>
import { ArrowLeft, ArrowRight, Calendar, Close, Download, Files, Grid, List, Operation, Star, StarFilled } from "@element-plus/icons-vue";
import { ElMessage } from "element-plus";
import { computed, onDeactivated, ref, watch } from "vue";
import { currentLocale } from "../i18n";
import { sailingScheduleResultMessages } from "../i18n/sailingScheduleResultMessages.js";
import { createSailingScheduleWorkbook } from "../services/sailingScheduleWorkbook.js";
import {
  defaultScheduleFilters, filterSchedules, formatCarrier, formatPort, formatVoyage,
  missingScheduleValue as missing, routeMode, scheduleDate, scheduleGroups, scheduleTime, sortSchedules
} from "../utils/sailingScheduleResults.js";
import SailingScheduleCalendar from "./SailingScheduleCalendar.vue";

const props = defineProps({
  rows: { type: Array, required: true },
  loading: { type: Boolean, default: false },
  departureDate: { type: String, required: true },
  dateTo: { type: String, required: true },
  resetKey: { type: [String, Number], default: 0 }
});
const emit = defineEmits(["details"]);
const copy = computed(() => sailingScheduleResultMessages[currentLocale.value]);
const integer = computed(() => new Intl.NumberFormat(currentLocale.value));
const views = ["table", "cards", "calendar"];
const viewIcons = [List, Grid, Calendar];
const sorts = ["recommended", "departure", "arrival", "transit", "stops"];
const transitRanges = ["0-15", "16-25", "26-35", "36-Infinity"];
const optionalFields = [
  { key: "cargoNature", label: "cargoNature" },
  { key: "cutOffTime", label: "cutoff", date: true },
  { key: "siCutOffTime", label: "siCutoff", date: true },
  { key: "availableTime", label: "availableTime", date: true },
  { key: "terminal", label: "loadingTerminal" },
  { key: "destinationTerminal", label: "destinationTerminal" }
];
const favoritesKey = "logisticsplus-schedule-favorites";
const view = ref("table");
const sort = ref("recommended");
const filters = ref(defaultScheduleFilters());
const day = ref(props.departureDate);
const page = ref(1);
const pageSize = computed(() => view.value === "table" ? 20 : 12);
const exporting = ref(false);
const exportFailed = ref(false);
const filtersOpen = ref(false);
const compareOpen = ref(false);
onDeactivated(() => {
  filtersOpen.value = false;
  compareOpen.value = false;
});
const favorites = ref(loadFavorites());
const compared = ref([]);

const carriers = computed(() => [...new Set(props.rows.map(formatCarrier).filter(Boolean))].sort());
const filtered = computed(() => sortSchedules(filterSchedules(props.rows, filters.value, favorites.value), sort.value));
const weeklyGroups = computed(() => scheduleGroups(filtered.value, true));
const directCount = computed(() => filtered.value.filter((row) => row.direct === true).length);
const fastest = computed(() => filtered.value.reduce((shortest, row) => {
  if (!Number.isFinite(row.transitDays)) return shortest;
  return Math.min(shortest ?? row.transitDays, row.transitDays);
}, null));
const filterCount = computed(() => Object.values(filters.value).filter((value) => Array.isArray(value) ? value.length : value).length);
const viewRows = computed(() => view.value === "calendar"
  ? filtered.value.filter((row) => scheduleDate(row.etd) === day.value)
  : filtered.value);
const pageTotal = computed(() => Math.max(1, Math.ceil(viewRows.value.length / pageSize.value)));
const pageRows = computed(() => viewRows.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value));
const optionalColumns = computed(() => optionalFields.filter((field) => viewRows.value.some((row) => Boolean(row[field.key]))));
const comparedRows = computed(() => {
  if (!compared.value.length) return [];
  const rows = new Map(props.rows.map((row) => [row.id, row]));
  return compared.value.map((row) => rows.get(row.id) || row);
});
const comparisonFields = computed(() => {
  const fields = [
    { label: copy.value.carrier, value: formatCarrier },
    { label: copy.value.service, value: (row) => row.serviceName || row.routeName },
    { label: copy.value.vesselVoyage, value: formatVoyage },
    { label: copy.value.origin, value: (row) => formatPort(row.originPort, row.originPortCode) },
    { label: copy.value.destination, value: (row) => formatPort(row.destinationPort, row.destinationPortCode) },
    { label: copy.value.departure, value: (row) => scheduleTime(row.etd, row.etdTimeKnown !== false) },
    { label: copy.value.arrival, value: (row) => scheduleTime(row.eta, row.etaTimeKnown !== false) },
    { label: copy.value.routing, value: routingText },
    { label: copy.value.transitDays, value: (row) => Number.isFinite(row.transitDays) ? transitText(row.transitDays) : "" },
    { label: copy.value.transferPorts, value: (row) => (row.transitPorts || []).map((port) => formatPort(port.portName, port.portCode)).join(" → ") },
    ...optionalFields.map((field) => ({ label: copy.value[field.label], value: (row) => optionalValue(row, field) }))
  ];
  return fields.filter((field) => comparedRows.value.some((row) => field.value(row)));
});

watch([view, sort, filters, day], () => { page.value = 1; }, { deep: true });
watch(pageTotal, (count) => { page.value = Math.min(page.value, count); });
watch(() => props.resetKey, () => {
  clearFilters();
  clearComparison();
  exportFailed.value = false;
  day.value = props.departureDate;
});
watch(() => props.departureDate, (value) => { day.value = value; });

function clearFilters() {
  filters.value = defaultScheduleFilters();
}

function loadFavorites() {
  try {
    const stored = JSON.parse(localStorage.getItem(favoritesKey) || "[]");
    return new Set(Array.isArray(stored) ? stored : []);
  } catch {
    return new Set();
  }
}

function isFavorite(row) {
  return Boolean(row?.id && favorites.value.has(row.id));
}

function isComparing(row) {
  return Boolean(row?.id && compared.value.some((item) => item.id === row.id));
}

function favoriteLabel(row) {
  return isFavorite(row) ? copy.value.removeFavorite : copy.value.addFavorite;
}

function compareLabel(row) {
  return isComparing(row) ? copy.value.removeCompare : copy.value.addCompare;
}

function toggleFavorite(row) {
  if (!row?.id) return;
  if (isFavorite(row)) favorites.value.delete(row.id);
  else favorites.value.add(row.id);
  try {
    localStorage.setItem(favoritesKey, JSON.stringify([...favorites.value]));
  } catch {
    // Allow the current session to use favorites when browser storage is unavailable.
  }
}

function toggleCompare(row) {
  if (!row?.id) return;
  if (isComparing(row)) {
    compared.value = compared.value.filter((item) => item.id !== row.id);
    if (!compared.value.length) compareOpen.value = false;
  } else if (compared.value.length < 3) {
    compared.value.push(row);
  } else {
    ElMessage.warning(copy.value.compareLimit);
  }
}

function clearComparison() {
  compared.value = [];
  compareOpen.value = false;
}

function routingLabel(mode) {
  return { direct: copy.value.direct, transfer: copy.value.transfer, unknown: copy.value.unknownRouting }[mode];
}

function routingText(row) {
  if (row.direct === false && Number.isInteger(row.stopCount) && row.stopCount > 0) {
    return copy.value.transferCount(integer.value.format(row.stopCount));
  }
  return routingLabel(routeMode(row));
}

function transitText(days) {
  return Number.isFinite(days) ? copy.value.days(integer.value.format(days)) : missing;
}

function groupTransit(group) {
  if (group.min !== group.max) {
    return copy.value.days(`${integer.value.format(group.min)}–${integer.value.format(group.max)}`);
  }
  return transitText(group.min);
}

function optionalValue(row, field) {
  return field.date
    ? scheduleTime(row[field.key], field.key !== "cutOffTime" || row.source !== "OOCL_LIVE_QUERY")
    : row[field.key];
}

async function exportRows() {
  if (exporting.value || !filtered.value.length) return;
  const schedules = filtered.value;
  const labels = copy.value;
  const filename = `LogisticsPlus-schedules-${props.departureDate}.xlsx`;
  exporting.value = true;
  exportFailed.value = false;
  try {
    const XLSX = await import("xlsx");
    const book = createSailingScheduleWorkbook(XLSX, schedules, labels);
    XLSX.writeFile(book, filename, { compression: true });
  } catch {
    exportFailed.value = true;
  } finally {
    exporting.value = false;
  }
}

defineExpose({ isFavorite, isComparing, toggleFavorite, toggleCompare });
</script>

<style scoped>
.schedule-results-content {
  min-width: 0;
}

.schedule-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 14px 0;
}

.schedule-metrics > div {
  padding: 10px clamp(10px, 2vw, 16px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-control);
  background: var(--color-surface-subtle);
}

.schedule-metrics dt {
  color: var(--color-muted);
  font-size: 12px;
}

.schedule-metrics dd {
  margin: 3px 0 0;
  color: var(--color-accent-hover);
  font: 650 clamp(14px, 2vw, 20px) var(--font-data);
}

.results-tools,
.tool-actions,
.active-filter-row,
.results-pagination,
.row-actions,
.schedule-card-head,
.schedule-card-footer,
.comparison-tray,
.filter-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.results-tools,
.schedule-card-head,
.schedule-card-footer,
.filter-footer {
  justify-content: space-between;
}

.results-tools :deep(.el-radio-button__inner) {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding-inline: clamp(7px, 1.2vw, 14px);
}

.tool-actions :deep(.el-button + .el-button),
.row-actions :deep(.el-button + .el-button) {
  margin: 0;
}

.sort-select {
  width: clamp(130px, 24vw, 174px);
}

.filter-count {
  margin-left: 4px;
  font: 12px var(--font-data);
}

.active-filter-row,
.time-note {
  color: var(--color-muted);
  font-size: 12px;
}

.active-filter-row {
  margin: 6px 0;
}

.time-note {
  margin: 12px 0 8px;
}

.route-summary {
  margin-top: 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-control);
  background: var(--color-surface-subtle);
}

.route-summary summary {
  padding: 9px 12px;
  cursor: pointer;
  font-weight: 650;
}

.route-summary summary span {
  margin-left: 6px;
  color: var(--color-muted);
  font-size: 12px;
  font-weight: 400;
}

.route-summary .schedule-scroll {
  margin: 0 10px 10px;
  background: var(--color-surface);
}

.schedule-scroll {
  max-width: 100%;
  overflow: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-control);
}

.schedule-table {
  width: 100%;
  border-spacing: 0;
  color: var(--color-secondary);
  font-size: 13px;
  text-align: left;
}

.schedule-table :is(th, td) {
  padding: 10px 12px;
  border-bottom: 1px solid var(--color-border);
  vertical-align: middle;
}

.schedule-table th {
  color: var(--color-foreground);
  background: var(--color-surface-subtle);
  font-weight: 650;
}

.schedule-table thead th {
  white-space: nowrap;
}

.schedule-table tbody tr:last-child > * {
  border-bottom: 0;
}

.schedule-table small {
  display: block;
  margin-top: 4px;
  color: var(--color-muted);
}

.schedule-table tbody tr:hover td,
.schedule-table tbody tr.is-compared td {
  background: var(--color-accent-soft);
}

.summary-table td:not(:last-child) {
  min-width: 92px;
}

.summary-table td:last-child {
  min-width: 174px;
}

.route-codes,
.voyage-code,
.date-value,
.date-chip,
.results-pagination span {
  font-family: var(--font-data);
  font-variant-numeric: tabular-nums;
}

.route-codes,
.date-value {
  white-space: nowrap;
}

.date-chip {
  display: inline-block;
  margin: 2px 5px 2px 0;
  padding: 2px 5px;
  border-radius: 4px;
  color: var(--color-accent-hover);
  background: var(--color-accent-soft);
  font-size: 12px;
  white-space: nowrap;
}

.details-table {
  min-width: 790px;
}

.details-table td {
  min-width: 78px;
}

.row-actions {
  flex-wrap: nowrap;
  gap: 4px;
}

.row-actions :deep(.el-button.is-text) {
  min-width: 32px;
  padding-inline: 7px;
}

.schedule-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(330px, 100%), 1fr));
  gap: 10px;
}

.schedule-card {
  min-width: 0;
  padding: 13px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  background: var(--color-surface);
}

.schedule-card.is-compared {
  border-color: var(--el-color-primary-light-5);
}

.schedule-card-head {
  color: var(--color-accent-hover);
  font-weight: 650;
}

.schedule-card h3 {
  margin: 6px 0 0;
  overflow-wrap: anywhere;
  font-size: 15px;
}

.schedule-service {
  margin: 2px 0 0;
  color: var(--color-muted);
  font-size: 12px;
}

.card-route {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  margin: 10px 0;
  padding: 8px;
  border-radius: var(--radius-control);
  background: var(--color-surface-subtle);
  font-size: 12px;
}

.card-route strong,
.card-route small,
.card-route time {
  display: block;
  overflow-wrap: anywhere;
}

.card-route small,
.card-transit {
  color: var(--color-muted);
  font-size: 12px;
}

.card-route time {
  font: 12px var(--font-data);
}

.card-route > .el-icon {
  color: var(--color-accent);
}

.card-route > div:last-child {
  text-align: right;
}

.results-pagination {
  justify-content: flex-end;
  margin-top: 12px;
}

.results-pagination span {
  color: var(--color-muted);
  font-size: 12px;
}

.calendar-day-heading {
  margin: 12px 0 8px;
  font-size: 14px;
}

.schedule-filter-empty {
  margin: 14px 0;
  padding: 20px 12px;
  border-radius: var(--radius-control);
  color: var(--color-muted);
  background: var(--color-surface-subtle);
  text-align: center;
}

.schedule-filter-empty p {
  margin: 0 0 8px;
}

.schedule-alert {
  color: var(--color-destructive);
  font-size: 13px;
}

.comparison-tray {
  position: sticky;
  z-index: 2;
  bottom: 8px;
  justify-content: space-between;
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--el-color-primary-light-5);
  border-radius: var(--radius-control);
  background: var(--color-surface);
  box-shadow: var(--shadow-card);
}

.comparison-selection {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 6px;
  min-width: min(180px, 100%);
}

.comparison-selection :deep(.el-tag) {
  max-width: 100%;
}

.comparison-selection :deep(.el-tag__content) {
  overflow: hidden;
  text-overflow: ellipsis;
}

.compare-table {
  min-width: 410px;
}

.compare-table :is(th, td) {
  min-width: 120px;
  overflow-wrap: anywhere;
}

.compare-table thead th {
  white-space: normal;
}

.filter-fields {
  display: grid;
  gap: 7px;
}

.filter-fields label {
  color: var(--color-secondary);
  font-size: 13px;
  font-weight: 600;
}

.filter-fields label:not(:first-child) {
  margin-top: 6px;
}

.filter-fields :deep(.el-date-editor) {
  width: 100%;
}

@media (min-width: 900px) {
  .details-table :is(th, td):last-child {
    position: sticky;
    right: 0;
    border-left: 1px solid var(--color-border);
  }

  .details-table td:last-child {
    background: var(--color-surface);
  }
}

@media (max-width: 520px) {
  .schedule-metrics {
    gap: 4px;
  }

  .schedule-metrics > div {
    padding: 8px;
  }

  .schedule-metrics dt {
    font-size: 11px;
  }

  .comparison-tray {
    position: static;
  }
}
</style>
