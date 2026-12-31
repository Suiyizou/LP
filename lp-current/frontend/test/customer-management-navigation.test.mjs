import assert from "node:assert/strict";
import test from "node:test";
import { createMemoryHistory, createRouter } from "vue-router";
import { createApplicationRoutes } from "../src/modules/routes.js";
import { platformModules, canAccessRoute } from "../src/modules/registry.js";
import { adminNavigation } from "../src/features/admin/adminNavigation.js";
import { workspaceNavigationMessages } from "../src/i18n/workspaceNavigationMessages.js";
import { informationAreas, matchesInformationPage } from "../src/modules/customerManagementNavigation.js";

const cloneModules = () => structuredClone(platformModules);
const views = Object.fromEntries([
  "planner", "operations", "workbenches", "admin", "business", "legacyBusiness", "customer",
  ...platformModules.flatMap((module) => module.pages.map((page) => page.view))
].filter(Boolean).map((name) => [name, { name, render: () => null }]));
const routerFor = (modules = platformModules, options) => createRouter({
  history: createMemoryHistory(),
  routes: createApplicationRoutes(views, modules, options)
});

function menu(role, overrides = {}) {
  return informationAreas({
    role, businessEnabled: true, modules: platformModules, locale: "zh-CN",
    copy: workspaceNavigationMessages["zh-CN"].management, translate: key => key, ...overrides
  });
}

test("the old administrator account URLs redirect to unified user management", async () => {
  const router = routerFor();
  await router.push("/admin/platform?customer=C-42&language=en&tag=one&tag=two#contacts");
  let route = router.currentRoute.value;
  assert.equal(route.name, "admin-users");
  assert.equal(route.path, "/admin/users");
  assert.deepEqual(route.query, { customer: "C-42", language: "en", tag: ["one", "two"], tab: "customers" });
  assert.equal(route.hash, "#contacts");
  assert.equal(canAccessRoute(route, "ADMIN"), true);
  assert.equal(canAccessRoute(route, "BUSINESS"), false);
  assert.equal(canAccessRoute(router.resolve("/admin/employees"), "BUSINESS"), false);

  await router.push("/admin/employees?page=2#list");
  route = router.currentRoute.value;
  assert.equal(route.name, "admin-users");
  assert.equal(route.path, "/admin/users");
  assert.deepEqual(route.query, { page: "2", tab: "internal" });
  assert.equal(route.hash, "#list");
  assert.equal(canAccessRoute(route, "BUSINESS"), false);
});

test("unified user management replaces the separate employee and customer admin pages", () => {
  const pages = adminNavigation("zh-CN", (key) => key, platformModules).pages;
  assert.deepEqual(pages.map((page) => page.key), [
    "overview",
    "audit",
    "users",
    "handovers",
    "tickets",
    "devices",
    "files",
    "announcements",
    "system",
    "booking-quote-audit"
  ]);
  assert.equal(pages.find((page) => page.key === "users").moduleId, "admin-users");
  assert.equal(routerFor().hasRoute("admin-platform"), false);
  assert.equal(routerFor().hasRoute("admin-employees"), false);
  assert.equal(routerFor().hasRoute("admin-users"), true);
});

test("information management has one home per page, including permissions and handover history", () => {
  const areas = menu("ADMIN");
  assert.deepEqual(areas.map(area => area.tabs.map(page => page.key)), [
    ["customers", "agents", "users", "permissions"],
    ["handover", "handovers"], ["tickets", "files"],
    ["overview", "audit", "devices"], ["announcements", "system"]
  ]);
  const paths = areas.flatMap(area => area.tabs.map(page => page.to));
  assert.equal(new Set(paths).size, 13);
  const router = routerFor();
  for (const path of paths) {
    const target = router.resolve(path);
    assert.ok(target.matched.length && canAccessRoute(target, "ADMIN"), path);
  }
  assert.equal(matchesInformationPage(areas[0].tabs[0], "/customers/directory/12"), true);
  assert.equal(matchesInformationPage(areas[0].tabs[0], "/customers/directory-other"), false);
});

test("staff and agents only see permitted business pages, even on direct links", () => {
  const router = routerFor();
  for (const role of ["BUSINESS", "OVERSEA_AGENT"]) {
    const tabs = menu(role).flatMap(area => area.tabs);
    assert.deepEqual(tabs.map(p => p.key), role === "BUSINESS" ? ["customers","agents","handover"] : ["customers"]);
    assert.equal(tabs[0].to, "/customers/directory");
    assert.equal(canAccessRoute(router.resolve(tabs[0].to), role), true);
    for (const tab of menu("ADMIN").flatMap(a => a.tabs).filter(p => p.to.startsWith("/admin/"))) {
      assert.equal(canAccessRoute(router.resolve(tab.to), role), false, tab.to);
    }
    assert.deepEqual(menu(role, {businessEnabled:false}), []);
  }
  assert.deepEqual(menu("CUSTOMER"), []);
  assert.deepEqual(menu("ADMIN",{businessEnabled:false})[0].tabs.map(tab=>tab.key), ["users","permissions"]);
});

test("the same page definitions support custom mounts, old admin hosts and disabled modules", () => {
  const modules = cloneModules();
  modules.find(module => module.id === "customers").mount = "clients";
  modules.find(module => module.id === "admin-users").mount = "accounts";
  const adminItems = [{ key: "users", adminKey: "users" }, { key: "handovers", adminKey: "handovers" }];
  const before = structuredClone(adminItems);
  const groups = menu("ADMIN", { modules, adminItems });
  assert.equal(groups[0].to, "/customers/clients");
  assert.equal(groups[0].tabs[2].to, "/admin/accounts");
  assert.equal(groups[1].tabs[1].adminKey, "handovers");
  assert.deepEqual(adminItems, before);
  modules.find(module => module.id === "admin-users").enabled = false;
  assert.deepEqual(menu("ADMIN", {modules})[0].tabs.map(tab=>tab.key), ["customers","agents"]);
});

test("new batch shipment entry is restricted to administrators and business users", async () => {
  const router = routerFor();
  await router.push("/customers/shipments/new");
  const route = router.currentRoute.value;
  assert.equal(route.name, "business-shipments-new");
  assert.equal(canAccessRoute(route, "ADMIN"), true);
  assert.equal(canAccessRoute(route, "BUSINESS"), true);
  assert.equal(canAccessRoute(route, "OVERSEA_AGENT"), false);
});
