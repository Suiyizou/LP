<template>
  <IdentityNotice v-if="identityIssue" :issue="identityIssue" />
  <template v-else>
    <AsyncPageError v-if="routeLoadError" />
    <RouterView v-else />
    <SystemWaitOverlay :visible="routeLoading" :message="t('app.loadingPage')" />
    <GlobalApiErrorNotice />
  </template>
</template>

<script setup>
import { RouterView } from "vue-router";
import { shallowRef, onUnmounted } from "vue";
import { observeIdentityIssue } from "./services/identityCenter.js";
import IdentityNotice from "./components/IdentityNotice.vue";
import AsyncPageError from "./components/AsyncPageError.vue";
import GlobalApiErrorNotice from "./components/GlobalApiErrorNotice.vue";
import SystemWaitOverlay from "./components/SystemWaitOverlay.vue";
import { routeLoading, routeLoadError } from "./router";
import { t } from "./i18n";
const identityIssue = shallowRef(null);
onUnmounted(observeIdentityIssue(issue => { identityIssue.value = issue; }));
</script>

<style>
html[data-session-paused] body{visibility:hidden!important}
</style>
