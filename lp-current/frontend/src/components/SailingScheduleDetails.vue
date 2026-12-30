<template>
  <el-drawer
    v-model="open"
    :title="copy.scheduleDetails"
    size="min(100vw, 560px)"
    append-to-body
    header-class="sailing-drawer-header"
    body-class="sailing-drawer-body"
    footer-class="sailing-drawer-footer"
  >
    <article v-if="schedule" class="sailing-detail" data-i18n-ignore>
      <header class="sailing-detail-overview">
        <div class="sailing-detail-carrier">
          <el-icon aria-hidden="true"><Ship /></el-icon>
          <span>{{ schedule.carrier || schedule.carrierCode || missing }}</span>
          <el-tag :type="schedule.direct === true ? 'success' : 'info'" effect="plain" round>{{ routingLabel }}</el-tag>
        </div>
        <h3>{{ joinVoyage(schedule.vesselName, schedule.voyageNumber) || missing }}</h3>
        <p v-if="schedule.serviceName">{{ schedule.serviceName }}</p>
      </header>

      <section class="sailing-detail-section">
        <h3>{{ copy.itinerary }}</h3>
        <p class="sailing-detail-hint">{{ copy.itineraryTime }}</p>
        <ol class="sailing-detail-itinerary">
          <li v-for="(stop, index) in itinerary" :key="index" class="sailing-detail-stop">
            <span class="sailing-detail-marker" aria-hidden="true"><el-icon><Location /></el-icon></span>
            <div class="sailing-detail-stop-heading">
              <div>
                <span class="sailing-detail-stop-role">{{ stop.role }}</span>
                <h4>{{ displayPort(stop.name, stop.code) || missing }}</h4>
              </div>
              <a
                v-if="stop.name || stop.code"
                class="sailing-detail-map"
                :href="portMapUrl(stop.name || stop.code)"
                :aria-label="copy.portMapAria(displayPort(stop.name, stop.code))"
                target="_blank"
                rel="noopener noreferrer"
              >{{ copy.portMap }}</a>
            </div>
            <dl v-if="stop.fields.length" class="sailing-detail-grid">
              <div v-for="field in stop.fields" :key="field.label">
                <dt>{{ field.label }}</dt>
                <dd>
                  {{ field.value || missing }}
                  <small v-if="field.dateOnly && field.value">{{ copy.dateOnly }}</small>
                </dd>
              </div>
            </dl>
          </li>
        </ol>
      </section>

      <section class="sailing-detail-section">
        <h3>{{ copy.deadlines }}</h3>
        <dl class="sailing-detail-grid">
          <div v-for="field in deadlines" :key="field.label">
            <dt>{{ field.label }}</dt>
            <dd>
              {{ field.value || missing }}
              <small v-if="field.dateOnly && field.value">{{ copy.dateOnly }}</small>
            </dd>
          </div>
        </dl>
      </section>

      <section v-if="information.length" class="sailing-detail-section">
        <h3>{{ copy.scheduleInfo }}</h3>
        <dl class="sailing-detail-grid">
          <div v-for="field in information" :key="field.label">
            <dt>{{ field.label }}</dt>
            <dd>{{ field.value }}</dd>
          </div>
        </dl>
      </section>
    </article>

    <template #footer>
      <div v-if="schedule" class="sailing-detail-actions" data-i18n-ignore>
        <el-button :icon="favorite ? StarFilled : Star" :aria-pressed="favorite" @click="emit('toggle-favorite', schedule)">
          {{ favorite ? copy.removeFavorite : copy.addFavorite }}
        </el-button>
        <el-button :icon="Switch" :aria-pressed="comparing" @click="emit('toggle-compare', schedule)">
          {{ comparing ? copy.removeCompare : copy.addCompare }}
        </el-button>
        <el-button type="primary" :icon="Download" @click="downloadSchedule">{{ copy.exportJson }}</el-button>
      </div>
    </template>
  </el-drawer>
</template>

<script setup>
import { computed } from "vue";
import { Download, Location, Ship, Star, StarFilled, Switch } from "@element-plus/icons-vue";
import { currentLocale } from "../i18n";
import { sailingScheduleDetailMessages } from "../i18n/sailingScheduleDetailMessages.js";

const open = defineModel({ type: Boolean, default: false });
const props = defineProps({
  schedule: { type: Object, default: null },
  favorite: Boolean,
  comparing: Boolean
});
const emit = defineEmits(["toggle-favorite", "toggle-compare"]);
const missing = "—";

const copy = computed(() => sailingScheduleDetailMessages[currentLocale.value]);

const routingLabel = computed(() => {
  const row = props.schedule;
  const labels = copy.value;
  if (row?.direct === true) return labels.direct;
  if (row?.direct === false) return Number.isFinite(row.stopCount) ? labels.stops(row.stopCount) : labels.transfer;
  return labels.routingUnknown;
});

const itinerary = computed(() => {
  const row = props.schedule;
  if (!row) return [];
  const labels = copy.value;
  const reported = Array.isArray(row.routeNodes) ? row.routeNodes : [];
  const origin = reported.find((node) => node?.type === "origin");
  const destination = reported.find((node) => node?.type === "destination");
  const transfers = Array.isArray(row.transitPorts) && row.transitPorts.length
    ? row.transitPorts
    : reported.filter((node) => node?.type === "transit");

  return [
    {
      role: labels.origin,
      name: row.originPort || origin?.portName,
      code: row.originPortCode || origin?.portCode,
      fields: [
        timeField(labels.departure, row.etd || nodeTime(origin), row.etdTimeKnown),
        { label: labels.terminal, value: row.terminal || origin?.terminal }
      ]
    },
    ...transfers.map((port) => ({
      role: labels.transfer,
      name: port.portName,
      code: port.portCode,
      fields: [
        timeField(labels.transferArrival, port.arrivalTime || nodeTime(port)),
        timeField(labels.transferDeparture, port.departureTime),
        { label: labels.terminalName, value: port.terminal },
        { label: labels.waitingTime, value: Number.isFinite(port.waitingHours) ? labels.hours(port.waitingHours) : "" },
        { label: labels.nextVesselVoyage, value: joinVoyage(port.nextVesselName, port.nextVoyageNumber) }
      ].filter(({ value }) => value)
    })),
    {
      role: labels.destination,
      name: row.destinationPort || destination?.portName,
      code: row.destinationPortCode || destination?.portCode,
      fields: [
        timeField(labels.arrival, row.eta || nodeTime(destination), row.etaTimeKnown),
        { label: labels.destinationTerminal, value: row.destinationTerminal || destination?.terminal }
      ]
    }
  ];
});

const deadlines = computed(() => {
  const row = props.schedule;
  const labels = copy.value;
  if (!row) return [];
  const cutoffTimeKnown = row.source ? row.source !== "OOCL_LIVE_QUERY" : row.carrierCode !== "OOCL";
  return [
    timeField(labels.siCutoff, row.siCutOffTime),
    timeField(labels.cutoff, row.cutOffTime, cutoffTimeKnown),
    timeField(labels.availableTime, row.availableTime)
  ];
});

const information = computed(() => {
  const row = props.schedule;
  if (!row) return [];
  const labels = copy.value;
  const departure = timeField(labels.departure, row.etd, row.etdTimeKnown).value;
  const arrival = timeField(labels.arrival, row.eta, row.etaTimeKnown).value;
  const originalDeparture = timeField(labels.originalDeparture, row.originalEtd, row.etdTimeKnown).value;
  const originalArrival = timeField(labels.originalArrival, row.originalEta, row.etaTimeKnown).value;
  const duration = Number.isFinite(row.transitDays)
    ? [labels.days(row.transitDays), row.transitDaysBasis || (row.transitDays === 0 ? labels.reportedWholeDays : "")].filter(Boolean).join(" · ")
    : "";
  return [
    { label: labels.routeName, value: row.routeName },
    { label: labels.cargoType, value: row.cargoNature },
    { label: labels.duration, value: duration },
    { label: labels.source, value: row.sourceDescription || sourceLabel(row, labels) },
    { label: labels.acquiredAt, value: acquisitionTime(row.lastUpdated) },
    { label: labels.originalDeparture, value: originalDeparture !== departure ? originalDeparture : "" },
    { label: labels.originalArrival, value: originalArrival !== arrival ? originalArrival : "" },
    { label: labels.terminalRemark, value: row.terminalRemark }
  ].filter(({ value }) => value);
});

function timeField(label, value, timeKnown = true) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(value)) return { label, value: "" };
  const dateOnly = timeKnown === false || !/[T ]\d{2}:\d{2}/.test(value);
  return { label, value: value.slice(0, dateOnly ? 10 : 16).replace("T", " "), dateOnly };
}

function nodeTime(node) {
  if (!node?.date) return "";
  return node.time ? `${node.date}T${node.time}` : node.date;
}

function joinVoyage(vessel, voyage) {
  return [vessel, voyage].filter(Boolean).join(" / ");
}

function displayPort(name, code) {
  return name && code && name !== code ? `${name} (${code})` : name || code;
}

function portMapUrl(port) {
  return `https://www.openstreetmap.org/search?${new URLSearchParams({ query: port })}`;
}

function sourceLabel(row, labels) {
  if (row.source === "MANUAL") return labels.manualSource;
  if (row.source === "SEED") return labels.seedSource;
  const carrier = row.carrier || row.carrierCode;
  return carrier && row.source?.endsWith("_LIVE_QUERY") ? labels.carrierSite(carrier) : "";
}

function acquisitionTime(value) {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "";
  return new Intl.DateTimeFormat(currentLocale.value, {
    timeZone: "Asia/Shanghai",
    dateStyle: "medium",
    timeStyle: "medium",
    hourCycle: "h23"
  }).format(timestamp);
}

function downloadSchedule() {
  const row = props.schedule;
  if (!row) return;
  const href = URL.createObjectURL(new Blob([JSON.stringify(row, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  const id = String(row.id || "sailing").replace(/[^\w-]/g, "_");
  link.download = `${id}-schedule.json`;
  link.href = href;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 500);
}
</script>

<style scoped>
:global(.sailing-drawer-header),
:global(.sailing-drawer-footer) {
  padding: var(--space-4) var(--space-5);
  background: var(--color-surface);
}

:global(.sailing-drawer-header) {
  margin-bottom: 0;
  border-bottom: 1px solid var(--color-border);
}

:global(.sailing-drawer-body) {
  padding: var(--space-4) var(--space-5);
  background: var(--color-background);
}

:global(.sailing-drawer-footer) {
  border-top: 1px solid var(--color-border);
}

.sailing-detail {
  display: grid;
  gap: var(--space-4);
  overflow-wrap: anywhere;
}

.sailing-detail-overview,
.sailing-detail-section {
  min-width: 0;
  padding: var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  background: var(--color-surface);
  box-shadow: var(--shadow-sm);
}

.sailing-detail-overview {
  border-top: 3px solid var(--color-accent);
}

.sailing-detail-carrier,
.sailing-detail-stop-heading {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.sailing-detail-carrier {
  color: var(--color-secondary);
  font-weight: 600;
}

.sailing-detail-carrier .el-icon {
  color: var(--color-accent);
}

.sailing-detail-carrier .el-tag {
  margin-inline-start: auto;
}

.sailing-detail h3,
.sailing-detail h4 {
  margin: 0;
  line-height: 1.4;
}

.sailing-detail-overview h3 {
  margin-top: var(--space-3);
  font-size: 1.3rem;
}

.sailing-detail-overview p,
.sailing-detail-hint {
  margin: var(--space-1) 0 0;
  color: var(--color-muted);
}

.sailing-detail-itinerary {
  display: grid;
  gap: var(--space-4);
  padding: 0;
  margin: var(--space-4) 0 0;
  list-style: none;
}

.sailing-detail-stop {
  position: relative;
  min-width: 0;
  padding-left: 36px;
}

.sailing-detail-stop:not(:last-child)::after {
  position: absolute;
  inset: 26px auto calc(-1 * var(--space-4)) 12px;
  width: 1px;
  background: var(--color-border-strong);
  content: "";
}

.sailing-detail-marker {
  position: absolute;
  top: 1px;
  left: 0;
  display: grid;
  width: 26px;
  height: 26px;
  place-items: center;
  border-radius: var(--radius-pill);
  color: var(--color-accent);
  background: var(--color-accent-soft);
}

.sailing-detail-stop-heading {
  align-items: flex-start;
  justify-content: space-between;
}

.sailing-detail-stop-role {
  display: block;
  color: var(--color-muted);
  font-size: 0.78rem;
}

.sailing-detail-map {
  flex: none;
  color: var(--color-accent);
  font-size: 0.82rem;
  font-weight: 600;
  text-underline-offset: 2px;
}

.sailing-detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2) var(--space-4);
  margin: var(--space-3) 0 0;
  color: var(--color-secondary);
}

.sailing-detail-grid dt,
.sailing-detail-grid small {
  color: var(--color-muted);
  font-size: 0.8rem;
}

.sailing-detail-grid dd {
  margin: 2px 0 0;
  font-variant-numeric: tabular-nums;
}

.sailing-detail-grid small {
  display: block;
}

.sailing-detail-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-2);
}

.sailing-detail-actions .el-button {
  margin: 0;
}

@media (max-width: 480px) {
  :global(.sailing-drawer-header),
  :global(.sailing-drawer-body),
  :global(.sailing-drawer-footer) {
    padding-inline: var(--space-4);
  }
}
</style>
