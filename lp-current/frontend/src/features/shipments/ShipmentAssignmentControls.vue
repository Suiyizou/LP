<script setup>
import { computed, onMounted, onScopeDispose, reactive, ref, watch } from "vue";
import { RouterLink, useRouter } from "vue-router";
import { ChatDotRound } from "@element-plus/icons-vue";
import { copilot } from "../../i18n/copilot.js";
import { stageTickets } from "../businessAssistant/handoff";
import ShipmentAssignmentAssistant from "./ShipmentAssignmentAssistant.vue";
import { useI18n } from "vue-i18n";
import { wt } from "../../components/workspace/workspaceCopy";
import { assignBusinessShipments, fetchAvailableBusinessShipments, fetchPendingClientMatches, fetchShipmentBatchTaskSummaries, resolvePendingClientMatch } from "../../services/businessCustomerApi.js";
import { markApiErrorHandled } from "../../services/apiClient.js";
import { collectShipmentAssignment, MAX_SHIPMENT_ASSIGNMENT, shipmentAssignmentNotice } from "./shipmentAssignment.js";
import { shipmentTaskName } from "./shipmentTaskBatch.js";

const props = defineProps({
  createdFrom: { type: String, default: "" },
  createdTo: { type: String, default: "" },
  batchId: { type: String, default: "" },
  customerId: { type: String, default: "" },
  businessFilter: { type: String, default: "" },
  refreshIssuesOnly: { type: Boolean, default: false },
  selected: { type: Array, default: () => [] },
  customers: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
  loading: { type: Boolean, default: false },
  customerLabel: { type: Function, default: (customer) => customer.displayName || customer.username }
});
const emit = defineEmits(["update:createdFrom", "update:createdTo", "update:batchId", "assigned"]);
const { t, locale } = useI18n();
const navigator = useRouter();
function openChat() {
  stageTickets(props.selected);
  navigator.push({name:"business-assistant"});
}
const copy = (key, params = {}) => t(`shipmentAssignment.${key}`, params);
const tasks = ref([]);
const loadingTasks = ref(false);
const preparing = ref(false);
const saving = ref(false);
const dialog = ref(false);
const rows = ref([]);
const target = ref("");
const publish = ref(true);
const error = ref("");
const notice = ref("");
const pendingMatches = ref([]);
const pendingDialog = ref(false);
const pendingLoading = ref(false);
const pendingTargets = reactive({});
const pendingSaving = ref("");
const pendingPublish = ref(true);
const pendingFeedback = ref(false);
let disposed = false;
let scopeVersion = 0;
let dialogVersion = -1;
const ready = computed(() => !props.loading && props.total > 0);
const canAssign = computed(() => ready.value && !saving.value && !preparing.value);
const scopeKey = () => JSON.stringify([props.createdFrom, props.createdTo, props.batchId, props.customerId, props.businessFilter, props.refreshIssuesOnly]);
const references = computed(() => rows.value.map((row) => row.referenceNo || row.shipmentId).join(", "));

// Invalidate the confirmation and any in-flight multi-page collection, even for A → B → A.
watch([scopeKey, () => props.loading, () => props.total], ([scope], [previousScope]) => {
  scopeVersion++;
  if (scope !== previousScope) notice.value = "";
  if (dialog.value && !saving.value) error.value = copy("scopeChanged");
  dialog.value = false;
  rows.value = [];
  target.value = "";
});

async function loadTasks() {
  if (loadingTasks.value) return;
  loadingTasks.value = true;
  try {
    const response = await fetchShipmentBatchTaskSummaries();
    if (!disposed) tasks.value = (Array.isArray(response) ? response : []).filter((task) => task.mode === "IMPORT");
  } catch (cause) {
    markApiErrorHandled(cause);
    if (!disposed) error.value = copy("historyFailed");
  } finally {
    if (!disposed) loadingTasks.value = false;
  }
}
function open(selection) {
  if (preparing.value) return;
  presentSelection(selection);
}
function presentSelection(selection) {
  if (!ready.value || saving.value || disposed) return;
  rows.value = [...new Map(selection.filter((row) => row?.shipmentId).map((row) => [row.shipmentId, row])).values()];
  if (!rows.value.length || rows.value.length > props.total) return;
  dialogVersion = scopeVersion;
  target.value = "";
  publish.value = true;
  error.value = "";
  notice.value = "";
  dialog.value = true;
}
async function selectFiltered() {
  if (!ready.value || preparing.value || saving.value || disposed) return;
  error.value = "";
  notice.value = "";
  if (props.total > MAX_SHIPMENT_ASSIGNMENT) {
    error.value = copy("limit", { count: MAX_SHIPMENT_ASSIGNMENT });
    return;
  }
  const initialVersion = scopeVersion;
  preparing.value = true;
  try {
    const selection = await collectShipmentAssignment(async (query) => {
      if (disposed || initialVersion !== scopeVersion) throw new Error("ASSIGNMENT_SCOPE_CHANGED");
      return fetchAvailableBusinessShipments(query);
    }, {
      createdFrom: props.createdFrom, createdTo: props.createdTo, batchId: props.batchId,
      customerId: props.customerId, businessFilter: props.businessFilter, refreshIssuesOnly: props.refreshIssuesOnly
    });
    if (disposed || initialVersion !== scopeVersion) return;
    if (selection.length !== props.total) throw new Error("ASSIGNMENT_SCOPE_CHANGED");
    presentSelection(selection);
  } catch (cause) {
    markApiErrorHandled(cause);
    if (!disposed && initialVersion === scopeVersion) error.value = cause?.message === "ASSIGNMENT_LIMIT"
      ? copy("limit", { count: MAX_SHIPMENT_ASSIGNMENT }) : copy("scopeChanged");
  } finally {
    if (!disposed) preparing.value = false;
  }
}
async function submit() {
  if (!ready.value || !dialog.value || dialogVersion !== scopeVersion ||
      !target.value || !rows.value.length || saving.value || disposed) return;
  const ids = rows.value.map((row) => row.shipmentId);
  const makeVisible = publish.value;
  saving.value = true;
  error.value = "";
  try {
    const result = await assignBusinessShipments(target.value, ids, makeVisible);
    if (disposed) return;
    dialog.value = false;
    const [key, params] = shipmentAssignmentNotice(result, ids.length, makeVisible);
    notice.value = copy(key, params);
    emit("assigned");
    void loadPendingMatches();
  } catch (cause) {
    markApiErrorHandled(cause);
    if (!disposed) error.value = cause?.code === "SNAPSHOT_NOT_PUBLISHABLE"
      ? copy("snapshotRequired") : cause?.message || copy("failed");
  } finally {
    if (!disposed) saving.value = false;
  }
}
function targetLabel(customer) {
  const roleKey = { SHIPPER: "customers.roleShipper", CONSIGNEE: "customers.roleConsignee" }[
    String(customer?.partyRole || "").toUpperCase()
  ];
  const role = roleKey ? t(roleKey) : "";
  const agent = customer?.overseaAgentDisplayName || customer?.overseaAgentUsername
    ? `${t("customers.assignOverseaAgent")}: ${customer.overseaAgentDisplayName || customer.overseaAgentUsername}`
    : t("customers.customerNoAgent");
  return [props.customerLabel(customer), role, agent].filter(Boolean).join(" · ");
}
async function loadPendingMatches() {
  if (typeof fetchPendingClientMatches !== "function") return;
  pendingLoading.value = true;
  try {
    const response = await fetchPendingClientMatches();
    if (!disposed) pendingMatches.value = Array.isArray(response?.items) ? response.items : [];
  } catch (cause) {
    markApiErrorHandled(cause);
  } finally {
    if (!disposed) pendingLoading.value = false;
  }
}
function openPendingMatches() {
  pendingFeedback.value = false;
  pendingDialog.value = true;
  void loadPendingMatches();
}
async function submitPendingMatch(match) {
  const customerId = pendingTargets[match.id];
  if (!match?.id || !customerId || pendingSaving.value || typeof resolvePendingClientMatch !== "function") return;
  pendingSaving.value = String(match.id);
  pendingFeedback.value = false;
  error.value = "";
  try {
    await resolvePendingClientMatch(match.id, String(customerId), pendingPublish.value);
    if (disposed) return;
    pendingMatches.value = pendingMatches.value.filter((item) => String(item.id) !== String(match.id));
    delete pendingTargets[match.id];
    notice.value = copy("pendingResolved");
    emit("assigned");
  } catch (cause) {
    markApiErrorHandled(cause);
    if (!disposed) error.value = cause?.message || copy("pendingFailed");
  } finally {
    if (!disposed) {
      pendingSaving.value = "";
      pendingFeedback.value = true;
    }
  }
}
onMounted(() => {
  void loadTasks();
  void loadPendingMatches();
});
onScopeDispose(() => { disposed = true; });
defineExpose({ open, openPendingMatches, canAssign });
</script>

<template>
  <div class="shipment-assignment-controls"
    :data-guide-assignment="dialog ? saving ? 'saving' : error ? 'error' : target ? 'selected' : 'choose' : 'closed'">
    <el-select
      class="assignment-batch"
      :aria-label="copy('batch')"
      :model-value="batchId"
      filterable
      allow-create
      default-first-option
      clearable
      :loading="loadingTasks"
      :placeholder="copy('batchPlaceholder')"
      @update:model-value="emit('update:batchId', $event || '')"
      @visible-change="(visible) => visible && loadTasks()"
    >
      <el-option
        v-for="task in tasks"
        :key="task.taskId"
        :value="task.taskId"
        :label="`${shipmentTaskName(task)} · ${task.taskId}`"
      />
    </el-select>
    <el-button :loading="preparing" :disabled="!canAssign" @click="selectFiltered">
      {{ copy("filtered", { count: total }) }}
    </el-button>
    <el-button
      v-if="pendingMatches.length"
      class="assignment-pending"
      :loading="pendingLoading"
      @click="openPendingMatches"
    >
      {{ copy("pendingMatches", { count: pendingMatches.length }) }}
    </el-button>
    <el-alert v-if="error && !dialog && !pendingDialog" :title="error" type="error" :closable="false" show-icon />
    <el-alert v-if="notice && !error && !pendingDialog" data-guide="assignment-receipt" :title="notice" type="success" :closable="false" show-icon />

    <el-dialog
      v-model="dialog"
      :title="copy('title')"
      width="min(620px, 94vw)"
      append-to-body
      align-center
      class="workspace-el-dialog business-comp-dialog shipment-assign-dialog"
      :close-on-click-modal="!saving"
      :close-on-press-escape="!saving"
      :show-close="!saving"
    >
      <p class="assignment-count">{{ wt("selectedRows", { count: rows.length }) }}</p>
      <p class="assignment-reference-preview">{{ references }}</p>
      <label class="assignment-target" data-guide="assign-target">
        <span>{{ copy("target") }}</span>
        <el-select v-model="target" :placeholder="copy('chooseTarget')" :disabled="saving" filterable>
          <el-option
            v-for="customer in customers"
            :key="customer.id"
            :value="customer.id"
            :label="targetLabel(customer)"
          />
        </el-select>
      </label>
      <el-checkbox data-guide="assign-publish" v-model="publish" :disabled="saving">{{ copy("publish") }}</el-checkbox>
      <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
      <template #footer>
        <el-button :disabled="saving" @click="dialog = false">{{ copy("cancel") }}</el-button>
        <el-button data-guide="assign-confirm" type="primary" :loading="saving" :disabled="!ready || !target || !rows.length" @click="submit">
          {{ copy("confirm") }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="pendingDialog"
      :title="copy('pendingTitle')"
      width="min(1080px, 95vw)"
      append-to-body
      align-center
      class="workspace-el-dialog business-comp-dialog shipment-assign-dialog"
    >
      <el-checkbox v-if="pendingMatches.length" v-model="pendingPublish" class="pending-publish-toggle">
        {{ copy("pendingPublish") }}
      </el-checkbox>
      <el-table
        :data="pendingMatches"
        v-loading="pendingLoading"
        max-height="440"
        class="pending-table"
        row-key="id"
      >
        <el-table-column prop="referenceNo" :label="t('customers.referenceNo')" min-width="168" show-overflow-tooltip />
        <el-table-column prop="carrier" :label="t('customers.carrier')" min-width="122" show-overflow-tooltip />
        <el-table-column prop="clientCode" :label="t('customers.importCustomerCodeColumn')" min-width="120" show-overflow-tooltip />
        <el-table-column :label="copy('target')" min-width="290">
          <template #default="{ row }">
            <el-select
              v-model="pendingTargets[row.id]"
              filterable
              :aria-label="`${copy('target')} · ${row.referenceNo}`"
              :placeholder="copy('pendingHint')"
            >
              <el-option
                v-for="customer in customers"
                :key="customer.id"
                :value="String(customer.id)"
                :label="targetLabel(customer)"
              />
            </el-select>
          </template>
        </el-table-column>
        <el-table-column :label="t('customers.actions')" :width="locale === 'en-US' ? 164 : 98" align="right">
          <template #default="{ row }">
            <el-button
              type="primary"
              link
              :loading="pendingSaving === String(row.id)"
              :disabled="!pendingTargets[row.id]"
              @click="submitPendingMatch(row)"
            >
              {{ copy("pendingConfirm") }}
            </el-button>
          </template>
        </el-table-column>
        <template #empty>{{ pendingLoading ? t("app.loadingPage") : copy("pendingEmpty") }}</template>
      </el-table>
      <template v-if="pendingFeedback">
        <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
        <el-alert v-else-if="notice" :title="notice" type="success" :closable="false" show-icon />
      </template>
      <template #footer>
        <el-button @click="pendingDialog = false">{{ copy("cancel") }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.shipment-assignment-controls {
  display: contents;
}
.assignment-batch {
  flex: 1.2 1 212px;
  min-width: 0;
}
.shipment-assignment-controls > .el-alert {
  order: 1;
  flex: 1 0 100%;
}
.assignment-pending.el-button {
  --el-button-bg-color: var(--color-warning-soft);
  --el-button-border-color: var(--el-color-warning-light-8);
  --el-button-text-color: var(--color-warning-text);
  --el-button-hover-text-color: var(--color-warning-text);
  --el-button-hover-bg-color: var(--el-color-warning-light-8);
  --el-button-hover-border-color: var(--el-color-warning-light-7);
}
.assignment-count,
.assignment-target {
  margin: 0 0 6px;
  font-size: var(--text-body);
  color: var(--color-secondary);
}
.assignment-reference-preview {
  max-height: 128px;
  overflow: auto;
  overflow-wrap: anywhere;
  margin: 0 0 16px;
  padding: 10px 12px;
  color: var(--color-foreground);
  background: var(--color-sheet);
  font-size: var(--text-body);
  line-height: 1.5;
}
.assignment-target {
  display: grid;
  gap: 6px;
}
.pending-publish-toggle {
  margin-bottom: 10px;
}
.pending-table.el-table {
  --el-table-border-color: var(--color-border);
  --el-table-header-bg-color: var(--color-table-head);
  --el-table-row-hover-bg-color: var(--color-row-hover);
  border-top: 1px solid var(--color-border);
  border-radius: 0;
  font-size: var(--text-table);
}
.pending-table :deep(.el-table__inner-wrapper::before) {
  display: none;
}
.pending-table.el-table :deep(th.el-table__cell) {
  height: var(--workspace-row-height);
  padding: 4px 0;
  color: var(--color-secondary);
  font-weight: var(--weight-heading);
}
.pending-table.el-table :deep(td.el-table__cell) {
  height: 44px;
  padding: 5px 0;
}
.pending-table.el-table :deep(.cell) {
  padding-inline: 10px;
  line-height: 1.5;
}
.pending-table .el-button.is-link {
  padding-inline: 0;
}
</style>

<style>
/* The two assignment dialogs are teleported outside the page. */
.el-dialog.shipment-assign-dialog {
  --el-component-size: var(--control-height);
  padding: 0;
}
.shipment-assign-dialog .el-dialog__header {
  padding: 14px 20px;
}
.shipment-assign-dialog .el-dialog__header .el-dialog__title {
  font-size: var(--text-section-title);
  font-weight: 600;
  line-height: 1.5;
}
.shipment-assign-dialog button.el-dialog__headerbtn {
  top: 9px;
  right: 14px;
  width: var(--control-height);
  height: var(--control-height);
  min-height: var(--control-height);
  padding: 0;
  border: 0;
  background: transparent;
}
.shipment-assign-dialog button.el-dialog__headerbtn:hover {
  background: var(--color-surface-subtle);
}
.shipment-assign-dialog .el-dialog__body {
  padding: 16px 20px;
}
.shipment-assign-dialog .el-dialog__footer {
  padding: 12px 20px;
}
.shipment-assign-dialog .el-dialog__body .el-alert {
  margin-top: 12px;
}
.shipment-assign-dialog .el-select .el-select__wrapper,
.shipment-assign-dialog .el-dialog__body .el-button:not(.is-link),
.shipment-assign-dialog .el-dialog__footer .el-button {
  min-height: var(--control-height);
  padding-block: 4px;
  font-size: var(--text-body);
}
</style>
