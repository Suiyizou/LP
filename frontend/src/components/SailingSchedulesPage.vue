<template>
  <el-config-provider :locale="elementPlusLocale">
    <div class="sailing-page" :class="{ 'sailing-page--embedded': embedded }" data-i18n-ignore>
      <header v-if="!embedded" class="sailing-header">
        <div class="sailing-header-content">
          <a class="sailing-brand" href="/">
            <span class="sailing-brand-mark"><img src="/favicon.svg" alt="" width="26" height="26" /></span>
            <strong>LogisticsPlus</strong>
          </a>
          <nav class="sailing-nav" :aria-label="copy.navigation">
            <a href="/">{{ copy.home }}</a>
            <RouterLink to="/workbenches">{{ copy.workbenches }}</RouterLink>
            <LanguageSwitcher />
          </nav>
        </div>
      </header>

      <component :is="embedded ? 'div' : 'main'" class="sailing-main">
        <div class="sailing-page-heading">
          <div class="sailing-heading-copy">
            <span class="sailing-heading-icon" aria-hidden="true"><el-icon><Ship /></el-icon></span>
            <div>
              <h1>{{ copy.title }}</h1>
              <p>{{ copy.description }}</p>
            </div>
          </div>
          <div v-if="activeQuery" class="sailing-refresh">
            <small v-if="updatedAt">{{ copy.lastUpdated(updatedAt) }}</small>
            <el-button :icon="RefreshRight" :disabled="loading || polling" @click="startSearch(activeQuery, 'refresh')">
              {{ copy.refresh }}
            </el-button>
          </div>
        </div>

        <form class="sailing-panel sailing-search" novalidate @submit.prevent="search">
          <div class="sailing-fields">
            <SailingPortField id="sailing-origin" v-model="origin" class="sailing-origin" :label="copy.origin" />
            <el-button
              class="sailing-swap"
              :icon="Switch"
              :aria-label="copy.swapPorts"
              :title="copy.swapPorts"
              @click="swapPorts"
            />
            <SailingPortField id="sailing-destination" v-model="destination" class="sailing-destination" :label="copy.destination" />
            <div class="sailing-field sailing-from">
              <label for="sailing-from">{{ copy.dateFrom }}</label>
              <el-date-picker
                id="sailing-from" :model-value="dateFrom" type="date" size="large" format="YYYY-MM-DD"
                value-format="YYYY-MM-DD" :clearable="false" @update:model-value="setFrom"
              />
            </div>
            <div class="sailing-field sailing-to">
              <label for="sailing-to">{{ copy.dateTo }}</label>
              <el-date-picker
                id="sailing-to" :model-value="dateTo" type="date" size="large" format="YYYY-MM-DD"
                value-format="YYYY-MM-DD" :clearable="false" @update:model-value="setTo"
              />
            </div>
          </div>
          <div class="sailing-search-actions">
            <div class="sailing-search-options">
              <div class="sailing-range">
                <label for="sailing-range">{{ copy.datePreset }}</label>
                <el-select id="sailing-range" :model-value="datePreset" @update:model-value="setPreset">
                  <el-option v-for="week in 10" :key="week" :label="copy.weeks(week)" :value="week" />
                  <el-option :label="copy.customRange" value="custom" />
                </el-select>
              </div>
              <el-checkbox v-model="directOnly">{{ copy.directOnly }}</el-checkbox>
            </div>
            <el-button type="primary" native-type="submit" size="large" :icon="Search" :loading="loading">{{ copy.search }}</el-button>
          </div>
          <p v-if="validationError" class="sailing-field-error" role="alert">{{ copy[validationError] }}</p>
        </form>

        <section v-if="recent.length" class="sailing-recent" :aria-label="copy.recent">
          <h2><el-icon><Clock /></el-icon>{{ copy.recent }}</h2>
          <button v-for="item in recent" :key="recentKey(item)" type="button" :disabled="loading" @click="restoreRecent(item)">
            {{ portLabel(item.origin) }} <el-icon><Right /></el-icon> {{ portLabel(item.destination) }}
          </button>
        </section>

        <section class="sailing-panel sailing-results" aria-labelledby="sailing-results-heading" :aria-busy="loading">
          <header class="sailing-results-heading">
            <div>
              <h2 id="sailing-results-heading">{{ copy.results }}</h2>
              <div v-if="activeQuery" class="sailing-route-line">
                <span>{{ portLabel(activeQuery.origin) }} <el-icon><Right /></el-icon> {{ portLabel(activeQuery.destination) }}</span>
                <time>{{ activeQuery.dateFrom }} – {{ activeQuery.dateTo }}</time>
              </div>
            </div>
            <span v-if="hasResponse && (total || !polling)" class="sailing-count">{{ copy.resultCount(total) }}</span>
          </header>

          <div v-if="queryError" class="sailing-note sailing-note--error" role="alert">
            {{ copy[queryError] }}
            <el-button v-if="queryError === 'partialError'" link type="primary" @click="reloadResults">{{ copy.retryPartial }}</el-button>
          </div>
          <p v-else-if="loading || polling" class="sailing-note sailing-note--progress" role="status">
            {{ copy.loading }}
          </p>
          <div v-else-if="hasProviderErrors" class="sailing-note sailing-note--warning" role="status">
            {{ rows.length ? copy.partialError : copy.noConfirmed }}
            <el-button link type="primary" @click="startSearch(activeQuery, 'retry')">{{ copy.retry }}</el-button>
          </div>

          <details v-if="providers.length" class="sailing-providers">
            <summary>{{ copy.providerStatus }} <small>{{ copy.providerCount(providers.length) }}</small></summary>
            <div class="sailing-provider-body">
              <ul class="sailing-provider-grid">
                <li v-for="provider in providers" :key="provider.code" :data-status="provider.status">
                  <strong>{{ carrierLabel(provider.code) }}</strong>
                  <span>{{ copy.statuses[provider.status] || provider.status }}</span>
                  <small v-if="provider.resultCount > 0">{{ copy.resultCount(provider.resultCount) }}</small>
                  <small v-for="notice in providerNotices(provider)" :key="notice" class="sailing-provider-notice">{{ notice }}</small>
                </li>
              </ul>
            </div>
          </details>

          <div v-if="alternateLoading.length || inlandRail.length" class="sailing-extra-routes">
            <details v-if="alternateLoading.length">
              <summary>{{ copy.alternateLoading }} · {{ alternateLoading.length }}</summary>
              <el-table :data="alternateLoading" row-key="id" size="small">
                <el-table-column prop="origin" :label="copy.origin" min-width="124" />
                <el-table-column prop="loadingPort" :label="copy.loadingPort" min-width="124" />
                <el-table-column :label="copy.departure" min-width="115">
                  <template #default="{ row }">{{ displayDate(row.departure) }}</template>
                </el-table-column>
                <el-table-column :label="copy.vesselVoyage" min-width="150">
                  <template #default="{ row }">{{ voyageLabel(row) }}</template>
                </el-table-column>
                <el-table-column prop="destination" :label="copy.destination" min-width="124" />
                <el-table-column :label="copy.arrival" min-width="115">
                  <template #default="{ row }">{{ displayDate(row.arrival) }}</template>
                </el-table-column>
              </el-table>
            </details>
            <details v-if="inlandRail.length">
              <summary>{{ copy.inlandRail }} · {{ inlandRail.length }}</summary>
              <el-table :data="inlandRail" row-key="id" size="small">
                <el-table-column prop="origin" :label="copy.origin" min-width="124" />
                <el-table-column :label="copy.vesselVoyage" min-width="150">
                  <template #default="{ row }">{{ voyageLabel(row) }}</template>
                </el-table-column>
                <el-table-column :label="copy.departure" min-width="115">
                  <template #default="{ row }">{{ displayDate(row.departure) }}</template>
                </el-table-column>
                <el-table-column prop="dischargePort" :label="copy.railDischarge" min-width="124" />
                <el-table-column :label="copy.railDischargeEta" min-width="115">
                  <template #default="{ row }">{{ displayDate(row.dischargeEta) }}</template>
                </el-table-column>
                <el-table-column prop="facility" :label="copy.facility" min-width="124" />
                <el-table-column prop="modes" :label="copy.mode" min-width="120" />
                <el-table-column prop="requestedDestination" :label="copy.destination" min-width="124" />
                <el-table-column :label="copy.arrival" min-width="115">
                  <template #default="{ row }">{{ displayDate(row.destinationEta) }}</template>
                </el-table-column>
              </el-table>
            </details>
          </div>

          <SailingScheduleResults
            v-if="activeQuery"
            v-show="hasResponse && rows.length"
            ref="scheduleResults"
            :rows="rows"
            :loading="loading"
            :departure-date="activeQuery.dateFrom"
            :date-to="activeQuery.dateTo"
            :reset-key="searchVersion"
            @details="showDetails"
          />
          <div v-if="!rows.length && !loading && !polling && !queryError && !hasProviderErrors" class="sailing-empty">
            <el-icon aria-hidden="true"><Calendar /></el-icon>
            <p>{{ hasResponse ? copy.noResults : copy.ready }}</p>
          </div>
        </section>
      </component>
      <SailingScheduleDetails
        v-model="detailsOpen"
        :schedule="selectedSchedule"
        :favorite="Boolean(selectedSchedule && scheduleResults?.isFavorite(selectedSchedule))"
        :comparing="Boolean(selectedSchedule && scheduleResults?.isComparing(selectedSchedule))"
        @toggle-favorite="scheduleResults?.toggleFavorite($event)"
        @toggle-compare="scheduleResults?.toggleCompare($event)"
      />
    </div>
  </el-config-provider>
</template>

<script setup>
import { computed, onUnmounted, ref } from "vue";
import { Calendar, Clock, RefreshRight, Right, Search, Ship, Switch } from "@element-plus/icons-vue";
import LanguageSwitcher from "./LanguageSwitcher.vue";
import SailingPortField from "./SailingPortField.vue";
import SailingScheduleDetails from "./SailingScheduleDetails.vue";
import SailingScheduleResults from "./SailingScheduleResults.vue";
import { currentLocale, elementPlusLocale } from "../i18n";
import { sailingScheduleMessages } from "../i18n/sailingScheduleMessages.js";
import { findSailings, portIdentity, sailingPortLabel } from "../services/sailingScheduleApi.js";

defineProps({
  embedded: { type: Boolean, default: false }
});

const dayMs = 86_400_000;
const pollWindow = 240_000;
const historyKey = "logisticsplus-sailing-schedule-recent";
const copy = computed(() => sailingScheduleMessages[currentLocale.value]);
const carrierLabels = { CMA: "CMA CGM", HAPAG: "Hapag-Lloyd", EMC: "Evergreen", YML: "Yang Ming" };

const origin = ref(null);
const destination = ref(null);
const datePreset = ref(4);
const dateFrom = ref(todayInShanghai());
const dateTo = ref(endDate(dateFrom.value, 28));
const directOnly = ref(false);
const recent = ref(readHistory());
const validationError = ref("");
const queryError = ref("");
const activeQuery = ref(null);
const hasResponse = ref(false);
const rows = ref([]);
const providers = ref([]);
const total = ref(0);
const searchVersion = ref(0);
const loading = ref(false);
const polling = ref(false);
const updated = ref(null);
const updatedAt = computed(() => updated.value ? new Intl.DateTimeFormat(currentLocale.value, {
  hour: "numeric", minute: "numeric", second: "numeric"
}).format(updated.value) : "");
const hasProviderErrors = computed(() => providers.value.some((item) => ["unavailable", "error"].includes(item.status)));
const alternateLoading = computed(() => providers.value.flatMap((item) => item.alternateLoading || []));
const inlandRail = computed(() => providers.value.flatMap((item) => item.inlandRail || []));
const scheduleResults = ref(null);
const detailsOpen = ref(false);
const chosenRow = ref(null);
const selectedSchedule = computed(() => rows.value.find((row) => row.id === chosenRow.value?.id) ?? chosenRow.value);

let scheduleRequest;
let pollTimer;
let pollDeadline = 0;
let pollFailures = 0;
onUnmounted(stopRequests);

function todayInShanghai() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date());
}

function startOfDay(value) {
  return Date.parse(`${value}T00:00:00Z`);
}

function endDate(value, dayCount) {
  const first = startOfDay(value);
  return Number.isFinite(first) ? new Date(first + (dayCount - 1) * dayMs).toISOString().slice(0, 10) : "";
}

function setFrom(value) {
  dateFrom.value = value;
  if (typeof datePreset.value === "number") dateTo.value = endDate(value, datePreset.value * 7);
}

function setTo(value) {
  dateTo.value = value;
  datePreset.value = "custom";
}

function setPreset(value) {
  datePreset.value = value;
  if (typeof value === "number") dateTo.value = endDate(dateFrom.value, value * 7);
}

function swapPorts() {
  [origin.value, destination.value] = [destination.value, origin.value];
  validationError.value = "";
}

function portLabel(port) {
  return sailingPortLabel(port, currentLocale.value);
}

function displayDate(value) {
  return value ? String(value).slice(0, 10) : "—";
}

function voyageLabel(row) {
  return [row.vessel, row.voyage].filter(Boolean).join(" / ") || "—";
}

function carrierLabel(code) {
  return carrierLabels[code] || code;
}

function providerNotices(provider) {
  return [...new Set((provider.noticeCodes || []).map((code) => copy.value.notices[code]).filter(Boolean))];
}

function recentKey(item) {
  return `${portIdentity(item.origin)}:${portIdentity(item.destination)}`;
}

function readHistory() {
  try {
    const items = JSON.parse(localStorage.getItem(historyKey) || "[]");
    if (Array.isArray(items)) return items.filter((item) => item?.origin?.id && item?.destination?.id).slice(0, 8);
  } catch {
    // Search remains available when browser storage is restricted.
  }
  return [];
}

function remember(query) {
  recent.value = [query, ...recent.value.filter((item) => recentKey(item) !== recentKey(query))].slice(0, 8);
  try {
    localStorage.setItem(historyKey, JSON.stringify(recent.value));
  } catch {
    // The current tab can still reuse recent routes.
  }
}

function restoreRecent(item) {
  origin.value = item.origin;
  destination.value = item.destination;
  directOnly.value = Boolean(item.directOnly);
  dateFrom.value = todayInShanghai();
  setPreset(4);
  search();
}

function showDetails(row) {
  chosenRow.value = row;
  detailsOpen.value = true;
}

function search() {
  validationError.value = "";
  if (!origin.value?.id || !destination.value?.id) {
    validationError.value = "selectPorts";
    return;
  }
  if (portIdentity(origin.value) === portIdentity(destination.value)) {
    validationError.value = "distinctPorts";
    return;
  }
  const span = daysBetween(dateFrom.value, dateTo.value);
  if (!Number.isInteger(span) || span < 1 || span > 70) {
    validationError.value = "dateRange";
    return;
  }
  const query = {
    origin: origin.value, destination: destination.value,
    dateFrom: dateFrom.value, dateTo: dateTo.value, directOnly: directOnly.value
  };
  startSearch(query);
}

function daysBetween(first, last) {
  return (startOfDay(last) - startOfDay(first)) / dayMs + 1;
}

function startSearch(query, action) {
  stopRequests();
  if (!action) {
    activeQuery.value = query;
    hasResponse.value = false;
    rows.value = [];
    providers.value = [];
    total.value = 0;
    updated.value = null;
    searchVersion.value++;
    detailsOpen.value = false;
  }
  pollDeadline = Date.now() + Math.ceil(daysBetween(query.dateFrom, query.dateTo) / 28) * pollWindow;
  pollFailures = 0;
  polling.value = false;
  void loadResults(query, { action, rememberSearch: !action });
}

function reloadResults() {
  pollDeadline = Date.now() + pollWindow;
  pollFailures = 0;
  void loadResults(activeQuery.value);
}

async function loadResults(query, { background = false, action, rememberSearch = false } = {}) {
  stopRequests();
  queryError.value = "";
  if (!background) loading.value = true;
  const controller = new AbortController();
  scheduleRequest = controller;
  const signal = controller.signal;
  try {
    const first = await findSailings(query, 1, signal, action);
    if (signal.aborted) return;
    providers.value = first.providers || [];
    total.value = first.pagination?.total ?? first.data.length;
    if (!hasResponse.value || !first.done || total.value <= first.data.length) rows.value = first.data;
    hasResponse.value = true;
    if (rememberSearch) remember(query);
    const complete = await completePages(query, first, signal);
    if (signal.aborted) return;
    rows.value = complete;
    updated.value = new Date();
    pollFailures = 0;
    polling.value = false;
    if (first.done === false) schedulePoll(query);
  } catch (error) {
    if (signal.aborted) return;
    if (background && ++pollFailures < 3 && error.status !== 429) schedulePoll(query);
    else {
      polling.value = false;
      queryError.value = error.status === 429 ? "rateLimited" : hasResponse.value ? "partialError" : "searchError";
    }
  } finally {
    if (!signal.aborted) loading.value = false;
  }
}

async function completePages(query, first, signal) {
  const expected = first.pagination?.total ?? first.data.length;
  if (first.done === false || first.data.length >= expected) return first.data;
  const pages = first.pagination?.totalPages;
  if (!Number.isInteger(pages) || pages < 2 || pages > 100) throw new Error("Invalid schedule pagination");
  const byId = new Map(first.data.map((row) => [row.id, row]));
  for (let page = 2; page <= pages; page++) {
    const next = await findSailings(query, page, signal);
    if (next.done === false || next.pagination?.total !== expected) throw new Error("Schedule snapshot changed");
    for (const row of next.data) byId.set(row.id, row);
  }
  if (byId.size !== expected) throw new Error("Schedule snapshot is incomplete");
  return [...byId.values()];
}

function schedulePoll(query) {
  if (Date.now() >= pollDeadline) {
    polling.value = false;
    queryError.value = "partialError";
    return;
  }
  polling.value = true;
  pollTimer = window.setTimeout(() => void loadResults(query, { background: true }), 6000);
}

function stopRequests() {
  window.clearTimeout(pollTimer);
  scheduleRequest?.abort();
}
</script>

<style scoped>
.sailing-page {
  --el-color-primary: var(--color-accent);
  --el-color-primary-light-9: var(--color-accent-soft);
  container-type: inline-size;
  min-height: 100dvh;
  background: var(--color-background);
  color: var(--color-foreground);
}

.sailing-header {
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
  box-shadow: var(--shadow-sm);
}

.sailing-header-content,
.sailing-main {
  width: min(1280px, calc(100% - 48px));
  margin-inline: auto;
}

.sailing-header-content,
.sailing-brand,
.sailing-nav,
.sailing-page-heading,
.sailing-heading-copy,
.sailing-refresh,
.sailing-search-actions,
.sailing-search-options,
.sailing-range,
.sailing-results-heading {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.sailing-header-content,
.sailing-page-heading,
.sailing-search-actions,
.sailing-results-heading {
  justify-content: space-between;
}

.sailing-header-content {
  min-height: 72px;
}

.sailing-brand {
  color: var(--color-primary);
  font-size: 17px;
  letter-spacing: -0.025em;
}

.sailing-brand-mark,
.sailing-heading-icon {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  background: var(--color-accent-soft);
  border: 1px solid var(--color-border);
  color: var(--color-accent);
  border-radius: var(--radius-control);
}

.sailing-brand-mark {
  width: 40px;
  height: 40px;
}

.sailing-header a {
  text-decoration: none;
}

.sailing-nav {
  gap: var(--space-4);
}

.sailing-nav a {
  color: var(--color-secondary);
  font-weight: 600;
}

.sailing-nav a:hover {
  color: var(--color-accent);
}

.sailing-main {
  padding-block: clamp(24px, 3.5vw, 48px);
}

.sailing-page--embedded {
  min-height: 0;
  background: transparent;
}

.sailing-page--embedded .sailing-main {
  width: 100%;
  padding-block: 0;
}

.sailing-page-heading {
  align-items: flex-end;
  margin-bottom: var(--space-5);
}

.sailing-heading-copy {
  gap: var(--space-4);
}

.sailing-heading-icon {
  width: 54px;
  height: 54px;
  font-size: 25px;
}

.sailing-page-heading h1 {
  margin: 0;
  font-size: clamp(26px, 3vw, 38px);
  line-height: 1.16;
  letter-spacing: -0.03em;
}

.sailing-page-heading p {
  margin: 6px 0 0;
  color: var(--color-muted);
}

.sailing-refresh {
  flex-wrap: wrap;
  color: var(--color-muted);
}

.sailing-panel {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  box-shadow: var(--shadow-card);
  padding: clamp(14px, 2vw, 24px);
  min-width: 0;
}

.sailing-search {
  border-top: 3px solid var(--color-accent);
}

.sailing-fields {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) auto minmax(0, 1.1fr) repeat(2, minmax(0, 0.8fr));
  grid-template-areas: "origin swap destination first last";
  gap: var(--space-3);
  align-items: end;
}

.sailing-origin { grid-area: origin; }
.sailing-swap { grid-area: swap; }
.sailing-destination { grid-area: destination; }
.sailing-from { grid-area: first; }
.sailing-to { grid-area: last; }

.sailing-swap {
  width: 40px;
  height: 40px;
  color: var(--color-accent);
  background: var(--color-accent-soft);
}

.sailing-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.sailing-field label,
.sailing-range label {
  color: var(--color-secondary);
  font-weight: 650;
}

.sailing-field :deep(.el-date-editor) {
  width: 100%;
}

.sailing-search-actions {
  flex-wrap: wrap;
  margin-top: var(--space-4);
}

.sailing-search-options {
  gap: var(--space-5);
  flex-wrap: wrap;
}

.sailing-range .el-select {
  width: 138px;
}

.sailing-field-error {
  margin-block: 10px 0;
  color: var(--color-destructive);
}

.sailing-recent {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-4);
}

.sailing-recent h2,
.sailing-recent button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}

.sailing-recent h2 {
  margin: 0 4px 0 0;
  color: var(--color-secondary);
}

.sailing-recent button {
  flex-wrap: wrap;
  min-height: 32px;
  padding: 4px 9px;
  color: var(--color-secondary);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-control);
}

.sailing-recent button:hover {
  color: var(--color-accent);
  border-color: var(--color-accent);
}

.sailing-results {
  margin-top: var(--space-5);
}

.sailing-results-heading {
  align-items: flex-start;
}

.sailing-results-heading h2 {
  margin: 0;
  font-size: 21px;
}

.sailing-route-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin-top: 4px;
  color: var(--color-secondary);
}

.sailing-route-line .el-icon {
  vertical-align: middle;
  color: var(--color-accent);
}

.sailing-route-line time,
.sailing-count {
  font-variant-numeric: tabular-nums;
}

.sailing-route-line time {
  color: var(--color-muted);
  font-size: 13px;
}

.sailing-count {
  flex-shrink: 0;
  color: var(--color-accent-hover);
  background: var(--color-accent-soft);
  border-radius: var(--radius-control);
  padding: 4px 10px;
  font-weight: 650;
}

.sailing-note {
  margin: var(--space-3) 0;
  padding: 8px 12px;
  border-radius: var(--radius-control);
}

.sailing-note--progress { color: var(--color-accent-hover); background: var(--color-accent-soft); }
.sailing-note--warning { color: var(--color-warning); background: var(--color-warning-soft); }
.sailing-note--error { color: var(--color-destructive); background: var(--color-destructive-soft); }
.sailing-note .el-button { margin-inline-start: 8px; }

.sailing-providers,
.sailing-extra-routes details,
.sailing-empty {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-control);
  background: var(--color-surface-subtle);
}

.sailing-providers,
.sailing-extra-routes {
  margin-block: var(--space-4);
}

.sailing-providers summary,
.sailing-extra-routes summary {
  padding: 8px 12px;
  cursor: pointer;
  font-weight: 650;
  color: var(--color-secondary);
}

.sailing-provider-body {
  padding: 0 12px 8px;
}

.sailing-providers summary small {
  margin-inline-start: 6px;
  color: var(--color-muted);
  font-weight: 400;
}

.sailing-provider-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
  gap: var(--space-2);
  padding: 0;
  margin: 0;
  list-style: none;
}

.sailing-provider-grid li {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px 7px;
  padding: 6px 8px;
  border-radius: var(--radius-control);
  border: 1px solid var(--color-border);
  color: var(--color-secondary);
  background: var(--color-surface);
  font-size: 12px;
}

.sailing-provider-grid li[data-status="success"],
.sailing-provider-grid li[data-status="cached"] { color: var(--color-success); background: var(--color-success-soft); }
.sailing-provider-grid li[data-status="fetching"],
.sailing-provider-grid li[data-status="pending"] { color: var(--color-accent-hover); background: var(--color-accent-soft); }
.sailing-provider-grid li[data-status="unavailable"],
.sailing-provider-grid li[data-status="error"] { color: var(--color-warning); background: var(--color-warning-soft); }
.sailing-provider-notice { flex-basis: 100%; }

.sailing-extra-routes {
  display: grid;
  gap: var(--space-2);
}

.sailing-extra-routes details {
  min-width: 0;
}

.sailing-empty {
  display: grid;
  place-items: center;
  padding: 28px 12px;
  margin-top: var(--space-3);
  color: var(--color-muted);
  text-align: center;
}

.sailing-empty .el-icon {
  color: var(--color-accent);
  font-size: 22px;
}

.sailing-empty p {
  margin: 8px 0 0;
}

@container (max-width: 850px) {
  .sailing-fields {
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    grid-template-areas: "origin swap destination" "first . last";
  }
}

@container (max-width: 600px) {
  .sailing-header-content,
  .sailing-main {
    width: calc(100% - 24px);
  }

  .sailing-header-content,
  .sailing-page-heading {
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
  }

  .sailing-header-content {
    padding-block: 8px;
  }

  .sailing-nav { flex-wrap: wrap; gap: 10px; }
  .sailing-heading-icon { width: 42px; height: 42px; font-size: 20px; }
  .sailing-heading-copy { align-items: flex-start; gap: 9px; }
  .sailing-refresh { margin-top: 6px; }
  .sailing-fields {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-areas: "origin origin" "destination destination" "first last";
    position: relative;
  }

  .sailing-swap {
    position: absolute;
    top: 18px;
    right: 0;
    width: 30px;
    height: 30px;
  }

  .sailing-origin,
  .sailing-destination { margin-inline-end: 42px; }
  .sailing-search-options { gap: 6px 12px; }
  .sailing-search-actions > .el-button { width: 100%; }
  .sailing-recent button { max-width: 100%; text-align: start; }
  .sailing-provider-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
