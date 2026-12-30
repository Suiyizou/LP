<script setup>
import { railText as railLabel } from '../i18n/publicRailMessages.js'
const railText = key => railLabel(key, currentLocale.value)
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { canUse } from "../services/identityCenter.js";
import { currentLocale } from '../i18n';
import LoadingAccessPanel from './LoadingAccessPanel.vue';
import RailPrint from '../publicRail/RailPrint.vue';
import LoadingAccessPrint from './LoadingAccessPrint.vue';
import { defaultAccessSettings, planLoadingAccess } from '../services/loadingAccess.js';
import { accessMessage, loadingCopy, placementRef } from '../i18n/loadingAccessText.js';
import { railMessages } from '../i18n/railMessages.js';
import { takeRailManifest } from '../services/railHandoff.js';
import { calculatePacking, cancelPackingCalculation } from '../services/packingClient.js';
import {
  auditRailPlan,
  prepareRailPlan,
  railEquipment,
  railRow,
  railTypes,
  railSources,
} from '../services/railPlan.js';
import { RAIL_LIMITS } from '../utils/railBalance.js';

// Standalone build injects a local file picker and has no LP session or sea handoff.
const props = defineProps({ publicLimits: { type: Object, default: null } });
const RailScene = defineAsyncComponent(() => import('./RailScene.vue'));
const t = computed(() => railMessages[currentLocale.value] || railMessages['zh-CN']);
const examples = [
  [
    '40gp',
    [
      [0, 150, 110, 155, 1450, 6],
      [1, 120, 100, 130, 920, 6],
      [2, 100, 95, 110, 630, 2],
    ],
  ],
  ['20gp', [[3, 120, 100, 115, 900, 8]]],
  [
    '20gp',
    [
      [4, 280, 110, 145, 7500, 1],
      [5, 280, 110, 145, 1200, 1],
    ],
  ],
  ['20gp', [[6, 120, 100, 105, 2400, 8]]],
];
const transfer = props.publicLimits ? null : takeRailManifest();
const handoff = transfer?.rows ?? [];
const equipment = ref({ ...railEquipment(), gapCm: transfer?.gapCm ?? 1 }),
  rows = ref(handoff.map(railRow));
const source = ref(handoff.length ? 'copied' : 'demo');
const sourceLabel = computed(() => source.value === 'file' ? railText('importedList') : t.value[source.value]);
const selectedExample = ref(-1);
const active = ref(false),
  failed = ref(false),
  result = shallowRef(null),
  view = ref('top');
const shiftX = ref(0),
  shiftY = ref(0),
  checks = ref([]);
const plan = computed(() => {
  if (Number(equipment.value.gapCm) < 0.1) return { error: 'zeroGap' };
  const prepared = prepareRailPlan(equipment.value, rows.value);
  if (props.publicLimits && (rows.value.length > props.publicLimits.rows || prepared.quantity > props.publicLimits.pieces)) {
    return { error: 'publicLimit' };
  }
  return prepared;
});
const wide = computed(() => equipment.value.id === '20wide');
const referenceDimensions = computed(() => {
  const spec = railTypes.find((box) => box.id === equipment.value.id);
  return (
    !wide.value &&
    ['lengthCm', 'widthCm', 'heightCm', 'doorWidthCm', 'doorHeightCm'].every(
      (k) => spec[k] === equipment.value[k]
    )
  );
});
const specSize = (...values) =>
  values.every((v) => Number(v) > 0) ? values.join(' × ') + ' cm' : t.value.enterActual;
const rules = (u) =>
  [u.noRotate ? t.value.lock : t.value.upright, u.nonStack ? t.value.noTop : ''].filter(Boolean).join(' · ');
const details = computed(() =>
  result.value ? auditRailPlan(plan.value, result.value, shiftX.value, shiftY.value) : null
);
const accessSettings = ref(defaultAccessSettings());
const labels = computed(() => loadingCopy(currentLocale.value));
const railAccess = computed(() =>
  details.value?.units.length
    ? planLoadingAccess(plan.value.box, details.value.units, {
        ...accessSettings.value,
        doorEnd: 'max',
        referenceDoor:
          !wide.value &&
          ['doorWidthCm', 'doorHeightCm'].some(
            (key) =>
              Number(railTypes.find((box) => box.id === equipment.value.id)[key]) ===
              Number(equipment.value[key])
          ),
        baseBlocked: !details.value.pass,
        gapCm: equipment.value.gapCm,
        cargos: plan.value.payload.cargos,
      })
    : null
);
const canPrint = computed(
  () =>
    details.value?.pass &&
    railAccess.value?.status !== 'blocked' &&
    railAccess.value?.steps.length === details.value.units.length
);
const orderMap = computed(() => new Map((railAccess.value?.steps || []).map((s) => [s.index, s.order])));
const balance = computed(() => (details.value?.balance?.valid ? details.value.balance : null));
const issues = computed(() => {
  if (failed.value) return [t.value.failed];
  if (plan.value.error === 'publicLimit') {
    return [railText('keepEachListWithin') + props.publicLimits.rows + railText('rowsAnd') + props.publicLimits.pieces + railText('unitsLimit')];
  }
  if (plan.value.error)
    return [
      (plan.value.line ? t.value.row.replace('{n}', plan.value.line) + ' · ' : '') +
        t.value[plan.value.error],
    ];
  if (details.value?.pass && railAccess.value?.status === 'blocked')
    return [labels.value.blockedRail, accessMessage(railAccess.value.issues[0], currentLocale.value)];
  const keys = details.value?.issues ?? plan.value.problems;
  const b = balance.value;
  return [
    ...new Set(
      keys.map((k) => {
        if (k === 'geometry' && (shiftX.value || shiftY.value)) return t.value.bounds;
        if (k === 'lateral') return t.value[b.lateralMm > 0 ? 'leftFix' : 'rightFix'];
        if (k === 'half' || k === 'bogie')
          return t.value[(k === 'half' ? b.halfDiffKg : b.bogieDiffKg) > 0 ? 'frontFix' : 'backFix'];
        return t.value[k];
      })
    ),
  ];
});
const status = computed(() =>
  active.value ? 'calculating' : issues.value.length ? 'fail' : details.value?.pass ? 'pass' : 'pending'
);
const limits = computed(() => {
  const b = balance.value;
  const { lateralMm, differenceKg } = RAIL_LIMITS;
  return [
    ['lateral', b?.lateralMm, lateralMm, 'mm', b?.lateralOK],
    ['half', b?.halfDiffKg, differenceKg, 'kg', b?.halfOK],
    ['bogie', b?.bogieDiffKg, differenceKg, 'kg', b?.bogieOK],
  ].map(([key, value, max, unit, ok]) => {
    const side = key === 'lateral';
    const direction =
      Math.abs(value) < 1e-7
        ? t.value[side ? 'centered' : 'balanced']
        : side
          ? t.value[value > 0 ? 'right' : 'left']
          : t.value[value > 0 ? 'back' : 'front'] + ' ' + t.value.heavier;
    return { key, value, max, unit, ok, direction };
  });
});
const rowFields = [
  ['lengthCm', 'l'],
  ['widthCm', 'w'],
  ['heightCm', 'h'],
  ['weightKg', 'kg'],
  ['quantity', 'qty'],
];
const boxFields = [
  ...rowFields.slice(0, 3),
  ['doorWidthCm', 'doorW'],
  ['doorHeightCm', 'doorH'],
  ['payloadKg', 'rated'],
  ['grossKg', 'gross'],
  ['tareKg', 'tare'],
];
const usableKg = computed(() =>
  Math.min(equipment.value.payloadKg, equipment.value.grossKg - equipment.value.tareKg)
);
const fmt = (value, digits = 2) =>
  Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: digits }) : '—';
const fmtLimit = (metric) => {
  if (!Number.isFinite(metric.value)) return '—';
  const v = Math.abs(metric.value);
  if (Number(v.toFixed(2)) === metric.max) {
    if (Number(v.toFixed(6)) !== metric.max) return fmt(v, 6);
    if (!metric.ok) return '> ' + fmt(metric.max);
    if (v < metric.max - 1e-7) return '< ' + fmt(metric.max);
  }
  return fmt(v);
};
const diagram = computed(() => {
  const L = Number(equipment.value.lengthCm),
    W = Number(equipment.value.widthCm);
  const scale = Math.min(700 / L, 215 / W);
  const l = L * scale,
    w = W * scale;
  return { scale, l, w, x: (760 - l) / 2, y: (260 - w) / 2 };
});
const displayUnits = computed(() => [...(details.value?.units ?? [])].sort((a, b) => a.zCm - b.zCm));
let request = 0;
function resetShift() {
  shiftX.value = 0;
  shiftY.value = 0;
  checks.value = [];
}
function cancel() {
  ++request;
  if (active.value) cancelPackingCalculation();
  active.value = false;
}
function invalidate() {
  cancel();
  failed.value = false;
  result.value = null;
  view.value = 'top';
  resetShift();
}
watch(
  [rows, equipment],
  () => {
    invalidate();
    if (source.value === 'demo') {
      source.value = 'own';
      selectedExample.value = -1;
    }
  },
  { deep: true, flush: 'sync' }
);
watch(
  [shiftX, shiftY, accessSettings],
  () => {
    checks.value = [];
  },
  { flush: 'sync' }
);
function confirmReplace() {
  if (!props.publicLimits || source.value === 'demo' || !rows.value.some(r => r.name || r.lengthCm || r.weightKg)) return true;
  return window.confirm(railText('replaceTheCurrentList'));
}
function selectExample(event) {
  if (!confirmReplace()) {
    event.target.value = String(selectedExample.value);
    return;
  }
  useExample(Number(event.target.value));
}
function useExample(id) {
  const [type, data] = examples[id];
  equipment.value = railEquipment(type);
  rows.value = data.map(([name, l, w, h, m, q], i) =>
    railRow(
      {
        name: t.value.cargoNames[name],
        lengthCm: l,
        widthCm: w,
        heightCm: h,
        weightKg: m,
        quantity: q,
        nonStack: true,
        noRotate: name === 1,
      },
      i
    )
  );
  source.value = 'demo';
  selectedExample.value = id;
  calculate();
}
function importManifest(incoming) {
  if (!props.publicLimits || !incoming.length) return;
  rows.value = incoming.map(railRow);
  selectedExample.value = -1;
  source.value = 'file';
}
function clear() {
  if (!confirmReplace()) return;
  rows.value = [railRow()];
  equipment.value = railEquipment();
  source.value = 'own';
  selectedExample.value = -1;
}
async function calculate() {
  invalidate();
  if (plan.value.error || plan.value.problems.length) return;
  const mine = ++request;
  active.value = true;
  try {
    const output = await calculatePacking({
      ...plan.value.payload,
      accessSettings: { ...accessSettings.value, doorEnd: 'max' },
    });
    if (mine !== request) return;
    if (!output?.evaluations?.length) failed.value = true;
    else result.value = output.evaluations[0];
  } catch {
    if (mine === request) failed.value = true;
  } finally {
    if (mine === request) active.value = false;
  }
}
function printSheet() {
  if (canPrint.value) window.print();
}
onMounted(() => {
  if (!handoff.length) useExample(props.publicLimits ? 1 : 0);
});
onBeforeUnmount(cancel);
</script>

<template>
  <main class="rail-page" data-i18n-ignore>
    <header class="rail-heading">
      <div>
        <div class="rail-kicker"><span></span> {{ publicLimits ? "LP / RAIL FREIGHT" : "RAIL FREIGHT" }}</div>
        <h1>
          {{ t.title }} <small>{{ sourceLabel }}</small>
        </h1>
        <p>{{ t.subtitle }}</p>
      </div>
      <div class="rail-actions">
        <select
          class="rail-example"
          :aria-label="t.examples"
          :value="selectedExample"
          @change="selectExample"
        >
          <option disabled :value="-1">{{ t.examples }}</option>
          <option v-for="(label, i) in t.examplesList" :key="label" :value="i">
            {{ t.examples }} · {{ label }}
          </option>
        </select>
        <el-button @click="clear">{{ t.clear }}</el-button>
        <el-button :disabled="!canPrint" @click="printSheet">{{ t.print }}</el-button>
      </div>
    </header>
    <slot name="manifest" :apply="importManifest" :busy="active" :source="source" />
    <div class="rail-layout">
      <div class="rail-col">
        <section class="rail-panel equipment">
          <h2><i>01</i>{{ t.box }}</h2>
          <div class="rail-fields">
            <label
              >{{ t.type }}
              <select
                :value="equipment.id"
                @change="
                  equipment = {
                    ...railEquipment($event.target.value),
                    spanMm: equipment.spanMm,
                    gapCm: equipment.gapCm,
                  }
                "
              >
                <option v-for="b in railTypes" :key="b.id" :value="b.id">
                  {{ b.id === '20wide' ? t.wide : b.id.toUpperCase() }}
                </option>
              </select>
            </label>
            <label
              >{{ t.span }} · mm<input
                v-model.number="equipment.spanMm"
                class="rail-span"
                type="number"
                min="1"
                step="any"
            /></label>
            <label
              >{{ t.gap }} · cm<input v-model.number="equipment.gapCm" type="number" min="0.1" step="any"
            /></label>
          </div>
          <div class="rail-specs">
            <div>
              {{ t.inner
              }}<strong>{{ specSize(equipment.lengthCm, equipment.widthCm, equipment.heightCm) }}</strong>
            </div>
            <div>
              {{ t.door }}<strong>{{ specSize(equipment.doorWidthCm, equipment.doorHeightCm) }}</strong>
            </div>
            <div>
              {{ t.payload }}<strong>{{ usableKg > 0 ? fmt(usableKg) + ' kg' : t.enterActual }}</strong>
            </div>
          </div>
          <p class="rail-note rail-origin">
            <b>{{ referenceDimensions ? t.isoMin : wide ? t.actualRequired : t.custom }}</b> {{ t.outer }}
            {{ equipment.outerMm.join(' × ') }} mm
          </p>
          <details :open="wide" class="rail-adjust">
            <summary>{{ t.settings }}</summary>
            <div class="rail-fields">
              <label v-for="([key, name], i) in boxFields" :key="key"
                >{{ t[name] }} · {{ i < 5 ? 'cm' : 'kg' }}
                <input
                  v-model.number="equipment[key]"
                  :name="key"
                  type="number"
                  min="0"
                  step="any"
                  :placeholder="t.enterActual"
                />
              </label>
            </div>
            <p>{{ t.gapRule }}</p>
            <p>{{ wide ? t.wideSource : t.isoSource }}</p>
            <nav class="rail-source-links">
              <a v-if="wide" :href="railSources.rail" target="_blank" rel="noopener noreferrer"
                >{{ t.nra }} ↗</a
              >
              <a v-else :href="railSources.iso" target="_blank" rel="noopener noreferrer"
                >{{ t.dimsSource }} ↗</a
              >
              <a
                :href="wide ? railSources.series2 : railSources.series1"
                target="_blank"
                rel="noopener noreferrer"
                >{{ wide ? 'GB/T 35201-2017' : 'GB/T 1413-2023' }} ↗</a
              >
            </nav>
          </details>
          <p class="rail-note">{{ t.reference }}</p>
        </section>
        <section class="rail-panel rail-manifest">
          <div class="rail-section-row">
            <h2><i>02</i>{{ t.cargo }}</h2>
            <button class="rail-link" type="button" @click="rows.push(railRow({}, rows.length))">
              ＋ {{ t.add }}
            </button>
          </div>
          <p class="rail-note">{{ t.cargoHint }}</p>
          <div class="rail-table-wrap">
            <table class="rail-table">
              <thead>
                <tr>
                  <th>{{ t.name }}</th>
                  <th v-for="[key, label] in rowFields" :key="key">{{ t[label] }}</th>
                  <th>{{ t.noTop }}</th>
                  <th>{{ t.lock }}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, index) in rows" :key="index">
                  <td>
                    <div class="rail-name">
                      <b :style="{ background: row.color }">{{ index + 1 }}</b
                      ><input
                        v-model="row.name"
                        :aria-label="t.name + ' ' + (index + 1)"
                        :placeholder="t.blankName"
                      />
                    </div>
                  </td>
                  <td v-for="[key, label] in rowFields" :key="key" :data-field="t[label]">
                    <input
                      v-model.number="row[key]"
                      :aria-label="t[label] + ' ' + (index + 1)"
                      type="number"
                      :step="key === 'quantity' ? 1 : 'any'"
                      min="0"
                    />
                  </td>
                  <td :data-field="t.noTop">
                    <input v-model="row.nonStack" type="checkbox" :aria-label="t.noTop + ' ' + (index + 1)" />
                  </td>
                  <td :data-field="t.lock">
                    <input v-model="row.noRotate" type="checkbox" :aria-label="t.lock + ' ' + (index + 1)" />
                  </td>
                  <td>
                    <button
                      class="rail-delete"
                      type="button"
                      :aria-label="t.remove + ' ' + (index + 1)"
                      @click="rows.splice(index, 1)"
                    >
                      ×
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="rail-totals">
            <span
              >{{ t.qty }}<strong>{{ fmt(plan.quantity) }}</strong></span
            >
            <span
              >{{ t.volumeLabel }}<strong>{{ fmt(plan.volumeM3, 3) }} m³</strong></span
            >
            <span
              >{{ t.total }}<strong>{{ fmt(plan.totalKg) }} kg</strong></span
            >
          </div>
          <div class="rail-run">
            <el-button v-if="active" @click="cancel">{{ t.cancel }}</el-button>
            <el-button
              type="primary"
              :loading="active"
              :disabled="!!plan.error || !!plan.problems?.length"
              @click="calculate"
              >{{ active ? t.calculating : t.calculate }}</el-button
            >
          </div>
          <p v-if="!publicLimits && canUse('packing')" class="rail-note">
            {{ t.loadFromSea }} <RouterLink to="/planner/cargos">{{ t.sea }} ↗</RouterLink>
          </p>
        </section>
      </div>
      <div class="rail-col">
        <section class="rail-panel rail-output">
          <div class="rail-section-row">
            <h2><i>03</i>{{ t.results }}</h2>
            <span
              class="rail-status"
              :class="[status, { provisional: status === 'pass' && railAccess?.status === 'review' }]"
              role="status"
              >{{ status === 'pass' && railAccess?.status === 'review' ? labels.waiting : t[status] }}</span
            >
          </div>
          <div class="rail-metrics">
            <div v-for="m in limits" :key="m.key" :class="{ exceeded: m.ok === false }">
              <span
                >{{ t[m.key] }}<em v-if="m.key === 'bogie'">{{ t.est }}</em></span
              >
              <strong
                >{{ fmtLimit(m) }} <small>{{ m.unit }}</small></strong
              >
              <div class="rail-gauge">
                <b :style="{ width: Math.min(100, (Math.abs(m.value || 0) / m.max) * 100) + '%' }"></b>
              </div>
              <small
                >≤ {{ fmt(m.max) }} {{ m.unit }} <b v-if="balance">{{ m.direction }}</b></small
              >
            </div>
          </div>
          <div v-if="issues.length" role="alert" class="rail-alert">
            <b v-if="details?.units.length">{{ t.draft }}</b>
            <p v-for="item in issues" :key="item">{{ item }}</p>
          </div>
          <template v-if="balance && !issues.includes(t.bounds)">
            <div class="rail-viewbar">
              <div class="rail-tabs">
                <button
                  v-for="[mode, title] in [
                    ['top', t.above],
                    ['3d', t.three],
                  ]"
                  :key="mode"
                  type="button"
                  :aria-pressed="view === mode"
                  @click="view = mode"
                >
                  {{ title }}
                </button>
              </div>
              <span
                >{{ t.loaded }} <b>{{ details.units.length }} / {{ plan.quantity }}</b> {{ t.pieces }}</span
              >
            </div>
            <div v-if="view === 'top'" class="rail-map">
              <svg viewBox="0 0 760 260" role="img" :aria-label="t.above">
                <defs>
                  <pattern id="rail-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                    <path d="M20 0H0V20" stroke="#dfe8f5" stroke-width="1" fill="none" />
                  </pattern>
                </defs>
                <g :transform="'translate(' + diagram.x + ',' + diagram.y + ')'">
                  <rect
                    :width="diagram.l"
                    :height="diagram.w"
                    fill="url(#rail-grid)"
                    stroke="#667d9d"
                    stroke-width="3"
                  />
                  <g v-for="u in displayUnits" :key="u.unitKey">
                    <title>{{ u.name }} · {{ fmt(u.weightKg) }} kg</title>
                    <rect
                      :x="u.xCm * diagram.scale"
                      :y="u.yCm * diagram.scale"
                      :width="u.lengthCm * diagram.scale"
                      :height="u.widthCm * diagram.scale"
                      :fill="u.color"
                      fill-opacity=".89"
                      stroke="#fff"
                      stroke-width="1.8"
                      rx="2"
                    />
                    <text
                      v-if="Math.min(u.widthCm, u.lengthCm) * diagram.scale > 24"
                      :x="(u.xCm + u.lengthCm / 2) * diagram.scale"
                      :y="(u.yCm + u.widthCm / 2) * diagram.scale + 5"
                      fill="#fff"
                      text-anchor="middle"
                      font-size="15"
                      font-weight="600"
                    >
                      {{ u.cargoIndex + 1 }}
                    </text>
                  </g>
                  <path
                    :d="'M' + diagram.l + ' 0v' + diagram.w"
                    stroke="#203d60"
                    stroke-width="6"
                    stroke-dasharray="13 5"
                  />
                  <rect
                    :y="diagram.w / 2 - 5 * diagram.scale"
                    :width="diagram.l"
                    :height="10 * diagram.scale"
                    fill="#f69427"
                    opacity=".24"
                  />
                  <path
                    :d="'M0 ' + diagram.w / 2 + 'h' + diagram.l + ' M' + diagram.l / 2 + ' 0v' + diagram.w"
                    stroke="#10294a"
                    stroke-width="1.6"
                    stroke-dasharray="6 5"
                  />
                  <g
                    :transform="
                      'translate(' +
                      (diagram.l / 2 + (balance.longitudinalMm / 10) * diagram.scale) +
                      ',' +
                      (diagram.w / 2 + (balance.lateralMm / 10) * diagram.scale) +
                      ')'
                    "
                  >
                    <circle r="10" :fill="canPrint ? '#fc842b' : '#c72c27'" stroke="white" stroke-width="3" />
                    <circle r="3" fill="#fff" />
                  </g>
                </g>
                <text x="380" y="17" font-size="15" text-anchor="middle" fill="#5e7693">{{ t.left }}</text>
                <text x="380" y="255" font-size="15" text-anchor="middle" fill="#5e7693">{{ t.right }}</text>
              </svg>
              <div class="rail-ends">
                <span
                  >{{ t.front }} <strong>{{ fmt(balance.frontKg) }} kg</strong></span
                ><span
                  >{{ t.back }} <strong>{{ fmt(balance.rearKg) }} kg</strong></span
                >
              </div>
              <div class="rail-legend">
                <span>● {{ t.mass }}</span
                ><span>┄ {{ t.midpoint }}</span
                ><span>▬ {{ t.band }}</span>
              </div>
            </div>
            <div v-else class="rail-map">
              <RailScene
                :container="plan.box"
                :placements="details.units"
                :pass="canPrint"
                :locale="currentLocale"
                :unavailable="t.webgl"
              />
              <p class="rail-note">{{ t.previewHint }}</p>
            </div>
          </template>
          <div v-else class="rail-empty">
            {{ active ? t.calculating : issues.length ? t.pendingBox : t.editHint }}
          </div>
          <details v-if="balance" class="rail-shift">
            <summary>
              {{ t.shift }} <span v-if="shiftX || shiftY"> · {{ shiftX }} / {{ shiftY }} mm</span>
            </summary>
            <div class="rail-fields">
              <label>{{ t.lateralShift }} · mm<input v-model.number="shiftY" type="number" step="1" /></label>
              <label>{{ t.longShift }} · mm<input v-model.number="shiftX" type="number" step="1" /></label>
              <button type="button" class="rail-link" @click="resetShift">{{ t.reset }}</button>
            </div>
            <p class="rail-note">{{ t.shiftHint }}</p>
          </details>
          <details class="rail-method">
            <summary>{{ t.math }}</summary>
            <p>{{ t.limits }}</p>
            <p>{{ t.basis }}</p>
            <p>{{ t.approx }}</p>
          </details>
          <details v-if="balance" class="rail-detail">
            <summary>{{ t.details }}</summary>
            <p class="rail-note">{{ t.origin }}</p>
            <div class="rail-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{{ labels.piece }}</th>
                    <th>{{ labels.head }}</th>
                    <th>{{ t.name }}</th>
                    <th>{{ t.handling }}</th>
                    <th>kg</th>
                    <th>{{ t.originX }}</th>
                    <th>{{ t.originY }}</th>
                    <th>{{ t.originZ }}</th>
                    <th>{{ t.l }} × {{ t.w }} × {{ t.h }} (cm)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(unit, i) in details.units" :key="unit.unitKey">
                    <td>{{ placementRef(i) }}</td>
                    <td>{{ orderMap.get(i) || '—' }}</td>
                    <td>{{ unit.name }}</td>
                    <td>{{ rules(unit) }}</td>
                    <td>{{ fmt(unit.weightKg, 4) }}</td>
                    <td>{{ fmt(unit.xCm * 10, 3) }}</td>
                    <td>{{ fmt(unit.yCm * 10, 3) }}</td>
                    <td>{{ fmt(unit.zCm * 10, 3) }}</td>
                    <td>{{ [unit.lengthCm, unit.widthCm, unit.heightCm].join(' × ') }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        </section>
      </div>
    </div>
    <div class="rail-col rail-schedule">
      <LoadingAccessPanel
        v-if="railAccess"
        v-model:settings="accessSettings"
        :plan="railAccess"
        :locale="currentLocale"
        :rail="true"
        :box-index="1"
      />
      <div class="rail-repack" v-if="railAccess" data-i18n-ignore>
        <span>{{ labels.adjust }}</span>
        <el-button
          size="small"
          :disabled="active || !!plan.error || !!plan.problems?.length"
          @click="calculate"
          >{{ labels.again }}</el-button
        >
      </div>
      <section class="rail-panel rail-checks">
        <h2><i>04</i>{{ t.check }}</h2>
        <label v-for="(item, i) in t.checks" :key="i"
          ><input type="checkbox" :value="i" v-model="checks" />{{ item }}</label
        >
        <p>{{ t.notCertified }}</p>
      </section>
    </div>
    <Teleport to="body">
      <article class="rail-paper" v-if="canPrint">
        <RailPrint v-if="publicLimits" :access="railAccess" :origin="sourceLabel"
          :box-name="wide ? t.wide : equipment.id.toUpperCase()" :total="fmt(plan.totalKg)"
          :metrics="limits" :checks="checks" :fmt-limit="fmtLimit" />
        <template v-else>
        <h1>{{ t.report }} · {{ wide ? t.wide : equipment.id.toUpperCase() }} · {{ sourceLabel }}</h1>
        <p>
          {{ railAccess.status === 'review' ? labels.waiting : t.pass }} · {{ plan.quantity }}
          {{ t.pieces }} · {{ t.total }} {{ fmt(plan.totalKg) }} kg · {{ t.span }} {{ equipment.spanMm }} mm
        </p>
        <p>
          {{ t.inner }} {{ [equipment.lengthCm, equipment.widthCm, equipment.heightCm].join(' × ') }} cm ·
          {{ t.tare }} {{ equipment.tareKg }} kg · {{ t.gross }} {{ equipment.grossKg }} kg · {{ t.payload }}
          {{ fmt(usableKg) }} kg
        </p>
        <p>
          {{ t.door }} {{ specSize(equipment.doorWidthCm, equipment.doorHeightCm) }} · {{ t.gap }}
          {{ equipment.gapCm }} cm · {{ referenceDimensions ? t.isoMin : t.custom }}
        </p>
        <p v-for="m in limits" :key="m.key">
          {{ t[m.key] }} {{ fmtLimit(m) }} {{ m.unit }} · {{ m.direction }} · {{ t.max }} {{ fmt(m.max) }}
          {{ m.unit }}
        </p>
        <p>{{ t.basis }} {{ t.approx }}</p>
        <p>{{ t.origin }}</p>
        <LoadingAccessPrint :plan="railAccess" :locale="currentLocale" />
        <section class="paper-checks">
          <h2>{{ t.check }}</h2>
          <p v-for="(item, i) in t.checks" :key="item">{{ checks.includes(i) ? '☑' : '☐' }} {{ item }}</p>
          <p>{{ t.notCertified }}</p>
        </section>
        </template>
      </article>
    </Teleport>
  </main>
</template>
<style scoped src="./railPacking.css"></style>

<style scoped>
.rail-schedule {
  margin-top: 14px;
}
.rail-repack {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  color: #526984;
  font-size: 12px;
}
@media print {
  .rail-paper > p,
  .rail-paper .paper-checks p {
    margin: 4px 0;
    line-height: 1.45;
  }
  .rail-paper .paper-checks {
    break-inside: avoid;
  }
  .rail-paper h1,
  .rail-paper .paper-checks h2 {
    margin: 5px 0;
  }
}
.rail-output .rail-status.provisional {
  background: #fff3d9;
  color: #894709;
}
</style>
