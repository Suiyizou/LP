<template>
  <form class="maritime-query" @submit.prevent="search">
    <div class="maritime-query__title">
      <small>{{ t("maritime.trackEyebrow") }}</small
      ><strong>{{ t("maritime.trackTitle") }}</strong>
    </div>
    <div class="maritime-field">
      <label for="public-tracking-number">{{ t("maritime.referenceLabel") }}</label
      ><input
        id="public-tracking-number"
        v-model.trim="reference"
        :placeholder="t('maritime.referencePlaceholder')"
        required
        pattern=".*\S.*"
        autocomplete="off"
        spellcheck="false"
        maxlength="100"
      />
    </div>
    <button class="maritime-button maritime-button--navy" type="submit">
      {{ t("maritime.search") }} <span aria-hidden="true">→</span>
    </button>
  </form>
</template>
<script setup lang="ts">
import { ref } from "vue";
import { t } from "../../i18n";
import { trackingQueryEntry } from "../../public/serviceCatalog.js";
const props = defineProps<{ trackingPath: string; customer?: boolean }>();
const reference = ref("");
function search() {
  if (!reference.value) return;
  const target = new URL(
    trackingQueryEntry(props.customer ? "/tracking/" : props.trackingPath),
    window.location.origin
  );
  target.searchParams.delete("carrier");
  target.searchParams.delete("type");
  target.searchParams.delete("channel");
  target.searchParams.set("number", reference.value);
  window.location.assign(target.href);
}
</script>
