import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createMemoryHistory, createRouter } from "vue-router";
import { configuredPlatformModules } from "../src/modules/configuredRegistry.js";
import { platformModuleCatalog } from "../src/modules/registry.js";
import { createApplicationRoutes } from "../src/modules/routes.js";
import { canonicalBookingLocation, isPublicPath } from "../src/public/routes.js";
import { findPublicService, serviceEntry } from "../src/public/serviceCatalog.js";

const oldPaths = ["/customer-workspace/booking", "/admin/booking-quote-audit"];
const page = { render: () => null };

test("old customer and administrator booking routes redirect before authentication or bridge loading", async () => {
  for (const [path, name] of oldPaths.map((path, index) => [
    path,
    index === 0 ? "customer-booking-quotes" : "admin-booking-quote-audit"
  ])) {
    for (const destination of [path, path + "/", { name }]) {
      let bridgeLoads = 0;
      const views = Object.fromEntries([
        "planner", "operations", "workbenches", "admin", "business", "legacyBusiness", "customer",
        ...Object.keys(platformModuleCatalog.views)
      ].map((key) => [key, page]));
      for (const key of ["customerBookingQuotes", "adminBookingQuoteAudit"]) {
        views[key] = async () => {
          bridgeLoads++;
          throw Error("The independent entrance must never load the platform bridge");
        };
      }
      const routes = createApplicationRoutes(views, configuredPlatformModules);
      for (const route of routes) {
        if (route.meta?.surface === "public") route.component = page;
      }
      const router = createRouter({ history: createMemoryHistory(), routes });
      const guardedPaths = [];
      router.beforeEach((to) => {
        guardedPaths.push(to.path);
        assert.equal(to.meta.surface, "public", "Anonymous users must not enter a protected host");
      });
      await router.push({
        ...(typeof destination === "string" ? { path: destination } : destination),
        query: { returnTo: "/customers", customerCode: "synthetic-do-not-forward" },
        hash: "#synthetic-session-data"
      });
      assert.equal(router.currentRoute.value.fullPath, "/services/booking");
      assert.deepEqual(guardedPaths, ["/services/booking"]);
      assert.equal(bridgeLoads, 0);
      assert.ok(router.currentRoute.value.matched.every((record) => record.meta.surface === "public"));
    }
  }
});

test("direct and hash bookmarks enter the same-origin gate without loading the old bridge", async () => {
  const source = readFileSync(new URL("../src/main.js", import.meta.url), "utf8")
    .replace(/^import .*;\r?\n/gm, "")
    .replaceAll("import(", "loadModule(");
  const boot = new Function(
    "window", "createApp", "i18n", "t", "canonicalBookingLocation", "isPublicPath", "loadModule",
    source.slice(0, source.indexOf("mountApplication().catch")) + "return mountApplication();"
  );
  for (const path of oldPaths) {
    for (const suffix of [path + "?customerCode=synthetic#saved", "/#" + path + "?returnTo=%2Fadmin"]) {
      let location = new URL(suffix, "https://www.logisticspluscn.com");
      location.replace = (target) => { location = new URL(target, location); };
      const loaded = [];
      const browser = {
        get location() { return location; },
        history: { replaceState(_state, _title, target) { location = new URL(target, location); } }
      };
      const router = { isReady: async () => {} };
      await boot(
        browser, () => ({ use() {}, mount() {} }), {}, (key) => key,
        canonicalBookingLocation, isPublicPath,
        async (specifier) => {
          loaded.push(specifier);
          return { default: page, publicRouter: router, publicNavigation: {} };
        }
      );
      assert.equal(location.href, "https://www.logisticspluscn.com/oidc/booking");
      assert.deepEqual(loaded, []);
    }
  }
});

test("all public booking entries use the same-origin gate without carrying credentials", () => {
  const booking = findPublicService("booking");
  for (const role of [undefined, "CUSTOMER", "ADMIN", "BUSINESS", "OVERSEA_AGENT"]) {
    assert.deepEqual(serviceEntry(booking, role, "/tracking/?token=synthetic"), {
      href: "/oidc/booking", allowed: true, external: true
    });
  }
  for (const path of ["/customer-workspace/shipments", "/admin", "/admin/booking-quote-audit/other"]) {
    assert.equal(canonicalBookingLocation(path), undefined);
  }
  const detail = readFileSync(new URL("../src/components/public/ServiceDetailPage.vue", import.meta.url), "utf8");
  assert.match(detail, /:href="service.entry"\s+target="_blank"\s+rel="noopener noreferrer"/);
  for (const component of ["PublicSiteHeader", "PublicMegaMenu", "PublicSiteFooter"]) {
    const source = readFileSync(new URL(`../src/components/public/${component}.vue`, import.meta.url), "utf8");
    assert.match(source, /href="\/oidc\/booking" target="_blank" rel="noopener noreferrer"/);
    assert.doesNotMatch(source, /href="\/customer-workspace\/booking"/);
  }
});

test("the session-bound assistant, workbench and customer links share the booking action", () => {
  const source = (file) => readFileSync(new URL("../src/" + file + ".vue", import.meta.url), "utf8");
  assert.match(source("modules/shipments/pages/BusinessAssistantPage"), /<CopilotDesk\b[^>]*:key="session"/);
  const sidebar = source("components/workspace/WorkspaceNavigation");
  assert.doesNotMatch(sidebar, /useBookingEntry\(\)/);
  assert.doesNotMatch(sidebar, /href="\/oidc\/booking"/);
  for (const [file, count] of [
    ["components/WorkbenchPortal", 1],
    ["modules/customer-space/CustomerSurfaceHost", 2],
    ["features/businessAssistant/CopilotDesk", 1],
    ["features/businessAssistant/CopilotOutcome", 1]
  ]) {
    const component = source(file);
    assert.match(component, /useBookingEntry\(\)/, file);
    assert.match(component, /bookingConsent/, file);
    const entries = component.match(/<(?:a|WorkbenchEntryCard)\b[^>]*href="\/oidc\/booking"[^>]*>/g);
    assert.equal(entries?.length, count, file);
    for (const entry of entries) {
      assert.match(entry, /@click="openBooking"/, file);
      assert.match(entry, /target="_blank"|new-tab/, file);
    }
    assert.doesNotMatch(component, /\/oidc\/booking\/receipt|\/sso\/start|https?:\/\/booking\./, file);
  }
});
