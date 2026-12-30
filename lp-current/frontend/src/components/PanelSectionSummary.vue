<script setup lang="ts">
import { computed } from "vue";
import { WarningFilled } from "@element-plus/icons-vue";
import { wt } from "./workspace/workspaceCopy";

const props = defineProps<{
  boxIndex: number;
  containerName: string;
  blockedLabel?: string;
  section: {
    bays: number;
    rack?: boolean;
    standingCount?: number;
    limitCm?: number;
    deckPercent?: number;
    panelLengthCm: number;
    boxLengthCm: number;
    flatCount: number;
    edgeCount: number;
    lengthCm: number;
    widthCm: number;
    heightCm: number;
    frontFreeCm: number;
    rearFreeCm: number;
    densityPercent: number;
    minSupportPercent: number;
    accessStatus: "review" | "pass" | "blocked";
    doorHeightCm: number;
  };
}>();
const format = (n: number) => Number.isFinite(n) ? String(Number(n.toFixed(2))) : "—";
const exceedsDoor = computed(() =>
  props.section.doorHeightCm > 0 && props.section.heightCm > props.section.doorHeightCm
);
const envelope = computed(() =>
  [props.section.lengthCm, props.section.widthCm, props.section.heightCm].map(format).join(" × ")
);
</script>

<template>
  <section class="panel-section-summary" data-i18n-ignore>
    <header>
      <strong>{{ containerName }} · {{ wt("panelsTitle", { box: boxIndex }) }}</strong>
      <span v-if="section.rack">{{ wt("panelsRackCounts", { bays: section.bays, flat: section.flatCount,
        standing: section.standingCount || 0, deck: format(section.deckPercent || 0) }) }}</span>
      <span v-else>{{ wt("panelsCounts", { bays: section.bays, flat: section.flatCount, edge: section.edgeCount }) }}</span>
    </header>
    <div class="section-length" aria-hidden="true">
      <i :style="{ flexGrow: section.frontFreeCm }"></i>
      <i class="occupied" :style="{ flexGrow: section.lengthCm }"></i>
      <i :style="{ flexGrow: section.rearFreeCm }"></i>
    </div>
    <dl>
      <div><dt>{{ wt("panelsFront") }}</dt><dd>{{ format(section.frontFreeCm) }} cm</dd></div>
      <div class="envelope"><dt>{{ wt("panelsEnvelope") }}</dt><dd>{{ envelope }} cm</dd></div>
      <div><dt>{{ wt("panelsDensity") }}</dt><dd>{{ format(section.densityPercent) }}%</dd></div>
      <div><dt>{{ wt("panelsSupport") }}</dt><dd>{{ format(section.minSupportPercent) }}%</dd></div>
      <div><dt>{{ wt("panelsRear") }}</dt><dd>{{ format(section.rearFreeCm) }} cm</dd></div>
    </dl>
    <p>
      <b v-if="!section.rack && section.panelLengthCm * 2 > section.boxLengthCm">{{ wt("panelsBound", {
        panel: format(section.panelLengthCm), box: format(section.boxLengthCm),
        bound: format(Math.ceil(section.panelLengthCm * 10000 / section.boxLengthCm) / 100)
      }) }}</b>
      {{ wt("panelsScope") }}
    </p>
    <aside role="note">
      <el-icon aria-hidden="true"><WarningFilled /></el-icon>
      <strong>{{ section.accessStatus === "blocked" ? blockedLabel : wt(section.accessStatus === "review" ? "panelsCaution" : "panelsTrial") }}</strong>
      <span v-if="section.edgeCount > 0">{{ wt("panelsEdge") }}</span>
      <span v-if="section.rack">{{ wt("panelsRackLimit", { standing: section.standingCount || 0,
        height: format(section.heightCm), limit: format(section.limitCm || 0) }) }}</span>
      <span v-else-if="exceedsDoor">{{ wt("panelsDoor", { height: format(section.doorHeightCm) }) }}</span>
    </aside>
  </section>
</template>

<style scoped>
:global(.planner-rack-alternative) {
  display: flex; flex-wrap: wrap; gap: 8px 18px; align-items: center; justify-content: space-between;
  padding: 13px 18px; background: #f0f8fa; border: 1px solid #badfe1; color: #12505a; font-size: 14px;
}
:global(.planner-rack-alternative p) { margin: 4px 0 0; font-size: 13px; color: #3e586d; }
.panel-section-summary {
  container-type: inline-size;
  color: #173554;
  border-top: 1px solid #e1e8f2;
  font: 13px/1.45 var(--font-ui, sans-serif);
  font-variant-numeric: tabular-nums;
  padding: 12px 16px;
}
header, aside {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
}
header strong { font-size: 15px; }
header span { color: #166a70; font-weight: 600; }
.section-length { display: flex; border-radius: 3px; overflow: hidden; height: 6px; margin: 8px 0; }
.section-length i { background: #e1e9f2; flex-basis: 0; }
.section-length .occupied { background: #16817d; }
dl { display: grid; grid-template-columns: 1fr 2fr 1fr 1fr 1fr; gap: 8px 12px; margin: 0; }
dt, p { color: #546b81; font-size: 12px; }
dd { margin: 2px 0 0; font-weight: 600; font-size: 15px; }
p { margin: 6px 0 0; }
aside { margin-top: 8px; background: #fff6e7; color: #844311; border-radius: 5px; padding: 7px 10px; }
@container (max-width: 780px) {
  dl { grid-template-columns: 1fr 1fr; }
  .envelope { grid-column: 1 / -1; grid-row: 1; }
  dl div:last-child { grid-row: 2; grid-column: 2; }
  aside span { flex-basis: 100%; }
}
</style>
