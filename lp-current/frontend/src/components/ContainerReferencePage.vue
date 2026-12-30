<template>
  <section class="container-reference-page equipment-catalog">
    <WorkspacePageHeader :title="ui('container.referenceTitle')">
      <template #actions>
        <RouterLink to="/planner/config" class="equipment-back">
          {{ ui("container.backToConfig") }}
        </RouterLink>
      </template>
    </WorkspacePageHeader>
    <div class="equipment-catalog-controls">
      <div class="equipment-filters" role="group" :aria-label="ui('container.referenceTitle')">
        <button
          v-for="filter in equipmentFilters"
          :key="filter.value"
          type="button"
          :aria-pressed="equipmentFilter === filter.value"
          :class="{ active: equipmentFilter === filter.value }"
          @click="equipmentFilter = filter.value"
        >
          {{ filter.label }}<span>{{ filter.count }}</span>
        </button>
      </div>
      <el-input
        v-model="equipmentQuery"
        clearable
        :prefix-icon="Search"
        :placeholder="ui('container.search')"
        :aria-label="wt('equipmentSearch')"
      />
      <span class="equipment-catalog-count" role="status">{{
        wt("manifestMatches", { shown: referenceRows.length, total: allReferenceRows.length })
      }}</span>
    </div>

    <aside class="equipment-advisory">
      <el-icon aria-hidden="true"><InfoFilled /></el-icon>
      {{ ui("container.sourceAlert") }}
    </aside>

    <TransitionGroup tag="div" name="equipment-item" class="container-reference-grid">
      <article
        v-for="container in referenceRows"
        :key="container.id"
        class="container-reference-card"
        :class="container.visualKind || 'dry'"
      >
        <div class="container-model-stage" role="img" :aria-label="tr(container.name)">
          <div
            class="container-model"
            :class="container.visualKind"
            :style="containerModelStyle(container)"
            aria-hidden="true"
          >
            <span class="model-face floor"></span>
            <span class="model-face rear"></span>
            <span v-if="container.visualKind === 'open-top'" class="model-face far-side"></span>
            <span class="model-face side"></span>
            <span class="model-face top"></span>
            <span v-if="container.visualKind === 'tank'" class="model-tank-shell"></span>
            <span v-if="container.visualKind === 'tank'" class="model-tank-end"></span>
            <span class="model-face front"><b>{{ containerIcon(container.name) }}</b></span>
          </div>
        </div>
        <div class="equipment-facts">
          <div class="equipment-heading">
            <h2>{{ tr(container.name) }}</h2>
            <el-tag :type="priorityTagType(container.usagePriority)" effect="light">
              {{ priorityText(container.usagePriority) }}
            </el-tag>
          </div>

          <dl class="equipment-specs">
            <div>
              <dt>{{ ui("container.calcSize") }}</dt>
              <dd>{{ dimensionText(container) }}</dd>
            </div>
            <div>
              <dt>{{ ui("container.maxPayload") }}</dt>
              <dd>{{ payloadText(container) }}</dd>
            </div>
            <div>
              <dt>{{ ui("container.staticPrice") }}</dt>
              <dd :class="{ 'is-missing': !referencePriceValue(container) }">
                {{ priceText(container) }}
              </dd>
            </div>
          </dl>

          <div v-if="container.ignoreHeightLimit || container.packingEligible === false || container.caution" class="equipment-caution">
            <strong v-if="container.ignoreHeightLimit">
              {{ ui("container.flatRackHeightLimitTag", {
                value: formatNumber(container.heightLimitCm || container.heightCm)
              }) }}
            </strong>
            <strong v-if="container.packingEligible === false">{{ ui("container.referenceOnly") }}</strong>
            <span v-if="container.caution">{{ container.caution }}</span>
          </div>

          <details class="equipment-sources">
            <summary>
              {{ ui("container.sources") }}
              <el-icon aria-hidden="true"><ArrowDown /></el-icon>
            </summary>
            <div class="equipment-sources-body">
              <b>{{ ui("container.dimensionBasis") }}</b>
              <p>{{ sourceText(container.dimensionBasis, ui("container.manualDimensions")) }}</p>
              <el-link
                v-if="container.dimensionSourceUrl"
                type="primary"
                :href="container.dimensionSourceUrl"
                target="_blank"
                rel="noopener noreferrer"
              >
                {{ tr(container.dimensionSource) }}
              </el-link>
              <p v-else>{{ sourceText(container.dimensionSource, ui("container.userDefinedDimensions")) }}</p>
              <p>{{ sourceText(container.dimensionNote, ui("container.customNote")) }}</p>
              <b v-if="container.referencePriceSourceUrl || container.referencePriceBasis">
                {{ ui("container.referencePriceSourceFallback") }}
              </b>
              <el-link
                v-if="container.referencePriceSourceUrl"
                type="primary"
                :href="container.referencePriceSourceUrl"
                target="_blank"
                rel="noopener noreferrer"
              >
                {{ priceSourceText(container) }}
              </el-link>
              <p v-if="container.referencePriceBasis">{{ sourceText(container.referencePriceBasis, "") }}</p>
            </div>
          </details>
        </div>
      </article>
    </TransitionGroup>
    <div v-if="!referenceRows.length" class="equipment-catalog-empty">
      <strong>{{ wt("equipmentNoMatches") }}</strong>
      <el-button v-if="equipmentQuery" link type="primary" @click="equipmentQuery = ''">{{
        wt("manifestResetSearch")
      }}</el-button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { ArrowDown, InfoFilled, Search } from "@element-plus/icons-vue";
import WorkspacePageHeader from "./workspace/WorkspacePageHeader.vue";
import { wt } from "./workspace/workspaceCopy";
import { currentLocale } from "../i18n";
import { translateLegacyText } from "../i18n/legacyText";
import { translateUiText } from "../i18n/uiText";

const props = defineProps({
  containers: { type: Array, default: () => [] }
});

const allReferenceRows = computed(() =>
  (props.containers as any[]).map((container) => {
    const visualKind = container.visualKind || inferVisualKind(container);
    return {
      ...container,
      visualKind,
      usagePriority: container.usagePriority || inferPriority(container),
      caution: equipmentCaution(container.id, visualKind)
    };
  })
);

function equipmentCaution(id: string, kind: string) {
  if (id === "20hq") return ui("container.review20HQ");
  if (id === "40hq") return ui("container.review40HQ");
  if (kind === "flat-rack") return ui("container.reviewFlatRack");
  if (kind === "open-top") return ui("container.reviewOpenTop");
  if (kind === "reefer") return ui("container.reviewReefer");
  if (kind === "tank") return ui("container.reviewTank");
  if (kind === "garment") return ui("container.reviewGarment");
  return "";
}

const equipmentFilter = ref("all");
const equipmentQuery = ref("");
const referenceRows = computed(() => {
  const query = equipmentQuery.value.trim().toLocaleLowerCase(currentLocale.value);
  return allReferenceRows.value.filter((row) => {
    const inCategory =
      equipmentFilter.value === "all" ||
      (equipmentFilter.value === "common"
        ? row.usagePriority === "common"
        : row.usagePriority !== "common");
    return (
      inCategory &&
      (!query ||
        [row.id, row.name, tr(row.name)].some((value) =>
          String(value ?? "")
            .toLocaleLowerCase(currentLocale.value)
            .includes(query)
        ))
    );
  });
});
const equipmentFilters = computed(() => [
  { value: "all", label: ui("container.filterAll"), count: allReferenceRows.value.length },
  {
    value: "common",
    label: ui("container.filterCommon"),
    count: allReferenceRows.value.filter((row) => row.usagePriority === "common").length
  },
  {
    value: "special",
    label: ui("container.filterSpecial"),
    count: allReferenceRows.value.filter((row) => row.usagePriority !== "common").length
  }
]);

function inferVisualKind(container: any) {
  const text = `${container?.id || ""} ${container?.name || ""}`.toLowerCase();
  if (/tank|罐/.test(text)) return "tank";
  if (/garment|挂衣/.test(text)) return "garment";
  if (/ot|open.?top|开顶/.test(text)) return "open-top";
  if (/fr|flat|平板/.test(text)) return "flat-rack";
  if (/rf|reefer|冷藏/.test(text)) return "reefer";
  if (/hq|high|高/.test(text)) return "high-cube";
  return "dry";
}

function inferPriority(container: any) {
  const kind = inferVisualKind(container);
  if (kind === "dry" || kind === "high-cube") return "common";
  return "special";
}

function containerIcon(name: string) {
  if (name.includes("TANK") || name.includes("罐")) return "TK";
  if (name.includes("挂衣")) return "GOH";
  if (name.includes("OT") || name.includes("开顶")) return "OT";
  if (name.includes("FR") || name.includes("平板")) return "FR";
  if (name.includes("RF") || name.includes("冷藏")) return "RF";
  if (name.includes("45")) return "45";
  if (name.includes("40")) return "40";
  return "20";
}

function containerModelStyle(container: any) {
  const length = Number(container.lengthCm) || 606;
  const width = Number(container.widthCm) || 244;
  // A flat rack's configured loading limit includes cargo above its end walls.
  const height = container.visualKind === "flat-rack" ? 200 : Number(container.heightCm) || 259;
  const scale = Math.min(0.225, 220 / length);
  return {
    "--model-length": `${length * scale}px`,
    "--model-width": `${width * scale}px`,
    "--model-height": `${height * scale}px`
  };
}

function dimensionText(container: any) {
  const dimensions = [container.lengthCm, container.widthCm, container.heightCm].map((value) =>
    Number(value || 0)
  );
  if (dimensions.every((value) => !(value > 0))) return ui("container.dimensionsNotApplicable");
  return `${dimensions.map(formatNumber).join(" × ")} cm`;
}

function payloadText(container: any) {
  const value = Number(container?.payloadKg || 0);
  if (!value) return "-";
  return value >= 1000 ? `${formatNumber(value / 1000)} t` : `${formatNumber(value)} kg`;
}

function priceText(container: any) {
  const value = referencePriceValue(container);
  if (!value) return ui("container.priceMissing");
  return `${referenceCurrency(container)} ${formatMoney(value)}`;
}

function referencePriceValue(container: any) {
  const explicit = Number(container?.referencePrice ?? container?.price ?? container?.freightPrice);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  return 0;
}

function referenceCurrency(container: any) {
  return String(container?.referenceCurrency || container?.currency || "USD").toUpperCase();
}

function priceSourceText(container: any) {
  return sourceText(container.referencePriceSource, ui("container.referencePriceSourceFallback"));
}

function formatNumber(value: unknown) {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric) || numeric <= 0) return "-";
  return Number.isInteger(numeric) ? String(numeric) : numeric.toFixed(1).replace(/\.0$/, "");
}

function formatMoney(value: number) {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric) || numeric <= 0) return "-";
  return new Intl.NumberFormat(currentLocale.value === "en-US" ? "en-US" : "zh-CN", {
    maximumFractionDigits: numeric >= 100 ? 0 : 2
  }).format(numeric);
}

function priorityText(value: string) {
  return (
    {
      common: ui("container.priority.common"),
      limited: ui("container.priority.limited"),
      special: ui("container.priority.special")
    }[value] || ui("container.priority.custom")
  );
}

function sourceText(value: unknown, fallback: string) {
  return tr(value || fallback);
}

function tr(value: unknown) {
  return translateLegacyText(value == null ? "" : String(value), currentLocale.value);
}

function ui(key, params) {
  return translateUiText(key, currentLocale.value, params);
}

function priorityTagType(value: string) {
  return (
    {
      common: "success",
      limited: "warning",
      special: "info"
    }[value] || "primary"
  );
}
</script>

<style scoped>
.container-reference-page.equipment-catalog {
  --planner-accent: #395cc9;
  --planner-ink: #172844;
  --planner-line: var(--color-border);
  --planner-canvas: #f5f7fb;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: var(--workspace-page-padding, 16px);
}
.container-reference-page.equipment-catalog > .workspace-page-header {
  padding: 0;
  border: 0;
}
.container-reference-page.equipment-catalog > .workspace-page-header :deep(.workspace-page-header__title) {
  font-size: clamp(22px, 2vw, 28px);
  font-weight: 650;
  letter-spacing: -0.02em;
}
.equipment-back,
.equipment-filters button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 34px;
  padding: 6px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-control);
  background: var(--color-surface);
  color: var(--color-secondary);
  text-decoration: none;
  font-size: 13px;
  font-weight: 500;
}
.equipment-back:hover,
.equipment-filters button:hover {
  border-color: var(--planner-accent);
  color: var(--planner-accent);
}
.equipment-catalog .equipment-catalog-controls {
  padding: 0;
  border: 0;
}
.equipment-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.equipment-filters span {
  white-space: nowrap;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.equipment-advisory {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 8px;
  background: #eaf0fb;
  color: var(--color-secondary);
  font-size: 13px;
  line-height: 1.6;
}
.equipment-advisory .el-icon {
  margin-top: 3px;
  color: var(--planner-accent);
  font-size: 15px;
}
.equipment-catalog .container-reference-grid {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 318px), 1fr));
  gap: 14px;
}
.container-reference-grid:has(.equipment-sources[open]) {
  align-items: start;
}
.equipment-catalog .container-reference-card {
  min-width: 0;
  border-radius: 12px;
  transition: border-color var(--motion-fast);
}
.equipment-catalog .container-reference-card:is(:hover, :focus-within) {
  border-color: var(--color-border-strong);
}
.equipment-catalog .container-model-stage {
  min-height: 118px;
}
.equipment-catalog .container-model {
  transform: scale3d(.88, .88, .88) rotateX(-20deg) rotateY(-32deg);
}
.equipment-facts {
  display: flex;
  flex: 1;
  flex-direction: column;
  padding-inline: 16px;
}
.equipment-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
  margin: 12px 0 6px;
}
.equipment-heading h2 {
  margin: 0;
  color: var(--planner-ink);
  font-size: 18px;
  font-weight: 650;
  overflow-wrap: anywhere;
}
.equipment-specs {
  margin: 0 0 10px;
}
.equipment-specs > div {
  display: flex;
  gap: 12px;
  align-items: baseline;
  justify-content: space-between;
  padding-block: 5px;
}
.equipment-specs dt {
  flex: none;
  max-width: 46%;
  color: var(--color-muted);
  font-size: 13px;
}
.equipment-specs dd {
  margin: 0;
  text-align: right;
  color: var(--planner-ink);
  font-size: 14px;
  font-weight: 550;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.equipment-specs dd.is-missing {
  color: var(--color-muted);
  font-size: 12px;
  font-weight: 450;
}
.equipment-caution {
  margin-bottom: 10px;
  color: #895115;
  font-size: 12px;
  line-height: 1.6;
}
.equipment-caution strong {
  margin-right: 8px;
  font-weight: 650;
}
.equipment-sources {
  margin-top: auto;
  border-top: 1px solid var(--color-border);
}
.equipment-sources summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 38px;
  color: var(--planner-accent);
  font-size: 13px;
  font-weight: 500;
  list-style: none;
  cursor: pointer;
}
.equipment-sources summary::-webkit-details-marker {
  display: none;
}
.equipment-sources summary:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.equipment-sources summary:focus-visible {
  outline: 2px solid var(--color-ring);
  outline-offset: 1px;
  border-radius: 4px;
}
.equipment-sources[open] summary .el-icon {
  transform: rotate(180deg);
}
.equipment-sources-body {
  display: grid;
  gap: 4px;
  padding-bottom: 14px;
  font-size: 13px;
  color: var(--color-muted);
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.equipment-sources-body b {
  color: var(--planner-ink);
  font-weight: 600;
}
.equipment-sources-body b:not(:first-child) {
  margin-top: 6px;
}
.equipment-sources-body p {
  margin: 0;
}
.equipment-sources-body .el-link {
  justify-self: start;
  text-align: left;
  font-size: inherit;
}
@media (max-width: 760px), (pointer: coarse) {
  .equipment-back,
  .equipment-filters button,
  .equipment-sources summary,
  .equipment-catalog .el-link {
    min-height: 44px;
  }
}
@media (max-width: 600px) {
  .equipment-catalog :deep(.workspace-page-header__actions) {
    width: auto;
  }
  .equipment-catalog-controls .el-input {
    flex: 1 1 162px;
    min-width: 0;
  }
  .equipment-filters {
    width: 100%;
  }
  .equipment-filters button {
    flex: 1;
    min-width: 0;
    gap: 4px;
    padding-inline: 6px;
  }
}
</style>
