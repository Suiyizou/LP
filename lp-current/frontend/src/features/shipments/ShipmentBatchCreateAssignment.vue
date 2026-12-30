<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import { useI18n } from "vue-i18n";
import { carrierIdentity } from "../../components/brand/carrierIdentity.js";
import { markApiErrorHandled } from "../../services/apiClient";
import {
  fetchCustomerTransferAgents,
  generateShipmentBatchTask
} from "../../services/businessCustomerApi";
import { queryResultFields } from "./shipmentQueryResult.js";

const props = defineProps({
  task: { type: Object, required: true },
  customers: { type: Array, default: () => [] },
  customerLabel: { type: Function, default: (customer) => customer?.displayName || customer?.username || "" }
});
const emit = defineEmits(["generated"]);
const { t } = useI18n();
const copy = (key, params = {}) => t(`shipmentTask.createAssignAuto.${key}`, params);

const search = ref("");
const statusFilter = ref("all");
const selectedIds = ref([]);
const fallbackCustomerId = ref("");
const fallbackAgentId = ref("");
const publish = ref(true);
const agents = ref([]);
const loadingAgents = ref(false);
const busy = ref(false);
const error = ref("");
const success = ref("");
const successCounts = ref({ generated: 0, matched: 0, pending: 0, unassigned: 0 });
const generatedShipmentIds = ref([]);
const outcomes = ref({});

const rows = computed(() => (Array.isArray(props.task?.items) ? props.task.items : []));
const isSelectable = (row) => row?.status === "SUCCEEDED" && !row.shipmentId;
const selectableRows = computed(() => rows.value.filter(isSelectable));
const failedRows = computed(() =>
  rows.value.filter((row) => ["FAILED", "PARTIAL", "CANCELLED"].includes(row.status) && !row.shipmentId)
);

const normalizeCode = (value) => String(value || "").trim().toLowerCase();
const rowClientCode = (row) =>
  String(row?.importedDetails?.clientNameCode || row?.clientNameCode || "").trim();
const hasSourceCodes = computed(() => rows.value.some((row) => rowClientCode(row)));
const activeCustomers = computed(() =>
  (props.customers || []).filter((customer) => {
    const status = String(customer?.status || "ACTIVE").toUpperCase();
    const role = String(customer?.partyRole || "").toUpperCase();
    return status === "ACTIVE" && (!role || role === "SHIPPER" || role === "CONSIGNEE");
  })
);
function matchCustomerByCode(code) {
  const normalized = normalizeCode(code);
  if (!normalized) return { status: "empty" };
  let matches = activeCustomers.value.filter(
    (customer) => normalizeCode(customer.clientCode) === normalized
  );
  if (!matches.length)
    matches = activeCustomers.value.filter(
      (customer) => normalizeCode(customer.username) === normalized
    );
  if (matches.length === 1) return { status: "matched", customer: matches[0] };
  if (matches.length > 1) return { status: "ambiguous", matches };
  return { status: "unmatched" };
}
const fallbackCustomer = computed(
  () =>
    props.customers.find(
      (customer) => String(customer.id) === String(fallbackCustomerId.value || "")
    ) || null
);
const currentFallbackAgentId = computed(() =>
  fallbackCustomer.value?.overseaAgentUserId != null
    ? String(fallbackCustomer.value.overseaAgentUserId)
    : ""
);
const activeAgents = computed(() =>
  (Array.isArray(agents.value) ? agents.value : []).filter((agent) => agent.status === "ACTIVE")
);
const fallbackAgent = computed(
  () =>
    activeAgents.value.find(
      (agent) => String(agent.id) === String(fallbackAgentId.value || "")
    ) || null
);
const fallbackAgentToTransfer = computed(() =>
  fallbackAgentId.value && String(fallbackAgentId.value) !== currentFallbackAgentId.value
    ? String(fallbackAgentId.value)
    : null
);
const agentNameOf = (customer) =>
  customer?.overseaAgentDisplayName || customer?.overseaAgentUsername || "";

function classificationOf(row) {
  const outcome = outcomes.value[row?.id];
  if (outcome?.matchStatus === "PENDING") return { status: "pending", reason: outcome.matchReason };
  if (outcome?.matchStatus === "UNASSIGNED") return { status: "unassigned" };
  const code = rowClientCode(row);
  if (code) {
    const match = matchCustomerByCode(code);
    if (match.status === "matched")
      return { status: "matched", customer: match.customer, byCode: true };
    if (match.status === "ambiguous") return { status: "pending", reason: "AMBIGUOUS" };
    return { status: "pending", reason: "NO_MATCH" };
  }
  if (outcome?.matchStatus === "MATCHED" && outcome.customerId) {
    const customer = (props.customers || []).find(
      (item) => String(item.id) === String(outcome.customerId)
    );
    if (customer) return { status: "matched", customer, byCode: false };
  }
  if (fallbackCustomer.value)
    return { status: "matched", customer: fallbackCustomer.value, byCode: false, fallback: true };
  return { status: "unassigned" };
}
function classificationLabel(row) {
  const result = classificationOf(row);
  if (result.status === "matched") {
    const customer = result.customer;
    const label = props.customerLabel(customer) || "";
    const name = result.byCode && normalizeCode(customer.clientCode) === normalizeCode(rowClientCode(row))
      ? customer.displayName || customer.username || label
      : label;
    const agent = agentNameOf(customer);
    const base = result.fallback
      ? copy("fallbackMatched", { customer: name })
      : name;
    return agent ? `${base} · ${copy("rowMatchedAgent", { agent })}` : `${base} · ${copy("rowNoAgent")}`;
  }
  if (result.status === "pending") {
    return result.reason === "AMBIGUOUS"
      ? copy("pendingReasonAmbiguous")
      : result.reason === "ROLE_CONFLICT"
        ? copy("pendingReasonRoleConflict")
        : copy("pendingReasonNoMatch");
  }
  return copy("unassignedStatus");
}
function classificationWeight(row) {
  const result = classificationOf(row);
  if (result.status === "matched") return "matched";
  if (result.status === "pending") return "pending";
  return "unassigned";
}
const statusOfRow = (row) => {
  if (row.shipmentId) return "generated";
  if (isSelectable(row)) return "ready";
  return "failed";
};
const filteredRows = computed(() => {
  const query = search.value.trim().toLowerCase();
  return rows.value.filter((row) => {
    const status = statusOfRow(row);
    const classification = classificationWeight(row);
    if (statusFilter.value === "matched" && classification !== "matched") return false;
    else if (statusFilter.value === "pending" && classification !== "pending") return false;
    else if (!["all", "matched", "pending"].includes(statusFilter.value) && status !== statusFilter.value)
      return false;
    if (!query) return true;
    const result = classificationOf(row);
    const snapshot = row.payload?.snapshot || null;
    const parts = [
      row.number,
      row.displayNumber,
      row.carrier,
      row.type,
      row.sourceRow,
      rowClientCode(row),
      result.customer ? props.customerLabel(result.customer) : "",
      result.customer ? agentNameOf(result.customer) : "",
      row.sourceReference,
      row.error,
      ...(snapshot ? queryResultFields(snapshot, t).map((field) => `${field.label} ${field.value}`) : [])
    ];
    return parts.filter(Boolean).join(" ").toLowerCase().includes(query);
  });
});
const selectableIdSet = computed(() => new Set(selectableRows.value.map((row) => row.id)));
const effectiveSelectedIds = computed(() =>
  selectedIds.value.filter((id) => selectableIdSet.value.has(id))
);
const selectedRows = computed(() =>
  selectableRows.value.filter((row) => effectiveSelectedIds.value.includes(row.id))
);
const allSelected = computed(
  () =>
    selectableRows.value.length > 0 &&
    selectableRows.value.every((row) => selectedIds.value.includes(row.id))
);
const selectedCount = computed(() => effectiveSelectedIds.value.length);
const matchedSelectedCount = computed(
  () => selectedRows.value.filter((row) => classificationOf(row).status === "matched").length
);
const pendingSelectedCount = computed(
  () => selectedRows.value.filter((row) => classificationOf(row).status === "pending").length
);
const canGenerate = computed(() => !busy.value && selectedCount.value > 0);
const autoSummary = computed(() => {
  const count = selectedCount.value;
  const matched = matchedSelectedCount.value;
  const pending = pendingSelectedCount.value;
  const unassigned = count - matched - pending;
  return [
    matched && `${copy("matchedCount")} ${matched}`,
    pending && `${copy("pendingCount")} ${pending}`,
    unassigned && `${copy("unassignedStatus")} ${unassigned}`
  ].filter(Boolean).join(" · ");
});
const roleLabel = (role) => {
  const key = { SHIPPER: "customers.roleShipper", CONSIGNEE: "customers.roleConsignee" }[
    String(role || "").toUpperCase()
  ];
  return key ? t(key) : role || "";
};
const customerOptionLabel = (customer) => {
  const agent = agentNameOf(customer) || copy("rowNoAgent");
  const label = props.customerLabel(customer) || "";
  const name = customer?.username && !label.includes(customer.username)
    ? [label, `@${customer.username}`].filter(Boolean).join(" · ")
    : label;
  return [name, roleLabel(customer?.partyRole), `${t("customers.assignOverseaAgent")}: ${agent}`]
    .filter(Boolean)
    .join(" · ");
};
const agentOptionLabel = (agent) =>
  agent?.displayName
    ? `${agent.displayName}${agent.username ? ` (@${agent.username})` : ""}`
    : agent?.username || "";
const typeLabel = (type) => {
  if (type === "CONTAINER") return t("customers.referenceContainer");
  return t(type === "BOOKING" ? "customers.referenceBooking" : "customers.referenceBill");
};
const statusLabel = (row) => {
  const status = statusOfRow(row);
  if (status === "generated") return copy("statusGenerated");
  if (status === "ready") return copy("readyStatus");
  if (row.status === "FAILED") return copy("failedStatus");
  return t(`shipmentTask.status.${row.status}`) || row.status || copy("failedStatus");
};
const summaryText = (row) => {
  const snapshot = row.payload?.snapshot;
  if (!snapshot) return row.error || copy("snapshotEmpty");
  const fields = queryResultFields(snapshot, t)
    .filter((field) => ["status", "origin", "destination"].includes(field.key))
    .slice(0, 3)
    .map((field) => `${field.label} ${field.value}`);
  return fields.length ? fields.join(" · ") : row.error || copy("snapshotEmpty");
};
function toggleAll() {
  if (allSelected.value) selectedIds.value = [];
  else selectedIds.value = selectableRows.value.map((row) => row.id);
}
function toggleRow(row, checked) {
  if (!isSelectable(row)) return;
  if (checked) selectedIds.value = [...new Set([...selectedIds.value, row.id])];
  else selectedIds.value = selectedIds.value.filter((id) => id !== row.id);
}
function resetSelectionForTask() {
  selectedIds.value = selectableRows.value.map((row) => row.id);
}
watch(
  () => props.task?.taskId,
  () => {
    search.value = "";
    statusFilter.value = "all";
    success.value = "";
    error.value = "";
    outcomes.value = {};
    successCounts.value = { generated: 0, matched: 0, pending: 0, unassigned: 0 };
    generatedShipmentIds.value = [];
    resetSelectionForTask();
    fallbackCustomerId.value = "";
    fallbackAgentId.value = "";
  },
  { immediate: true }
);
watch(rows, () => {
  const selectable = selectableIdSet.value;
  const kept = selectedIds.value.filter((id) => selectable.has(id));
  if (kept.length !== selectedIds.value.length) selectedIds.value = kept;
  else if (!selectedIds.value.length && selectableRows.value.length && !success.value) {
    selectedIds.value = selectableRows.value.map((row) => row.id);
  }
});
watch(fallbackCustomerId, () => {
  fallbackAgentId.value = currentFallbackAgentId.value;
});
async function loadAgents() {
  if (typeof fetchCustomerTransferAgents !== "function") return;
  loadingAgents.value = true;
  try {
    const response = await fetchCustomerTransferAgents();
    agents.value = Array.isArray(response?.items) ? response.items : [];
  } catch (cause) {
    markApiErrorHandled(cause);
  } finally {
    loadingAgents.value = false;
  }
}
async function generate() {
  if (busy.value) return;
  if (!selectedCount.value) {
    error.value = copy("noSelection");
    return;
  }
  busy.value = true;
  error.value = "";
  success.value = "";
  try {
    const response = await generateShipmentBatchTask(props.task.taskId, {
      customerId: fallbackCustomerId.value ? String(fallbackCustomerId.value) : null,
      overseaAgentId: fallbackAgentToTransfer.value,
      publishToCustomer: hasSourceCodes.value && publish.value,
      itemIds: effectiveSelectedIds.value
    });
    outcomes.value = response?.generatedByItem || {};
    generatedShipmentIds.value = Array.isArray(response?.shipmentIds) ? response.shipmentIds : [];
    successCounts.value = {
      generated: Number(response?.generatedCount) || 0,
      matched: Number(response?.matchedCount) || 0,
      pending: Number(response?.pendingCount) || 0,
      unassigned: Number(response?.unassignedCount) || 0
    };
    success.value = copy("successMatched", {
      count: successCounts.value.generated,
      matched: successCounts.value.matched,
      pending: successCounts.value.pending,
      unassigned: successCounts.value.unassigned
    });
    emit("generated", response?.task || null);
  } catch (cause) {
    markApiErrorHandled(cause);
    error.value = cause?.message || copy("generateFailed");
  } finally {
    busy.value = false;
  }
}
onMounted(loadAgents);
</script>

<template>
  <section class="batch-create-assign">
    <div class="batch-create-toolbar">
      <label class="batch-create-select-all">
        <input
          type="checkbox"
          :checked="allSelected"
          :disabled="!selectableRows.length"
          @change="toggleAll"
        />
        <span>{{ copy("selectAll") }}</span>
      </label>
      <input
        v-model="search"
        type="search"
        class="batch-create-search"
        :placeholder="copy('filterPlaceholder')"
        :aria-label="copy('filterPlaceholder')"
      />
      <select v-model="statusFilter" class="batch-create-status-filter" :aria-label="copy('filterAll')">
        <option value="all">{{ copy("filterAll") }}</option>
        <option value="matched">{{ copy("filterMatched") }}</option>
        <option value="pending">{{ copy("filterPending") }}</option>
        <option value="ready">{{ copy("filterReady") }}</option>
        <option value="generated">{{ copy("filterGenerated") }}</option>
        <option value="failed">{{ copy("filterFailed") }}</option>
      </select>
    </div>

    <div v-if="!rows.length" class="batch-create-empty">{{ copy("empty") }}</div>
    <div v-else class="batch-create-table-wrap">
      <table class="batch-create-table" :aria-label="t('customers.trackingQueryResult')">
        <thead>
          <tr>
            <th scope="col" class="batch-create-check-col"></th>
            <th scope="col">{{ t("customers.trackSourceRow") }}</th>
            <th scope="col">{{ t("customers.carrier") }}</th>
            <th scope="col">{{ t("customers.trackQueryReference") }}</th>
            <th v-if="hasSourceCodes" scope="col">{{ copy("codeColumn") }}</th>
            <th scope="col">{{ copy("autoMatchColumn") }}</th>
            <th scope="col">{{ t("customers.trackingQueryResult") }}</th>
            <th scope="col">{{ copy("statusColumn") }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in filteredRows"
            :key="row.id"
            :class="[
              `is-${classificationWeight(row)}`,
              {
                'is-selected': selectedIds.includes(row.id),
                'is-generated': Boolean(row.shipmentId),
                'is-failed': statusOfRow(row) === 'failed'
              }
            ]"
          >
            <td class="batch-create-check-col">
              <input
                type="checkbox"
                :checked="selectedIds.includes(row.id)"
                :disabled="!isSelectable(row)"
                :aria-label="row.displayNumber || row.number || row.id"
                @change="toggleRow(row, $event.target.checked)"
              />
            </td>
            <td class="batch-create-source">{{ row.sourceRow ?? "—" }}</td>
            <td>{{ carrierIdentity(row.carrier).name }}</td>
            <td class="batch-create-reference-cell">
              <b>{{ row.displayNumber || row.number || "—" }}</b>
              <small>{{ typeLabel(row.type) }}</small>
            </td>
            <td v-if="hasSourceCodes">{{ rowClientCode(row) || "—" }}</td>
            <td class="batch-create-classification-cell">
              <span class="batch-create-match-text" :data-match="classificationWeight(row)">
                {{ classificationLabel(row) }}
              </span>
            </td>
            <td class="batch-create-result-cell">
              <span>{{ summaryText(row) }}</span>
              <small v-if="row.error && row.status === 'FAILED' && row.error !== summaryText(row)">{{ row.error }}</small>
            </td>
            <td>
              <span class="batch-create-status-text" :data-status="statusOfRow(row)">
                {{ statusLabel(row) }}
              </span>
              <RouterLink
                v-if="row.shipmentId"
                class="batch-create-shipment-link"
                :to="{ name: 'business-shipments-detail', params: { shipmentId: row.shipmentId } }"
              >
                {{ row.shipmentId }}
              </RouterLink>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="!filteredRows.length" class="batch-create-empty">{{ copy("noMatches") }}</p>
    </div>
    <footer class="batch-create-assignment-panel">
      <p v-if="failedRows.length" class="batch-create-failed-hint">{{ copy("failedHint") }}</p>
      <p v-if="error" class="batch-create-alert" role="alert">{{ error }}</p>
      <div v-if="success" class="batch-create-success" role="status">
        <div>
          <p :title="generatedShipmentIds.join(' · ')">{{ success }}</p>
          <p v-if="successCounts.pending" class="batch-create-pending-hint">
            {{ copy("generatedPendingHint") }}
          </p>
        </div>
        <RouterLink
          class="task-button"
          :class="{ 'task-primary': selectedCount === 0 }"
          :to="{ name: 'business-shipments', query: { batchId: task.taskId } }"
        >
          {{ copy("resultLink") }}
        </RouterLink>
      </div>
      <div v-if="!success || selectedCount > 0" class="batch-create-actions">
        <el-checkbox v-if="hasSourceCodes" v-model="publish" :disabled="busy">{{ copy("publish") }}</el-checkbox>
        <span v-if="selectedCount" class="batch-create-summary">{{ autoSummary }}</span>
        <button
          type="button"
          class="task-button task-primary"
          :disabled="!canGenerate"
          @click="generate"
        >
          {{ busy ? copy("confirming") : copy("confirm", { count: selectedCount }) }}
        </button>
      </div>
    </footer>
  </section>
</template>

<style scoped src="./shipmentBatchCreate.css"></style>
