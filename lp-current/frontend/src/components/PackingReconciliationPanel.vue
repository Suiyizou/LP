<template>
  <Transition name="workspace-state"
    ><section
      v-if="review.visible"
      class="packing-reconciliation"
      aria-live="polite"
      data-i18n-ignore
    >
      <header>
        <h3>{{ ui("excel.packingCheckTitle") }}</h3>
        <span>{{ ui("excel.packingCheckBasis") }}</span>
      </header>
      <div class="packing-check-metrics">
        <div v-for="metric in metrics" :key="metric.field">
          <span>{{ ui(metric.label) }}</span>
          <strong
            >{{ display(metric.actual) }} <small>{{ metric.unit }}</small></strong
          >
          <small v-if="metric.expected != null">{{
            ui("excel.sourceTotal", { value: display(metric.expected) })
          }}</small>
        </div>
      </div>
      <p v-if="review.declaredVolumeM3 != null" class="packing-source-volume">
        {{ ui("excel.declaredVolume", { value: display(review.declaredVolumeM3) }) }}
      </p>
      <div v-if="review.blockingIssues.length" class="packing-check-blocked" role="alert">
        <strong>{{ ui("excel.packingCheckBlocked") }}</strong>
        <ul>
          <li v-for="(issue, index) in review.blockingIssues" :key="index">
            {{ issueText(issue) }}
          </li>
        </ul>
      </div>
      <div v-if="review.requiresVolumeConfirmation" class="packing-volume-review" :class="{ 'is-source-check': textSourceRequired }">
        <p>{{ textSourceRequired ? sourceCopy.textSourceReview : sourceWarnings ? sourceCopy.sourceReview : ui("excel.volumeDifferenceReview") }}</p>
        <ul v-if="sourceWarnings && detailWarnings.length">
          <li v-for="(issue, index) in detailWarnings" :key="index">{{ issueText(issue) }}</li>
        </ul>
        <label
          ><input
            type="checkbox"
            :checked="volumeConfirmed"
            @change="$emit('update:volumeConfirmed', $event.target.checked)"
          />{{
            textSourceRequired ? sourceCopy.textSourceConfirm : sourceWarnings ? sourceCopy.sourceConfirm : ui("excel.confirmVolumeDifference")
          }}</label
        >
      </div>
      <p
        v-if="!review.blockingIssues.length && !review.requiresVolumeConfirmation"
        class="packing-check-matched"
      >
        {{
          ui(
            review.actual.innerQuantity == null
              ? "excel.packingCheckMatchedWithoutContents"
              : "excel.packingCheckMatched"
          )
        }}
      </p>
    </section></Transition
  >
</template>

<script setup>
import { computed } from "vue";
import { currentLocale } from "../i18n";
import { translateUiText } from "../i18n/uiText";
import { screenshotImportMessages } from "../i18n/screenshotImportMessages.js";
const props = defineProps({ review: { type: Object, required: true }, volumeConfirmed: Boolean });
defineEmits(["update:volumeConfirmed"]);
const ui = (key, params) => translateUiText(key, currentLocale.value, params);
const sourceCopy = computed(
  () => screenshotImportMessages[currentLocale.value] || screenshotImportMessages["zh-CN"]
);
const textSourceRequired = computed(() =>
  props.review.warnings.some((issue) => issue.code === "TEXT_SOURCE_CONFIRMATION_REQUIRED")
);
const detailWarnings = computed(() => props.review.warnings.filter((issue) =>
  !textSourceRequired.value || !["TEXT_SOURCE_CONFIRMATION_REQUIRED", "TEXT_SOURCE_REVIEW_REQUIRED"].includes(issue.code)
));
const sourceWarnings = computed(() =>
  props.review.warnings.some((issue) =>
    [
      "PACKAGE_UNIT_UNPROVEN",
      "PACKAGE_WEIGHT_BASIS_UNPROVEN",
      "PACKAGE_CONTROL_ROW_EXCLUDED",
      "IMAGE_SOURCE_TOTALS_UNKNOWN",
      "IMAGE_SOURCE_CONFIRMATION_REQUIRED",
      "PACKAGE_SOURCE_CONFIRMATION_REQUIRED",
      "PACKAGE_FORMULA_CACHED",
      "PACKAGE_SOURCE_SHEET_IGNORED",
      "TEXT_SOURCE_CONFIRMATION_REQUIRED",
      "TEXT_SOURCE_TOTALS_UNKNOWN"
    ].includes(issue.code)
  )
);
const metrics = computed(() =>
  [
    { field: "packageCount", label: "excel.packageCount", unit: ui("excel.packagesUnit") },
    { field: "innerQuantity", label: "excel.innerGoodsCount", unit: ui("excel.goodsPiecesUnit") },
    { field: "grossWeightKg", label: "excel.totalGrossWeight", unit: "kg" },
    { field: "calculatedVolumeM3", label: "excel.dimensionVolume", unit: "m³" }
  ].map((metric) => ({
    ...metric,
    actual: props.review.actual[metric.field],
    expected: (props.review.declaredTotals ?? props.review.expected)[metric.field]
  }))
);
function display(value) {
  return value == null || !Number.isFinite(Number(value))
    ? "—"
    : new Intl.NumberFormat(currentLocale.value, { maximumFractionDigits: 8 }).format(
        Number(value)
      );
}
function issueText(issue) {
  const code = String(issue?.code || "");
  const sourceMessage = {
    PACKAGE_UNIT_UNPROVEN: "unitUnproven",
    PACKAGE_WEIGHT_BASIS_UNPROVEN: "weightBasisUnproven",
    PACKAGE_WEIGHT_BASIS_CONFLICT: "weightBasisConflict",
    PACKAGE_UNIT_CONFLICT: "unitConflict",
    PACKAGE_CONTROL_ROW_EXCLUDED: "controlExcluded",
    IMAGE_SOURCE_TOTALS_UNKNOWN: "totalsUnknown",
    IMAGE_SOURCE_CONFIRMATION_REQUIRED: "caution",
    PACKAGE_SOURCE_CONFIRMATION_REQUIRED: "sourceReview",
    PACKAGE_FORMULA_CACHED: "formulaCached",
    PACKAGE_SOURCE_SHEET_IGNORED: "sourceSheetIgnored",
    PACKAGE_GROSS_WEIGHT_SEMANTICS_CONFLICT: "grossWeightConflict",
    PACKAGE_QUANTITY_SEMANTICS_CONFLICT: "packageCountConflict",
    PACKAGE_MEASUREMENT_KIND_CONFLICT: "measurementConflict",
    PACKAGE_DIMENSION_SEMANTICS_CONFLICT: "dimensionSemanticsConflict",
    UNMAPPED_SOURCE_REGION: "unmappedSourceRegion",
    TEXT_SOURCE_CONFIRMATION_REQUIRED: "textSourceReview",
    TEXT_SOURCE_INCOMPLETE: "textSourceIncomplete",
    TEXT_FIELD_MISSING: "textFieldMissing",
    TEXT_WEIGHT_BASIS_UNPROVEN: "textWeightBasisUnproven",
    TEXT_UNIT_UNPROVEN: "textUnitUnproven",
    TEXT_EVIDENCE_INVALID: "textEvidenceInvalid",
    TEXT_TOTAL_MISMATCH: "textTotalMismatch",
    TEXT_PACKAGE_SEMANTICS_CONFLICT: "textPackageSemanticsConflict",
    TEXT_AI_PROVENANCE_INVALID: "textAIProvenanceInvalid",
    TEXT_SOURCE_TOTALS_UNKNOWN: "textTotalsUnknown",
    TEXT_REVIEWED_VALUES_CHANGED: "textReviewedValuesChanged",
    IMAGE_PACKAGE_ID_CONFLICT: "packageIdConflict",
    IMAGE_NET_EXCEEDS_GROSS: "netExceedsGross",
    IMAGE_HANDLING_EVIDENCE_MISSING: "handlingEvidenceMissing"
  }[code];
  if (sourceMessage) {
    const sourceLocation = [issue?.sourceSheet, issue?.sourceRowNumber].filter(Boolean).join(" · ");
    return `${sourceCopy.value[sourceMessage]}${sourceLocation ? ` (${sourceLocation})` : ""}`;
  }
  const key = code.startsWith("PACKAGE_EDIT_")
    ? "excel.sourceTotalsChanged"
    : /IDENTITY/.test(code)
      ? "excel.packageIdentityUnclear"
      : /CONTENT/.test(code)
        ? "excel.packageContentsUnclear"
        : /MISSING|PARTIAL/.test(code)
          ? "excel.packageResultIncomplete"
          : "excel.packageSourceNeedsReview";
  const location = [
    issue?.sourceSheet,
    issue?.sourceRowNumber ? ui("excel.sourceRowAt", { row: issue.sourceRowNumber }) : ""
  ]
    .filter(Boolean)
    .join(" · ");
  return `${ui(key)}${location ? ` (${location})` : ""}`;
}
</script>

<style scoped>
.packing-reconciliation {
  padding: 12px;
  margin: 10px 0;
  border: 1px solid #bfd5df;
  border-radius: 12px;
  background: #f7fbfc;
  color: #23424f;
}
.packing-reconciliation header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 16px;
}
.packing-reconciliation h3,
.packing-reconciliation p {
  margin: 0;
}
.packing-reconciliation header span,
.packing-check-metrics span,
.packing-check-metrics small,
.packing-source-volume {
  font-size: 13px;
  color: #617987;
}
.packing-check-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.packing-check-metrics div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.packing-check-metrics strong {
  font-size: 23px;
  overflow-wrap: anywhere;
}
.packing-check-metrics strong small {
  font-weight: 400;
}
.packing-source-volume {
  margin-top: 14px !important;
}
.packing-check-blocked,
.packing-volume-review {
  padding: 8px 10px;
  margin-top: 14px;
  border-radius: 8px;
  background: #fff3ef;
  color: #963f29;
}
.packing-check-blocked ul {
  margin: 8px 0 0;
  padding-left: 20px;
}
.packing-volume-review {
  background: #fff8e8;
  color: #7b5b16;
}
.packing-volume-review label {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 10px;
  cursor: pointer;
}
.packing-volume-review input {
  margin-top: 4px;
}
.packing-check-matched {
  margin-top: 14px !important;
  color: #18755e;
}
@media (max-width: 700px) {
  .packing-check-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.packing-reconciliation {
  border-color: var(--color-border);
  border-radius: var(--radius-card);
  background: var(--color-surface-subtle);
}
.packing-reconciliation h3 {
  font-size: 18px;
  font-weight: 600;
}
.packing-check-metrics {
  padding: 10px 0;
  border-top: 1px solid var(--color-border);
  border-bottom: 1px solid var(--color-border);
}
.packing-check-metrics strong {
  font-size: 26px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.packing-check-blocked,
.packing-volume-review {
  padding: 8px 10px;
  border-radius: var(--radius-control);
  font-size: 14px;
  line-height: 1.8;
}
.packing-check-blocked {
  border-left: 3px solid var(--color-destructive);
}
.packing-volume-review {
  border-left: 3px solid var(--color-warning);
}
.packing-volume-review label {
  gap: 12px;
}
.packing-volume-review input {
  flex: none;
  width: 18px;
  height: 18px;
}
@media (max-width: 600px) {
  .packing-check-metrics {
    gap: 8px;
  }
}
</style>
