<template>
  <section class="workspace-view business-sheet crm-overview-page" data-module="overview">
    <WorkspacePageHeader :title="t('customers.crmOverview')">
      <template #actions>
        <nav class="crm-actions" :aria-label="t('customers.crmQuickActions')">
          <RouterLink :to="{ name: 'business-agents' }">{{ t("customers.crmAgents") }}</RouterLink>
          <RouterLink :to="{ name: 'business-handover' }">{{ t("customers.crmHandover") }}</RouterLink>
        </nav>
        <el-button
          :loading="loading"
          :aria-label="t('customers.refresh')"
          :title="t('customers.refresh')"
          :icon="Refresh"
          @click="load"
        />
      </template>
    </WorkspacePageHeader>

    <p v-if="error" class="crm-error" role="alert">{{ error }}</p>

    <section class="crm-customers" :aria-busy="loading">
      <header class="crm-card-head">
        <h2>{{ t("customers.crmCustomers") }} <span>{{ customers.length }}</span></h2>
        <span v-if="missingAgent.length" class="crm-unassigned">
          {{ t("customers.crmSummaryPendingAgents") }} {{ missingAgent.length }}
        </span>
        <RouterLink :to="{ name: 'business-customers' }">
          {{ t("customers.crmViewAll") }}<el-icon><ArrowRight /></el-icon>
        </RouterLink>
      </header>
      <div v-if="recentCustomers.length" class="crm-table-wrap">
        <table class="crm-table">
          <thead>
            <tr>
              <th scope="col">{{ t("customers.displayName") }}</th>
              <th scope="col">{{ t("customers.createAccount") }}</th>
              <th scope="col">{{ t("customers.partyRole") }}</th>
              <th scope="col">{{ t("customers.contactEmail") }}</th>
              <th scope="col">{{ t("customers.assignOverseaAgent") }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="customer in recentCustomers" :key="customer.id">
              <td>
                <RouterLink
                  class="crm-customer-name"
                  :to="{ name: 'business-customers-detail', params: { customerId: customer.id } }"
                >
                  {{ customer.displayName || customer.username || customer.id }}
                </RouterLink>
              </td>
              <td>{{ customer.username || "—" }}</td>
              <td>{{ partyRoleLabel(customer.partyRole) }}</td>
              <td>{{ customer.contactEmail || "—" }}</td>
              <td>
                <span :class="{ 'crm-unassigned': !customerAgent(customer) }">
                  {{ customerAgent(customer) || t("customers.crmNoAgent") }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else-if="!error" class="crm-empty" role="status">
        {{ loading ? t("app.loadingPage") : t("customers.crmEmpty") }}
      </p>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { useI18n } from "vue-i18n";
import { ArrowRight, Refresh } from "@element-plus/icons-vue";
import WorkspacePageHeader from "../../../components/workspace/WorkspacePageHeader.vue";
import { markApiErrorHandled } from "../../../services/apiClient";
import { fetchBusinessCustomers } from "../../../services/businessCustomerApi";

const { t } = useI18n();
const customers = ref<any[]>([]);
const loading = ref(false);
const error = ref("");

function partyRoleLabel(role: string | undefined) {
  const key = {
    SHIPPER: "customers.directoryShipper",
    CONSIGNEE: "customers.directoryConsignee",
    OVERSEA_AGENT: "customers.directoryAgent"
  }[String(role || "").toUpperCase()];
  return key ? t(key) : role || "—";
}
function customerAgent(customer: any) {
  return customer?.overseaAgentDisplayName || customer?.overseaAgentUsername || "";
}
const activeCustomers = computed(() =>
  customers.value.filter((customer) => String(customer?.status || "ACTIVE").toUpperCase() === "ACTIVE")
);
const missingAgent = computed(() =>
  activeCustomers.value.filter(
    (customer) =>
      ["SHIPPER", "CONSIGNEE"].includes(String(customer?.partyRole || "").toUpperCase()) &&
      !customerAgent(customer)
  )
);
const recentCustomers = computed(() => customers.value.slice(0, 8));

async function load() {
  if (loading.value) return;
  loading.value = true;
  error.value = "";
  try {
    const response: any =
      typeof fetchBusinessCustomers === "function" ? await fetchBusinessCustomers() : { items: [] };
    const list = Array.isArray(response) ? response : Array.isArray(response?.items) ? response.items : [];
    customers.value = list.filter(
      (customer: any) => String(customer?.status || "ACTIVE").toUpperCase() !== "DELETED"
    );
  } catch (cause) {
    markApiErrorHandled(cause);
    const message = cause && typeof cause === "object" && "message" in cause && cause.message;
    error.value = typeof message === "string" && message ? message : t("customers.overviewLoadFailed");
  } finally {
    loading.value = false;
  }
}
onMounted(load);
</script>

<style scoped>
.crm-overview-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.crm-overview-page a {
  color: var(--color-accent);
  font-size: 13px;
  font-weight: 550;
  text-decoration: none;
}
.crm-overview-page a:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.crm-actions,
.crm-card-head,
.crm-card-head a {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
}
.crm-actions {
  gap: 18px;
  margin-inline-end: 6px;
}
.crm-actions a,
.crm-card-head a {
  min-height: 36px;
  line-height: 36px;
}
.crm-card-head a {
  color: var(--color-accent);
}
.crm-card-head h2 {
  color: var(--color-primary);
}
.crm-error {
  margin: 0;
  color: var(--color-destructive);
  overflow-wrap: anywhere;
}
.crm-customers {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-top: 2px solid var(--color-primary);
  border-radius: var(--radius-card);
  background: var(--color-surface);
  box-shadow: var(--shadow-card);
}
.crm-card-head {
  flex: none;
  gap: 4px 18px;
  padding: 12px 20px;
  border-bottom: 1px solid var(--color-border);
  background: linear-gradient(90deg, #f2f6fa 0%, #fbfcfd 70%, #ffffff 100%);
  font-size: 13px;
}
.crm-card-head h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 650;
}
.crm-card-head h2 span {
  margin-inline-start: 5px;
  color: var(--color-muted);
  font-weight: 500;
}
.crm-card-head a {
  gap: 4px;
  margin-inline-start: auto;
}
.crm-table-wrap {
  min-height: 0;
  overflow: auto;
}
.crm-table {
  width: 100%;
  min-width: 810px;
  border-spacing: 0;
  font-size: 14px;
  text-align: left;
}
.crm-table :is(th, td) {
  padding: 10px 20px;
  border-bottom: 1px solid var(--color-border);
}
.crm-table th {
  position: sticky;
  top: 0;
  border-top: 1px solid var(--color-border);
  color: var(--color-muted);
  background: var(--color-surface-subtle);
  font-size: 13px;
  font-weight: 550;
  white-space: nowrap;
}
.crm-table td {
  height: 58px;
  max-width: 340px;
  color: var(--color-secondary);
  overflow-wrap: anywhere;
}
.crm-table tr:last-child td {
  border-bottom: 0;
}
.crm-table tbody tr:hover {
  background: #f4f9f9;
}
.crm-table .crm-customer-name {
  font-size: 14px;
  font-weight: 600;
}
.crm-unassigned {
  color: var(--color-attention, #a06216);
}
.crm-empty {
  margin: 0;
  padding: 48px 20px;
  color: var(--color-muted);
  text-align: center;
}
</style>
