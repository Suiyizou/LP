<template>
  <BrandLockup
    class="public-brand"
    :href="href"
    :inverse="inverse"
    :compact="compact"
    :company="company"
  />
</template>
<script setup lang="ts">
import BrandLockup from "../brand/BrandLockup.vue";
withDefaults(
  defineProps<{ href?: string; inverse?: boolean; compact?: boolean; company?: boolean }>(),
  { href: "/", inverse: false, compact: false, company: false }
);
</script>
<style scoped>
.public-brand {
  --brand-logo-width: clamp(145px, 17vw, 192px);
}
@media (max-width: 767px) {
  .public-brand {
    --brand-logo-width: 146px;
  }
}
</style>
