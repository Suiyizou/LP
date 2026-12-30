import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { compileScript, parse } from "@vue/compiler-sfc";
import ts from "typescript";
import * as vue from "vue";
import * as assignment from "../src/features/shipments/shipmentAssignment.js";
import { publicServices, serviceEntry } from "../src/public/serviceCatalog.js";

// Run the real SFC setup with a controlled transport and no browser or production session.
function setup(t, file, props, dependencies = {}) {
  const { descriptor } = parse(readFileSync(new URL("../src/" + file, import.meta.url), "utf8"));
  const source = compileScript(descriptor, { id: file }).content;
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  });
  const exports = {};
  const imports = {
    vue: { ...vue, onMounted() {}, useId: () => "unit" },
    "vue-i18n": { useI18n: () => ({ t: (key) => key }) },
    "vue-router": { useRouter: () => ({}) },
    "../../services/bookingEntry.js": {useBookingEntry: () => ({showBookingConsent:vue.ref(false),openBooking(){}})},
    "./shipmentAssignment.js": assignment,
    "../../services/apiClient.js": { markApiErrorHandled() {} },
    ...dependencies
  };
  new Function("exports", "require", outputText)(exports, (name) => imports[name] || {});
  const scope = vue.effectScope();
  t.after(() => scope.stop());
  return scope.run(() => exports.default.setup(props, { expose() {}, emit() {} }));
}

function controls(t, fetchPage) {
  const calls = [];
  const props = vue.reactive({ loading: false, total: 1, batchId: "A" });
  const state = setup(t, "features/shipments/ShipmentAssignmentControls.vue", props, {
    "../../services/businessCustomerApi.js": {
      fetchAvailableBusinessShipments: fetchPage,
      assignBusinessShipments: async (...args) => {
        calls.push(args);
        return { visibleCount: 1, draftCount: 0 };
      }
    }
  });
  return { calls, props, state };
}

test("loading, empty results and changed filters invalidate open and pending assignments", async (t) => {
  let resolve;
  const pending = new Promise((done) => { resolve = done; });
  const { calls, props, state } = controls(t, () => pending);
  const stale = [{ shipmentId: "a" }];
  state.open(stale);
  state.target.value = "customer";
  assert.equal(state.dialog.value, true);
  props.loading = true;
  await vue.nextTick();
  assert.equal(state.dialog.value, false);
  assert.deepEqual(state.rows.value, []);
  assert.equal(state.target.value, "");
  state.open(stale);
  await state.submit();
  assert.equal(state.dialog.value, false);
  props.loading = false;
  props.total = 0;
  await vue.nextTick();
  state.open(stale);
  assert.equal(state.dialog.value, false);
  props.total = 1;
  await vue.nextTick();
  const collecting = state.selectFiltered();
  props.batchId = "B";
  await vue.nextTick();
  props.batchId = "A";
  await vue.nextTick();
  resolve({ total: 1, items: stale });
  await collecting;
  assert.equal(state.dialog.value, false);
  assert.deepEqual(calls, []);
  state.open([{ shipmentId: "current" }]);
  state.target.value = "customer";
  assert.equal(state.publish, undefined);
  await state.submit();
  assert.deepEqual(calls, [["customer", ["current"], true]]);
  assert.equal(state.notice.value, "shipmentAssignment.assignedVisible");
});

test("filtered collection must still match the total shown on the page", async (t) => {
  const { state } = controls(t, async () => ({
    total: 2, items: [{ shipmentId: "a" }, { shipmentId: "b" }]
  }));
  await state.selectFiltered();
  assert.equal(state.dialog.value, false);
  assert.equal(state.error.value, "shipmentAssignment.scopeChanged");
});

test("incoming batch links, selection and clearing reset all residual filters", async (t) => {
  const route = vue.reactive({ name: "business-shipments", query: { batchId: "new", extra: "keep" } });
  const filters = {
    shipmentCustomerFilter: "customer",
    shipmentBusinessFilter: "COMPLETED",
    shipmentCreatedFrom: "2025-01-01",
    shipmentCreatedTo: "2025-01-31",
    refreshIssuesOnly: true
  };
  const state = vue.reactive({ ...filters, shipmentBatchFilter: "old" });
  const { changeShipmentBatch, clearShipmentFilters } = setup(t, "modules/shipments/pages/ShipmentListPage.vue", {
    workspace: { state, permissions: vue.reactive({ isManager: true }), actions: {}, formatters: {} }
  }, {
    "vue-router": {
      useRoute: () => route, useRouter: () => ({ replace: ({ query }) => { route.query = query; } })
    }
  });
  const check = (batch) => {
    assert.equal(state.shipmentBatchFilter, batch);
    for (const key of Object.keys(filters)) assert.equal(state[key], key === "refreshIssuesOnly" ? false : "");
  };
  check("new");
  Object.assign(state, filters);
  changeShipmentBatch("another");
  await vue.nextTick();
  check("another");
  assert.equal(route.query.batchId, "another");
  clearShipmentFilters();
  await vue.nextTick();
  check("");
  assert.deepEqual(route.query, { extra: "keep" });
});

test("overseas agents get the overview and stored shipment entry without live query actions", (t) => {
  const props = vue.reactive({ role: "OVERSEA_AGENT" });
  const navigation = setup(t, "components/workspace/WorkspaceNavigation.vue", props, {
    "vue-router": { useRoute: () => ({ path: "/customers/shipments", query: {} }), useRouter: () => ({}) },
    "../../i18n": { currentLocale: vue.ref("zh-CN"), t: key=>key },
    "../../services/identityCenter.js": {canUse: key=>["business","tracking"].includes(key)},
    "../../i18n/identityMessages.js": {identityText: key=>key},
    "../../i18n/forecastNavigation.js": {forecastNavigation: ()=>({})},
    "../../i18n/workspaceNavigationMessages.js": { workspaceNavigationMessages: { "zh-CN": {} } },
    "../../modules/registry.js": { modulesForRole: () => [] },
    "../../modules/moduleCatalog.js": { modulesForSurface: () => [] },
    "../../modules/customerManagementNavigation.js": { consolidateCustomerNavigation: (groups) => groups }
  });
  const items = () => navigation.groups.value[0].items.map((item) => item.key);
  assert.deepEqual(items(), ["overview", "shipments"]);
  for (const id of ["transport", "files"]) {
    assert.equal(serviceEntry(publicServices.find((service) => service.id === id), props.role).href,
      "/customers/shipments");
  }
  props.role = "BUSINESS";
  assert.deepEqual(items(), [
    "overview",
    "query",
    "shipments",
    "new-shipment",
    "tracking-task-management"
  ]);
});
