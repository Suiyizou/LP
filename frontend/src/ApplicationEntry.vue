<template>
  <component :is="activeSurface" />
  <GlobalApiErrorNotice />
</template>

<script setup>
import { computed, defineAsyncComponent, h } from "vue";
import { useRoute } from "vue-router";
import AsyncPageError from "./components/AsyncPageError.vue";
import GlobalApiErrorNotice from "./components/GlobalApiErrorNotice.vue";
import SystemWaitOverlay from "./components/SystemWaitOverlay.vue";
import { t } from "./i18n";

const route = useRoute();
const operationsRoutes = new Set(["workbenches", "customers", "admin", "workspace-schedules"]);
const loadingSurface = {
  name: "LoadingApplicationSurface",
  inheritAttrs: false,
  setup() {
    return () => h(SystemWaitOverlay, {
      visible: true,
      message: t("app.loadingPage")
    });
  }
};
const lazySurface = (loader) => defineAsyncComponent({
  loader,
  delay: 80,
  timeout: 30000,
  loadingComponent: loadingSurface,
  errorComponent: AsyncPageError
});
const PlannerSurface = lazySurface(() => import("./App.vue"));
const OperationsSurface = lazySurface(() => import("./OperationsEntry.vue"));
const SailingSchedulesSurface = lazySurface(() => import("./components/SailingSchedulesPage.vue"));
const isOperationsPath = () => ["/workbenches", "/carrier-agent", "/customers", "/admin", "/workspace/schedules"]
  .includes(window.location.pathname.replace(/\/+$/, ""));
const activeSurface = computed(() => {
  if (route.name === "sailing-schedules" || (!route.name && /^\/schedules\/?$/.test(window.location.pathname))) {
    return SailingSchedulesSurface;
  }
  return operationsRoutes.has(route.name) || isOperationsPath() ? OperationsSurface : PlannerSurface;
});
</script>
