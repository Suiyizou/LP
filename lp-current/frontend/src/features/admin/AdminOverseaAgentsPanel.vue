<script setup>
import { computed, onMounted, onBeforeUnmount, ref } from "vue";
import { fetchPlatformInfo } from "../../services/adminApi.js";
import { completePages } from "./adminDirectory.js";
import { accessCopy as c } from "./adminAccessCopy.js";

const props = defineProps({ agent: { type: Object, required: true } });
const loading = ref(false), failed = ref(false), links = ref([]);
const customers = computed(() => links.value.filter(row =>
  row.agentUserId != null && String(row.agentUserId) === String(props.agent.id)));

let current = true;
onBeforeUnmount(() => { current = false; });
onMounted(async () => {
  loading.value = true;
  failed.value = false;
  try {
    const first = await fetchPlatformInfo({ page: 0, size: 100 });
    const all = await completePages(first.items, first.total, first.size || 100,
      fetchPlatformInfo, () => current);
    if (current) links.value = all;
  } catch {
    if (current) failed.value = true;
  } finally {
    if (current) loading.value = false;
  }
});
</script>

<template>
  <div class="grant-grid" v-loading="loading">
    <p v-if="failed" role="alert" class="access-alert">{{ c.failed }}</p>
    <table v-else>
      <thead>
        <tr><th>{{ c.agentScope }}</th><th>{{ c.username }}</th><th>{{ c.type }}</th></tr>
      </thead>
      <tbody>
        <tr v-for="row in customers" :key="row.customerId">
          <td>{{ row.customerDisplayName }}</td>
          <td>{{ row.customerUsername }}</td>
          <td>{{ c[row.partyRole] || row.partyRole }}</td>
        </tr>
        <tr v-if="!loading && !customers.length"><td colspan="3">{{ c.linked }} · 0</td></tr>
      </tbody>
    </table>
  </div>
</template>
