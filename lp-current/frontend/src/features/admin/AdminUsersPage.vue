<script setup>
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ArrowDown, Plus, Search } from "@element-plus/icons-vue";
import { ElMessageBox } from "element-plus";
import { fetchEmployees, fetchPlatformInfo } from "../../services/adminApi.js";
import { fetchCustomerTransferAgents } from "../../services/businessCustomerApi.js";
import { requestAdminAccess } from "./adminAccessApi.js";
import { useMediaQuery } from "../../composables/useMediaQuery.js";
import { accountRows, completePages, directoryRows, filterDirectory } from "./adminDirectory.js";
import { roleKeys, accessCopy as c } from "./adminAccessCopy.js";
import AdminAccessLayout from "./AdminAccessLayout.vue";

const props = defineProps({
  employeeProps: { type: Object, required: true },
  employeeListeners: { type: Object, required: true },
  customerProps: { type: Object, required: true },
  customerListeners: { type: Object, required: true }
});
const route = useRoute();
const router = useRouter();
const compact = useMediaQuery("(max-width: 680px)");
const focused = computed(() => Object.hasOwn(route.query, "account"));
function showAll() {
  return router.replace({ name: "admin-users", query: { tab: "all" } });
}
let lastStaff, lastClients;
const rows = ref([]), loading = ref(false), partial = ref(false);
const query = ref(""), role = ref(""), status = ref(""), page = ref(1), size = ref(20);
const busy = computed(() => loading.value || props.employeeProps.busy);
const results = computed(() => focused.value
  ? accountRows(rows.value, route.query.tab, route.query.account)
  : filterDirectory(rows.value, query.value, role.value, status.value));
const visible = computed(() => results.value.slice((page.value - 1) * size.value, page.value * size.value));
const nextStatus = row => row.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
const isInternal = row => ["BUSINESS","ADMIN"].includes(row.role);
const self = row => row.role !== "CUSTOMER" && String(row.id) === String(props.employeeProps.currentUserId);

watch(() => route.query.tab, tab => {
  role.value = tab === "customers" ? "CUSTOMER" : tab === "agents" ? "OVERSEA_AGENT"
    : tab === "internal" ? "internal" : tab === "all" ? "" : "staff";
}, { immediate: true });
watch([query, role, status, size], () => { page.value = 1; });
watch(results, items => { page.value = Math.min(page.value, Math.ceil(items.length / size.value) || 1); });

// Reuse the host's first pages, including its post-write reloads. Ignore old
// reads on refresh or navigation, and never label a partial load as complete.
watch([() => props.employeeProps.rows, () => props.customerProps.rows, () => props.employeeProps.busy],
  async ([staff, clients, hostBusy], _, onCleanup) => {
    if (hostBusy) return;
    if (!loading.value && !partial.value && staff === lastStaff && clients === lastClients) return;
    let current = true;
    const controller = new AbortController();
    onCleanup(() => { current = false; controller.abort(); });
    loading.value = true;
    const { employeeProps: e, customerProps: p } = props;
    const responses = await Promise.allSettled([
      completePages(staff, e.total, e.pageSize, fetchEmployees, () => current),
      completePages(clients, p.total, p.pageSize, fetchPlatformInfo, () => current),
      fetchCustomerTransferAgents(),
      requestAdminAccess({ signal: controller.signal })
    ]);
    if (!current) return;
    lastStaff = staff;
    lastClients = clients;
    partial.value = responses.some(result => result.status === "rejected");
    rows.value = directoryRows(responses[0].value || staff, responses[1].value || clients,
      responses[2].value?.items || [], responses[3].value?.users);
    loading.value = false;
  }, { immediate: true });

function clear() { query.value = role.value = status.value = ""; }
async function toggle(row) {
  const action = c.value[nextStatus(row)];
  try {
    await ElMessageBox.confirm(action + "「" + row.username + "」?", c.value.status, {
      confirmButtonText: c.value.confirm, cancelButtonText: c.value.cancel, type: "warning"
    });
  } catch { return; }
  if (rows.value.includes(row) && !busy.value) await props.employeeListeners.toggle(row);
}
function remove(row) {
  if (row.role === "CUSTOMER") props.customerListeners.delete(row.source);
  else props.employeeListeners.delete(row);
}
</script>

<template>
  <AdminAccessLayout :title="c.users" :busy="busy" @refresh="employeeListeners.refresh()">
    <template #actions>
      <el-button v-if="!focused" type="primary" :icon="Plus" :disabled="busy" @click="employeeListeners.create(role)">
        {{ c.create }}
      </el-button>
    </template>
    <div v-if="focused" class="directory-focus">
      <span>{{ c.selected }}</span>
      <el-button link type="primary" @click="showAll">{{ c.showAll }}</el-button>
    </div>
    <div v-else class="directory-filters">
      <el-input v-model="query" clearable :prefix-icon="Search" :placeholder="c.search" :aria-label="c.search" />
      <el-select v-model="role" clearable :aria-label="c.role" :placeholder="c.allRoles">
        <el-option v-for="key in ['staff', 'internal', ...roleKeys]" :key="key" :value="key" :label="c[key]" />
      </el-select>
      <el-select v-model="status" clearable :aria-label="c.status" :placeholder="c.allStatus">
        <el-option v-for="key in ['ACTIVE','DISABLED']" :key="key" :value="key" :label="c[key]" />
      </el-select>
      <el-button @click="clear">{{ c.clear }}</el-button>
    </div>
    <p v-if="partial" role="alert" class="access-alert">{{ c.failed }}</p>
    <div v-loading="loading" class="directory-table">
      <el-table :data="visible" row-key="key" height="100%" :empty-text="c.empty">
        <el-table-column :label="c.username" min-width="145" show-overflow-tooltip>
          <template #default="{ row }">
            <button type="button" class="account-name text" :disabled="busy" @click="employeeListeners.edit(row)">
              {{ row.username }}
            </button>
            <small v-if="self(row)">{{ c.me }}</small>
          </template>
        </el-table-column>
        <el-table-column :label="c.name" prop="displayName" min-width="126" show-overflow-tooltip />
        <el-table-column :label="c.role" min-width="128">
          <template #default="{ row }">
            <span class="status-label" :class="{ADMIN:'navy',BUSINESS:'processing',OVERSEA_AGENT:'pending'}[row.role]">
              {{ c[row.role] || row.role }}
            </span>
          </template>
        </el-table-column>
        <el-table-column :label="c.relation" min-width="176" show-overflow-tooltip>
          <template #default="{ row }">{{ row.related || (row.linkedCustomerCount ? c.linked + ' · ' + row.linkedCustomerCount : '—') }}</template>
        </el-table-column>
        <el-table-column :label="c.status" width="100">
          <template #default="{ row }">
            <span class="account-status" :class="{enabled: row.status === 'ACTIVE'}">{{ c[row.status] || row.status || '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="c.operations" :width="c.edit === 'Edit' ? 280 : 228" :fixed="compact ? undefined : 'right'">
          <template #default="{ row }">
            <div class="directory-actions">
              <el-button link type="primary" :disabled="busy" @click="employeeListeners.edit(row)">{{ c.edit }}</el-button>
              <span v-if="row.role === 'OVERSEA_AGENT' && row.status !== 'ACTIVE'" :title="c.activeAgents">{{ c.readOnly }}</span>
              <RouterLink v-else :to="{ name:'admin-permissions', query:{ subject:row.key, role:row.role } }">{{ c.permission }}</RouterLink>
              <el-button link :type="row.status === 'ACTIVE' ? 'danger' : 'primary'"
                :disabled="busy || self(row)" @click="toggle(row)">{{ c[nextStatus(row)] }}</el-button>
              <el-dropdown trigger="click" :disabled="busy || self(row)">
                <el-button link type="primary" :disabled="busy || self(row)">{{ c.more }}<el-icon><ArrowDown /></el-icon></el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item v-if="isInternal(row)" @click="employeeListeners.assign(row)">{{ c.assign }}</el-dropdown-item>
                    <el-dropdown-item @click="employeeListeners.reset(row, $event)">{{ c.reset }}</el-dropdown-item>
                    <el-dropdown-item divided @click="remove(row)">{{ c.remove }}</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>
    <footer class="directory-footer">
      <span>{{ c.total }} <b>{{ results.length }}</b> {{ c.unit }}</span>
      <el-pagination v-model:current-page="page" v-model:page-size="size" :total="results.length"
        background :page-sizes="[10,20,50,100]" :pager-count="5" layout="sizes, prev, pager, next" />
    </footer>
  </AdminAccessLayout>
</template>
