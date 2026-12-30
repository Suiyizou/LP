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
                <b :title="row.displayName || row.username">{{ row.displayName || row.username }}</b>
                <span class="customer-code" :title="row.username">{{ row.username || "—" }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column v-if="isManager" :label="businessCodeLabel" min-width="196">
            <template #default="{ row }">
              <div v-if="row.partyRole !== 'OVERSEA_AGENT'" class="crm-business-code">
                <span :title="row.clientCode">{{ row.clientCode || '—' }}</span>
                <el-button link type="primary" :disabled="mutatingCustomer || savingCode"
                  @click.stop="editBusinessCode(row.id, row.clientCode, row.displayName || row.username)">{{ locale.startsWith('en') ? 'Edit' : '修改' }}</el-button>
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
            width="160"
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
import { useModulePages } from "../../moduleContext.js";
import { Refresh, Search } from "@element-plus/icons-vue";

import { ElMessage, ElMessageBox } from "element-plus";
import "element-plus/es/components/message/style/css";
import { updateBusinessCustomer } from "../../../services/businessCustomerApi.js";
import { markApiErrorHandled } from "../../../services/apiClient";
const { t, locale } = useI18n();
const businessCodeLabel = computed(() => locale.value.startsWith("en") ? "Business CODE" : "业务 CODE");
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

async function editBusinessCode(id: string, current: string | null, name: string) {
  if (!isManager.value || savingCode.value || !id) return;
  const en = locale.value.startsWith("en");
  const rule = en ? "Use 1–64 letters, digits, dots, underscores or hyphens." : "请输入 1–64 位英文字母、数字、点、下划线或连字符。";
  savingCode.value = true;
  try {
    const { value } = await ElMessageBox.prompt(
      en ? "Use this unique CODE in the Tracking spreadsheet. Sign-in and existing assignments stay unchanged."
         : "Tracking 按 Excel 中的 CODE 自动分票。修改后，登录方式和已分配的票单保持不变。",
      businessCodeLabel.value + " · " + name, {
        inputValue: current || "", confirmButtonText: en ? "Save" : "保存",
        cancelButtonText: en ? "Cancel" : "取消", closeOnClickModal: false,
        inputValidator: (input: string) => /^[A-Za-z0-9._-]{1,64}$/.test((input || "").trim()) || rule
      });
    const clientCode = value.trim().toUpperCase();
    if (clientCode === current) return;
    await updateBusinessCustomer(id, { clientCode });
    await refreshCustomers();
    ElMessage.success(en ? "Business CODE saved" : "业务 CODE 已保存");
  } catch (error: any) {
    if (error === "cancel" || error === "close") return;
    markApiErrorHandled(error);
    ElMessage.error(error?.status === 409
      ? (en ? "This CODE is already in use." : "该业务 CODE 已被使用，请换一个。")
      : t("customers.saveFailed"));
  } finally {
    savingCode.value = false;
  }
}
</script>

<style scoped>
.crm-business-code { display:flex; gap:10px; align-items:center; }
.crm-business-code span { overflow-wrap:anywhere; font-variant-numeric:tabular-nums; }
</style>

<style scoped src="../../../components/workspace/workspacePageStyles.css"></style>
<style scoped src="./customerDirectoryStyles.css"></style>
