<template>
  <el-dialog
    :model-value="true"
    class="crate-prepack-dialog"
    width="min(1120px, 94vw)"
    align-center
    append-to-body
    destroy-on-close
    @close="emit('close')"
  >
    <template #header>
      <div class="prepack-dialog-title">
        <p>{{ ui("prepack.eyebrow") }}</p>
        <h2>{{ ui("prepack.title") }}</h2>
      </div>
    </template>

    <div class="prepack-dialog-body">
      <el-alert
        :title="ui('prepack.lead', { threshold: settings.threshold })"
        :description="ui('prepack.physicalNote')"
        type="warning"
        show-icon
        :closable="false"
      />

      <div class="prepack-metrics">
        <div>
          <span>{{ ui("prepack.sourceUnits") }}</span>
          <strong>{{ plan.metrics.sourceUnitCount }}</strong>
          <small>ctns</small>
        </div>
        <div>
          <span>{{ ui("prepack.handlingUnits") }}</span>
          <strong>{{ plan.metrics.generatedHandlingUnitCount }}</strong>
          <small>crates</small>
        </div>
        <div>
          <span>{{ ui("prepack.reduction") }}</span>
          <strong>{{ formatNumber(plan.metrics.reductionPercent, 1) }}%</strong>
          <small>solver units</small>
        </div>
        <div>
          <span>{{ ui("prepack.totalWeight") }}</span>
          <strong>{{ formatNumber(plan.metrics.generatedWeightKg / 1000, 3) }} t</strong>
          <small>cargo + tare</small>
        </div>
      </div>

      <section class="prepack-settings-card">
        <div class="prepack-section-head">
          <div>
            <strong>{{ ui("prepack.settingsTitle") }}</strong>
            <small>{{ ui("prepack.settingsHint") }}</small>
          </div>
          <el-tag type="warning" effect="light">{{ ui("prepack.statusAwaitingConfirmation") }}</el-tag>
        </div>
        <el-form label-position="top" class="prepack-settings-grid">
          <el-form-item :label="ui('prepack.maxLength')">
            <el-input-number v-model="settings.maxOuterLengthCm" :min="20" :max="500" :step="1" controls-position="right" />
          </el-form-item>
          <el-form-item :label="ui('prepack.maxWidth')">
            <el-input-number v-model="settings.maxOuterWidthCm" :min="20" :max="300" :step="1" controls-position="right" />
          </el-form-item>
          <el-form-item :label="ui('prepack.maxHeight')">
            <el-input-number v-model="settings.maxOuterHeightCm" :min="20" :max="300" :step="1" controls-position="right" />
          </el-form-item>
          <el-form-item :label="ui('prepack.shellAllowance')">
            <el-input-number v-model="settings.shellAllowanceCm" :min="0" :max="40" :step="0.5" :precision="1" controls-position="right" />
          </el-form-item>
          <el-form-item :label="ui('prepack.itemGap')">
            <el-input-number v-model="settings.itemGapCm" :min="0" :max="10" :step="0.5" :precision="1" controls-position="right" />
          </el-form-item>
          <el-form-item :label="ui('prepack.maxGross')">
            <el-input-number v-model="settings.maxGrossWeightKg" :min="50" :max="10000" :step="50" controls-position="right" />
          </el-form-item>
          <el-form-item :label="ui('prepack.tare')">
            <el-input-number v-model="settings.tareWeightKg" :min="0" :max="1000" :step="5" :precision="1" controls-position="right" />
          </el-form-item>
        </el-form>
        <div>
          <el-checkbox v-model="settings.allowCrateStacking">{{ ui('prepack.allowStacking') }}</el-checkbox>
          <el-checkbox v-model="settings.keepCratesUpright">{{ ui('prepack.keepUpright') }}</el-checkbox>
        </div>
        <el-alert :title="ui('prepack.stackingHint')" type="info" :closable="false" show-icon />
      </section>

      <el-alert
        v-if="plan.warnings.some((item) => item.code === 'TARE_NOT_INCLUDED')"
        :title="ui('prepack.warningTare')"
        type="warning"
        show-icon
        :closable="false"
      />
      <el-alert
        v-if="plan.warnings.some((item) => item.code === 'SOURCE_WEIGHT_MISSING')"
        :title="ui('prepack.warningWeight')"
        type="warning"
        show-icon
        :closable="false"
      />

      <el-table :data="candidateRows" row-key="key" class="prepack-table" size="large" max-height="380">
        <el-table-column :label="ui('prepack.select')" width="72" align="center">
          <template #default="{ row }">
            <el-checkbox
              :model-value="selectedIndexes.includes(row.index)"
              disabled
            />
          </template>
        </el-table-column>
        <el-table-column :label="ui('prepack.sourceCargo')" min-width="220">
          <template #default="{ row }">
            <div class="prepack-source-cell">
              <strong>{{ row.sourceName }}</strong>
              <small>{{ ui("prepack.sourceSummary", {
                quantity: row.sourceQuantity,
                dimensions: dimensionText(row.sourceDimensionsCm),
                weight: formatNumber(row.sourceUnitWeightKg, 3)
              }) }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column :label="ui('prepack.layout')" min-width="245">
          <template #default="{ row }">
            <span v-if="row.status === 'ready'">{{ ui("prepack.layoutSummary", {
              cols: row.fullCrate.grid[0],
              rows: row.fullCrate.grid[1],
              layers: row.fullCrate.grid[2],
              pieces: row.piecesPerFullCrate
            }) }}</span>
            <span v-else>—</span>
          </template>
        </el-table-column>
        <el-table-column :label="ui('prepack.crateSize')" min-width="170">
          <template #default="{ row }">
            <span v-if="row.fullCrate">{{ dimensionText(row.fullCrate.outerDimensionsCm) }} cm</span>
            <span v-else>—</span>
          </template>
        </el-table-column>
        <el-table-column :label="ui('prepack.crateCount')" min-width="180">
          <template #default="{ row }">
            <span v-if="row.status === 'ready'">{{ ui("prepack.fullAndTail", {
              full: row.fullCrates,
              tail: row.remainderPieces > 0 ? 1 : 0
            }) }}</span>
            <span v-else>—</span>
          </template>
        </el-table-column>
        <el-table-column :label="ui('prepack.crateWeight')" width="130">
          <template #default="{ row }">
            <span v-if="row.fullCrate">{{ formatNumber(row.fullCrate.grossWeightKg, 2) }} kg</span>
            <span v-else>—</span>
          </template>
        </el-table-column>
        <el-table-column :label="ui('prepack.status')" width="145" fixed="right">
          <template #default="{ row }">
            <el-tag v-if="!row.selected" type="info" effect="plain">{{ ui("prepack.notSelected") }}</el-tag>
            <el-tag v-else-if="row.status === 'ready'" type="success" effect="plain">{{ ui("prepack.ready") }}</el-tag>
            <el-tooltip v-else :content="errorText(row.errorCode)" placement="top">
              <el-tag type="danger" effect="plain">{{ errorText(row.errorCode) }}</el-tag>
            </el-tooltip>
          </template>
        </el-table-column>
      </el-table>

      <div class="prepack-audit-strip">
        <span>{{ ui("prepack.volumeChange", {
          source: formatNumber(plan.metrics.sourceVolumeM3, 3),
          packed: formatNumber(plan.metrics.generatedVolumeM3, 3),
          change: signedPercent(plan.metrics.volumeChangePercent)
        }) }}</span>
        <span>{{ ui("prepack.weightChange", {
          source: formatNumber(plan.metrics.sourceWeightKg, 2),
          tare: formatNumber(plan.metrics.addedTareWeightKg, 2),
          packed: formatNumber(plan.metrics.generatedWeightKg, 2)
        }) }}</span>
      </div>
    </div>

    <template #footer>
      <div class="prepack-dialog-footer">
        <el-button @click="emit('close')">{{ ui("prepack.cancel") }}</el-button>
        <el-button plain @click="emit('bypass')">{{ ui("prepack.bypass") }}</el-button>
        <el-button type="primary" :disabled="!plan.canApply" @click="applyPlan">{{ ui("prepack.apply") }}</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref } from "vue";
import {
  DEFAULT_BULK_PREPACK_SETTINGS,
  buildCargoPrepackPlan,
  bulkCargoCandidates
} from "../services/cargoPrepacking";
import { currentLocale } from "../i18n";
import { translateUiText } from "../i18n/uiText";

const props = defineProps({
  cargos: { type: Array, default: () => [] },
  initialSettings: { type: Object, default: () => ({}) }
});
const emit = defineEmits(["close", "bypass", "apply"]);

const settings = reactive({ ...DEFAULT_BULK_PREPACK_SETTINGS, ...(props.initialSettings || {}) });
const candidates = computed(() => bulkCargoCandidates(props.cargos, settings.threshold));
const selectedIndexes = ref(candidates.value.map((item) => item.index));
const labels = computed(() => ({
  fullSuffix: ui("prepack.fullSuffix"),
  remainderSuffix: ui("prepack.remainderSuffix"),
  modelPieces: ui("prepack.piecesPerCrate"),
  remarkPrefix: ui("prepack.remarkPrefix"),
  reviewReminder: ui("prepack.reviewReminder")
}));
const plan = computed(() => buildCargoPrepackPlan(props.cargos, settings, {
  selectedIndexes: selectedIndexes.value,
  labels: labels.value
}));
const candidateRows = computed(() => candidates.value.map((candidate) => {
  const planned = plan.value.rows.find((row) => row.index === candidate.index);
  if (planned) return { ...planned, key: candidate.key, selected: true };
  return {
    key: candidate.key,
    index: candidate.index,
    selected: false,
    status: "skipped",
    sourceName: candidate.cargo?.name || `Cargo ${candidate.index + 1}`,
    sourceQuantity: candidate.quantity,
    sourceDimensionsCm: [candidate.cargo?.lengthCm, candidate.cargo?.widthCm, candidate.cargo?.heightCm],
    sourceUnitWeightKg: Number(candidate.cargo?.weightKg || 0)
  };
}));

function ui(key, params) {
  currentLocale.value;
  return translateUiText(key, currentLocale.value, params);
}

function dimensionText(values = []) {
  return values.map((value) => formatNumber(value, 1)).join(" × ");
}

function formatNumber(value, digits = 0) {
  const number = Number(value || 0);
  return new Intl.NumberFormat(currentLocale.value === "en-US" ? "en-US" : "zh-CN", {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0
  }).format(Number.isFinite(number) ? number : 0);
}

function signedPercent(value) {
  const number = Number(value || 0);
  return `${number > 0 ? "+" : ""}${formatNumber(number, 1)}`;
}

function errorText(code) {
  return ui(`prepack.error.${code || "INVALID_DIMENSIONS"}`);
}

function applyPlan() {
  if (!plan.value.canApply) return;
  emit("apply", {
    ...plan.value,
    confirmedByUser: true,
    confirmedAt: new Date().toISOString()
  });
}
</script>

<style scoped>
.prepack-dialog-title p {
  margin: 0 0 4px;
  color: var(--color-accent, #0369a1);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.prepack-dialog-title h2 {
  margin: 0;
  color: var(--color-foreground, #0f172a);
  font-size: 24px;
}

.prepack-dialog-body {
  display: grid;
  gap: 16px;
}

.prepack-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.prepack-metrics > div {
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--color-border, #e2e8f0);
  border-radius: 12px;
  background: var(--color-surface-subtle, #f8fafc);
}

.prepack-metrics span,
.prepack-metrics small,
.prepack-source-cell small,
.prepack-section-head small {
  display: block;
  color: var(--color-muted, #64748b);
}

.prepack-metrics strong {
  display: inline-block;
  margin: 5px 6px 0 0;
  color: var(--color-foreground, #0f172a);
  font: 800 25px/1.1 var(--font-data, monospace);
}

.prepack-settings-card {
  padding: 16px;
  border: 1px solid var(--color-border, #e2e8f0);
  border-radius: 12px;
  background: #fff;
}

.prepack-section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 14px;
}

.prepack-section-head strong {
  display: block;
  margin-bottom: 4px;
  color: var(--color-foreground, #0f172a);
}

.prepack-settings-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 2px 14px;
}

.prepack-settings-grid :deep(.el-form-item) {
  margin-bottom: 6px;
}

.prepack-settings-grid :deep(.el-input-number) {
  width: 100%;
}

.prepack-source-cell strong {
  display: block;
  margin-bottom: 5px;
  color: var(--color-foreground, #0f172a);
}

.prepack-table {
  border: 1px solid var(--color-border, #e2e8f0);
  border-radius: 12px;
}

.prepack-audit-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 24px;
  padding: 13px 16px;
  border: 1px solid #bae6d3;
  border-radius: 10px;
  color: #166534;
  background: #f0fdf4;
  font-size: 13px;
  font-weight: 700;
}

.prepack-dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

@media (max-width: 900px) {
  .prepack-metrics,
  .prepack-settings-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 600px) {
  .prepack-metrics,
  .prepack-settings-grid {
    grid-template-columns: 1fr;
  }

  .prepack-dialog-footer {
    flex-direction: column-reverse;
  }

  .prepack-dialog-footer :deep(.el-button) {
    width: 100%;
    margin-left: 0;
  }
}
</style>
