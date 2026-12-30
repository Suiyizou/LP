<script setup lang="ts">
import WorkspaceDialogTransition from "../../components/workspace/WorkspaceDialogTransition.vue";
import { computed, ref, watch } from "vue";
import type { ManualShipmentImportWorkflow, ShipmentImportPreviewRow } from "../../types/featureComponents";
import { useI18n } from "vue-i18n";
import { useShipmentEntryDialogFocus } from "./useShipmentEntryDialogFocus.js";
import { Close, Upload } from "@element-plus/icons-vue";

// The parent passes a reactive workflow that unwraps composable refs. The dialog
// edits only that controlled state; all validation and server writes stay there.
const props = defineProps<{ workflow: ManualShipmentImportWorkflow }>();
const { t } = useI18n();
const dialogElement = ref<HTMLElement | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const { onDialogKeydown: handleDialogKeydown } = useShipmentEntryDialogFocus({
  dialogElement,
  isOpen: () => props.workflow.shipmentExcelImportDialogOpen,
  isBusy: () => props.workflow.entryBusy || props.workflow.shipmentExcelImporting,
  close: () => props.workflow.closeShipmentExcelImport()
});
const onDialogKeydown = (event: KeyboardEvent) => handleDialogKeydown(event);

function fileSelectionBlocked() {
  return (
    props.workflow.entryBusy ||
    props.workflow.shipmentExcelImporting ||
    props.workflow.shipmentExcelImportParsing
  );
}

function chooseFile() {
  if (!fileSelectionBlocked()) fileInput.value?.click();
}

function activateDropzone() {
  if (!fileSelectionBlocked()) props.workflow.shipmentExcelImportDropzoneActive = true;
}

function onFileChange(event: Event) {
  if (fileSelectionBlocked()) return;
  // The workflow captures the File before resetting the input, allowing the
  // same workbook to be chosen again after a failed preview.
  return props.workflow.handleShipmentExcelImportWorkbook(event);
}

function onFileDrop(event: DragEvent) {
  props.workflow.shipmentExcelImportDropzoneActive = false;
  if (!fileSelectionBlocked()) return props.workflow.handleShipmentExcelImportDrop(event);
}
const reviewConfirmed = ref(false);
const previewRows = computed(() => props.workflow.shipmentExcelImportPreview?.rows || []);
const hasSourceCodes = computed(() => previewRows.value.some((row: any) => row.clientNameCode));
const hasCustomerWarnings = computed(() =>
  previewRows.value.some((row: any) => (row.customerNotices?.length || 0) > 0)
);
const importSignature = computed(() =>
  [
    props.workflow.shipmentExcelImportFileName,
    props.workflow.shipmentExcelDefaultCustomerId,
    props.workflow.shipmentExcelAssignAgentId,
    ...previewRows.value.map((row: any) => `${row.rowNumber}:${row.customerId}:${row.warnings?.length || 0}`)
  ].join("|")
);
watch(importSignature, () => { reviewConfirmed.value = false; });
const canImport = computed(
  () => props.workflow.canStartShipmentExcelImport && (!hasCustomerWarnings.value || reviewConfirmed.value)
);
const roleLabel = (role: string | undefined) => {
  const key = ({ SHIPPER: "customers.roleShipper", CONSIGNEE: "customers.roleConsignee" } as Record<string, string>)[
    String(role || "").toUpperCase()
  ];
  return key ? t(key) : role || "";
};
function customerOptionLabel(customer: any) {
  const name = customer?.displayName || customer?.username || customer?.id || "";
  const agent = customer?.overseaAgentDisplayName || customer?.overseaAgentUsername
    ? `${t("customers.assignOverseaAgent")}: ${customer.overseaAgentDisplayName || customer.overseaAgentUsername}`
    : t("customers.customerNoAgent");
  const login = customer?.username && name !== customer.username ? `@${customer.username}` : "";
  return [name, login, roleLabel(customer?.partyRole), agent].filter(Boolean).join(" · ");
}
function agentOptionLabel(agent: any) {
  return agent?.displayName ? `${agent.displayName}${agent.username ? ` (@${agent.username})` : ""}` : agent?.username || "";
}
</script>

<template>
  <Teleport to="body">
    <WorkspaceDialogTransition
      ><div
        v-if="workflow.shipmentExcelImportDialogOpen"
        class="customer-code-overlay"
        role="presentation"
        @click.self="workflow.closeShipmentExcelImport"
        @keydown="onDialogKeydown"
      >
        <section
          class="business-comp-dialog customer-code-dialog shipment-excel-import-dialog workspace-modal--wide"
          :class="{ 'has-preview': previewRows.length }"
          ref="dialogElement"
          tabindex="-1"
          role="dialog"
          aria-modal="true"
          :aria-busy="
            workflow.entryBusy ||
            workflow.shipmentExcelImporting ||
            workflow.shipmentExcelImportParsing
          "
          :aria-label="t('customers.shipmentExcelImport')"
        >
          <div class="shipment-excel-import-heading">
            <h2>{{ t("customers.shipmentExcelImport") }}</h2>
            <div class="shipment-excel-import-heading-actions">
              <button
                type="button"
                class="manual-add-button"
                :disabled="workflow.entryBusy || workflow.shipmentExcelImporting"
                @click="workflow.downloadShipmentExcelTemplate"
              >
                {{ t("customers.downloadShipmentExcelTemplate") }}
              </button>
              <button
                type="button"
                class="shipment-excel-close-button"
                :aria-label="t('customers.close')"
                :disabled="workflow.entryBusy || workflow.shipmentExcelImporting"
                @click="workflow.closeShipmentExcelImport"
              >
                <el-icon><Close /></el-icon>
              </button>
            </div>
          </div>

          <div class="shipment-excel-import-body">
            <fieldset
              class="shipment-dialog-fields"
              :disabled="workflow.entryBusy || workflow.shipmentExcelImporting"
            >
              <section class="shipment-import-assignment" :aria-label="t('customers.shipmentImportAssignmentTitle')">
                <div class="shipment-import-assignment-grid">
                  <label>
                    <span>{{ t("customers.importDefaultCustomer") }}</span>
                    <el-select
                      v-model="workflow.shipmentExcelDefaultCustomerId"
                      class="business-select"
                      popper-class="business-comp-select business-select-popper"
                      filterable
                      clearable
                      :placeholder="t('customers.importSelectCustomer')"
                    >
                      <el-option
                        v-for="customer in workflow.assignableCustomers"
                        :key="customer.id"
                        :value="String(customer.id)"
                        :label="customerOptionLabel(customer)"
                      />
                    </el-select>
                  </label>
                  <label>
                    <span>{{ t("customers.importDefaultAgent") }}</span>
                    <el-select
                      v-model="workflow.shipmentExcelAssignAgentId"
                      class="business-select"
                      popper-class="business-comp-select business-select-popper"
                      filterable
                      clearable
                      :loading="workflow.loadingTransferAgents"
                      :placeholder="t('customers.importSelectAgent')"
                    >
                      <el-option
                        v-for="agent in workflow.activeTransferAgents"
                        :key="agent.id"
                        :value="String(agent.id)"
                        :label="agentOptionLabel(agent)"
                      />
                    </el-select>
                  </label>
                </div>
                <el-checkbox
                  :model-value="workflow.shipmentExcelPublishToCustomer"
                  @update:model-value="workflow.shipmentExcelPublishToCustomer = Boolean($event)"
                >
                  {{ t("customers.importPublishToCustomer") }}
                </el-checkbox>
              </section>
              <div
                v-loading="workflow.shipmentExcelImportParsing"
                :element-loading-text="t('app.loadingPage')"
                class="customer-excel-dropzone shipment-excel-import-dropzone"
                :class="{
                  'has-file': workflow.shipmentExcelImportFileName,
                  'is-dragover': workflow.shipmentExcelImportDropzoneActive
                }"
                @dragover.prevent="activateDropzone"
                @dragleave.prevent="workflow.shipmentExcelImportDropzoneActive = false"
                @drop.prevent="onFileDrop"
                :aria-disabled="
                  workflow.entryBusy ||
                  workflow.shipmentExcelImporting ||
                  workflow.shipmentExcelImportParsing
                "
                role="button"
                tabindex="0"
                @keydown.enter.prevent="chooseFile"
                @keydown.space.prevent="chooseFile"
                @click="chooseFile"
              >
                <input
                  ref="fileInput"
                  :disabled="
                    workflow.entryBusy ||
                    workflow.shipmentExcelImporting ||
                    workflow.shipmentExcelImportParsing
                  "
                  type="file"
                  accept=".xlsx,.xls"
                  style="display: none"
                  @change="onFileChange"
                />
                <el-icon class="shipment-excel-upload-icon"><Upload /></el-icon>
                <b>{{
                  workflow.shipmentExcelImportFileName || t("customers.chooseShipmentExcel")
                }}</b>
                <small>{{
                  workflow.shipmentExcelImportFileName
                    ? t("customers.shipmentExcelRowsReady", {
                        count: workflow.shipmentExcelImportPreview.total
                      })
                    : t("customers.shipmentExcelSheetsHint")
                }}</small>
                <button
                  type="button"
                  :disabled="
                    workflow.entryBusy ||
                    workflow.shipmentExcelImporting ||
                    workflow.shipmentExcelImportParsing
                  "
                  @click.stop="chooseFile"
                >
                  {{
                    workflow.shipmentExcelImportFileName
                      ? t("customers.replaceFile")
                      : t("customers.chooseFile")
                  }}
                </button>
              </div>
            </fieldset>
            <div
              v-if="workflow.shipmentExcelImportPreview.invalid || workflow.shipmentExcelImportPreview.warningCount"
              class="shipment-excel-import-summary"
              role="status"
            >
              <span v-if="workflow.shipmentExcelImportPreview.invalid" class="is-invalid">
                {{ t("customers.shipmentExcelInvalid") }} {{ workflow.shipmentExcelImportPreview.invalid }}
              </span>
              <span v-if="workflow.shipmentExcelImportPreview.warningCount">
                {{ t("customers.shipmentExcelWarnings") }} {{ workflow.shipmentExcelImportPreview.warningCount }}
              </span>
            </div>

            <div
              v-if="workflow.shipmentExcelImportPreview.globalErrors.length"
              class="shipment-excel-import-errors"
            >
              <b>{{ t("customers.shipmentExcelWorkbookErrors") }}</b>
              <ul>
                <li v-for="error in workflow.shipmentExcelImportPreview.globalErrors" :key="error">
                  {{ error }}
                </li>
              </ul>
            </div>

            <div
              v-if="workflow.shipmentExcelImportPreview.rows.length"
              class="shipment-excel-import-table-wrap"
            >
              <el-table
                :data="workflow.shipmentExcelImportPreview.rows"
                max-height="410"
                class="standard-information-table shipment-excel-import-table"
                :row-class-name="workflow.shipmentExcelRowClassName"
              >
                <el-table-column prop="rowNumber" :label="t('customers.excelRow')" width="102" />
                <el-table-column :label="t('customers.importKey')" min-width="104">
                  <template #default="{ row }"
                    ><b>{{ row.importKey || "—" }}</b></template
                  >
                </el-table-column>
                <el-table-column prop="carrier" :label="t('customers.carrier')" width="98" />
                <el-table-column
                  prop="referenceType"
                  :label="t('customers.referenceType')"
                  min-width="135"
                />
                <el-table-column
                  prop="referenceNo"
                  :label="t('customers.referenceNo')"
                  min-width="152"
                />
                <el-table-column v-if="hasSourceCodes" :label="t('customers.importCustomerCodeColumn')" min-width="105">
                  <template #default="{ row }">
                    <span>{{ row.clientNameCode || "—" }}</span>
                  </template>
                </el-table-column>
                <el-table-column :label="t('customers.importCustomerAssignedColumn')" min-width="226">
                  <template #default="{ row }">
                    <el-select
                      :model-value="row.customerId || ''"
                      size="small"
                      filterable
                      clearable
                      :placeholder="t('customers.importSelectCustomer')"
                      @update:model-value="(value) => workflow.assignImportRowCustomer(row as ShipmentImportPreviewRow, value)"
                    >
                      <el-option
                        v-for="customer in workflow.assignableCustomers"
                        :key="customer.id"
                        :value="String(customer.id)"
                        :label="customerOptionLabel(customer)"
                      />
                    </el-select>
                  </template>
                </el-table-column>
                <el-table-column :label="t('customers.importAgentColumn')" min-width="145">
                  <template #default="{ row }">
                    <span :class="{ 'import-agent-empty': !row.customerAgentDisplay }">
                      {{ row.customerAgentDisplay || t("customers.customerNoAgent") }}
                    </span>
                    <small v-if="row.requestedAgentLabel" class="import-agent-requested">
                      {{ t("customers.importRequestedAgent", { agent: row.requestedAgentLabel }) }}
                    </small>
                  </template>
                </el-table-column>
                <el-table-column :label="t('customers.importStatus')" width="108">
                  <template #default="{ row }">
                    <span :class="row.errors.length ? 'import-state-error' : 'import-state-ready'">
                      {{
                        row.errors.length
                          ? t("customers.importNeedsFix")
                          : t("customers.importReady")
                      }}
                    </span>
                  </template>
                </el-table-column>
                <el-table-column :label="t('customers.validationMessage')" min-width="240">
                  <template #default="{ row }">
                    <div v-if="row.errors.length" class="shipment-excel-validation-list is-error">
                      <span
                        v-for="(message, index) in row.errors"
                        :key="`${row.rowNumber}-error-${index}`"
                        >{{ message }}</span
                      >
                    </div>
                    <div
                      v-else-if="row.warnings.length"
                      class="shipment-excel-validation-list is-warning"
                    >
                      <span
                        v-for="(message, index) in row.warnings"
                        :key="`${row.rowNumber}-warning-${index}`"
                        >{{ message }}</span
                      >
                    </div>
                    <span v-else class="shipment-excel-validation-empty">—</span>
                  </template>
                </el-table-column>
              </el-table>
            </div>

            <section
              v-if="workflow.shipmentExcelImporting || workflow.shipmentExcelImportResults.length"
              class="shipment-excel-import-progress"
            >
              <div>
                <b>{{
                  t("customers.shipmentExcelImportProgress", {
                    ...workflow.shipmentExcelImportProgress
                  })
                }}</b>
                <el-progress
                  :percentage="
                    workflow.shipmentExcelImportProgress.total
                      ? Math.round(
                          (workflow.shipmentExcelImportProgress.done /
                            workflow.shipmentExcelImportProgress.total) *
                            100
                        )
                      : 0
                  "
                  :stroke-width="7"
                />
              </div>
              <div
                v-if="workflow.shipmentExcelImportResults.length"
                class="shipment-excel-import-result-list"
              >
                <span
                  v-for="result in workflow.shipmentExcelImportResults"
                  :key="result.importKey"
                  :class="
                    result.status === 'CREATED'
                      ? 'is-created'
                      : result.status === 'UPDATED'
                        ? 'is-updated'
                        : result.status === 'SKIPPED'
                          ? 'is-skipped'
                          : result.status === 'FAILED'
                            ? 'is-failed'
                            : result.status === 'NOT_SUBMITTED'
                              ? 'is-not-submitted'
                              : 'is-pending'
                  "
                >
                  <b>{{ result.referenceNo || result.importKey }}</b>
                  <small>{{ result.message }}</small>
                </span>
              </div>
            </section>
          </div>

          <div class="customer-dialog-actions shipment-excel-import-actions">
            <el-checkbox
              v-if="hasCustomerWarnings && !workflow.shipmentExcelImporting && !workflow.shipmentExcelImportResults.length"
              :model-value="reviewConfirmed"
              @update:model-value="reviewConfirmed = Boolean($event)"
              class="shipment-import-review-confirm"
            >
              {{ t("customers.shipmentImportReviewConfirm") }}
            </el-checkbox>
            <button
              v-if="workflow.shipmentExcelImportResults.length"
              type="button"
              :disabled="workflow.entryBusy || workflow.shipmentExcelImporting"
              @click="workflow.downloadShipmentExcelImportResults"
            >
              {{ t("customers.downloadImportResults") }}
            </button>
            <button
              type="button"
              :disabled="workflow.entryBusy || workflow.shipmentExcelImporting"
              @click="workflow.closeShipmentExcelImport"
            >
              {{ t("customers.cancel") }}
            </button>
            <button
              v-if="workflow.shipmentExcelImportFileName"
              class="customer-access-primary"
              type="button"
              :disabled="!canImport"
              @click="workflow.startShipmentExcelImport"
            >
              {{
                workflow.shipmentExcelImporting
                  ? t("customers.importing")
                  : t("customers.importValidShipments", {
                      count: workflow.shipmentExcelImportPreview.valid
                    })
              }}
            </button>
          </div>
        </section>
      </div></WorkspaceDialogTransition
    >
  </Teleport>
</template>

<style scoped src="./shipmentEntryDialogs.css"></style>

<style scoped src="../../components/workspace/workspaceDialogStyles.css"></style>

<style scoped>
.shipment-import-assignment {
  display: grid;
  gap: 6px;
  min-width: 0;
}
.shipment-import-assignment-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 12px;
}
.shipment-import-assignment-grid label {
  display: grid;
  min-width: 0;
  gap: 6px;
  font-size: 13px;
  color: #33516f;
}
.shipment-import-assignment-grid .el-select {
  width: 100%;
}
.import-agent-empty {
  color: #8a5a16;
}
.import-agent-requested {
  display: block;
  color: #456b92;
  font-size: 12px;
}
.shipment-import-review-confirm {
  margin-right: auto;
}
</style>
