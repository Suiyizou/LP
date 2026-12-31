<template>
  <section v-if="selectedCustomer" class="module-page customer-detail-page business-sheet" data-module="customers">
    <div class="customer-detail-header">
      <el-button
        class="customer-back"
        :icon="ArrowLeft"
        :title="t('customers.backToList')"
        :aria-label="t('customers.backToList')"
        @click="navigateTo('customers')"
      />
      <WorkspacePageHeader :title="selectedCustomer.displayName || selectedCustomer.username">
        <template #meta>
          <span class="customer-status" :class="{ 'is-inactive': selectedCustomer.status !== 'ACTIVE' }">
            {{ statusLabel(selectedCustomer.status) }}
          </span>
        </template>
        <template v-if="isManager" #actions>
          <RouterLink v-if="canManageAccounts && selectedCustomer.partyRole !== 'OVERSEA_AGENT'"
            :to="accountLink(selectedCustomer.id)">{{ accountCopy.manageAccount }}</RouterLink>
          <template v-else>
            <el-button text @click="resetPasswordDialogOpen = true" :disabled="mutatingCustomer">
              {{ t("customers.resetPassword") }}
            </el-button>
            <el-button
              v-if="selectedCustomer.status === 'ACTIVE'"
              text
              type="danger"
              @click="deactivateCustomer"
              :disabled="mutatingCustomer"
            >
              {{ t("customers.deactivate") }}
            </el-button>
            <el-button v-else text @click="reactivateCustomer" :disabled="mutatingCustomer">
              {{ t("customers.reactivate") }}
            </el-button>
          </template>
        </template>
      </WorkspacePageHeader>
    </div>

    <div class="customer-detail-body">
      <div class="profile-panel">
        <section class="profile-section">
          <h2>{{ t("customers.profileTitle") }}</h2>
          <el-form
            class="profile-form"
            :disabled="!isManager || mutatingCustomer"
            @submit.prevent="saveCustomer"
            label-position="top"
          >
            <el-form-item label="CODE">
              <span>{{ selectedCustomer.clientCode || "—" }}</span>
            </el-form-item>
            <el-form-item :label="t('customers.username')">
              <el-input v-model.trim="editForm.username" />
            </el-form-item>
            <el-form-item :label="t('customers.displayName')">
              <el-input v-model.trim="editForm.displayName" />
            </el-form-item>
            <el-form-item :label="t('customers.partyRole')">
              <el-input
                v-if="selectedCustomer.partyRole === 'OVERSEA_AGENT'"
                readonly
                :model-value="partyRoleLabel(selectedCustomer.partyRole)"
              />
              <el-select
                v-else
                v-model="editForm.partyRole"
                class="business-select"
                popper-class="business-comp-select business-select-popper"
              >
                <el-option value="SHIPPER" :label="t('customers.roleShipper')" />
                <el-option value="CONSIGNEE" :label="t('customers.roleConsignee')" />
              </el-select>
            </el-form-item>
            <el-form-item :label="t('customers.contactEmail')">
              <el-input v-model.trim="editForm.contactEmail" type="email" maxlength="254" />
            </el-form-item>
            <el-button
              v-if="isManager"
              class="profile-save"
              :type="selectedCandidateShipmentIds.length ? 'default' : 'primary'"
              native-type="submit"
              :disabled="mutatingCustomer"
            >
              {{ t("customers.saveProfile") }}
            </el-button>
          </el-form>
        </section>

        <section v-if="isManager && selectedCustomer.partyRole === 'OVERSEA_AGENT'" class="linked-customers">
          <h2 :title="t('customers.linkedCustomersDescription')">{{ t("customers.linkedCustomersTitle") }}</h2>
          <el-select
            v-model="linkedCustomerIds"
            class="business-select"
            popper-class="business-comp-select business-select-popper"
            multiple
            filterable
            collapse-tags
            collapse-tags-tooltip
            :max-collapse-tags="3"
            :loading="loadingLinkedCustomers"
            :disabled="loadingLinkedCustomers || savingLinkedCustomers || mutatingCustomer"
            :aria-label="t('customers.linkedCustomersTitle')"
            :placeholder="t('customers.linkedCustomersPlaceholder')"
          >
            <el-option
              v-for="customer in linkableCustomers"
              :key="customer.id"
              :value="customer.id"
              :label="`${customer.displayName || customer.username} · ${partyRoleLabel(customer.partyRole)}`"
            />
          </el-select>
          <el-button :loading="savingLinkedCustomers" @click="saveLinkedCustomers">
            {{ t("customers.saveLinkedCustomers") }}
          </el-button>
        </section>
      </div>

      <section class="candidate-panel">
        <header class="candidate-header">
          <h2>{{ t("customers.customerShipmentAccess") }}</h2>
          <div class="candidate-header-actions">
            <el-button
              v-if="isManager && draftShipments.length"
              :disabled="!draftShipments.length || publishingAllShipments || !!publishingShipmentId"
              @click="publishAllDraftShipments"
            >
              {{ t("customers.publishAllDrafts", { count: draftShipments.length }) }}
            </el-button>
            <el-button
              v-if="isManager && selectedCandidateShipmentIds.length"
              type="primary"
              :disabled="!selectedCandidateShipmentIds.length || bindingShipment"
              @click="batchBindSelectedShipments"
            >
              {{ t("customers.batchBindSelected", { count: selectedCandidateShipmentIds.length }) }}
            </el-button>
            <el-button v-if="isManager" :icon="Plus" :disabled="entryBusy" @click="openShipmentCreateDialog">
              {{ t("customers.createShipment") }}
            </el-button>
            <el-button
              text
              :icon="Refresh"
              :aria-label="t('customers.refresh')"
              :title="t('customers.refresh')"
              @click="loadAvailableShipments"
              :disabled="loadingAvailableShipments"
            />
          </div>
        </header>

        <el-form v-if="isManager" class="bind-form" @submit.prevent="bindShipment" label-position="top">
          <el-radio-group
            :model-value="bindMode"
            :aria-label="t('customers.bindMode')"
            @update:model-value="updateBindMode"
          >
            <el-radio-button value="reference">{{ t("customers.bindByReference") }}</el-radio-button>
            <el-radio-button value="shipmentId">{{ t("customers.bindByShipmentId") }}</el-radio-button>
          </el-radio-group>
          <el-form-item v-if="bindMode === 'shipmentId'" :label="t('customers.shipmentId')" class="bind-wide">
            <el-input
              v-model.trim="bindForm.shipmentId"
              :title="t('customers.shipmentIdHint')"
              :placeholder="t('customers.shipmentIdPlaceholder')"
            />
          </el-form-item>
          <template v-else>
            <el-form-item :label="t('customers.carrier')">
              <el-select
                v-model="bindForm.carrier"
                class="business-select"
                popper-class="business-comp-select business-select-popper"
              >
                <el-option
                  v-for="carrier in TRACKING_CARRIERS"
                  :key="carrier.code"
                  :value="carrier.code"
                  :label="carrier.name"
                />
              </el-select>
            </el-form-item>
            <el-form-item :label="t('customers.referenceType')">
              <el-select
                v-model="bindForm.referenceType"
                class="business-select"
                popper-class="business-comp-select business-select-popper"
              >
                <el-option value="BOOKING" :label="t('customers.referenceBooking')" />
                <el-option
                  v-if="supportsShipmentReference(bindForm.carrier, 'BILLOFLADING')"
                  value="BILLOFLADING"
                  :label="t('customers.referenceBill')"
                />
              </el-select>
            </el-form-item>
            <el-form-item :label="t('customers.referenceNo')">
              <el-input
                v-model.trim="bindForm.referenceNo"
                :placeholder="t('customers.referenceNoPlaceholder')"
                :title="t('customers.referenceHint')"
              />
            </el-form-item>
          </template>
          <el-button native-type="submit" :disabled="bindingShipment">
            {{ bindingShipment ? t("customers.binding") : t("customers.bind") }}
          </el-button>
        </el-form>

        <p v-if="loadingAvailableShipments || loadingShipments" class="candidate-empty" role="status">
          {{ t("customers.loadingCustomerShipmentAccess") }}
        </p>
        <p
          v-else-if="!shipments.length && (!isManager || !unboundAvailableShipments.length)"
          class="candidate-empty"
          role="status"
        >
          {{ t("customers.emptyCustomerShipmentAccess") }}
        </p>
        <div v-else class="candidate-list">
          <table :aria-label="t('customers.customerShipmentAccess')">
            <thead>
              <tr>
                <th v-if="isManager" class="candidate-select" scope="col" :aria-label="t('customers.selectShipment')"></th>
                <th scope="col">{{ t("customers.shipmentReference") }}</th>
                <th scope="col">{{ t("customers.shipmentStatus") }}</th>
                <th scope="col">{{ wt("auditTime") }}</th>
                <th scope="col">{{ t("customers.actions") }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="shipment in shipments" :key="`bound-${shipment.shipmentId}`">
                <td v-if="isManager" class="candidate-select">
                  <el-icon :title="t('customers.bound')" :aria-label="t('customers.bound')"><Check /></el-icon>
                </td>
                <td>
                  <b>{{ shipment.referenceNo || shipment.shipmentId }}</b>
                  <small>{{ shipment.carrier || "—" }} · {{ referenceTypeLabel(shipment.referenceType) }}</small>
                </td>
                <td>
                  {{ shipment.trackingStatus || t("customers.bound") }}
                  <small :class="{ 'is-draft': shipment.publicationStatus !== 'PUBLISHED' }">
                    {{ shipment.publicationStatus === "PUBLISHED" ? t("customers.published") : t("customers.draft") }}
                  </small>
                </td>
                <td class="candidate-date" :title="t('customers.assignedAt')">
                  {{ formatDate(shipment.assignedAt || shipment.updatedAt) }}
                </td>
                <td>
                  <div class="candidate-row-actions">
                    <el-button text type="primary" @click="openShipmentDetail(shipment)">
                      {{ t(isManager ? "customers.edit" : "customers.detail") }}
                    </el-button>
                    <el-button
                      v-if="isManager && needsManualSupplement(shipment)"
                      text
                      type="warning"
                      @click="openShipmentSupplement(shipment)"
                    >
                      {{ t("customers.manualSupplement") }}
                    </el-button>
                    <el-button
                      v-if="isManager"
                      text
                      type="primary"
                      @click="togglePublication(shipment)"
                      :disabled="publishingAllShipments || publishingShipmentId === shipment.shipmentId"
                    >
                      {{ shipment.publicationStatus === "PUBLISHED" ? t("customers.withdraw") : t("customers.publish") }}
                    </el-button>
                    <el-button
                      v-if="isManager"
                      text
                      type="danger"
                      @click="unbindShipment(shipment)"
                      :disabled="unbindingShipmentId === shipment.shipmentId"
                    >
                      {{ t("customers.unbind") }}
                    </el-button>
                  </div>
                </td>
              </tr>
              <tr v-for="shipment in isManager ? unboundAvailableShipments : []" :key="shipment.shipmentId">
                <td class="candidate-select">
                  <el-checkbox
                    :model-value="selectedCandidateShipmentIds.includes(shipment.shipmentId)"
                    :aria-label="t('customers.selectShipment')"
                    @change="(checked) => toggleCandidateShipment(shipment.shipmentId, checked === true)"
                  />
                </td>
                <td>
                  <b>{{ shipment.referenceNo || shipment.shipmentId }}</b>
                  <small>{{ shipment.carrier }} · {{ referenceTypeLabel(shipment.referenceType) }}</small>
                </td>
                <td>
                  {{ shipment.trackingStatus || t("customers.bound") }}
                  <small>{{ boundRoleSummary(shipment) }}</small>
                </td>
                <td class="candidate-date" :title="t('customers.lastTrackedAt')">
                  {{ formatDate(shipment.lastTrackedAt || shipment.updatedAt) }}
                </td>
                <td>
                  <div class="candidate-row-actions">
                    <el-button v-if="isManager" text type="primary" @click="openShipmentDetail(shipment)">
                      {{ t("customers.edit") }}
                    </el-button>
                    <el-button
                      v-if="isManager"
                      type="primary"
                      text
                      @click="quickBindShipment(shipment)"
                      :disabled="bindingShipment"
                    >
                      {{ t("customers.quickBind") }}
                    </el-button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <el-pagination
          v-if="shipmentTotal > shipmentPageSize"
          class="shipment-pagination"
          background
          layout="prev, pager, next, total"
          :current-page="shipmentPage"
          :page-size="shipmentPageSize"
          :total="shipmentTotal"
          @current-change="changeShipmentPage"
        />
      </section>
    </div>
  </section>
</template>
<script setup lang="ts">
import {
  TRACKING_CARRIERS,
  supportsShipmentReference
} from "../../../services/trackingCarriers.js";
import { toRefs } from "vue";
import WorkspacePageHeader from "../../../components/workspace/WorkspacePageHeader.vue";
import { ArrowLeft, Check, Plus, Refresh } from "@element-plus/icons-vue";
import { wt } from "../../../components/workspace/workspaceCopy";
import { useI18n } from "vue-i18n";
import { useModulePages } from "../../moduleContext.js";
import { useAccountLink } from "../../useAccountLink";
import { accessCopy as accountCopy } from "../../../features/admin/adminAccessCopy.js";
const { canManageAccounts, accountLink } = useAccountLink("customers");
const { t } = useI18n();
const pages = useModulePages("customers");
const workspace = pages.detail;
const { isManager } = toRefs(workspace.permissions);
const {
  bindForm,
  bindMode,
  bindingShipment,
  draftShipments,
  editForm,
  entryBusy,
  linkableCustomers,
  linkedCustomerIds,
  loadingAvailableShipments,
  loadingLinkedCustomers,
  loadingShipments,
  mutatingCustomer,
  publishingAllShipments,
  publishingShipmentId,
  resetPasswordDialogOpen,
  savingLinkedCustomers,
  selectedCandidateShipmentIds,
  selectedCustomer,
  shipmentPage,
  shipmentPageSize,
  shipmentTotal,
  shipments,
  unbindingShipmentId,
  unboundAvailableShipments
} = toRefs(workspace.state);
const actions = workspace.actions;
const {
  batchBindSelectedShipments,
  bindShipment,
  changeShipmentPage,
  deactivateCustomer,
  loadAvailableShipments,
  navigateTo,
  openShipmentCreateDialog,
  openShipmentDetail,
  openShipmentSupplement,
  publishAllDraftShipments,
  quickBindShipment,
  reactivateCustomer,
  saveCustomer,
  saveLinkedCustomers,
  toggleCandidateShipment,
  togglePublication,
  unbindShipment
} = actions;
const {
  boundRoleSummary,
  formatDate,
  needsManualSupplement,
  partyRoleLabel,
  referenceTypeLabel,
  statusLabel
} = workspace.formatters;
// The binding selector accepts only the two supported workflow modes.
function updateBindMode(value: string | number | boolean | undefined) {
  if (value === "reference" || value === "shipmentId") bindMode.value = value;
}
</script>
<style scoped src="../../../components/workspace/workspacePageStyles.css"></style>
<style scoped>
.customer-detail-page {
  display: flex;
  flex-direction: column;
  gap: var(--workspace-gap);
  min-width: 0;
  min-height: 0;
  font-size: var(--text-body);
  line-height: 1.5;
}
.customer-detail-header,
.customer-detail-header :deep(.workspace-page-header__copy),
.candidate-header,
.candidate-header-actions,
.candidate-row-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.customer-detail-page .customer-detail-header .workspace-page-header {
  flex: 1;
  min-width: 0;
}
.customer-detail-header :deep(.workspace-page-header__meta) {
  flex: none;
  margin: 0;
}
.customer-back.el-button {
  width: var(--control-height);
  padding-inline: 0;
}
.customer-status,
.candidate-list small {
  color: var(--color-muted);
  font-size: 12px;
}
.customer-status.is-inactive,
.candidate-list .is-draft {
  color: var(--color-warning-text);
}
.customer-detail-body {
  display: grid;
  grid-template-columns: clamp(296px, 22vw, 380px) minmax(0, 1fr);
  gap: var(--workspace-gap);
  flex: 1;
  min-height: 0;
}
.profile-panel,
.candidate-panel {
  min-width: 0;
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  background: var(--color-surface);
}
.profile-panel {
  align-self: start;
  max-height: 100%;
}
.customer-detail-page .profile-panel .profile-section,
.linked-customers {
  padding: 16px;
}
.customer-detail-page h2 {
  margin: 0;
  font-size: var(--text-section-title);
  line-height: 1.5;
  font-weight: 600;
}
.profile-form,
.linked-customers {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}
.profile-form {
  margin-top: 12px;
}
.linked-customers {
  border-top: 1px solid var(--color-border);
}
.profile-save,
.linked-customers > .el-button {
  justify-self: end;
}
.customer-detail-page .el-form :deep(.el-form-item) {
  min-width: 0;
  margin: 0;
}
.customer-detail-page .el-form :deep(.el-form-item__label) {
  height: auto;
  margin: 0 0 4px;
  line-height: 1.5;
  font-size: var(--text-body);
  font-weight: 500;
  color: var(--color-secondary);
}
.client-code-inline {
  width: 100%;
  min-height: var(--control-height);
  justify-content: space-between;
  color: var(--color-foreground);
  overflow-wrap: anywhere;
}
.client-code-inline .el-button,
.candidate-row-actions .el-button {
  margin: 0;
  padding-inline: 0;
  font-size: 13px;
}
.customer-detail-page .el-button--primary.is-text:not(.is-disabled) {
  color: var(--color-accent);
}
.candidate-row-actions .el-button--danger.is-text:not(:hover) {
  color: var(--color-destructive);
}
.customer-detail-page .el-button--primary.is-text:not(.is-disabled):hover {
  text-decoration: underline;
  background: transparent;
}
.candidate-panel {
  display: flex;
  flex-direction: column;
  container-type: inline-size;
}
.candidate-header {
  flex-wrap: wrap;
  justify-content: space-between;
  padding: 12px 16px;
}
.candidate-header-actions {
  gap: 8px;
  flex-wrap: wrap;
}
.candidate-header-actions .el-button {
  margin: 0;
}
.bind-form {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.35fr) auto;
  gap: 12px;
  align-items: end;
  padding: 0 16px 12px;
}
.bind-wide {
  grid-column: span 3;
}
.bind-form :deep(.el-radio-button__inner) {
  padding: 0 12px;
  line-height: calc(var(--control-height) - 2px);
  font-size: 13px;
}
.bind-form :deep(.el-radio-button.is-active .el-radio-button__inner) {
  color: var(--color-primary);
  background: var(--color-accent-soft);
  border-color: var(--color-border-strong);
  box-shadow: none;
}
.candidate-empty {
  margin: 0;
  padding: 48px 18px;
  border-top: 1px solid var(--color-border);
  text-align: center;
  color: var(--color-muted);
  font-size: 13px;
}
.candidate-list {
  flex: 1;
  min-height: 150px;
  overflow: auto;
  border-top: 1px solid var(--color-border);
}
.candidate-list table {
  width: 100%;
  border-spacing: 0;
  font-size: var(--text-table);
  line-height: 1.5;
  text-align: left;
}
.candidate-list th,
.candidate-list td {
  padding: 6px var(--workspace-cell-padding);
  border-bottom: 1px solid var(--color-border);
  overflow-wrap: anywhere;
}
.candidate-list th {
  position: sticky;
  top: 0;
  z-index: 1;
  height: 38px;
  color: var(--color-secondary);
  background: var(--color-table-head);
  font-size: var(--text-table);
  font-weight: var(--weight-heading);
  white-space: nowrap;
}
.candidate-list tr:hover td {
  background: var(--color-row-hover);
}
.candidate-list tr:has(.el-checkbox.is-checked) td {
  background: var(--color-selected);
}
.candidate-list .candidate-select {
  width: 36px;
  padding-right: 0;
  text-align: center;
  color: var(--color-muted);
}
.candidate-list td:nth-last-child(4),
.candidate-list td:nth-last-child(3) {
  min-width: 168px;
}
.candidate-list small {
  display: block;
}
.candidate-list b {
  font-weight: 500;
}
.candidate-date {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.candidate-list :is(th, td):last-child {
  padding-right: 16px;
  text-align: right;
}
.candidate-row-actions {
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 4px 12px;
}
.customer-detail-page .shipment-pagination {
  margin: 0;
  padding: 10px 16px;
  border-top: 1px solid var(--color-border);
}
@container (max-width: 980px) {
  .bind-form {
    grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
  }
  .bind-form .el-radio-group {
    grid-column: 1 / -1;
  }
}
@container (max-width: 580px) {
  .bind-form {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .bind-wide {
    grid-column: 1 / -1;
  }
  .candidate-header-actions .el-button {
    padding-inline: 8px;
  }
}
@media (max-width: 900px), (max-height: 679px) {
  .customer-detail-body {
    grid-template-columns: minmax(0, 1fr);
  }
  .profile-form {
    grid-template-columns: repeat(auto-fit, minmax(min(235px, 100%), 1fr));
    align-items: end;
  }
  .candidate-list {
    max-height: 65dvh;
  }
}
@media (max-width: 680px) {
  .customer-detail-header {
    align-items: flex-start;
  }
  .candidate-list th,
  .candidate-list td {
    padding-inline: 12px;
  }
}
</style>
