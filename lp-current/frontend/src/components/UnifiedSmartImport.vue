<template>
  <section
    class="unified-smart-import"
    :class="{ 'has-review': hasReview }"
    data-i18n-ignore
    :aria-label="copy.title"
  >
    <WorkspacePageHeader class="import-page-heading" :title="copy.title" :description="copy.description">
      <template #actions>
        <span class="import-review-badge"><span aria-hidden="true">✓</span>{{ copy.reviewBadge }}</span>
      </template>
    </WorkspacePageHeader>
    <ol class="import-progress" :aria-label="copy.stepsLabel">
      <li :class="{ active: !hasReview }" :aria-current="!hasReview ? 'step' : undefined">
        <span>1</span>
        <div>
          <strong>{{ copy.sourceStep }}</strong
          ><small>{{ copy.sourceStepHint }}</small>
        </div>
      </li>
      <li :class="{ active: hasReview }" :aria-current="hasReview ? 'step' : undefined">
        <span>2</span>
        <div>
          <strong>{{ copy.reviewStep }}</strong
          ><small>{{ copy.reviewStepHint }}</small>
        </div>
      </li>
      <li>
        <span>3</span>
        <div>
          <strong>{{ copy.importStep }}</strong
          ><small>{{ copy.importStepHint }}</small>
        </div>
      </li>
    </ol>
    <div class="import-source-card">
      <label
        class="unified-source-picker"
        :class="{ 'has-file': primaryFile }"
        @dragover.prevent
        @drop.prevent="selectPrimaryDrop"
      >
        <svg
          class="import-source-icon"
          viewBox="0 0 40 40"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M30 18v-7l-8-8H7a2 2 0 0 0-2 2v30a2 2 0 0 0 2 2h14M22 3v9h8" />
          <path d="M11 17h11m-11 5h8m-8 5h6" />
          <path d="M29 36V23m-6 6 6-6 6 6" stroke="#0e716e" stroke-width="2.5" />
        </svg>
        <span class="import-source-copy"
          ><strong>{{ primaryFile?.name || copy.choose }}</strong
          ><span>{{ primaryFile ? copy.replaceSource : copy.support }}</span></span
        >
        <span class="import-source-action">{{
          primaryFile ? copy.changeSource : copy.browse
        }}</span>
        <input
          type="file"
          accept=".xlsx,.xls,.csv,.tsv,.png,.jpg,.jpeg,image/png,image/jpeg"
          :aria-label="copy.choose"
          @change="selectPrimary"
        />
      </label>
      <div class="import-source-options">
        <button type="button" @click="downloadTaggedTemplate(currentLocale)">{{ copy.taggedDownload }}</button>
        <button type="button" @click="templateInput.click()">{{ copy.taggedUpload }}</button>
        <input ref="templateInput" type="file" hidden data-cargo-template accept=".xlsx,.xls,.csv,.tsv" @change="selectTemplate" />
        <span>{{ copy.orText }}</span>
        <button type="button" :aria-pressed="kind === 'text'" @click="useTextSource">
          {{ kind === 'text' ? copy.textActive : copy.useText }}
        </button>
        <button v-if="kind === 'text' && savedFile" type="button" @click="activateFile(savedFile)">
          {{ copy.resumeFile }} · {{ savedFile.name }}
        </button>
        <small v-if="kind !== 'text' && textDraft">{{ copy.textSaved }}</small>
        <small class="template-guide">{{ copy.taggedHelp }}</small>
      </div>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="kind === 'workbook'">
      <ExcelTemplatePage
        v-if="primaryFile || sourceHandoff"
        :key="primaryRevision"
        coordinated
        recognition-input="excel"
        :source-file="primaryFile"
        :local-template="localTemplate"
        :current-cargo-count="currentCargoCount"
        :review-source="sourceHandoff"
        :external-import-blocked="crossBlocked"
        @review-change="primaryHandlers.workbookReview"
        @import-cargos="primaryHandlers.workbookImport"
      />
      <details v-if="primaryFile && !localTemplate" class="unified-cross-check" :open="!!auxiliaryFile">
        <summary>
          <span>{{ copy.auxiliary }}</span
          ><small>{{ copy.optional }}</small>
        </summary>
        <p>{{ copy.auxiliaryHint }}</p>
        <label class="unified-file-button"
          >{{ copy.chooseAuxiliary
          }}<input type="file" accept="image/png,image/jpeg" @change="selectAuxiliary"
        /></label>
        <template v-if="auxiliaryFile">
          <strong>{{ auxiliaryFile.name }}</strong>
          <button type="button" @click="removeAuxiliary">{{ copy.removeAuxiliary }}</button>
          <ScreenshotImportReview
            :key="auxiliaryRevision"
            :source-file="auxiliaryFile"
            review-only
            @review-change="auxiliaryHandlers.review"
          />
          <p role="status">
            <strong>{{ crossReview.canImport ? copy.matched : copy.blocked }}</strong> ·
            {{ crossReview.matchedCount }} {{ copy.identity }}
          </p>
          <p>{{ copy.matchedHint }}</p>
          <p>{{ copy.sourceTotals }}</p>
          <div v-if="crossReview.differences.length" class="unified-differences">
            <table>
              <thead>
                <tr>
                  <th>{{ copy.identity }}</th>
                  <th>{{ copy.field }}</th>
                  <th>{{ copy.workbook }}</th>
                  <th>{{ copy.image }}</th>
                  <th>{{ copy.issue }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(difference, index) in crossReview.differences" :key="index">
                  <td>{{ difference.identity || copy.none }}</td>
                  <td>{{ copy.fields[difference.field] || difference.field || copy.none }}</td>
                  <td>{{ display(difference.workbookValue) }}</td>
                  <td>{{ display(difference.imageValue) }}</td>
                  <td>{{ copy.codes[difference.code] || difference.code }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <label class="unified-confirm"
            ><input v-model="crossConfirmed" type="checkbox" :disabled="!crossReview.canImport" />{{
              copy.confirm
            }}</label
          >
        </template>
        <p v-else>{{ copy.noVisual }}</p>
      </details>
    </template>
    <ScreenshotImportReview
      v-else-if="kind === 'image' && primaryFile"
      :key="primaryRevision"
      coordinated
      :source-file="primaryFile"
      @review-change="primaryHandlers.imageReview"
      @import-cargos="primaryHandlers.imageImport"
    />
    <ExcelTemplatePage
      v-else-if="kind === 'text'"
      :key="`text-${primaryRevision}`"
      coordinated
      recognition-input="text"
      :source-text="textDraft"
      :current-cargo-count="currentCargoCount"
      @update:source-text="primaryHandlers.textDraft"
      @review-change="primaryHandlers.textReview"
      @import-cargos="primaryHandlers.textImport"
    />
    <p v-if="kind !== 'text' && !primaryFile" class="import-source-guidance">
      {{ copy.excelGuidance }}
    </p>
  </section>
</template>
<script setup>
import { computed, ref, watch } from "vue";
import { downloadTaggedTemplate } from "../services/excelImport.js";
import { currentLocale } from "../i18n";
import ExcelTemplatePage from "./ExcelTemplatePage.vue";
import WorkspacePageHeader from "./workspace/WorkspacePageHeader.vue";
import ScreenshotImportReview from "./ScreenshotImportReview.vue";
import { unifiedImportMessages } from "../i18n/unifiedImportMessages.js";
import { taskReconciliation } from "../services/packingReconciliation.js";
import {
  classifySmartImportFile,
  crossCheckImportEvidence
} from "../services/unifiedSmartImport.js";
const props = defineProps({
  currentCargoCount: { type: Number, default: 0 },
  reviewSource: { type: Object, default: null },
  initialSource: { type: String, default: "" },
  importMode: {
    type: String,
    default: "auto",
    validator: (value) => ["auto", "excel", "image", "text"].includes(value)
  }
});
const emit = defineEmits(["import-cargos"]);
const copy = computed(
  () => unifiedImportMessages[currentLocale.value] || unifiedImportMessages["zh-CN"]
);
const templateInput = ref(null);
const localTemplate = ref(false);
const hasReview = computed(() => !!(workbookReview.value?.task || imageReview.value?.task ||
  (kind.value === "workbook" && localTemplate.value && primaryFile.value)));
const primaryFile = ref(null),
  savedFile = ref(null),
  sourceHandoff = ref(null),
  textDraft = ref(""),
  sourceInteracted = ref(false),
  kind = ref("text"),
  error = ref(""),
  primaryRevision = ref(0);
const auxiliaryFile = ref(null),
  auxiliaryRevision = ref(0),
  workbookReview = ref(null),
  imageReview = ref(null),
  crossConfirmed = ref(false);
const crossReview = computed(() =>
  crossCheckImportEvidence(workbookReview.value, imageReview.value)
);
const crossBlocked = computed(
  () => !!auxiliaryFile.value && (!crossReview.value.canImport || !crossConfirmed.value)
);
const display = (value) => (value == null || value === "" ? copy.value.none : String(value));
function removeAuxiliary() {
  auxiliaryFile.value = null;
  imageReview.value = null;
  crossConfirmed.value = false;
  auxiliaryRevision.value++;
}
function selectPrimaryDrop(event) {
  selectPrimary({ target: { files: event.dataTransfer?.files, value: "" } });
}
function selectPrimary(event) {
  const files = Array.from(event.target.files || []);
  event.target.value = "";
  if (!files.length) return;
  if (files.length !== 1) {
    error.value = copy.value.oneSource;
    return;
  }
  activateFile(files[0]);
}
function selectTemplate(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  if (classifySmartImportFile(file) !== "workbook") {
    error.value = copy.value.invalid;
    return;
  }
  activateFile(file, true);
}
function activateFile(file, local = false) {
  const nextKind = classifySmartImportFile(file);
  if (
    !nextKind ||
    !file.size ||
    (nextKind === "image" && file.size > 5 * 1024 * 1024)
  ) {
    error.value = copy.value.invalid;
    return;
  }
  error.value = "";
  sourceInteracted.value = true;
  removeAuxiliary();
  workbookReview.value = null;
  sourceHandoff.value = null;
  localTemplate.value = local;
  primaryFile.value = file;
  savedFile.value = local ? null : file;
  kind.value = nextKind;
  primaryRevision.value++;
}
function selectAuxiliary(event) {
  if (kind.value !== "workbook") return;
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  if (classifySmartImportFile(file) !== "image" || !file.size || file.size > 5 * 1024 * 1024) {
    error.value = copy.value.invalid;
    return;
  }
  error.value = "";
  crossConfirmed.value = false;
  imageReview.value = null;
  auxiliaryFile.value = file;
  auxiliaryRevision.value++;
}
function updateWorkbookReview(review) {
  workbookReview.value = review;
  crossConfirmed.value = false;
}
function updateImageReview(review) {
  imageReview.value = review;
  crossConfirmed.value = false;
}
function forwardWorkbookImport(payload) {
  if (kind.value !== "workbook" || crossBlocked.value) return;
  if (!auxiliaryFile.value) {
    emit("import-cargos", payload);
    return;
  }
  // Preserve both independent source reports and reviewed values as audit evidence, without merging totals.
  const crossCheck = {
    status: "human-reviewed-agreement",
    workbookTaskId: workbookReview.value.task.id,
    imageTaskId: imageReview.value.task.id,
    matchedCount: crossReview.value.matchedCount,
    workbookRows: JSON.parse(JSON.stringify(workbookReview.value.rows)),
    imageRows: JSON.parse(JSON.stringify(imageReview.value.rows)),
    imageSourceReport: JSON.parse(JSON.stringify(taskReconciliation(imageReview.value.task))),
    humanConfirmed: true
  };
  emit("import-cargos", {
    ...payload,
    cargos: payload.cargos.map((cargo) => ({
      ...cargo,
      packageInfo: { ...(cargo.packageInfo || {}), crossCheck }
    }))
  });
}
function forwardImageImport(payload) {
  if (kind.value === "image") emit("import-cargos", payload);
}
function forwardTextImport(payload) {
  if (kind.value === "text") emit("import-cargos", payload);
}
function useTextSource() {
  sourceInteracted.value = true;
  if (kind.value === "text") return;
  changeSourceKind("text");
}
function changeSourceKind(nextKind) {
  removeAuxiliary();
  primaryFile.value = null;
  sourceHandoff.value = null;
  workbookReview.value = null;
  error.value = "";
  kind.value = nextKind;
  primaryRevision.value++;
}
// Capture a source generation for each mounted reviewer. A disposed child cannot
// overwrite another source or forward a late import event after a source switch.
const primaryHandlers = computed(() => {
  const revision = primaryRevision.value;
  const current = (expected) => revision === primaryRevision.value && kind.value === expected;
  return {
    workbookReview: (review) => { if (current("workbook")) updateWorkbookReview(review); },
    workbookImport: (payload) => { if (current("workbook")) forwardWorkbookImport(payload); },
    imageReview: (review) => { if (current("image")) updateImageReview(review); },
    imageImport: (payload) => { if (current("image")) forwardImageImport(payload); },
    textReview: (review) => { if (current("text")) updateWorkbookReview(review); },
    textImport: (payload) => { if (current("text")) forwardTextImport(payload); },
    textDraft: (value) => {
      if (current("text")) {
        sourceInteracted.value = true;
        textDraft.value = String(value ?? "");
      }
    }
  };
});
const auxiliaryHandlers = computed(() => {
  const sourceRevision = primaryRevision.value;
  const revision = auxiliaryRevision.value;
  return {
    review: (review) => {
      if (sourceRevision === primaryRevision.value && revision === auxiliaryRevision.value &&
          kind.value === "workbook" && auxiliaryFile.value) updateImageReview(review);
    }
  };
});
watch(
  () => props.initialSource || props.importMode,
  (source) => {
    // A legacy URL hints at the first empty view; it never replaces user input
    // or a running/reviewed source when navigation only changes the query.
    if (sourceInteracted.value) return;
    const nextKind = source === "excel" ? "workbook" : source === "image" ? "image" : "text";
    if (nextKind !== kind.value) changeSourceKind(nextKind);
  },
  { flush: "sync", immediate: true }
);
watch(
  () => props.reviewSource,
  (source) => {
    if (!source) return;
    sourceInteracted.value = true;
    removeAuxiliary();
    kind.value = "workbook";
    localTemplate.value = false;
    primaryFile.value = source.file || null;
    savedFile.value = source.file || null;
    sourceHandoff.value = source;
    workbookReview.value = null;
    primaryRevision.value++;
  },
  { immediate: true }
);
</script>
<style scoped>
.unified-smart-import {
  --import-ink: #0c1c3a;
  --import-muted: #566b80;
  display: grid;
  gap: 10px;
  min-width: 0;
  color: var(--import-ink);
  font: 400 14px/1.6 var(--font-ui);
  animation: import-arrive 240ms ease-out;
}
h1,
h2,
h3,
p {
  margin: 0;
}
p {
  line-height: 1.7;
  color: var(--import-muted);
  font-size: 14px;
}
.import-page-heading { align-items: center; margin: 0; }
.import-review-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: #426e64;
  background: #edf7f2;
  border: 1px solid #d7e9df;
  border-radius: 6px;
  padding: 4px 9px;
  font-size: 12px;
  white-space: nowrap;
}
.import-progress {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  list-style: none;
  margin: 0;
  padding: 14px 18px;
  border-radius: 10px;
  border: 1px solid var(--planner-line);
  color: var(--import-muted);
  font-size: 13px;
}
.import-progress li {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.import-progress li:not(:last-child)::after {
  content: "";
  flex: 1;
  min-width: 18px;
  height: 1px;
  margin-left: 8px;
  background: #dbe5f1;
}
.import-progress li > div {
  display: grid;
  gap: 3px;
}
.import-progress strong {
  color: var(--import-ink);
  font-weight: 600;
}
.import-progress small {
  font-size: 12px;
  font-weight: 400;
  color: var(--import-muted);
}
.import-progress li > span {
  flex: none;
  border: 1px solid #aab9ce;
  border-radius: 50%;
  width: 26px;
  height: 26px;
  background: #f4f7fa;
  color: #506981;
  display: grid;
  place-items: center;
  font-size: 15px;
  font-weight: 600;
}
.import-progress li.active strong {
  color: var(--planner-accent);
}
.import-progress li.active > span {
  color: white;
  background: var(--planner-accent);
  border-color: var(--planner-accent);
}
.import-source-card {
  padding: 14px 16px;
  border: 1px solid var(--planner-line);
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 4px 18px #0c1c3a03;
}
.unified-source-picker {
  position: relative;
  display: flex;
  flex-direction: row;
  justify-content: flex-start;
  align-items: center;
  gap: 20px;
  min-height: 98px;
  padding: 15px 24px;
  border: 1px dashed #aec2d3;
  border-radius: 7px;
  background: #f9fbff;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 180ms,
    background 180ms;
}
.unified-source-picker:hover {
  border-color: var(--planner-accent);
  background: #f4f8ff;
}
.unified-source-picker:focus-within {
  outline: 2px solid var(--planner-accent);
  outline-offset: 4px;
}
.import-source-icon {
  width: 42px;
  height: 42px;
  flex: none;
  color: var(--planner-accent);
}
.import-source-copy {
  display: grid;
  flex: 1;
  gap: 3px;
  min-width: 0;
}
.import-source-copy strong {
  font-size: 17px;
  font-weight: 650;
  overflow-wrap: anywhere;
}
.import-source-copy > span {
  color: var(--import-muted);
  font-size: 13px;
}
.import-source-action {
  flex: none;
  background: var(--planner-accent);
  padding: 8px 16px;
  border: 1px solid var(--planner-accent);
  border-radius: 6px;
  color: white;
  font-size: 13px;
  font-weight: 600;
}
.unified-source-picker input,
.unified-file-button input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.has-review .import-source-card {
  padding: 6px;
}
.import-source-options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 11px 2px 0;
  color: var(--import-muted);
  font-size: 13px;
}
.import-source-options button {
  max-width: 100%;
  min-height: 36px;
  padding: 6px 10px;
  overflow-wrap: anywhere;
}
.import-source-options button[aria-pressed="true"] {
  color: var(--color-primary, #0c1c3a);
  background: var(--color-surface-subtle, #f4f7fc);
  border-color: transparent;
}
.import-source-options .template-guide { flex-basis: 100%; }
.import-source-options small {
  font-size: 12px;
}
.has-review .unified-source-picker {
  flex-direction: row;
  justify-content: flex-start;
  min-height: 54px;
  padding: 8px 12px;
  gap: 10px;
  box-sizing: border-box;
  text-align: left;
}
.has-review .import-source-icon {
  width: 32px;
  height: 32px;
}
.has-review .import-source-copy {
  gap: 2px;
}
.has-review .import-source-copy strong {
  font-size: 14px;
}
.has-review .import-source-action {
  margin-left: auto;
  padding: 6px 10px;
  white-space: nowrap;
}
.unified-cross-check {
  padding: 8px 12px;
  border: 1px solid #e2e9f3;
  border-radius: 10px;
  background: #fff;
}
.unified-cross-check summary {
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 34px;
  font-size: 15px;
  font-weight: 600;
}
.unified-cross-check summary::after {
  content: "+";
  font-size: 20px;
  color: #6b7d99;
}
.unified-cross-check[open] summary::after {
  content: "−";
}
.unified-cross-check summary small {
  margin-left: auto;
  color: var(--import-muted);
  font-size: 12px;
  font-weight: 400;
}
.unified-cross-check > :not(summary) {
  margin-top: 8px;
}
.unified-file-button,
button {
  position: relative;
  display: inline-flex;
  min-height: 36px;
  align-items: center;
  border: 1px solid #d5e2f5;
  border-radius: 6px;
  padding: 6px 10px;
  background: #fff;
  color: var(--planner-accent);
  cursor: pointer;
  font: inherit;
  font-size: 13px;
}
.unified-file-button:focus-within,
button:focus-visible,
summary:focus-visible {
  outline: 2px solid var(--planner-accent);
  outline-offset: 3px;
}
.unified-differences {
  overflow-x: auto;
}
table {
  border-collapse: collapse;
  width: 100%;
  min-width: 660px;
  background: white;
  font-size: 13px;
}
th,
td {
  text-align: left;
  border-bottom: 1px solid #e2e9f3;
  padding: 7px 10px;
}
th {
  background: #f4f7fc;
  color: #0c1c3a;
  font-weight: 600;
}
.unified-confirm {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 13px;
  line-height: 1.7;
}
.unified-confirm input {
  margin-top: 4px;
  accent-color: var(--planner-accent);
}
.import-source-guidance {
  padding: 0 3px;
}
[role="alert"] {
  color: #a33d36;
}
@keyframes import-arrive {
  from {
    opacity: 0;
    transform: translateY(7px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
@media (max-width: 680px) {
  .import-page-heading {
    align-items: flex-start;
  }
  .import-review-badge {
    display: none;
  }
  .import-progress {
    gap: 8px;
    padding: 10px;
    font-size: 12px;
  }
  .import-progress li {
    gap: 5px;
    align-items: center;
    flex-direction: column;
    text-align: center;
  }
  .import-progress li > span {
    width: 26px;
    height: 26px;
    font-size: 14px;
  }
  .import-progress small,
  .import-progress li::after {
    display: none;
  }
  .unified-source-picker {
    min-height: 94px;
    padding: 8px 10px;
    gap: 6px;
    flex-wrap: wrap;
  }
  .import-source-copy {
    flex-basis: calc(100% - 50px);
  }
  .import-source-action {
    margin-left: 44px;
    min-height: 44px;
    display: inline-flex;
    align-items: center;
  }
  .has-review .unified-source-picker {
    flex-wrap: wrap;
    padding: 8px 10px;
  }
  .has-review .import-source-copy {
    flex: 1;
    min-width: 130px;
  }
  .import-source-card { padding: 10px; }
  .import-source-icon { width: 34px; height: 34px; }
  .import-source-copy strong { font-size: 14px; }
  .import-source-action { justify-content: center; width: 100%; margin: 5px 0 0; }
  .import-page-heading :deep(.workspace-page-header__actions) { display: none; }
}
@media (max-width: 760px), (pointer: coarse) {
  button,
  .import-source-options button,
  .unified-file-button,
  .unified-cross-check summary,
  .unified-confirm {
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .unified-smart-import {
    animation: none;
  }
  .unified-source-picker {
    transition: none;
  }
  .unified-source-picker:hover {
    transform: none;
  }
}
</style>
