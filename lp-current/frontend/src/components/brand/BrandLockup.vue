<template>
  <a
    class="maritime-brand"
    :class="{ 'is-compact': compact, 'is-inverse': inverse }"
    :href="href"
    :aria-label="t('maritime.homeAria')"
  >
    <img
      class="maritime-brand__logo"
      src="/brand/logistics-plus.png"
      width="2872"
      height="679"
      alt=""
    />
    <small v-if="company" class="maritime-brand__company">{{ t("maritime.company") }}</small>
  </a>
</template>
<script setup lang="ts">
import { t } from "../../i18n";
withDefaults(
  defineProps<{ href?: string; compact?: boolean; inverse?: boolean; company?: boolean }>(),
  { href: "/", compact: false, inverse: false, company: false }
);
</script>

<style scoped>
.maritime-brand {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
  text-decoration: none;
}

.maritime-brand__logo {
  display: block;
  width: var(--brand-logo-width, 174px);
  max-width: 100%;
  height: auto;
  box-sizing: content-box;
}

.is-compact .maritime-brand__logo {
  width: var(--brand-logo-width, 143px);
}

.maritime-brand__company {
  max-width: 240px;
  color: var(--color-muted);
  font-weight: 500;
  font-size: 11px;
  line-height: 1.4;
  white-space: normal;
}

.is-inverse .maritime-brand__logo {
  padding: 7px 10px;
  max-width: calc(100% - 20px);
  background: white;
  border-radius: 3px;
}

.is-inverse .maritime-brand__company {
  color: #dbe4f4;
}
</style>
