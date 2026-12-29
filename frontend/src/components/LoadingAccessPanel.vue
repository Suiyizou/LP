<script setup>
import { defineAsyncComponent, computed, nextTick, ref, useId, watch, onBeforeUnmount, onMounted } from 'vue';
import { accessMessage } from '../i18n/loadingAccessText.js';
import { loadingPanelText } from '../i18n/loadingPanelText.js';

import { forkliftCopy } from '../i18n/forkliftText.js';
const ForkliftPlayer = defineAsyncComponent(() => import('./ForkliftPlayer.vue'));
const playing = ref(false);
const props = defineProps({
  plan: { type: Object, required: true },
  settings: { type: Object, default: () => ({}) },
  locale: { type: String, default: 'zh-CN' },
  rail: Boolean,
  boxIndex: Number,
});
const emit = defineEmits(['update:settings']);
const t = computed(() => loadingPanelText[props.locale] || loadingPanelText['zh-CN']);
const id = useId();
const active = ref(0);
const focusIssue = ref(null);
const expandIssues = ref(false);
const list = ref(null);
const manifest = ref(null);
const wrapper = ref(null);
const wide = ref(false);
const listVisible = ref(false);
let observer;
function toggleList() {
  listVisible.value = manifest.value?.open;
  nextTick(keepInView);
}
onMounted(() => {
  if (!wrapper.value || typeof ResizeObserver === 'undefined') return;
  observer = new ResizeObserver(([entry]) => {
    wide.value = entry.contentRect.width >= 856;
  });
  observer.observe(wrapper.value);
});
onBeforeUnmount(() => observer?.disconnect());
const plan = computed(() => props.plan);
const left = computed(() => plan.value.doorEnd === 'min');
const fields = [
  'doorWidthCm',
  'doorHeightCm',
  'truckWidthCm',
  'truckHeightCm',
  'truckLengthCm',
  'capacityKg',
  'liftHeightCm',
  'travelLiftCm',
  'sideClearanceCm',
  'forkLengthCm',
  'shiftCm',
  'approachCm',
  'doorReserveCm',
];
const isDoor = (key) => key === 'doorWidthCm' || key === 'doorHeightCm';
function setField(key, value) {
  const val = key === 'doorEnd' || value === '' ? value : Number(value);
  emit('update:settings', { ...props.settings, [key]: val });
}
function fmt(v, digits = 2) {
  return Number.isFinite(v) ? v.toLocaleString('en-US', { maximumFractionDigits: digits }) : '—';
}
const reference = (index) => 'P' + String(index + 1).padStart(3, '0');
const name = (unit) => unit?.name || t.value.unit;
const units = computed(() => new Map((plan.value.units || []).map((item) => [item.index, item])));
const issues = computed(() => plan.value.issues || []);
const canReplay = computed(() => import.meta.env.VITE_FORKLIFT_PREVIEW === '1' && Boolean(plan.value.units.length)
  && !issues.value.some(i => ['narrowFork','special','grouped','empty','batch'].includes(i.code))
  && (plan.value.steps?.length || (plan.value.status === 'blocked' &&
    issues.value.every(i => i.severity !== 'blocked' ||
       ['cycle','motion','truckHeight','doorWidth','truckWidth','doorHeight','roof','forkWall'].includes(i.code)))));
const steps = computed(() => (plan.value.status !== 'blocked' ? plan.value.steps || [] : []));
const total = computed(() => steps.value.length);
const current = computed(() => steps.value[active.value]);
const selected = computed(() => units.value.get(current.value?.index));
const targetDistance = computed(() => {
  const u = selected.value;
  return u && (left.value ? u.x : plan.value.lengthCm - u.x - u.l);
});
const orders = computed(() => new Map(steps.value.map((step) => [step.index, step.order])));
const problemIds = computed(() => {
  const issue =
    focusIssue.value == null
      ? issues.value.find((item) => Number.isInteger(item.index))
      : issues.value[focusIssue.value];
  return [issue?.index, issue?.otherIndex].filter(Number.isInteger);
});
const stage = (unit) => {
  if (!current.value) return problemIds.value.includes(unit.index) ? 'issue' : 'other';
  const order = orders.value.get(unit.index);
  return order === current.value.order ? 'current' : order < current.value.order ? 'loaded' : 'pending';
};
const markers = computed(() => {
  const p = plan.value;
  if (!(p.lengthCm > 0 && p.widthCm > 0) || units.value.size > 1500) return null;
  // Draw actual projected dimensions, never the reserved clearance envelope.
  const scale = 730 / p.lengthCm;
  const w = p.widthCm * scale;
  const aperture = Math.min(w, p.doorWidthCm > 0 ? p.doorWidthCm * scale : w);
  const groups = { pending: [], loaded: [], current: [], issue: [], other: [] };
  for (const u of units.value.values()) {
    if (![u.x, u.y, u.z, u.l, u.w].every(Number.isFinite)) continue;
    const state = stage(u);
    const order = orders.value.get(u.index);
    groups[state].push({
      x: u.x * scale,
      y: u.y * scale,
      l: u.l * scale,
      w: u.w * scale,
      z: u.z,
      unit: u,
      order,
      state,
    });
  }
  // In the plan view identical footprints share a label. A click on a
  // pending stack advances to its lowest unplaced unit first.
  groups.pending.sort((a, b) => b.order - a.order);
  groups.loaded.sort((a, b) => a.z - b.z);
  for (const group of [groups.loaded, groups.pending, groups.issue, groups.current]) {
    const byFootprint = new Map();
    for (const piece of group) {
      const key = [piece.x, piece.y, piece.l, piece.w].join('/');
      const label = piece.state === 'issue' ? reference(piece.unit.index) : String(piece.order);
      const previous = byFootprint.get(key);
      const combined = piece.state === 'pending' ? label + '/' + previous : previous + '/' + label;
      piece.label = previous && combined.length * 14 + 8 <= piece.l ? combined : label;
      byFootprint.set(key, piece.label);
    }
  }
  const pieces = [...groups.other, ...groups.pending, ...groups.loaded, ...groups.issue, ...groups.current];
  const s = current.value,
    u = selected.value;
  let path = null;
  if (u && [s.pathY0, s.pathY1, s.truckYCm].every(Number.isFinite)) {
    const near = (left.value ? u.x : u.x + u.l) * scale;
    const start = left.value ? 0 : 730;
    const dir = left.value ? 1 : -1;
    const y = Math.max(0, s.pathY0 * scale);
    const y2 = Math.min(w, s.pathY1 * scale);
    path = {
      x: Math.min(start, near),
      y,
      width: Math.abs(near - start),
      height: Math.max(0, y2 - y),
      cy: s.truckYCm * scale,
      x1: start - dir * 26,
      x2: near - dir * 4,
    };
  }
  return { w, door: left.value ? 0 : 730, head: left.value ? 730 : 0, gap: (w - aperture) / 2, pieces, path };
});
function labelY(piece) {
  const cy = piece.y + piece.w / 2;
  const arrow = markers.value.path;
  if (!arrow || piece.state !== 'pending' || Math.abs(cy - arrow.cy) > 17) return cy;
  if (piece.x + piece.l / 2 < arrow.x || piece.x + piece.l / 2 > arrow.x + arrow.width) return cy;
  return cy + (piece.w >= 52 ? Math.min(piece.w / 4, 24) * (arrow.cy > cy ? -1 : 1) : 0);
}
function keepInView() {
  if (!manifest.value?.open || !list.value) return;
  const row = list.value.querySelector('[aria-current="step"]');
  if (!row) return;
  const container = list.value,
    bounds = container.getBoundingClientRect(),
    rect = row.getBoundingClientRect();
  if (rect.top < bounds.top) container.scrollTop += rect.top - bounds.top;
  if (rect.bottom > bounds.bottom) container.scrollTop += rect.bottom - bounds.bottom;
}
function goto(step) {
  if (!Number.isInteger(step) || step < 1 || step > total.value) return;
  active.value = step - 1;
  nextTick(keepInView);
}
function locate(n) {
  focusIssue.value = n;
  const order = orders.value.get(issues.value[n]?.index);
  if (order) goto(order);
}
watch([plan, () => props.boxIndex], () => {
  playing.value = false;
  active.value = 0;
  focusIssue.value = null;
  expandIssues.value = false;
  if (list.value) list.value.scrollTop = 0;
});
</script>
<template>
  <section
    v-if="plan"
    ref="wrapper"
    class="loading-access"
    :data-status="plan.status"
    data-i18n-ignore
    :aria-label="t.title"
  >
    <div class="access-head">
      <h3>
        <svg
          viewBox="0 0 24 24"
          width="21"
          height="21"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M2 17v-6h3V4h6l3 7v6M5 11h9M8 17h2m7-14v15h5" />
          <circle cx="5" cy="17" r="2.3" />
          <circle cx="12.4" cy="17" r="2.3" />
        </svg>
        {{ t.title }}
        <small v-if="boxIndex">{{ t.box }} {{ boxIndex }}</small>
      </h3>
      <div class="access-simulation">
        <span class="access-status" role="status">{{ t[plan.status] }}</span>
        <button v-if="canReplay" type="button" class="access-launch" @click="playing=true">
          <svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M4 2.5v15l13-7.5z"/></svg>
          {{ plan.status==='blocked' ? forkliftCopy(locale).diagnose : forkliftCopy(locale).open }}
        </button>
      </div>
      <ForkliftPlayer v-if="playing" :initial="active" :plan="plan" :locale="locale" :rail="rail" :box-index="boxIndex" @close="playing=false" />
    </div>

    <details class="access-settings">
      <summary>
        {{ t.config }}
        <span
          >{{ rail ? t.railFixed : left ? t.fromLeft : t.fromRight }} · {{ fmt(plan.doorWidthCm) }} ×
          {{ fmt(plan.doorHeightCm) }} cm</span
        >
      </summary>
      <div class="access-fields">
        <label
          >{{ t.doorEnd }}
          <select
            name="doorEnd"
            :disabled="rail"
            :value="left ? 'min' : 'max'"
            @change="setField('doorEnd', $event.target.value)"
          >
            <option value="max">{{ t.max }}</option>
            <option value="min">{{ t.min }}</option>
          </select>
        </label>
        <label v-for="key in fields" :key="key">
          {{ t[key] }} · {{ key === 'capacityKg' ? 'kg' : 'cm' }}
          <input
            type="number"
            :name="key"
            :disabled="rail && isDoor(key)"
            :min="key === 'shiftCm' ? 0 : 0.001"
            step="any"
            :value="rail && isDoor(key) ? plan[key] : (settings[key] ?? '')"
            :placeholder="
              isDoor(key) && plan[key] > 0
                ? fmt(plan[key])
                : key === 'shiftCm'
                  ? t.noShift
                  : key === 'doorReserveCm'
                    ? t.reserveHint
                    : t.actual
            "
            @input="setField(key, $event.target.value)"
          />
        </label>
      </div>
      <p>{{ t.configTip }} {{ t.notice }}</p>
    </details>
    <div class="access-issues" v-if="issues.length || !total" :class="{ expanded: expandIssues }">
      <strong v-if="!total">{{ plan.status === 'blocked' ? t.stop : t.noPlan }}</strong>
      <button
        type="button"
        v-if="issues.length > 1"
        :aria-expanded="expandIssues"
        @click="expandIssues = !expandIssues"
        class="access-issue-toggle"
      >
        {{ expandIssues ? t.issueHide : t.issueMore }} ({{ issues.length }})
      </button>
      <div class="access-messages">
        <template v-for="(item, n) in expandIssues ? issues : issues.slice(0, 1)" :key="n">
          <button
            type="button"
            v-if="units.has(item.index)"
            :aria-pressed="n === focusIssue"
            @click="locate(n)"
          >
            {{ accessMessage(item, locale) }} ↘
          </button>
          <span v-else>{{ accessMessage(item, locale) }}</span>
        </template>
      </div>
    </div>

    <div class="access-body" v-if="markers?.pieces.length || total" :class="{ 'no-steps': !total }">
      <div class="access-plan" v-if="markers?.pieces.length">
        <div class="access-map">
          <div class="access-direction">
            <span :class="{ gate: left }">{{ left ? t.door : t.head }}</span>
            <strong v-if="left">{{ t.fromLeft }} ⟶</strong>
            <strong v-else>⟵ {{ t.fromRight }}</strong>
            <span :class="{ gate: !left }">{{ left ? t.head : t.door }}</span>
          </div>
          <svg
            class="access-view"
            :viewBox="'-47 -9 824 ' + (markers.w + 18)"
            role="img"
            :aria-label="t.plan + ' · ' + (left ? t.fromLeft : t.fromRight)"
          >
            <defs>
              <marker
                :id="'arrow-' + id"
                viewBox="0 0 10 10"
                markerWidth="5"
                markerHeight="5"
                refX="9"
                refY="5"
                orient="auto"
              >
                <path d="M0 0L10 5 0 10Z" fill="#1457ae" />
              </marker>
              <pattern :id="'grid-' + id" width="24" height="24" patternUnits="userSpaceOnUse">
                <rect width="24" height="24" fill="#fff" />
                <path d="M24 0H0V24" fill="none" stroke="#dfe8f5" stroke-width="1" />
              </pattern>
            </defs>
            <rect width="730" :height="markers.w" :fill="'url(#grid-' + id + ')'" />
            <g
              v-for="piece of markers.pieces"
              :key="piece.unit.index"
              :class="['access-piece', piece.state]"
              @click="goto(piece.order)"
            >
              <title>
                {{ piece.order ? t.step + ' ' + piece.order + ' · ' : '' }}{{ reference(piece.unit.index) }} ·
                {{ name(piece.unit) }} · {{ fmt(piece.unit.weightKg) }} kg
              </title>
              <rect :x="piece.x" :y="piece.y" :width="piece.l" :height="piece.w" stroke-width="2" />
              <text
                v-if="piece.label && piece.l >= piece.label.length * 14 + 8 && piece.w >= 28"
                :x="piece.x + piece.l / 2"
                :y="labelY(piece)"
                text-anchor="middle"
                dy=".35em"
              >
                {{ piece.label }}
              </text>
            </g>
            <g v-if="markers.path" pointer-events="none">
              <rect
                :x="markers.path.x"
                :y="markers.path.y"
                :width="markers.path.width"
                :height="markers.path.height"
                fill="#428df4"
                fill-opacity=".15"
                stroke="#367fe3"
                stroke-dasharray="7 6"
                stroke-width="2"
              />
            </g>
            <path
              :d="'M0 0H730 M0 ' + markers.w + 'H730 M' + markers.head + ' 0V' + markers.w"
              stroke="#385673"
              fill="none"
              stroke-width="4"
            />
            <g :transform="'translate(' + markers.door + ' 0)'">
              <path :d="'M0 0V' + markers.w" stroke="#cf7216" stroke-width="4" stroke-dasharray="10 6" />
              <path
                :d="
                  'M0 -3V' +
                  (markers.gap + 5) +
                  ' M0 ' +
                  (markers.w + 3) +
                  'V' +
                  (markers.w - markers.gap - 5)
                "
                stroke="#a15009"
                stroke-width="10"
              />
            </g>
            <path
              v-if="markers.path"
              :d="'M' + markers.path.x1 + ' ' + markers.path.cy + 'H' + markers.path.x2"
              stroke="#1457ae"
              stroke-width="4"
              fill="none"
              :marker-end="'url(#arrow-' + id + ')'"
              pointer-events="none"
            />
          </svg>
          <div class="access-key" v-if="total">
            <span class="loaded">{{ t.before }}</span
            ><span class="current">{{ t.here }}</span
            ><span class="pending">{{ t.later }}</span
            ><span class="route">{{ t.path }}</span>
          </div>
          <div v-else-if="problemIds.length" class="access-key">
            <span class="issue">{{ t.highlighted }}</span
            ><span class="pending">{{ t.other }}</span>
          </div>
        </div>
        <div class="access-controls" v-if="total">
          <button
            type="button"
            class="access-prev"
            :aria-label="t.previous"
            :title="t.previous"
            :disabled="active === 0"
            @click="goto(active)"
          >
            ‹
          </button>
          <span>{{ active + 1 }} / {{ total }}</span>
          <input
            class="access-step"
            type="range"
            min="1"
            :max="total"
            :value="active + 1"
            :aria-label="t.goto"
            :disabled="total === 1"
            @input="goto(Number($event.target.value))"
          />
          <button
            type="button"
            class="access-next"
            :aria-label="t.next"
            :title="t.next"
            :disabled="active === total - 1"
            @click="goto(active + 2)"
          >
            ›
          </button>
        </div>
      </div>
      <div class="access-info" v-if="selected">
        <div class="access-active" aria-live="polite" aria-atomic="true">
          <div class="access-now">
            <b>{{ reference(selected.index) }}</b
            ><strong>{{ name(selected) }}</strong
            ><span>{{ fmt(selected.weightKg) }} kg</span>
          </div>
          <div class="access-stats" :class="{ four: Number.isFinite(current.outsideLengthCm) }">
            <div>
              {{ t.position }}<strong>{{ fmt(targetDistance) }} cm</strong>
            </div>
            <div>
              {{ t.floor }}<strong>{{ fmt(selected.z) }} cm</strong>
            </div>
            <div>
              {{ t.clear
              }}<strong>{{
                Number.isFinite(current.travelZCm) ? fmt(current.travelZCm) + ' cm' : t.actual
              }}</strong>
            </div>
            <div v-if="Number.isFinite(current.outsideLengthCm)">
              {{ t.outside }}<strong>{{ fmt(current.outsideLengthCm) }} cm</strong>
            </div>
          </div>
          <div v-if="current.supportIndices?.length" class="access-support">
            {{ t.supportedBy }} · {{ current.supportIndices.map(reference).join(' / ') }}
          </div>
        </div>
        <details ref="manifest" class="access-manifest" :open="wide" @toggle="toggleList">
          <summary>
            {{ t.list }} <span>{{ total }}</span>
          </summary>
          <div v-if="listVisible" class="access-items" ref="list">
            <button
              v-for="s in steps"
              :key="s.index"
              :data-order="s.order"
              class="access-row"
              type="button"
              :aria-current="active + 1 === s.order ? 'step' : undefined"
              @click="goto(s.order)"
            >
              <b>{{ s.order }}</b>
              <span>{{ reference(s.index) }}</span>
              <strong>{{ name(units.get(s.index)) }}</strong>
              <span>{{ fmt(units.get(s.index)?.weightKg) }} kg</span>
            </button>
          </div>
        </details>
      </div>
    </div>
    <p class="access-note">{{ t.note }}</p>
  </section>
</template>
<style scoped src="./loadingAccessPanel.css"></style>
