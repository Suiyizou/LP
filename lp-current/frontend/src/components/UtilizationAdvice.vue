<script setup lang="ts">
import { computed } from "vue";
import { utilizationAdviceText } from "../i18n/utilizationAdvice.js";

type Status = "ready" | "review" | "blocked" | "unknown" | "special";
interface Advice {
  floor?: { count:number; total:number; height:number };
  tilted?: number;
  exempt?: boolean;
  balanceReview?: boolean;
  overall: number;
  target: number;
  capacityM3: number;
  cargoM3: number;
  gapM3: number;
  maxPercent: number | null;
  payloadLimited: boolean;
  searched: number;
  compared: string[];
  boxes: {
    id: string;
    qty: number;
    volumeM3: number;
    capacityM3: number;
    weightKg: number;
    payloadKg: number;
    percent: number;
    status: Status;
  }[];
  alternatives: { ids: string[]; percent: number; status: Status }[];
  improved: boolean;
  originalPercent: number | null;
  originalCount: number | null;
}

const props = defineProps<{ advice: Advice; locale: string }>();
const text = computed(() => utilizationAdviceText(props.locale));
const digits = computed(() => new Intl.NumberFormat(props.locale, { maximumFractionDigits: 2 }));
const format = (value: number) => Number.isFinite(value) ? digits.value.format(value) : "—";
const volume = (m3: number) => m3 > 0 && m3 < 0.01 ? "<0.01" : format(m3);
function percent(value: number) {
  if (!Number.isFinite(value)) return "—";
  if (value > 0 && value < 0.01) return "<0.01%";
  // Rounding must not turn a near miss into a met target.
  for (const threshold of [props.advice.target, 100]) {
    if (value < threshold && format(value) === format(threshold)) return `<${threshold}%`;
  }
  return `${format(value)}%`;
}
function types(ids: string[]) {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id.toUpperCase(), (counts.get(id.toUpperCase()) ?? 0) + 1);
  return Array.from(counts, ([id, n]) => n > 1 ? `${n} × ${id}` : id).join(" + ");
}

const met = computed(() => props.advice.overall >= props.advice.target);
const limit = computed(() => {
  const { overall, maxPercent } = props.advice;
  return maxPercent && maxPercent >= overall && maxPercent <= 100 ? maxPercent : null;
});
const unreachable = computed(() => limit.value !== null && limit.value < props.advice.target);
const status = computed(() => {
  const states = new Set(props.advice.boxes.map(box => box.status));
  return (["blocked", "unknown", "special", "review", "ready"] as const).find(s => states.has(s)) ?? "unknown";
});
const action = computed(() => {
  const { boxes } = props.advice;
  const t = text.value;
  const toleranceKg = 1e-6;
  if (boxes.some(b => b.payloadKg > 0 && b.weightKg > b.payloadKg + toleranceKg)) return t.overload;
  if (status.value === "blocked" || props.advice.balanceReview) return "";
  if (!boxes.length || boxes.some(b => !Number.isFinite(b.payloadKg) || b.payloadKg <= 0 ||
    !Number.isFinite(b.weightKg) || b.weightKg < 0)) return t.checkLoad;
  if (!boxes.some(b => b.weightKg < b.payloadKg - toleranceKg)) return t.full;
  if (met.value || status.value === "special" || status.value === "unknown" || props.advice.tilted) return "";
  if (unreachable.value) {
    const room = boxes.some(b => b.weightKg < b.payloadKg - toleranceKg && b.volumeM3 < b.capacityM3 &&
      b.percent < 100 && b.status !== "unknown" && b.status !== "blocked" && b.status !== "special");
    return room ? t.consolidate : t.separate;
  }
  return boxes.length > 1 ? t.tryLess : t.trySmaller;
});
</script>

<template>
  <section class="utilization-advice" :aria-label="text.overall" data-i18n-ignore>
    <div class="overview">
      <div class="metric">
        <div>{{ text.overall }} <strong>{{ percent(advice.overall) }}</strong></div>
        <span>{{ text.ratio }} · {{ volume(advice.cargoM3) }} / {{ volume(advice.capacityM3) }} m³</span>
      </div>
      <div class="guidance">
        <p v-if="advice.overall > 0 && advice.overall < 1"><b>{{ text.small }}</b></p>
        <p v-if="advice.floor"><b>{{ text.floor(advice.floor.count, advice.floor.total, format(advice.floor.height)) }}</b></p>
        <p class="caution" v-if="advice.tilted"><b>{{ text.tilted(advice.tilted) }}</b></p>
        <p v-if="met"><b>{{ text.reached(percent(advice.target)) }}</b></p>
        <p v-else>
          <b>{{ text.short(percent(advice.target), volume(advice.gapM3) + " m³") }}</b>
          {{ text.gapNote }}
        </p>
        <p v-if="unreachable && limit !== null">
          {{ text.bound(percent(limit)) }} {{ advice.payloadLimited ? text.weight : text.capacity }}
        </p>
        <p>
          <span :class="{ caution: status !== 'ready' }">{{ text[status] }}</span>
          {{ action }}
        </p>
      </div>
    </div>
    <details>
      <summary>{{ text.open }} <span>· {{ text.attempted(advice.searched) }}</span></summary>
      <p class="caution" v-if="advice.exempt">{{ text.exempt }}</p>
      <div class="comparison">
        <span v-if="advice.improved && advice.originalCount !== null && advice.originalPercent !== null">
          {{ text.original }} · {{ text.count(advice.originalCount) }} · {{ percent(advice.originalPercent) }}
        </span>
        <span v-if="advice.compared.length">{{ text.compared }} · {{ types(advice.compared) }}</span>
        <span v-if="limit !== null">
          <template v-if="!unreachable">{{ text.bound(percent(limit)) }}</template>
          {{ text.model }}
        </span>
      </div>
      <div class="table-scroll" tabindex="0" role="region" :aria-label="text.open">
        <table>
          <thead>
            <tr>
              <th scope="col">{{ text.container }}</th>
              <th scope="col">{{ text.qty }}</th>
              <th scope="col">{{ text.volume }}</th>
              <th scope="col">{{ text.mass }}</th>
              <th scope="col">{{ text.fill }}</th>
              <th scope="col">{{ text.access }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(box, index) in advice.boxes" :key="index">
              <th scope="row">{{ index + 1 }} · {{ box.id.toUpperCase() }}</th>
              <td>{{ format(box.qty) }}</td>
              <td>{{ volume(box.volumeM3) }} / {{ volume(box.capacityM3) }}</td>
              <td>{{ format(box.weightKg) }} / {{ format(box.payloadKg) }}</td>
              <td>{{ percent(box.percent) }}</td>
              <td :class="{ caution: box.status !== 'ready' }">{{ text.statuses[box.status] }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="advice.alternatives.length" class="comparison">
        <b>{{ text.alternatives }}</b>
        <span v-for="(plan, index) in advice.alternatives" :key="index">
          {{ types(plan.ids) }} · {{ percent(plan.percent) }} · {{ text.statuses[plan.status] }}
        </span>
      </div>
    </details>
  </section>
</template>

<style scoped>
.utilization-advice {
  container-type: inline-size;
  min-width: 0;
  padding: 10px 16px 6px;
  color: var(--planner-ink, #172b48);
  background: #f7fbfd;
  border: 1px solid var(--planner-line, #dce4eb);
  border-radius: 10px;
  font: 13px/1.5 var(--font-ui, sans-serif);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.overview { display: grid; grid-template-columns: max-content 1fr; align-items: center; gap: 16px; }
.metric { padding-right: 16px; border-right: 1px solid var(--planner-line, #dce4eb); }
.metric strong { font-size: 20px; color: #0e716e; margin-left: 4px; }
.metric span, .guidance, summary span, .comparison { color: var(--planner-muted, #526680); }
.metric span, summary span, .comparison { font-size: 12px; }
.guidance p { margin: 0; }
.guidance b { color: var(--planner-ink, #172b48); }
.caution { color: #914708; font-weight: 600; }
summary {
  width: fit-content;
  color: var(--planner-accent, #17518a);
  font-weight: 600;
  cursor: pointer;
  padding: 5px 0;
}
summary span { font-weight: 400; }
.comparison { display: flex; flex-wrap: wrap; gap: 3px 18px; margin: 6px 0; }
.table-scroll { overflow: auto; max-height: 260px; }
table { width: 100%; border-collapse: collapse; white-space: nowrap; font-size: 13px; }
th, td { padding: 6px 10px; text-align: right; border-bottom: 1px solid var(--planner-line, #dce4eb); }
thead th { position: sticky; top: 0; background: var(--planner-tint, #eaf2f8); }
tr > :first-child, tr > :last-child { text-align: left; }
@container (max-width: 740px) {
  .overview { grid-template-columns: 1fr; gap: 5px; }
  .metric { padding: 0; border: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 12px; }
  summary { padding-block: 10px; }
}
</style>
