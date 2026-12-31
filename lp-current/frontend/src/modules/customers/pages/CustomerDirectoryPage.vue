<template>
  <section class="module-page customer-directory-page business-sheet" data-module="customers">
    <div class="list-page list-page-full customer-directory-layout">
      <WorkspacePageHeader class="list-page-header" :title="t('customers.crmCustomers')" />
      <section class="customer-directory-surface">
        <section class="customer-directory-toolbar" :aria-label="t('customers.crmCustomers')">
          <div class="customer-directory-search">
            <el-input
              v-model="customerSearch"
              :aria-label="t('customers.searchCustomerPlaceholder')"
              :placeholder="t('customers.searchCustomerPlaceholder')"
              :prefix-icon="Search"
              clearable
            />
          </div>
          <el-button v-if="isManager" :disabled="mutatingCustomer" @click="actions.openBatchImport()">
            {{ t("customers.batchImport") }}
          </el-button>
          <el-button
            class="customer-directory-refresh"
            :aria-label="t('customers.refresh')"
            :title="t('customers.refresh')"
            :loading="loadingCustomers"
            :disabled="mutatingCustomer"
            :icon="Refresh"
            text
            @click="refreshCustomers"
          />
        </section>
        <el-table
          :data="paginatedCustomers"
          row-key="id"
          v-loading="loadingCustomers"
          height="100%"
          class="customer-directory-table"
          :class="{ 'is-page-switching': tablePageTransitioning }"
        >
          <template #empty>
            <WorkspaceEmptyState
              v-if="!loadingCustomers && customersLoaded"
              class="commercial-state"
              :title="commercialText(customerSearch.trim() ? 'directorySearchEmpty' : 'customerEmpty')"
            >
              <template v-if="customerSearch.trim()" #actions>
                <el-button @click="customerSearch = ''">
                  {{ commercialText("clearSearch") }}
                </el-button>
              </template>
            </WorkspaceEmptyState>
          </template>
          <el-table-column :label="t('customers.crmCustomerColumn')" min-width="320">
            <template #default="{ row }">
              <div class="customer-name-cell">
                <button v-if="isManager" type="button" class="crm-name-link"
                  :title="row.displayName || row.username" @click="openCustomer(row.id)">{{ row.displayName || row.username }}</button>
                <b v-else :title="row.displayName || row.username">{{ row.displayName || row.username }}</b>
                <span class="customer-code" :title="row.username">{{ row.username || "—" }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column v-if="isManager" :label="businessCodeLabel" min-width="196">
            <template #default="{ row }">
              <div v-if="row.partyRole !== 'OVERSEA_AGENT'" class="crm-business-code">
                <span :title="row.clientCode">{{ row.clientCode || '—' }}</span>
                <el-button link type="primary" :disabled="mutatingCustomer || savingCode"
                  @click.stop="editBusinessCode(row.id, row.clientCode, row.displayName || row.username)">{{ codeText.edit }}</el-button>
              </div>
            </template>
          </el-table-column>
          <el-table-column
            :label="t('customers.shipmentCount')"
            width="110"
            align="center"
            class-name="customer-count-column"
          >
            <template #default="{ row }">
              <span class="customer-shipment-count" :class="{ 'is-zero': !row.shipmentCount }">
                {{ row.shipmentCount || 0 }}
              </span>
            </template>
          </el-table-column>
          <el-table-column
            :label="t('customers.targetAgent')"
            min-width="180"
            class-name="customer-agent-column"
          >
            <template #default="{ row }">
              <span
                class="customer-agent-name"
                :class="{ 'is-unassigned': !row.overseaAgentDisplayName }"
                :title="row.overseaAgentDisplayName"
              >
                {{ row.overseaAgentDisplayName || t("customers.unassigned") }}
              </span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="isManager"
            :label="t('customers.actions')"
            :width="canManageAccounts ? 246 : 160"
            align="right"
            class-name="customer-actions-column"
          >
            <template #default="{ row }">
              <el-button
                v-if="isManager && isTransferableCustomer(row)"
                class="customer-assign-agent-action"
                size="small"
                type="primary"
                plain
                :disabled="mutatingCustomer"
                @click.stop="openCustomerTransfer(row)"
              >
                {{ t("customers.assignOverseaAgentButton") }}
              </el-button>
              <span v-else class="customer-action-placeholder">—</span>
              <RouterLink v-if="canManageAccounts && row.partyRole !== 'OVERSEA_AGENT'" class="profile-account-link"
                :to="accountLink(row.id)">{{ accountCopy.manageAccount }}</RouterLink>
            </template>
          </el-table-column>
        </el-table>
        <footer class="customer-directory-footer">
          <span class="customer-directory-results" aria-live="polite">
            {{ wt("resultsCount", { count: filteredCustomers.length }) }}
          </span>
          <el-pagination
            v-if="filteredCustomers.length"
            class="shipment-pagination unified-pagination"
            background
            layout="prev, pager, next"
            :current-page="customerPage"
            :page-size="customerPageSize"
            :total="filteredCustomers.length"
            @current-change="changeCustomerPage"
          />
        </footer>
      </section>
    </div>
  </section>
</template>

<script setup lang="ts">
import WorkspacePageHeader from "../../../components/workspace/WorkspacePageHeader.vue";
import { wt } from "../../../components/workspace/workspaceCopy";
import { computed, ref, toRefs } from "vue";
import { commercialText } from "../../../i18n/commercialWorkspaceMessages";
import WorkspaceEmptyState from "../../../components/workspace/WorkspaceEmptyState.vue";
import { useI18n } from "vue-i18n";
import { businessCodeText } from "../../../i18n/businessCode.js";
import { useModulePages } from "../../moduleContext.js";
import { Refresh, Search } from "@element-plus/icons-vue";

import { ElMessage, ElMessageBox } from "element-plus";
import "element-plus/es/components/message/style/css";
import { updateBusinessCustomer } from "../../../services/businessCustomerApi.js";
import { markApiErrorHandled } from "../../../services/apiClient";
import { useAccountLink } from "../../useAccountLink";
import { accessCopy as accountCopy } from "../../../features/admin/adminAccessCopy.js";
const { canManageAccounts, accountLink } = useAccountLink("customers");
const { t, locale } = useI18n();
const codeText = computed(() => businessCodeText(locale.value));
const businessCodeLabel = computed(() => codeText.value.label);
const savingCode = ref(false);
const pages = useModulePages("customers");
const workspace = pages.directory;
const { isManager } = toRefs(workspace.permissions);
const {
  customersLoaded,
  customerPage,
  customerPageSize,
  customerSearch,
  filteredCustomers,
  loadingCustomers,
  mutatingCustomer,
  paginatedCustomers,
  tablePageTransitioning
} = toRefs(workspace.state);
const actions = workspace.actions;
const { changeCustomerPage, refreshCustomers, openCustomerTransfer } = actions;
const { isTransferableCustomer } = workspace.formatters;

function openCustomer(id: string) {
  const customer = paginatedCustomers.value.find(item => item.id === id);
  if (customer && isManager.value) actions.selectCustomerFromList(customer);
}

async function editBusinessCode(id: string, current: string | null, name: string) {
  if (!isManager.value || savingCode.value || !id) return;
  const copy = codeText.value;
  const rule = copy.rule;
  savingCode.value = true;
  try {
    const { value } = await ElMessageBox.prompt(
      copy.hint,
      businessCodeLabel.value + " · " + name, {
        inputValue: current || "", confirmButtonText: copy.save,
        cancelButtonText: copy.cancel, closeOnClickModal: false,
        inputValidator: (input: string) => /^[A-Za-z0-9._-]{1,64}$/.test((input || "").trim()) || rule
      });
    const clientCode = value.trim().toUpperCase();
    if (clientCode === current) return;
    await updateBusinessCustomer(id, { clientCode });
    await refreshCustomers();
    ElMessage.success(copy.saved);
  } catch (error: any) {
    if (error === "cancel" || error === "close") return;
    markApiErrorHandled(error);
    ElMessage.error(error?.status === 409
      ? copy.conflict
      : t("customers.saveFailed"));
  } finally {
    savingCode.value = false;
  }
}
</script>

<style scoped>
.crm-name-link { display:block; max-width:100%; padding:0; font:inherit; font-weight:600; text-align:left;
  color:var(--color-accent); border:none; background:none; cursor:pointer; text-overflow:ellipsis; overflow:hidden; white-space:nowrap; }
.crm-name-link:hover, .crm-name-link:focus-visible { text-decoration:underline; }
.crm-business-code { display:flex; gap:10px; align-items:center; }
.crm-business-code span { overflow-wrap:anywhere; font-variant-numeric:tabular-nums; }
</style>

<style scoped src="../../../components/workspace/workspacePageStyles.css"></style>
<style scoped src="./customerDirectoryStyles.css"></style>
