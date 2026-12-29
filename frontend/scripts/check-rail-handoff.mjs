import assert from "node:assert/strict";
import { reactive } from "vue";
import { createRouter, createMemoryHistory } from "vue-router";
import { openRailWithCargo, takeRailManifest, takeRailHandoff } from "../src/services/railHandoff.js";
import { clearSession, saveSession } from "../src/services/authSession.js";
import { railEntryText } from "../src/i18n/railEntryText.js";

const storage = new Map();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key)
  },
  configurable: true
});
const a = { id: 41, memberId: 5, role: "BUSINESS", username: "operator-a" };
const b = { ...a, id: 42, username: "operator-b" };
const sea = "/planner/cargos";
const rail = "/planner/rail";
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: sea, name: "planner-cargos", component: {} },
    { path: rail, name: "planner-rail", component: {} }
  ]
});
const rows = reactive([
  { id: "pallet", name: "Pallet", quantity: 2, weightKg: 335.045, nonStack: true },
  { id: "crate", name: "Crate", quantity: 1, weightKg: 945.75, inner: [{ sku: "A", quantity: 8 }] }
]);
const raw = JSON.stringify(rows);
const login = (user = a, token = "session-a") => saveSession({ user, token });
await router.push(sea);
assert.deepEqual(takeRailHandoff(), []);
assert.equal(await openRailWithCargo(router, a, rows), false);
login();
assert.equal(await openRailWithCargo(router, a, []), false);
assert.equal(await openRailWithCargo(router, b, rows), false);
const saved = [...storage];
assert.equal(await openRailWithCargo(router, a, rows), true);
assert.equal(router.currentRoute.value.fullPath, rail);
const copy = takeRailHandoff();
assert.deepEqual(copy, JSON.parse(raw));
copy[0].quantity = 9;
copy[1].inner[0].quantity = 88;
assert.equal(JSON.stringify(rows), raw);
assert.deepEqual([...storage], saved);
assert.deepEqual(takeRailHandoff(), []);

await router.push(sea);
assert.equal(await openRailWithCargo(router,a,rows,2.5),true);
assert.deepEqual(takeRailManifest(),{rows:JSON.parse(raw),gapCm:2.5});
assert.equal(takeRailManifest(),null);

for (const invalidate of [
  () => login(b, "session-b"),
  () => login(a, "renewed"),
  () => login({ ...a, role: "ADMIN" }),
  () => login({ ...a, memberId: 6 }),
  () => localStorage.setItem("cargo-planner-auth-expires-at", "2000-01-01T00:00:00Z"),
  () => clearSession()
]) {
  await router.push(sea);
  clearSession();
  login();
  assert.equal(await openRailWithCargo(router, a, rows), true);
  invalidate();
  assert.deepEqual(takeRailHandoff(), []);
  clearSession();
  login();
  assert.deepEqual(takeRailHandoff(), []);
}

await router.push(sea);
const release = router.beforeEach((to) => to.path !== rail);
assert.equal(await openRailWithCargo(router, a, rows), false);
release();
assert.deepEqual(takeRailHandoff(), []);
assert.equal(await openRailWithCargo(router, a, rows), true);
await router.push(sea);
await router.push(rail);
assert.deepEqual(takeRailHandoff(), []);
assert.equal(railEntryText("zh-CN").title, "铁路装箱");
assert.equal(railEntryText("en-US").title, "Rail load planning");
console.log("Rail handoff OK: deep copy, no persistence, one-use transfer, account/session/role changes, expiry, cancellation, direct access, bilingual text.");
