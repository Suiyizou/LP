// Run locally: node frontend/scripts/check-rail-worker.mjs
import assert from "node:assert/strict";
import { calculate } from "../src/workers/packingWorker.js";
import { physicalRailUnit } from "../src/utils/railBalance.js";
import { auditRailPlan, prepareRailPlan, railEquipment } from "../src/services/railPlan.js";

const gp20 = [590, 235.2, 239.5], gp40 = [1203.2, 235.2, 239.5], hq40 = [1203.2, 235, 270];
const sum = (items, fn) => items.reduce((total, item) => total + fn(item), 0);
const near = (value, expected, label) => assert.ok(Math.abs(value - expected) < 1e-7,
  `${label}: expected ${expected}, got ${value}`);

function makePlan([lengthCm, widthCm, heightCm], items, gapCm = 0, spanMm = 10700, nonStack = true) {
  // Synthetic equipment for regression, with an identical 26 t payload cap in all cases.
  const box = { ...railEquipment(), id: "test", name: "GP", outerMm:null, doorWidthCm:widthCm, doorHeightCm:heightCm, lengthCm, widthCm, heightCm,
    gapCm, spanMm, payloadKg: 26000, visualKind: "dry" };
  const rows = items.map(([lengthCm, widthCm, heightCm, weightKg, quantity = 1], i) =>
    ({ name: "Cargo " + i, lengthCm, widthCm, heightCm, weightKg, quantity, nonStack }));
  const plan = prepareRailPlan(box, rows);
  assert.ok(plan.payload, plan.error);
  return plan;
}

// Recompute from actual centres and overlap lengths without the solver's balance helper.
// Numerical tolerances apply only to continuous values and face contact, never verdicts.
function checkWorker(label, plan, payload = plan.payload) {
  const { box, quantity } = plan;
  const e = calculate(payload).evaluations[0];
  const [loaded] = e.packedBoxes;
  const padded = loaded?.placed || [];
  assert.ok(e.packedBoxes.length <= 1, label);
  assert.equal(padded.length + sum(e.unloadedByCargo, r => r.quantity), quantity, label);
  const axes = [["xCm", "lengthCm"], ["yCm", "widthCm"], ["zCm", "heightCm"]];
  for (const [i, a] of padded.entries()) {
    assert.equal(a.weightKg, payload.cargos[a.cargoIndex].weightKg, label);
    for (const [pos, dim] of axes) {
      assert.ok(a[pos] >= -1e-7 && a[pos] + a[dim] <= box[dim] + 1e-7, label);
    }
    for (const b of padded.slice(0, i)) {
      assert.ok(axes.some(([pos, dim]) => a[pos] + a[dim] <= b[pos] + 1e-7 ||
        b[pos] + b[dim] <= a[pos] + 1e-7), label + " collision");
    }
  }
  const units = padded.map(physicalRailUnit);
  const mass = sum(units, u => u.weightKg);
  assert.ok(mass <= box.payloadKg, label);
  if (units.length) {
    const actual = loaded.balanceValidation.rail;
    const centreX = sum(units, u => u.weightKg * (u.xCm + u.lengthCm / 2)) / mass;
    const centreY = sum(units, u => u.weightKg * (u.yCm + u.widthCm / 2)) / mass;
    const front = sum(units, u => u.weightKg *
      Math.max(0, Math.min(u.xCm + u.lengthCm, box.lengthCm / 2) - u.xCm) / u.lengthCm);
    const x = (centreX - box.lengthCm / 2) * 10;
    const y = (centreY - box.widthCm / 2) * 10;
    const rearReaction = mass * (box.spanMm / 2 + x) / box.spanMm;
    near(actual.totalKg, mass, label);
    near(e.loadedTotals.totalWeightKg, mass, label);
    near(actual.longitudinalMm, x, label);
    near(actual.lateralMm, y, label);
    near(actual.halfDiffKg, mass - 2 * front, label);
    near(actual.bogieDiffKg, 2 * rearReaction - mass, label);
    assert.equal(e.feasible, actual.withinLimits && units.length === quantity, label);
  } else assert.equal(e.feasible, false, label);
  if (payload === plan.payload) {
    const audit = auditRailPlan(plan, e);
    assert.equal(audit.pass, e.feasible, label + ": " + audit.issues.join(", "));
    if (units.length) assert.deepEqual(audit.balance, loaded.balanceValidation.rail, label);
  }
  return e;
}

let tested = 0;
function scenario(label, dims, items, issue = null, gap = 0, span = 10700) {
  const plan = makePlan(dims, items, gap, span);
  const e = checkWorker(label, plan);
  assert.equal(e.fitStatus, issue ? "balance-blocked" : "fit", label);
  assert.equal(e.packedBoxes[0].placed.length, plan.quantity, label + " must retain every unit");
  const audit = auditRailPlan(plan, e);
  assert.deepEqual(audit.issues, issue ? [issue] : [], label);
  tested++;
  return audit.balance;
}

const narrow = [500, 200, 100], wide = [1200, 200, 100];
for (const delta of [-1e-7, 0, 1e-7]) {
  scenario("lateral " + delta, narrow, [[500, 100, 100, 5500 + delta], [500, 100, 100, 4500]],
    delta > 0 ? "lateral" : null);
  scenario("half " + delta, narrow, [[250, 200, 100, 7000 + delta], [250, 200, 100, 3000]],
    delta > 0 ? "half" : null);
  scenario("bogie " + delta, wide, [[600, 200, 100, 12000], [600, 200, 100, 8000]],
    delta > 0 ? "bogie" : null, 0, 6000 - delta);
}
for (const gap of [0, 2]) {
  const result = scenario("40GP floor swap", gp40, [[295, 115, 155, 1500, 4], [295, 115, 165, 2600, 4]], null, gap);
  for (const key of ["lateralMm", "halfDiffKg", "bogieDiffKg"]) near(result[key], 0, "40GP " + key);
  scenario("20GP diagnostics", gp20, [[580, 115, 190, 11000], [580, 115, 190, 2000]], "lateral", gap);
}
scenario("light load", narrow, [[500, 100, 100, 6], [500, 100, 100, 4]], "lateral");
scenario("fractional mass", gp20, [[102, 101.345678, 102, 121.23456789]], null, 2);
scenario("group expansion", hq40, [[40.02222, 26, 22, 22.3577777777, 120]]);
scenario("unequal arms", wide, [[100, 200, 100, 13000], [500, 200, 100, 1000], [600, 200, 100, 10000]], "bogie", 0, 9000);
assert.equal(checkWorker("overweight", makePlan(gp20, [[500, 100, 200, 27000]])).fitStatus, "required-unfulfilled");
const noSpan = makePlan(gp20, [[100, 90, 100, 120]]).payload;
noSpan.balanceSettings.spanMm = null;
const missing = calculate(noSpan).evaluations[0];
assert.equal(missing.fitStatus, "balance-blocked");
assert.equal(missing.packedBoxes[0].balanceValidation.rail.bogieDiffKg, null);
console.log(`Rail worker: ${tested + 2} targeted cases passed.`);

// Reuse the same manifests for the raw engine and the UI's mandatory full support.
let seed = 1216;
const random = n => (seed = seed * 16807 % 2147483647) % n;
const totals = { worker: {}, ui: {} };
for (let i = 0; i < 80; i++) {
  const items = Array.from({ length: 2 + random(4) }, () =>
    [60 + random(135), 51 + random(65), 90 + random(90), 500 + random(2700), 1 + random(4)]);
  const plan = makePlan([gp20, gp40, hq40][i % 3], items, random(3), 10700, false);
  const { supportRatioPercent, nonStackSupportRatioPercent, ...defaults } = plan.payload;
  for (const [mode, payload] of [["worker", defaults], ["ui", plan.payload]]) {
    const result = checkWorker(mode + " seeded #" + i, plan, payload);
    const counts = totals[mode];
    counts[result.fitStatus] = (counts[result.fitStatus] || 0) + 1;
  }
}
for (const [mode, counts] of Object.entries(totals)) {
  assert.ok(counts.fit && counts["required-unfulfilled"] && counts["balance-blocked"], mode);
  console.log(`80 seeded mixed loads (${mode})`, counts);
}
