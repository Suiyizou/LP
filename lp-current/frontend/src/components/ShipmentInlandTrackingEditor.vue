<template>
  <el-card class="inland-tracking-editor" shadow="never">
    <template #header>
      <div class="inland-tracking-heading">
        <b>{{ t("customers.inlandTrackingTitle") }}</b>
        <p>{{ t("customers.inlandTrackingHint") }}</p>
      </div>
    </template>
    <form @submit.prevent="saveLinks">
      <p v-if="!drafts.length" class="inland-tracking-empty">{{ t("customers.inlandTrackingEmpty") }}</p>
      <fieldset v-for="(link, index) in drafts" :key="index" :disabled="disabled || saving" class="inland-tracking-row">
        <div class="inland-tracking-fields">
          <label>
            <span>{{ t("customers.inlandContainerNumber") }}</span>
            <el-input v-model.trim="link.containerNumber" maxlength="160" />
          </label>
          <label>
            <span>{{ t("customers.inlandLoadNumber") }}</span>
            <el-input v-model.trim="link.loadNumber" maxlength="160" />
          </label>
          <label>
            <span>{{ t("customers.inlandCarrierName") }}</span>
            <el-input v-model.trim="link.carrierName" maxlength="160" />
          </label>
        </div>
        <label class="inland-tracking-url">
          <span>{{ t("customers.inlandTrackingUrl") }}</span>
          <el-input v-model.trim="link.url" type="url" maxlength="8192" required :placeholder="t('customers.inlandTrackingUrlPlaceholder')" />
        </label>
        <div class="inland-tracking-row-actions">
          <a v-if="safeLink(link.url)" :href="link.url" target="_blank" rel="noopener noreferrer">{{ t("customers.openInlandTracking") }}</a>
          <el-button text type="danger" :disabled="disabled || saving" @click="drafts.splice(index, 1)">{{ t("customers.removeInlandTracking") }}</el-button>
        </div>
      </fieldset>
      <p v-if="validationError" class="inland-tracking-error" role="alert">{{ validationError }}</p>
      <div class="inland-tracking-actions">
        <el-button :disabled="disabled || saving || drafts.length >= 50" @click="addLink">{{ t("customers.addInlandTracking") }}</el-button>
        <el-button native-type="submit" type="primary" :loading="saving" :disabled="disabled || saving || !dirty || !shipmentId">{{ t("customers.saveInlandTracking") }}</el-button>
      </div>
    </form>
  </el-card>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { updateBusinessShipmentInlandTrackingLinks } from "../services/businessCustomerApi";

const props = defineProps({
  shipmentId: { type: String, default: "" },
  links: { type: Array, default: () => [] },
  disabled: { type: Boolean, default: false }
});
const emit = defineEmits(["saved", "error"]);
const { t } = useI18n();
const drafts = ref([]);
const savedLinks = ref("[]");
const saving = ref(false);
const validationError = ref("");
const dirty = computed(() => JSON.stringify(drafts.value) !== savedLinks.value);

function editableLinks(links) {
  return links.map((link) => ({
    containerNumber: link.containerNumber || "",
    loadNumber: link.loadNumber || "",
    carrierName: link.carrierName || "",
    url: link.url || ""
  }));
}

watch([() => props.shipmentId, () => props.links], ([shipmentId, links], previous = []) => {
  if (shipmentId !== previous[0] || !dirty.value) {
    drafts.value = editableLinks(links);
    savedLinks.value = JSON.stringify(drafts.value);
    validationError.value = "";
  }
}, { immediate: true });

function addLink() {
  drafts.value.push({ containerNumber: "", loadNumber: "", carrierName: "", url: "" });
  validationError.value = "";
}

function safeLink(value) {
  if (!/^https?:\/\//i.test(value) || /[\s\\\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

async function saveLinks() {
  if (!props.shipmentId || props.disabled || saving.value || !dirty.value) return;
  if (drafts.value.some((link) => !safeLink(link.url))) {
    validationError.value = t("customers.inlandTrackingInvalidUrl");
    return;
  }
  const shipmentId = props.shipmentId;
  const links = editableLinks(drafts.value);
  saving.value = true;
  validationError.value = "";
  try {
    const response = await updateBusinessShipmentInlandTrackingLinks(shipmentId, links);
    const updatedLinks = response.inlandTrackingLinks || response.snapshot?.inlandTrackingLinks || [];
    if (props.shipmentId === shipmentId) {
      drafts.value = editableLinks(updatedLinks);
      savedLinks.value = JSON.stringify(drafts.value);
    }
    emit("saved", { shipmentId, links: updatedLinks });
  } catch (error) {
    emit("error", error);
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.inland-tracking-editor { margin-top: 20px; }
.inland-tracking-heading p,
.inland-tracking-empty { margin: 8px 0 0; color: var(--el-text-color-secondary); font-size: 13px; line-height: 1.6; }
.inland-tracking-row { min-width: 0; margin: 0 0 16px; padding: 16px; border: 1px solid var(--el-border-color-light); border-radius: 8px; }
.inland-tracking-fields { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
.inland-tracking-row label { display: grid; gap: 8px; font-size: 13px; }
.inland-tracking-url { margin-top: 14px; }
.inland-tracking-row-actions,
.inland-tracking-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 12px; margin-top: 14px; }
.inland-tracking-row-actions a { margin-right: auto; color: var(--el-color-primary); font-size: 13px; }
.inland-tracking-error { color: var(--el-color-danger); font-size: 13px; }
@media (max-width: 680px) {
  .inland-tracking-fields { grid-template-columns: 1fr; }
}
</style>
