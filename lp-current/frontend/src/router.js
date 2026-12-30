import { ref } from "vue";
import { guardIdentity, storeViewOnHistory } from "./services/identityCenter.js";
import { canonicalBookingLocation, isPublicPath } from "./public/routes.js";
import { createRouter, createWebHistory } from "vue-router";
import { canonicalSmartImportLocation, createApplicationRoutes } from "./modules/routes.js";
import { applicationViews } from "./modules/views.js";
import { configuredPlatformModules } from "./modules/configuredRegistry.js";

if (window.location.hash?.startsWith("#/")) {
  window.history.replaceState(null, "", window.location.hash.slice(1));
} else if (window.location.hash === "#admin") {
  window.history.replaceState(null, "", "/admin");
}

export const routeLoading = ref(false);
export const routeLoadError = ref(null);
export const router = createRouter({
  history: createWebHistory("/"),
  routes: createApplicationRoutes(applicationViews, configuredPlatformModules)
});
router.beforeEach((to) => {
  if (to.redirectedFrom && canonicalBookingLocation(to.redirectedFrom.path)) {
    window.location.replace("/oidc/booking");
    return false;
  }
  const canonicalImport = canonicalSmartImportLocation(to);
  if (canonicalImport) return canonicalImport;
  routeLoading.value = true;
  routeLoadError.value = null;
  if (!isPublicPath(to.path)) return guardIdentity(to);
});
router.afterEach(() => {
  storeViewOnHistory();
  routeLoading.value = false;
});
router.onError((error) => {
  routeLoading.value = false;
  routeLoadError.value = error;
});
