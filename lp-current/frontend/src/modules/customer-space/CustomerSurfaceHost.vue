<script setup lang="ts">
import { identityAction, canUse } from "../../services/identityCenter.js";
import { useBookingEntry } from "../../services/bookingEntry.js";
import { identityText } from "../../i18n/identityMessages.js";
import "../../components/workspace/workspaceMotion.css";
import { computed, onMounted, onUnmounted, provide, readonly, ref } from "vue";
import { RouterView, useRoute, useRouter } from "vue-router";
import { configuredPlatformModules } from "../configuredRegistry.js";
import { modulesForSurface } from "../moduleCatalog.js";
import { canAccessRoute } from "../registry.js";
import { workspaceContextKey } from "../workspaceContext.js";
import {
  clearCustomerSession,
  isCustomerSessionExpired,
  saveCustomerSession,
  storedCustomerSession,
  storedCustomerToken
} from "../../services/customerSession.js";
import { createCustomerApi } from "./customerApi.js";
import { customerApiKey } from "./customerContext.js";
import { useCustomerSurface } from "./useCustomerSurface.js";
import { currentLocale, t } from "../../i18n";
import { useWorkspaceTitle } from "../../components/workspace/useWorkspaceTitle";
import BrandLockup from "../../components/brand/BrandLockup.vue";
import WorkspacePageHeader from "../../components/workspace/WorkspacePageHeader.vue";
import LanguageSwitcher from "../../components/LanguageSwitcher.vue";
import LiveGuide from "../../features/guidedTours/LiveGuide.vue";
const api = createCustomerApi({
  readToken: storedCustomerToken,
  t,
  clearSession: () => {
    clearCustomerSession();
    runtime.expire();
  }
});
const runtime = useCustomerSurface({
  api,
  t,
  canRequestShipments: () => canUse("business"),
  session: {
    readToken: storedCustomerToken,
    read: storedCustomerSession,
    clear: clearCustomerSession,
    save: saveCustomerSession,
    expired: isCustomerSessionExpired
  }
});
const { user, checked, busy, error } = runtime;
const business = canUse("business");
const booking = canUse("booking");
const { showBookingConsent, openBooking } = useBookingEntry();
const router = useRouter(),
  route = useRoute();
const allowed = computed(() => canAccessRoute(route, "CUSTOMER"));
const tracking = computed(() =>
  business && route.name === "customer-assigned-shipments" && route.query.tab === "tracking"
);
const sectionName = computed(() => business
  ? t(tracking.value ? "customerSurface.trackShipments" : "customerSurface.shipments")
  : identityText("workspace", currentLocale.value)
);
useWorkspaceTitle(() => {
  currentLocale.value;
  return user.value ? sectionName.value : t("customerSurface.login");
});
const modules = computed(() =>
  modulesForSurface(configuredPlatformModules, "customer", "CUSTOMER").filter(m => business && m.id !== "customer-booking")
);
provide(customerApiKey, api);
provide(workspaceContextKey, {
  user: readonly(user),
  announcementCount: readonly(ref(0)),
  logout: () => identityAction("logout"),
  updateUser: () => {},
  openAnnouncements: () => {}
});
function openModule(name: string) {
  void router.push({ name });
}
onMounted(() => {
  window.addEventListener("customer-auth-expired", runtime.expire);
  void runtime.restore();
});
onUnmounted(() => {
  window.removeEventListener("customer-auth-expired", runtime.expire);
});
</script>
<template>
  <main data-i18n-ignore class="customer-surface" :class="{ 'is-authenticated': user }">
    <header>
      <BrandLockup v-if="!user" class="customer-mobile-brand" href="/" compact />
      <div v-else class="customer-surface-breadcrumb">
        <a href="/">{{ t("maritime.returnHome") }}</a
        ><span>/</span><strong>{{ sectionName }}</strong>
      </div>
      <div class="customer-surface-header-actions">
        <LiveGuide v-if="user && business" :key="user.id" role="CUSTOMER" />
        <LanguageSwitcher />
        <template v-if="user">
          <button class="identity-profile" type="button" @click="identityAction('profile')">{{ identityText("profile",currentLocale) }}</button>
          <button class="identity-switch" type="button" @click="identityAction('switch')">{{ identityText("switch",currentLocale) }}</button>
          <button class="identity-logout" type="button" @click="identityAction('logout')">{{ identityText("logout",currentLocale) }}</button>
        </template>
        <a v-else href="/">{{ t("maritime.returnHome") }}</a>
      </div>
    </header>
    <p v-if="!checked || busy" role="status">{{ t("customerSurface.checking") }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <section v-if="user" class="customer-surface-workspace">
      <nav :aria-label="t('customerSurface.nav')">
        <BrandLockup class="customer-sidebar-brand" href="/" inverse company compact />
        <button
          v-for="module in modules"
          :key="module.id"
          type="button"
          :aria-current="!tracking && route.path.startsWith(`/customer-workspace/${module.mount}`) ? 'page' : undefined"
          @click="
            openModule(module.pages.find((page) => page.path === '')?.name || module.pages[0].name)
          "
        >
          {{ t(module.id === "customer-shipments" ? "customerSurface.shipments" : module.labelKey) }}
        </button>
        <button
          v-if="business"
          type="button"
          class="customer-tracking-nav"
          :aria-current="tracking ? 'page' : undefined"
          @click="router.push({name: 'customer-assigned-shipments', query: {tab: 'tracking'}})"
        >
          {{ t("customerSurface.trackShipments") }}
        </button>
        <a v-if="booking" class="lp-booking" href="/oidc/booking" target="_blank" rel="noopener noreferrer" @click="openBooking">
          {{ t("customerSurface.bookingRates") }} ↗
          <small v-if="showBookingConsent" class="booking-disclosure">{{ identityText("bookingConsent",currentLocale) }}</small>
        </a>
      </nav>
      <div>
        <p class="customer-surface-user">{{ user.displayName || user.username }} · {{ identityText("customer",currentLocale) }}</p>
        <div v-if="!business" class="lp-customer-limited">
          <strong>{{ booking ? t("customerSurface.bookingRates") : identityText("noAccess",currentLocale) }}</strong>
          <p>{{ identityText(booking ? "openBooking" : "askAdmin",currentLocale) }}</p>
          <p v-if="showBookingConsent" id="booking-consent">{{ identityText("bookingConsent",currentLocale) }}</p>
          <a v-if="booking" href="/oidc/booking" target="_blank" rel="noopener noreferrer"
             :aria-describedby="showBookingConsent ? 'booking-consent' : undefined" @click="openBooking">
            {{ identityText(showBookingConsent ? "bookingAuthorize" : "goBooking",currentLocale) }} ↗
          </a>
        </div>
        <RouterView v-else-if="allowed" :key="String(user.id)" />
        <p v-else role="alert">{{ t("customerSurface.denied") }}</p>
      </div>
    </section>
  </main>
</template>
<style scoped>
.customer-surface {
  max-width: 1440px;
  margin: auto;
  padding: 24px;
  color: var(--color-primary, #17354c);
}
.customer-surface > header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid var(--color-border, #dce6ee);
  padding: 0 0 24px;
  gap: 16px;
}
.customer-surface > header a {
  color: inherit;
  text-decoration: none;
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.4px;
}
.customer-surface form {
  max-width: 440px;
  margin: 64px auto;
  padding: 32px;
  border: 1px solid var(--color-border, #dce6ee);
  border-radius: var(--radius-control);
  background: #fff;
  box-shadow: none;
}
.customer-surface label {
  display: grid;
  gap: 8px;
  margin: 20px 0;
  font-weight: 600;
}
.customer-surface input {
  width: 100%;
  box-sizing: border-box;
  padding: 12px;
  border: 1px solid #bccbd7;
  border-radius: var(--radius-control);
  background: #fff;
  color: inherit;
  font: inherit;
}
.customer-surface button {
  padding: 10px 16px;
  cursor: pointer;
  border: 1px solid #c9dbe6;
  border-radius: var(--radius-control);
  color: var(--color-accent, var(--color-accent));
  background: #fff;
  font: inherit;
  font-weight: 600;
}
.customer-surface button:disabled {
  opacity: 0.55;
  cursor: default;
}
.customer-surface button[type="submit"] {
  background: var(--color-accent, var(--color-accent));
  color: #fff;
  width: 100%;
}
.customer-surface-workspace {
  display: grid;
  grid-template-columns: 180px minmax(0, 1fr);
  gap: 24px;
  margin-top: 24px;
}
.customer-surface nav {
  display: grid;
  align-content: start;
  gap: 12px;
}
.customer-surface-workspace > div {
  min-width: 0;
  padding: 24px;
  border: 1px solid var(--color-border, #dce6ee);
  border-radius: var(--radius-control);
  background: #fff;
}
.customer-surface-workspace > div > p {
  margin: 0 0 20px;
  color: #687d91;
}
@media (max-width: 640px) {
  .customer-surface-workspace {
    grid-template-columns: 1fr;
    gap: 16px;
  }
  .customer-surface nav {
    display: flex;
    flex-wrap: wrap;
  }
  .customer-surface {
    padding: 16px;
  }
  .customer-surface-workspace > div {
    padding: 16px;
  }
  .customer-surface > header a {
    font-size: 17px;
  }
}

.customer-surface {
  max-width: none;
  min-height: 100vh;
  padding: 0;
  background: var(--color-background);
}
.customer-surface > header {
  min-height: 72px;
  padding: 14px 30px;
  border-bottom: 1px solid var(--color-border);
  background: white;
}
.customer-surface > p {
  margin: 16px 30px;
}
.customer-surface form {
  margin: 64px auto;
  width: min(440px, calc(100% - 36px));
  border-radius: var(--radius-control);
  box-shadow: none;
  padding: 36px;
}
.customer-surface form h1 {
  color: var(--color-primary);
  font-size: 28px;
  font-weight: 600;
  letter-spacing: -0.5px;
}
.customer-surface form > p {
  color: var(--color-muted);
  font-size: 13px;
  line-height: 1.8;
}
.customer-surface label {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-muted);
}
.customer-surface input,
.customer-surface button {
  border-radius: var(--radius-control);
}
.customer-surface-workspace {
  grid-template-columns: 224px minmax(0, 1fr);
  min-height: calc(100vh - 72px);
  gap: 0;
  margin: 0;
}
.customer-surface nav {
  padding: 28px 16px;
  background: var(--color-primary);
}
.customer-surface nav button {
  border: 0;
  border-left: 3px solid var(--color-accent);
  background: #ffffff14;
  color: white;
  text-align: left;
  font-size: 12px;
  font-weight: 500;
}
.customer-surface-workspace > div {
  padding: 28px 32px;
  border: 0;
  border-radius: 0;
  background: var(--color-background);
}
.customer-surface-workspace > div > p {
  margin-bottom: 24px;
  font-size: 12px;
}
@media (max-width: 760px) {
  .customer-surface > header {
    padding: 16px;
  }
  .customer-surface-workspace {
    grid-template-columns: 1fr;
  }
  .customer-surface nav {
    padding: 12px 16px;
  }
  .customer-surface-workspace > div {
    padding: 22px 16px;
  }
}

.customer-surface form {
  width: min(520px, calc(100% - 32px));
  padding: 32px;
  border-radius: var(--radius-card);
}
.customer-surface label {
  font-size: 14px;
  gap: 10px;
  margin: 22px 0;
}
.customer-surface input {
  min-height: 46px;
  font-size: 15px;
  border-radius: var(--radius-control);
}
.customer-surface button[type="submit"] {
  min-height: 46px;
  font-size: 15px;
  border-radius: var(--radius-control);
}
.customer-surface-workspace > div > p {
  font-size: 14px;
}
.customer-surface nav button {
  font-size: 14px;
  border-radius: var(--radius-control);
}
@media (max-width: 600px) {
  .customer-surface form {
    margin: 32px auto;
    padding: 24px;
  }
}
</style>
<style scoped src="./customerSurfaceComposition.css"></style>

<style scoped>
.customer-surface-workspace nav a.lp-booking {display:block;padding:12px 18px;border-left:3px solid transparent;border-radius:0 6px 6px 0;background:#ffffff14;color:#fff!important;text-decoration:none;font-weight:600;font-size:15px;line-height:1.6;text-align:left}
.customer-surface-workspace nav .lp-booking:hover {background:rgba(124,163,220,.18)}
.lp-booking .booking-disclosure {
  display: block;
  margin-top: 4px;
  line-height: 1.55;
  font-size: 12px;
  font-weight: 400;
  color: #d8e7fb;
  white-space: normal;
  overflow-wrap: anywhere;
}
.customer-surface-workspace nav button {border-left-color:transparent;font-weight:600;font-size:15px}
.customer-surface-workspace nav button:hover {background:#ffffff26}
.customer-surface-workspace nav button[aria-current="page"] {border-left-color:#ff903d;background:#ffffff33}
@media(max-width:760px){
  .customer-surface-workspace nav button,.customer-surface-workspace nav a.lp-booking{padding:10px;font-size:14px}
  .customer-surface-header-actions{flex-wrap:wrap;justify-content:flex-end}
  .customer-surface-header-actions button{font-size:13px;padding:8px 6px}
  .is-authenticated > header {padding:12px 16px;gap:8px}
}
.lp-customer-limited {background:white;border:1px solid #dae4ef;padding:32px;color:#173450;line-height:1.6}
.lp-customer-limited strong {font-size:20px}.lp-customer-limited p {margin:6px 0 18px;color:#4e6379}
.lp-customer-limited a {display:inline-block;color:white;background:#1657aa;padding:8px 16px;text-decoration:none}
</style>
<style src="./customerWorkspaceTheme.css"></style>
