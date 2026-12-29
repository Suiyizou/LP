<script setup>
import { computed } from 'vue';
import { accessMessage, placementRef, loadingCopy } from '../i18n/loadingAccessText.js';
import { loadingPanelText } from '../i18n/loadingPanelText.js';
import { railMessages } from '../i18n/railMessages.js';
const props = defineProps({ plan: { type: Object, required: true }, locale: String });
const t = computed(() => loadingCopy(props.locale));
const p = computed(() => loadingPanelText[props.locale] || loadingPanelText['zh-CN']);
const r = computed(() => railMessages[props.locale] || railMessages['zh-CN']);
const right = computed(() => props.plan.doorEnd === 'max');
const fmt = (v, n = 2) => (Number.isFinite(v) ? Number(v.toFixed(n)) : '—');
const scale = computed(() => Math.min(660 / props.plan.lengthCm, 195 / props.plan.widthCm));
const plotW = computed(() => props.plan.lengthCm * scale.value);
const plotH = computed(() => props.plan.widthCm * scale.value);
const steps = computed(() => props.plan.steps.map((s) => ({ ...s, u: props.plan.units[s.index] })));
const draws = computed(() => {
  const footprints = new Map();
  for (const s of [...steps.value].sort((a, b) => a.u.z - b.u.z)) {
    const { x, y, l, w } = s.u;
    const key = [x, y, l, w].join('/');
    const group = footprints.get(key);
    if (group) group.label += ' / ' + s.order;
    else footprints.set(key, { ...s, label: String(s.order) });
  }
  return [...footprints.values()];
});
const options = computed(() =>
  Object.entries(props.plan.settings)
    .filter(([k, v]) => Number.isFinite(v) && p.value[k])
    .map(([k, v]) => p.value[k] + ' ' + fmt(v, 3) + (k === 'capacityKg' ? ' kg' : ' cm'))
    .join(' · ')
);
</script>
<template>
  <section class="sequence-print" data-i18n-ignore>
    <h2>{{ t.title }} · {{ t[plan.status] }}</h2>
    <p>
      {{ right ? p.fromRight : p.fromLeft }} · {{ t.door }} {{ fmt(plan.doorWidthCm) }} ×
      {{ fmt(plan.doorHeightCm) }} cm · {{ r.gap }} {{ plan.gapCm }} cm
    </p>
    <p v-if="options">{{ options }}</p>
    <p class="issue" v-for="issue in plan.issues" :key="issue.code">{{ accessMessage(issue, locale) }}</p>
    <template v-if="steps.length">
      <div class="overview">
        <svg width="100%" :viewBox="'0 0 760 ' + (plotH + 40)" role="img" :aria-label="t.in">
          <g :transform="'translate(' + (760 - plotW) / 2 + ' 27)'">
            <rect :width="plotW" :height="plotH" fill="#f0f5fa" stroke="#163c55" stroke-width="2" />
            <g
              v-for="s in draws"
              :key="s.index"
              :transform="'translate(' + s.u.x * scale + ' ' + s.u.y * scale + ')'"
            >
              <rect
                :width="s.u.l * scale"
                :height="s.u.w * scale"
                :fill="s.u.color"
                fill-opacity="0.18"
                stroke="#385677"
              />
              <text
                v-if="s.u.w * scale > 14 && s.u.l * scale > 8 * s.label.length"
                :x="(s.u.l * scale) / 2"
                :y="(s.u.w * scale) / 2 + 4"
                text-anchor="middle"
                font-size="13"
                font-weight="700"
                fill="#122c51"
              >
                {{ s.label }}
              </text>
            </g>
            <line
              :x1="right ? plotW : 0"
              :x2="right ? plotW : 0"
              y1="0"
              :y2="plotH"
              stroke="#c96819"
              stroke-width="6"
              stroke-dasharray="9 4"
            />
            <text y="-9" font-size="14" fill="#234564">{{ right ? p.head : p.door }}</text>
            <text :x="plotW" y="-9" font-size="14" text-anchor="end" fill="#234564">
              {{ right ? p.door : p.head }}
            </text>
            <text :x="plotW / 2" y="-9" font-size="14" font-weight="700" text-anchor="middle" fill="#ad470a">
              {{ right ? '← ' + p.path : p.path + ' →' }}
            </text>
          </g>
        </svg>
        <p>{{ t.diagram }} {{ t.meter }}</p>
      </div>
      <table>
        <thead>
          <tr>
            <th>{{ t.head }}</th>
            <th>{{ t.piece }}</th>
            <th>{{ r.name }}</th>
            <th>kg</th>
            <th>{{ t.distance }}</th>
            <th>X / Y / Z</th>
            <th>{{ r.l }} × {{ r.w }} × {{ r.h }} (cm)</th>
            <th>{{ t.base }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="s in steps" :key="s.index">
            <td>
              <b>{{ s.order }}</b>
            </td>
            <td>{{ placementRef(s.index) }}</td>
            <td>
              {{ s.u.name }}<br /><small
                >{{ s.u.noRotate ? r.lock : s.u.keepUpright ? r.upright : '' }}
                {{ s.u.nonStack ? r.noTop : '' }}</small
              >
            </td>
            <td>{{ fmt(s.u.weightKg, 4) }}</td>
            <td>{{ fmt(s.distanceCm * 10, 2) }}</td>
            <td>{{ [s.u.x, s.u.y, s.u.z].map((v) => fmt(v * 10, 2)).join(' / ') }}</td>
            <td>{{ [s.u.l, s.u.w, s.u.h].map((v) => fmt(v, 3)).join(' × ') }}</td>
            <td>{{ s.supportIndices.map(placementRef).join(' / ') || '—' }}</td>
          </tr>
        </tbody>
      </table>
    </template>
    <p>{{ t.route }} {{ t.checks }}</p>
  </section>
</template>
<style scoped>
.sequence-print {
  font:
    11px/1.42 'Microsoft YaHei',
    sans-serif;
  color: #142945;
  print-color-adjust: exact;
}
h2 {
  font-size: 16px;
  margin: 9px 0 4px;
  color: #10457b;
}
p {
  margin: 4px 0;
}
.issue {
  color: #9c3a08;
  font-weight: 600;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 10px;
}
thead {
  display: table-header-group;
  color: white;
  background: #1c405f;
}
tr,
.overview {
  break-inside: avoid;
}
td,
th {
  padding: 3px 4px;
  border-bottom: 1px solid #cad7e2;
  text-align: left;
  overflow-wrap: anywhere;
}
tr:nth-child(even) {
  background: #f4f7fb;
}
svg {
  max-height: 165px;
  display: block;
  margin: 8px 0;
}
</style>
