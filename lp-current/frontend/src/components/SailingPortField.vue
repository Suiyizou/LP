<template>
  <div class="sailing-port-field">
    <label :for="id">{{ label }}</label>
    <el-select
      :key="currentLocale"
      :id="id"
      v-model="selected"
      value-key="id"
      filterable
      remote
      clearable
      size="large"
      :placeholder="copy.portPlaceholder"
      :loading="loading && !options.length"
      :remote-method="lookup"
    >
      <template #prefix><el-icon><Location /></el-icon></template>
      <el-option v-for="port in options" :key="port.id" :label="sailingPortLabel(port, currentLocale)" :value="port">
        <span class="sailing-port-option">{{ sailingPortLabel(port, currentLocale) }}</span>
        <small v-if="port.country">{{ port.country }}</small>
      </el-option>
      <template #empty>
        <p class="sailing-port-empty">{{ failed ? copy.portError : term ? copy.portEmpty : copy.portPrompt }}</p>
      </template>
    </el-select>
  </div>
</template>

<script setup>
import { computed, onUnmounted, ref, watch } from "vue";
import { Location } from "@element-plus/icons-vue";
import { currentLocale } from "../i18n";
import { sailingScheduleMessages } from "../i18n/sailingScheduleMessages.js";
import { findPorts, findCarrierCities, portIdentity, sailingPortLabel } from "../services/sailingScheduleApi.js";

defineProps({
  id: { type: String, required: true },
  label: { type: String, required: true }
});
const selected = defineModel({ default: null });
const copy = computed(() => sailingScheduleMessages[currentLocale.value]);
const term = ref("");
const loading = ref(false);
const failed = ref(false);
const standard = ref([]);
const carrierCities = ref([]);
let request;

const options = computed(() => {
  if (!term.value) return selected.value?.id ? [selected.value] : [];
  const ports = new Map();
  for (const port of standard.value) ports.set(portIdentity(port), port);
  for (const city of carrierCities.value) {
    const key = portIdentity(city);
    const saved = ports.get(key);
    ports.set(key, saved ? { ...saved, coscoCity: city.coscoCity } : city);
  }
  const query = term.value.toLowerCase();
  const rank = (port) => {
    const labels = [port.name, port.localName, port.code, port.coscoCity?.fullName]
      .filter(Boolean).map((label) => label.toLowerCase());
    if (labels.includes(query)) return 0;
    return labels.some((label) => label.startsWith(query)) ? 1 : 2;
  };
  return [...ports.values()].sort((a, b) => rank(a) - rank(b)).slice(0, 15);
});

onUnmounted(() => request?.abort());

function resetLookup() {
  request?.abort();
  term.value = "";
  loading.value = false;
  failed.value = false;
  standard.value = [];
  carrierCities.value = [];
}

// A selection can also change through Swap or Recent searches.
watch([selected, currentLocale], resetLookup);

async function lookup(value) {
  resetLookup();
  term.value = value.trim();
  loading.value = Boolean(term.value);
  if (!term.value) return;

  const controller = new AbortController();
  request = controller;
  const results = await Promise.allSettled([
    findPorts(term.value, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) standard.value = data.filter((port) => port?.id && port.name);
    }),
    findCarrierCities(term.value, controller.signal).then(({ data }) => {
      if (controller.signal.aborted) return;
      carrierCities.value = data.filter((city) => city?.uuid && city.name && city.fullName).map((city) => ({
        id: `cosco:${city.uuid}`,
        name: city.name,
        localName: city.fullName.split(",")[0].trim(),
        country: city.country,
        code: city.locode || city.cityCode,
        locode: city.locode,
        coscoCity: city
      }));
    })
  ]);
  if (controller.signal.aborted) return;
  failed.value = !standard.value.length && !carrierCities.value.length
    && results.some((result) => result.status === "rejected");
  loading.value = false;
}
</script>

<style scoped>
.sailing-port-field {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 6px;
}

.sailing-port-field label {
  color: var(--color-secondary);
  font-weight: 650;
}

.sailing-port-option + small {
  margin-inline-start: 8px;
  color: var(--color-muted);
}

.sailing-port-empty {
  margin: 0;
  padding: 10px 12px;
  color: var(--color-muted);
}
</style>
