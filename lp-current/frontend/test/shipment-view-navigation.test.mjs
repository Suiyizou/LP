import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { parse } from "@vue/compiler-sfc";
import { computed, effectScope, nextTick, ref } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { businessModules, canAccessRoute } from "../src/modules/registry.js";
import { useBusinessCommands } from "../src/modules/businessCommands.js";
import { createApplicationRoutes } from "../src/modules/routes.js";
import { useBusinessNavigation } from "../src/features/navigation/useBusinessNavigation.js";
import { trackingWorkspaceLink } from "../src/features/navigation/trackingWorkspaceLink.js";

const script = parse(readFileSync(new URL("../src/components/BusinessCustomerPage.vue", import.meta.url), "utf8")).descriptor.scriptSetup.content;
const ast = ts.createSourceFile("BusinessCustomerPage.js", script, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
const handlerNames = ["trackShipmentInWorkspace", "navigateToShipmentDetail", "openShipmentDetail", "openTrackingWorkspace"];
const handlers = handlerNames.map((name) => {
  const handler = ast.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert.ok(handler, `Missing actual page handler: ${name}`);
  return handler.getText(ast);
}).join("\n");

async function flushNavigation() {
  for (let index = 0; index < 4; index++) {
    await nextTick();
    await new Promise(setImmediate);
  }
}

for (const roleName of ["OVERSEA_AGENT", "BUSINESS", "ADMIN"]) {
  test(`${roleName} shipment View opens the role's permitted destination`, async (t) => {
    const page = { render: () => null };
    const views = Object.fromEntries([
      "planner", "operations", "workbenches", "admin", "business", "legacyBusiness",
      ...businessModules.flatMap((module) => module.pages.map((entry) => entry.view)).filter(Boolean)
    ].map((name) => [name, page]));
    const router = createRouter({ history: createMemoryHistory(), routes: createApplicationRoutes(views) });
    for (const view of ["query", "tasks", "task-management"]) {
      assert.equal(canAccessRoute(router.resolve("/workspace/tracking/" + view), roleName),
        roleName !== "OVERSEA_AGENT");
    }
    for (const path of ["/workspace/tracking/overview", "/customers/shipments", "/customers/shipments/saved-ticket-78"]) {
      assert.equal(canAccessRoute(router.resolve(path), roleName), true);
    }
    await router.push({ name: "business-shipments" });
    const role = ref(roleName);
    const scope = effectScope();
    t.after(() => scope.stop());
    const navigation = scope.run(() => useBusinessNavigation({
      role, router,
      route: new Proxy({}, { get: (_, key) => router.currentRoute.value[key] }),
      menuItem: ref("shipments"), subView: ref("list"),
      selectedShipmentId: ref(""), selectedCustomerId: ref(""), loadSection: () => {}
    }));
    const context = vm.createContext({
      isManager: computed(() => ["ADMIN", "BUSINESS"].includes(role.value)),
      isOverseaAgent: computed(() => role.value === "OVERSEA_AGENT"),
      route: new Proxy({}, { get: (_, key) => router.currentRoute.value[key] }),
      canUse: key => key === "tracking",
      router, businessNavigation: navigation, trackingWorkspaceLink,
      businessCommands: scope.run(() => useBusinessCommands({ navigation, refreshCustomers() {}, refreshShipments() {} }))
    });
    vm.runInContext(handlers, context);
    const shipment = { shipmentId: "saved-ticket-78", carrier: "COSCO", referenceType: "BOOKING", referenceNo: "9510184670" };
    context.trackShipmentInWorkspace(shipment);
    await flushNavigation();
    if (roleName === "OVERSEA_AGENT") {
      assert.equal(router.currentRoute.value.name, "tracking-overview");
      assert.equal(router.currentRoute.value.path, "/workspace/tracking/overview");
      assert.equal(router.currentRoute.value.query.shipmentId, shipment.shipmentId);
      assert.equal(router.currentRoute.value.query.returnTo, "/customers/shipments");
      await router.push({ name: "business-shipments" });
      context.canUse = () => false;
      context.trackShipmentInWorkspace(shipment);
      await flushNavigation();
      assert.equal(router.currentRoute.value.name, "business-shipments-detail");
      assert.equal(router.currentRoute.value.params.shipmentId, shipment.shipmentId);
    } else {
      assert.equal(router.currentRoute.value.path, "/workspace/tracking/query");
      assert.equal(router.currentRoute.value.query.number, shipment.referenceNo);
      assert.equal(router.currentRoute.value.query.returnTo, "/customers/shipments");
    }
    // The customer directory's existing View action must also stay on stored detail.
    await router.push({ name: "business-shipments" });
    context.openShipmentDetail(shipment);
    await flushNavigation();
    assert.equal(router.currentRoute.value.name, "business-shipments-detail");
    assert.equal(router.currentRoute.value.params.shipmentId, shipment.shipmentId);
  });
}
