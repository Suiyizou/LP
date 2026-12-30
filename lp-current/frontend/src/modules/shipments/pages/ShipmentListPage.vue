<template>
  <section class="shipment-list-page business-sheet" data-module="shipments">
    <WorkspacePageHeader
      :title="isOverseaAgent ? t('customers.shipmentOverview') : t('customers.tabShipmentManagement')"
    >
      <template #actions>
        <el-button class="open-route-twin" :disabled="loadingAvailableShipments" @click="twinOpen=true">{{twinText(currentLocale,'routes')}}</el-button>
        <template v-if="isManager">
        <el-button :icon="Upload" :disabled="entryBusy" @click="openShipmentExcelImport">
          {{ t("customers.shipmentExcelImport") }}
        </el-button>
        <el-button
          :type="selectedShipmentRows.length ? 'default' : 'primary'"
          :icon="Plus"
          :disabled="entryBusy"
          @click="openBatchCreate"
        >
          {{ t("customers.createShipment") }}
        </el-button>
        </template>
      </template>
    </WorkspacePageHeader>
    <RouteTwin v-if="twinOpen" @close="twinOpen=false"
      :filters="{customerId:shipmentCustomerFilter, businessFilter:shipmentBusinessFilter, createdFrom:shipmentCreatedFrom,
        createdTo:shipmentCreatedTo, batchId:shipmentBatchFilter, refreshIssuesOnly}"
      :initial-page="shipmentPage" :page-size="shipmentPageSize" />
    <section class="shipment-command-surface">
      <div class="shipment-filter-bar">
        <el-select
          v-if="isManager"
          v-model="shipmentCustomerFilter"
          class="shipment-customer-filter"
          popper-class="business-comp-select shipment-filter-popper"
          :aria-label="t('customers.customerFilterLabel')"
          :placeholder="t('customers.filterByCustomer')"
          filterable
          clearable
        >
          <el-option
            v-for="customer in shipmentFilterCustomers"
            :key="customer.id"
            :label="`${customerFilterOptionLabel(customer)} (${customer.shipmentCount})`"
            :value="customer.id"
          />
        </el-select>
        <el-select
          v-model="shipmentBusinessFilter"
          class="shipment-business-filter"
          popper-class="business-comp-select shipment-filter-popper"
          :aria-label="t('customers.businessFilterLabel')"
          :placeholder="t('customers.businessFilterLabel')"
        >
          <el-option value="" :label="t('customers.businessFilterAll')" />
          <el-option v-if="isManager" value="UNASSIGNED" :label="t('customers.unassigned')" />
          <el-option value="COMPLETED" :label="t('customers.businessCompleted')" />
          <el-option value="UPDATE_FAILED" :label="t('customers.businessUpdateFailed')" />
          <el-option value="MANUAL_REQUIRED" :label="t('customers.manualEntryRequired')" />
          <el-option value="TODAY_UPDATED" :label="t('customers.todayUpdatedBusiness')" />
          <el-option value="TODAY_PENDING" :label="t('customers.todayPendingUpdate')" />
        </el-select>
        <ShipmentAssignmentControls
          v-if="isManager"
          ref="assignmentControls"
          v-model:created-from="shipmentCreatedFrom"
          v-model:created-to="shipmentCreatedTo"
          :batch-id="shipmentBatchFilter"
          :customer-id="shipmentCustomerFilter"
          :business-filter="shipmentBusinessFilter"
          :refresh-issues-only="refreshIssuesOnly"
          :selected="selectedShipmentRows"
          :customers="assignableCustomers"
          :customer-label="customerFilterOptionLabel"
          :total="shipmentTotal"
          :loading="loadingAvailableShipments"
          @update:batch-id="changeShipmentBatch"
          @assigned="assignmentCompleted"
        />
        <div class="shipment-filter-actions">
          <el-button
            v-if="shipmentCustomerFilter || shipmentBusinessFilter || shipmentCreatedFrom || shipmentCreatedTo || shipmentBatchFilter || refreshIssuesOnly"
            text
            @click="clearShipmentFilters"
          >
            {{ wt("clearFilters") }}
          </el-button>
          <el-button
            :aria-label="t('customers.refresh')"
            :title="t('customers.refresh')"
            :icon="Refresh"
            @click="loadAvailableShipments"
            :disabled="loadingAvailableShipments"
          />
          <el-button
            v-if="isManager"
            :disabled="
              batchTrackRunning || batchTrackChecking || batchTrackFileParsing || refreshingShipment
            "
            @click="startRefreshAllShipments"
          >
            {{ t("customers.refreshAllActive") }}
          </el-button>
        </div>
      </div>
      <Transition name="workspace-state">
        <div v-if="isManager && selectedShipmentRows.length" class="shipment-bulk-bar">
          <strong aria-live="polite">{{ wt("selectedRows", { count: selectedShipmentRows.length }) }}</strong>
          <el-button
            type="primary"
            class="guide-assign-selection"
            :disabled="!assignmentControls?.canAssign"
            :aria-label="t('shipmentAssignment.selected', { count: selectedShipmentRows.length })"
            @click="assignmentControls?.open(selectedShipmentRows)"
          >
            {{ t("shipmentAssignment.single") }}
          </el-button>
          <el-button
            :disabled="!selectedShipmentRows.length || batchSavingBusinessFields"
            @click="openBatchBusinessFieldsEditor"
          >
            {{ t("customers.batchEditBusinessFieldsTitle") }}
          </el-button>
          <el-button
            :disabled="
              !selectedShipmentRows.length ||
              batchTrackRunning ||
              batchTrackChecking ||
              batchTrackFileParsing ||
              refreshingShipment ||
              batchDeletingShipments
            "
            @click="startRefreshSelectedShipments"
          >
            {{ t("customers.batchRefreshTitle") }}
          </el-button>
          <el-button
            type="danger"
            text
            :disabled="!selectedShipmentRows.length || batchDeletingShipments"
            :aria-label="t('customers.batchDeleteSelected', { count: selectedShipmentRows.length })"
            @click="batchDeleteSelectedShipments"
          >
            {{ t("customers.delete") }}
          </el-button>
          <el-button text class="shipment-selection-clear" @click="actions.clearShipmentSelection">
            {{ bwt("clearSelection") }}
          </el-button>
        </div>
      </Transition>
      <div class="shipment-table-viewport">
        <el-table
          :ref="actions.setTableRef"
          :data="displayedAvailableShipments"
          row-key="shipmentId"
          height="100%"
          v-loading="loadingAvailableShipments"
          style="width: 100%"
          class="shipment-list-table"
          :class="{ 'is-page-switching': tablePageTransitioning }"
          @selection-change="handleShipmentSelectionChange"
        >
          <el-table-column v-if="isManager" type="selection" width="44" align="center" />
          <el-table-column type="expand" width="40" class-name="shipment-expand-column" align="center">
            <template #expand>
              <span class="shipment-expand-glyph" aria-hidden="true"><ArrowRight /></span>
            </template>
            <template #default="{ row }">
              <section class="shipment-row-details" :aria-label="bwt('rowDetails')">
                <div class="shipment-today-tags">
                  <el-tag :type="shipmentBusinessStateTagType(row)" effect="plain" size="small">
                    {{ shipmentBusinessStateLabel(row) }}
                  </el-tag>
                  <el-tag v-if="isCreatedToday(row)" type="info" effect="plain" size="small">
                    {{ t("customers.todayNewBusiness") }}
                  </el-tag>
                </div>
                <dl class="shipment-row-details__fields">
                  <div v-if="row.forwarderJobNumber">
                    <dt>{{ t("customers.jobNumber") }}</dt>
                    <dd>{{ row.forwarderJobNumber }}</dd>
                  </div>
                  <div v-if="row.clientPoNumber">
                    <dt>{{ t("customers.clientPoNumber") }}</dt>
                    <dd>{{ row.clientPoNumber }}</dd>
                  </div>
                  <div v-if="row.portOfLoading">
                    <dt>{{ t("customers.portOfLoading") }}</dt>
                    <dd>{{ row.portOfLoading }}</dd>
                  </div>
                  <div v-if="row.portOfDischarge">
                    <dt>{{ t("customers.portOfDischarge") }}</dt>
                    <dd>{{ row.portOfDischarge }}</dd>
                  </div>
                  <div v-if="row.vesselVoyage">
                    <dt>{{ t("customers.vesselVoyage") }}</dt>
                    <dd>{{ row.vesselVoyage }}</dd>
                  </div>
                  <div v-if="row.createdAt">
                    <dt>{{ t("customers.createdAt") }}</dt>
                    <dd>
                      <time :datetime="row.createdAt">{{ compactShipmentDate(row.createdAt) }}</time>
                    </dd>
                  </div>
                  <div class="shipment-row-details__wide">
                    <dt>{{ t("customers.boundUsers") }}</dt>
                    <dd>
                      <div v-if="shipmentBoundUsers(row).length" class="shipment-bound-user-tags">
                        <el-tag
                          v-for="user in shipmentBoundUsers(row)"
                          :key="user.id || [user.name, user.role].join('-')"
                          size="small"
                          effect="plain"
                          >{{ boundUserLabel(user) }}</el-tag
                        >
                      </div>
                      <span v-else>{{ bwt("rowNoBoundUsers") }}</span>
                    </dd>
                  </div>
                  <div v-if="row.note" class="shipment-row-details__wide">
                    <dt>{{ t("customers.shipmentNote") }}</dt>
                    <dd class="shipment-row-note">{{ row.note }}</dd>
                  </div>
                </dl>
              </section>
            </template>
          </el-table-column>
          <el-table-column
            type="index"
            :index="shipmentRowIndex"
            :label="t('customers.index')"
            width="44"
            align="center"
            header-align="center"
          />
          <el-table-column :label="t('customers.referenceNo')" min-width="170">
            <template #default="{ row }">
              <div class="shipment-reference-cell">
                <b :title="row.referenceNo || row.shipmentId">{{
                  row.referenceNo || row.shipmentId
                }}</b>
                <small class="shipment-reference-type">{{
                  referenceTypeLabel(row.referenceType)
                }}</small>
              </div>
            </template>
          </el-table-column>
          <el-table-column :label="t('customers.carrier')" min-width="132" show-overflow-tooltip>
            <template #default="{ row }">{{ carrierIdentity(row.carrier).name }}</template>
          </el-table-column>
          <el-table-column :label="t('customers.clientNoName')" min-width="136" show-overflow-tooltip>
            <template #default="{ row }">{{ isManager && row.customerCount === 0 ? t("customers.unassigned") : shipmentClientLabel(row, true) }}</template>
          </el-table-column>
          <el-table-column :label="t('customers.shipmentStatus')" min-width="176">
            <template #default="{ row }">
              <div class="shipment-status-stack">
                <el-tooltip :content="row.trackingStatus || '—'" placement="top">
                  <span class="shipment-status-label">{{ row.trackingStatus || "—" }}</span>
                </el-tooltip>
                <el-tooltip
                  v-if="hasRefreshIssue(row)"
                  :content="refreshOutcomeTooltip(row)"
                  placement="top"
                >
                  <el-tag size="small" type="danger" effect="plain">
                    {{
                      row.lastRefreshResult === "FAILED"
                        ? t("customers.refreshFailedMark")
                        : t("customers.refreshPartialMark")
                    }}
                  </el-tag>
                </el-tooltip>
              </div>
            </template>
          </el-table-column>
          <el-table-column :label="t('customers.lastTrackedAt')" width="152">
            <template #default="{ row }"
              ><time
                v-if="row.lastTrackedAt"
                :datetime="row.lastTrackedAt"
                :title="`${formatDateTime(row.lastTrackedAt)} · ${row.lastTrackedAt}`"
                class="shipment-date-cell"
                >{{ compactShipmentDate(row.lastTrackedAt) }}</time
              ><span v-else>{{ t("customers.notTrackedYet") }}</span></template
            >
          </el-table-column>
          <el-table-column :label="t('customers.actions')" :width="isManager ? 242 : 80" fixed="right" align="right">
            <template #default="{ row }">
              <div class="table-action-buttons table-action-buttons--single-line">
                <el-button class="guide-view-shipment" size="small" text @click.stop="trackShipmentInWorkspace(row)">{{
                  t("customers.view")
                }}</el-button>
                <template v-if="isManager">
                  <el-button size="small" text :disabled="loadingAvailableShipments" @click="assignmentControls?.open([row])">{{ t("shipmentAssignment.single") }}</el-button>
                  <el-button size="small" text @click.stop="editShipment(row)">{{
                    t("customers.edit")
                  }}</el-button>
                  <el-dropdown
                    trigger="click"
                    placement="bottom-end"
                    popper-class="business-comp-select shipment-row-menu"
                    @command="(command) => onRowCommand(command, row)"
                  >
                    <el-button
                      class="shipment-row-menu-trigger"
                      size="small"
                      text
                      :icon="MoreFilled"
                      :aria-label="bwt('moreActions')"
                      :title="bwt('moreActions')"
                      @click.stop
                    />
                    <template #dropdown
                      ><el-dropdown-menu>
                        <el-dropdown-item command="update" :disabled="refreshingShipment">{{
                          t("customers.update")
                        }}</el-dropdown-item>
                        <el-dropdown-item
                          command="delete"
                          class="shipment-row-menu-danger"
                          :disabled="deletingShipment"
                          >{{ t("customers.delete") }}</el-dropdown-item
                        >
                      </el-dropdown-menu></template
                    >
                  </el-dropdown>
                </template>
              </div>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <footer class="shipment-list-footer">
        <span aria-live="polite">{{ wt("resultsCount", { count: shipmentTotal }) }}</span>
        <el-pagination
          v-if="shipmentTotal > 0"
          class="shipment-pagination unified-pagination"
          background
          layout="sizes, prev, pager, next, jumper"
          :current-page="shipmentPage"
          :page-size="shipmentPageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="shipmentTotal"
          @current-change="changeShipmentPage"
          @size-change="changeShipmentPageSize"
        />
      </footer>
    </section>
  </section>
</template>

<script setup lang="ts">
import { currentLocale } from "../../../i18n";
import { twinText } from "../../../i18n/twin.js";
import { defineAsyncComponent, nextTick, onMounted, ref, toRefs, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import ShipmentAssignmentControls from "../../../features/shipments/ShipmentAssignmentControls.vue";
import { carrierIdentity } from "../../../components/brand/carrierIdentity.js";
import { compactShipmentDate } from "../../../features/shipments/compactShipmentPresentation.js";
import WorkspacePageHeader from "../../../components/workspace/WorkspacePageHeader.vue";
import { wt } from "../../../components/workspace/workspaceCopy";
import { bwt } from "../../shared/businessWorkspaceCopy";
import { ArrowRight, MoreFilled, Plus, Upload, Refresh } from "@element-plus/icons-vue";

// The host supplies one controlled workflow. This page owns no API calls or duplicate state.
const twinOpen=ref(false);
const RouteTwin=defineAsyncComponent(()=>import("../../../features/twin/RouteTwin.vue"));
const props = defineProps({
  workspace: { type: Object, required: true },
  t: { type: Function, required: true }
});
const { isManager, isOverseaAgent } = toRefs(props.workspace.permissions);
const {
  savingShipment,
  loadingShipmentDetail,
  refreshingShipment,
  deletingShipment,
  batchTrackToolbarLabel,
  shipmentCustomerFilter,
  shipmentFilterCustomers,
  shipmentBusinessFilter,
  shipmentCreatedFrom,
  shipmentCreatedTo,
  shipmentBatchFilter,
  refreshIssuesOnly,
  assignableCustomers,
  shipmentTrackingChannel,
  batchTrackRunning,
  batchTrackChecking,
  loadingAvailableShipments,
  selectedShipmentRows,
  batchSavingBusinessFields,
  batchDeletingShipments,
  batchTrackFileParsing,
  displayedAvailableShipments,
  tablePageTransitioning,
  shipmentTotal,
  shipmentPage,
  shipmentPageSize,
  entryBusy
} = toRefs(props.workspace.state);
const actions = props.workspace.actions;
const {
  toggleBatchTrackPanel,
  openShipmentExcelImport,
  loadAvailableShipments,
  openBatchBusinessFieldsEditor,
  batchDeleteSelectedShipments,
  startRefreshSelectedShipments,
  startRefreshAllShipments,
  handleShipmentSelectionChange,
  trackShipmentInWorkspace,
  editShipment,
  updateShipmentTracking,
  deleteShipmentRow,
  changeShipmentPage,
  changeShipmentPageSize
} = actions;
const router = useRouter();
const route = useRoute();
function openBatchCreate() {
  if (!entryBusy.value) void router.push({ name: "business-shipments-new" });
}
const assignmentControls = ref<InstanceType<typeof ShipmentAssignmentControls> | null>(null);
function openPendingFromQuery() {
  if (route.name === "business-shipments" && String(route.query.pending || "") === "1") {
    void nextTick(() => assignmentControls.value?.openPendingMatches?.());
  }
}
onMounted(openPendingFromQuery);
watch(
  () => route.query.pending,
  (value) => {
    if (String(value || "") === "1") openPendingFromQuery();
  }
);
watch(() => [route.query.batchId, route.query.unassigned], ([value, unassigned]) => {
  if (route.name !== "business-shipments") return;
  const batch = typeof value === "string" && isManager.value ? value.trim() : "";
  if (batch || shipmentBatchFilter.value || unassigned === "1") resetShipmentScope(batch);
  if (isManager.value && unassigned === "1") shipmentBusinessFilter.value = "UNASSIGNED";
}, { immediate: true });
function assignmentCompleted() {
  actions.clearShipmentSelection();
  void loadAvailableShipments();
}

function openTrackingTasks() {
  if (batchTrackRunning.value) toggleBatchTrackPanel();
  else void router.push({ name: "business-shipment-tasks" });
}
const {
  customerFilterOptionLabel,
  shipmentRowIndex,
  referenceTypeLabel,
  shipmentClientLabel,
  shipmentBoundUsers,
  boundUserLabel,
  hasRefreshIssue,
  refreshOutcomeTooltip,
  shipmentBusinessStateTagType,
  shipmentBusinessStateLabel,
  isCreatedToday,
  formatDateTime
} = props.workspace.formatters;
function onRowCommand(command: unknown, row: unknown) {
  if (!isManager.value) return;
  if (command === "update" && !refreshingShipment.value) updateShipmentTracking(row);
  if (command === "delete") deleteShipmentRow(row);
}
function resetShipmentScope(batch: string) {
  shipmentCreatedFrom.value = "";
  shipmentCreatedTo.value = "";
  shipmentBatchFilter.value = batch;
  shipmentCustomerFilter.value = "";
  shipmentBusinessFilter.value = "";
  refreshIssuesOnly.value = false;
}
function changeShipmentBatch(value: string) {
  const batch = value.trim();
  resetShipmentScope(batch);
  const query = { ...route.query };
  delete query.unassigned;
  if (batch) query.batchId = batch;
  else delete query.batchId;
  void router.replace({ query, hash: route.hash });
}
function clearShipmentFilters() {
  changeShipmentBatch("");
}
</script>

<style scoped>
.shipment-list-page {
  display: flex;
  flex-direction: column;
  min-width: 0;
  width: 100%;
  gap: var(--workspace-gap);
}
.shipment-command-surface {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  background: var(--color-surface);
  overflow: hidden;
}
.shipment-filter-bar,
.shipment-filter-actions,
.shipment-bulk-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.shipment-filter-bar {
  padding: 12px 16px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-surface);
}
.shipment-filter-bar .shipment-customer-filter {
  flex: 1 1 212px;
  min-width: 0;
}
.shipment-filter-bar .shipment-business-filter {
  flex: 0 1 160px;
  min-width: 0;
}
.shipment-filter-bar :deep(.el-select__wrapper) {
  min-height: var(--control-height);
  padding: 4px 11px;
}
.shipment-filter-bar :deep(.el-select__selected-item) {
  font-size: var(--text-body);
  font-weight: 400;
}
.shipment-filter-actions {
  margin-inline-start: auto;
}
.shipment-filter-bar :deep(.el-button),
.shipment-bulk-bar .el-button {
  padding-inline: 10px;
  font-weight: 500;
  margin: 0;
  font-size: var(--text-body);
}
.shipment-bulk-bar {
  padding: 8px 16px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-sheet);
  font-size: var(--text-body);
}
.shipment-bulk-bar strong {
  margin-inline-end: 6px;
  color: var(--color-primary);
  font-weight: 600;
}
.shipment-bulk-bar .shipment-selection-clear {
  margin-inline-start: auto;
}
.shipment-table-viewport {
  flex: 1 1 0;
  min-width: 0;
  min-height: 0;
}
.shipment-list-table :deep(.el-table__body-wrapper) {
  transition: opacity 140ms ease;
}
.is-page-switching :deep(.el-table__body-wrapper) {
  opacity: 0.52;
}
@media (max-width: 900px), (max-height: 679px) {
  .shipment-command-surface {
    flex: none;
  }
  .shipment-table-viewport {
    flex: none;
    height: clamp(320px, 60dvh, 600px);
  }
}
@media (max-width: 680px) {
  .shipment-filter-bar,
  .shipment-bulk-bar {
    padding: 12px;
    gap: 8px;
  }
  .shipment-filter-bar .el-select {
    flex: 1 1 100%;
  }
  .shipment-filter-actions,
  .shipment-bulk-bar .shipment-selection-clear {
    margin-inline-start: 0;
  }
}
</style>

<style scoped src="../../../components/workspace/workspacePageStyles.css"></style>
<style scoped src="../../../features/shipments/shipmentListComposition.css"></style>
