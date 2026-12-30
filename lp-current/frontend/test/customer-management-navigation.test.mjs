import assert from "node:assert/strict";
import test from "node:test";
import { createMemoryHistory, createRouter } from "vue-router";
import { createApplicationRoutes } from "../src/modules/routes.js";
import { platformModules, modulesForRole, canAccessRoute } from "../src/modules/registry.js";
import { adminNavigation } from "../src/features/admin/adminNavigation.js";
import { consolidateCustomerNavigation } from "../src/modules/customerManagementNavigation.js";

const cloneModules = () => structuredClone(platformModules);
const views = Object.fromEntries([
  "planner", "operations", "workbenches", "admin", "business", "legacyBusiness", "customer",
  ...platformModules.flatMap((module) => module.pages.map((page) => page.view))
].filter(Boolean).map((name) => [name, { name, render: () => null }]));
const routerFor = (modules = platformModules, options) => createRouter({
  history: createMemoryHistory(),
  routes: createApplicationRoutes(views, modules, options)
});

function menu(role, modules = platformModules, legacy = false) {
  const groups = [{
    key: "business",
    items: modulesForRole(role, modules).map((module) => ({
      key: module.id, to: `/customers/${module.mount}`
    }))
  }];
  if (role === "ADMIN") groups.push({
    key: "admin",
    items: adminNavigation("zh-CN", (key) => key, modules).pages.map((page) => ({
      key: page.key,
      ...(legacy ? { adminKey: page.key } : {}),
      to: `/admin/${modules.find((module) => module.id === page.moduleId).mount}`
    }))
  });
  return groups;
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

test("administrators keep customer profiles in the CRM section and user management in admin", () => {
  for (const legacy of [false, true]) {
    const original = menu("ADMIN", platformModules, legacy);
    const before = structuredClone(original);
    const groups = consolidateCustomerNavigation(original, "ADMIN", platformModules);
    const business = groups.find((group) => group.key === "business");
    assert.equal(business.items.some((item) => item.key === "customers"), true);
    assert.equal(business.items.find((item) => item.key === "customers").to, "/customers/directory");
    const admin = groups.find((group) => group.key === "admin");
    assert.equal(admin.items.filter((item) => item.key === "users").length, 1);
    assert.equal(admin.items.find((item) => item.key === "users").to, "/admin/users");
    assert.deepEqual(original, before, "navigation inputs are not mutated");
  }
});

test("business users and overseas agents keep their existing customer navigation and permissions", () => {
  const router = routerFor();
  for (const role of ["BUSINESS", "OVERSEA_AGENT"]) {
    const original = menu(role);
    const groups = consolidateCustomerNavigation(original, role, platformModules);
    assert.equal(groups, original);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].key, "business");
    assert.equal(groups[0].items.find((item) => item.key === "customers").to, "/customers/directory");
    assert.equal(canAccessRoute(router.resolve("/customers/directory"), role), true);
    assert.equal(canAccessRoute(router.resolve("/admin/users"), role), false);
  }
});

test("menu consolidation respects relocated modules and preserves unrelated admin actions", () => {
  const modules = cloneModules();
  modules.find((module) => module.id === "customers").mount = "clients";
  const original = menu("ADMIN", modules, true);
  const groups = consolidateCustomerNavigation(original, "ADMIN", modules);
  const admin = groups.find((group) => group.key === "admin");
  assert.equal(admin.items.find((item) => item.key === "users").to, "/admin/users");
  assert.equal(
    admin.items.find((item) => item.key === "handovers").to,
    original.find((group) => group.key === "admin").items.find((item) => item.key === "handovers").to
  );
  assert.equal(groups.find((group) => group.key === "business").items.some(
    (item) => item.key === "customers"
  ), true);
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
