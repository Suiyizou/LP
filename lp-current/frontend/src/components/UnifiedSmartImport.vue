<template>
  <section
    ref="surface"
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
    <div v-if="dragging" class="import-drop-overlay" role="status">
      <span>{{ copy.dropActive }}</span>
    </div>
    <div class="import-source-card">
      <div class="source-grid">
        <button type="button" data-source="text" :aria-pressed="kind === 'text'" @click="focusText">
          <span class="source-icon"><Document /></span>
          <span><strong>{{ copy.sourceText }}</strong><small>{{ copy.textHint }}</small></span>
        </button>
        <button type="button" data-source="image" :aria-pressed="kind === 'image'" @click="imageInput.click()">
          <span class="source-icon"><Picture /></span>
          <span><strong>{{ copy.sourceImage }}</strong><small>{{ copy.imageHint }}</small></span>
        </button>
        <button type="button" data-source="excel" :aria-pressed="kind === 'workbook' && !!primaryFile" @click="sheetInput.click()">
          <span class="source-icon"><Grid /></span>
          <span><strong>{{ copy.sourceWorkbook }}</strong><small>{{ copy.workbookHint }}</small></span>
        </button>
      </div>
      <input ref="imageInput" type="file" hidden data-import-file="image" accept=".png,.jpg,.jpeg,image/png,image/jpeg" @change="selectPrimary" />
      <input ref="sheetInput" type="file" hidden data-import-file="excel" accept=".xlsx,.xls,.csv,.tsv" @change="selectPrimary" />
      <div class="import-source-options">
        <span v-if="primaryFile" class="import-filename" :title="primaryFile.name">{{ primaryFile.name }}</span>
        <span v-else>{{ copy.dropHint }}</span>
        <button v-if="kind === 'text' && savedFile" type="button" @click="activateFile(savedFile)">
          {{ copy.resumeFile }} · {{ savedFile.name }}
        </button>
        <small v-if="kind !== 'text' && textDraft">{{ copy.textSaved }}</small>
        <button type="button" class="sample-sheet" @click="downloadTaggedTemplate(currentLocale)">{{ copy.taggedDownload }}</button>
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
        @local-workbook="primaryHandlers.localWorkbook"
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
  </section>
</template>
<script setup>
import { computed, nextTick, onMounted, onBeforeUnmount, ref, watch } from "vue";
import { Document, Picture, Grid } from "@element-plus/icons-vue";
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
const imageInput = ref(null), sheetInput = ref(null);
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
const surface = ref(null);
const dragging = ref(false);
function stopDragging() { dragging.value = false; }
function handleFileDrag(event) {
  if (!surface.value?.getClientRects().length) return;
  const transfer = event.dataTransfer;
  if (!transfer?.files?.length && !Array.from(transfer?.types || []).includes("Files")) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.type === "drop") {
    stopDragging();
    selectPrimaryDrop(event);
  } else {
    transfer.dropEffect = "copy";
    dragging.value = true;
  }
}
function leavePage(event) {
  if (!event.relatedTarget) stopDragging();
}
const dragListeners = { dragenter: handleFileDrag, dragover: handleFileDrag, drop: handleFileDrag,
  dragleave: leavePage, dragend: stopDragging, blur: stopDragging };
onMounted(() => {
  for (const [name, fn] of Object.entries(dragListeners)) window.addEventListener(name, fn, true);
});
onBeforeUnmount(() => {
  for (const [name, fn] of Object.entries(dragListeners)) window.removeEventListener(name, fn, true);
});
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
async function focusText() {
  useTextSource();
  await nextTick();
  document.getElementById("smart-import-cargo-text")?.focus();
}
function pasteSource(event) {
  if (event.defaultPrevented || event.target?.closest?.('[role="dialog"], input, [contenteditable="true"]') ||
      Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]')).some(dialog => dialog.getClientRects().length)) return;
  const files = Array.from(event.clipboardData?.files || []);
  if (!files.length && kind.value === "text" && !textDraft.value && !hasReview.value &&
      !event.target?.closest?.("textarea")) {
    const text = event.clipboardData?.getData("text/plain");
    const input = document.getElementById("smart-import-cargo-text");
    if (input && !input.disabled && text?.trim()) {
      event.preventDefault();
      input.focus();
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return;
  }
  if (!files.length || !files.some((item) => item.type.startsWith("image/"))) return;
  event.preventDefault();
  selectPrimary({ target: { files, value: "" } });
}
onMounted(() => document.addEventListener("paste", pasteSource));
onBeforeUnmount(() => document.removeEventListener("paste", pasteSource));
function activateFile(file) {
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
  localTemplate.value = false;
  primaryFile.value = file;
  savedFile.value = file;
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
  error.value = "";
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
    localWorkbook: () => {
      if (!current("workbook")) return;
      removeAuxiliary();
      localTemplate.value = true;
    },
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
    const nextKind = source === "image" ? "image" : "text";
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
.import-drop-overlay {
  position: fixed; inset: 14px; z-index: 3200; pointer-events: none;
  display: grid; place-items: center; background: #e9f4ffdd;
  border: 2px dashed #1264af; color: #10395e; font-size: 18px; font-weight: 600;
}
.import-drop-overlay span { background: white; padding: 18px 32px; box-shadow: 0 6px 28px #12355418; }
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
  padding: 10px 16px;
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
  padding: 14px 16px 8px;
  border: 1px solid var(--planner-line);
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 4px 18px #0c1c3a03;
}
.source-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.source-grid > button {
  min-width: 0;
  padding: 16px;
  gap: 14px;
  text-align: start;
  color: var(--import-ink);
  border: 1px solid var(--planner-line);
  border-radius: 8px;
  transition: background 150ms ease-out, border-color 150ms ease-out;
}
.source-grid > button:hover, .source-grid > button[aria-pressed="true"] {
  border-color: var(--planner-accent);
  background: #f5faff;
}
.source-grid strong, .source-grid small { display: block; }
.source-grid strong { font-size: 15px; font-weight: 600; line-height: 1.5; }
.source-grid small {
  color: var(--import-muted);
  font-size: 12px;
  line-height: 1.5;
  margin-top: 3px;
}
.source-icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 8px;
  background: #e8f1fb;
  color: #225b96;
}
[data-source="image"] .source-icon { background: #f1edfc; color: #67499a; }
[data-source="excel"] .source-icon { background: #e3f5ef; color: #126e53; }
.source-icon svg { width: 22px; height: 22px; }
.unified-file-button input {
  position: absolute;
  width: 1px;
  height: 1px;
  clip-path: inset(50%);
}
.import-source-options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  font-size: 12px;
  color: var(--import-muted);
  overflow-wrap: anywhere;
}
.import-source-options .import-filename { color: var(--import-ink); font-weight: 550; }
.import-source-options button {
  padding: 2px 0;
  min-height: 26px;
  font-size: 12px;
  color: var(--planner-accent);
  border: none;
  background: transparent;
  overflow-wrap: anywhere;
}
.import-source-options .sample-sheet { margin-inline-start: auto; }
.has-review .source-grid small { display: none; }
.has-review .source-grid > button { padding: 7px 12px; }
.has-review .source-grid .source-icon { width: 30px; height: 30px; }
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
  .import-source-card { padding: 10px; }
  .source-grid { gap: 6px; }
  .source-grid > button, .has-review .source-grid > button {
    flex-direction: column;
    justify-content: center;
    gap: 6px;
    padding: 10px 2px;
    text-align: center;
  }
  .source-grid strong { font-size: 12px; }
  .source-grid .source-icon { width: 32px; height: 32px; }
  .source-grid small { display: none; }
  .import-source-options { margin-top: 4px; }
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
  .source-grid > button { transition: none; }
}
</style>
