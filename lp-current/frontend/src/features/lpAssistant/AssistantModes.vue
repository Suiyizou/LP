<script setup>
import { RouterLink } from "vue-router";
import { useI18n } from "vue-i18n";
import { Search, Operation } from "@element-plus/icons-vue";
import AssistantBeta from "./AssistantBeta.vue";
const { t } = useI18n();
</script>

<template>
  <nav class="assistant-modes" :aria-label="t('lpAssistant.title')">
    <strong><span>{{ t('lpAssistant.title') }}</span><AssistantBeta /></strong>
    <RouterLink :to="{ name: 'lp-assistant' }">
      <Search />{{ t('lpAssistant.lookup') }}
    </RouterLink>
    <RouterLink :to="{ name: 'business-assistant' }">
      <Operation />{{ t('lpAssistant.actions') }}
    </RouterLink>
  </nav>
</template>

<style scoped>
.assistant-modes { display:flex;align-items:center;gap:6px;white-space:nowrap }
.assistant-modes strong { display:inline-flex;align-items:center;gap:7px;font-size:18px;color:#151d2a;padding-right:18px;letter-spacing:-.02em }
.assistant-modes a { display:inline-flex;align-items:center;gap:7px;font-size:14px;font-weight:550;
  color:#475467;min-height:36px;border-radius:5px;padding:0 13px;text-decoration:none }
.assistant-modes svg { width:16px;height:16px }
.assistant-modes a:hover { background:#f3f5f8 }
.assistant-modes a[aria-current] { background:#eaf1ff;color:#164ead }
@media(max-width:1000px) {
  .assistant-modes strong { padding-right:0 }
  .assistant-modes strong span { display:none }
  .assistant-modes a { font-size:13px;padding:0 9px }
}
@media(max-width:600px) {
  .assistant-modes { width:100% }
  .assistant-modes a { flex:1;justify-content:center }
}
</style>

