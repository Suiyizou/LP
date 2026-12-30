import assert from "node:assert/strict";
import { reactive } from "vue";
import { createRouter, createMemoryHistory } from "vue-router";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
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
// A change of verified account closes the current page. Each case starts
// with its own isolated in-memory browser session and a local SSO fixture.
globalThis.window = {location: {origin:"http://localhost"}};
globalThis.history = {state:{}};
globalThis.document = {cookie:""};
globalThis.sessionStorage = {getItem:()=>null,removeItem:()=>{}};
const {guardIdentity} = await import("../src/services/identityCenter.js");
const {openRailWithCargo,takeRailManifest,takeRailHandoff} = await import("../src/services/railHandoff.js");
const verify = async (user=a, version="session-a", status=200) => {
  globalThis.fetch = async url => {
    assert.equal(url, "/oidc/session");
    return new Response(JSON.stringify({kind:"internal",role:user.role==="ADMIN"?"admin":"employee",
      subject:String(user.id), version, permissions:["packing","rail"], session:{token:version,user}}),{status});
  };
  await guardIdentity({path:sea,matched:[],query:{}});
};
await router.push(sea);
assert.deepEqual(takeRailHandoff(), []);
assert.equal(await openRailWithCargo(router, a, rows), false);
await verify();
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

const scenarios = {
  account: () => verify(b,"session-b"),
  renewal: () => verify(a,"renewed"),
  role: () => verify({...a,role:"ADMIN"}),
  member: () => verify({...a,memberId:6}),
  expired: () => verify(a,"session-a",401),
  revoked: () => verify(a,"session-a",403),
  logout: () => localStorage.removeItem("lp-oidc-view")
};
if(process.argv[2]) {
  await router.push(sea);
  assert.equal(await openRailWithCargo(router,a,rows),true);
  await scenarios[process.argv[2]]();
  assert.deepEqual(takeRailHandoff(),[]);
  assert.deepEqual(takeRailHandoff(),[]);
  process.exit(0);
}
for (const name of Object.keys(scenarios)) {
  execFileSync(process.execPath,[fileURLToPath(import.meta.url),name],{stdio:"inherit"});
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
