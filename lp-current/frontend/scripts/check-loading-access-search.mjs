// Run locally from frontend: node scripts/check-loading-access-search.mjs
// Synthetic regression dimensions and equipment. Audit the worker's output
// independently, including physical cargo size after horizontal clearances.
import assert from "node:assert/strict";
import { calculate } from "../src/workers/packingWorker.js";
import { packingResumeFingerprint } from "../src/utils/packingResumeFingerprint.js";
import { planLoadingAccess } from "../src/services/loadingAccess.js";
import { prepareRailPlan, railEquipment } from "../src/services/railPlan.js";

const container = {
  id: "20gp", name: "20GP", lengthCm: 590, widthCm: 235.2, heightCm: 239.5,
  payloadKg: 18000, doorWidthCm: 233.7, doorHeightCm: 226.1, visualKind: "dry"
};
const cargo = {
  id: "a", name: "Pallet", weightKg: 900, lengthCm: 120, widthCm: 90, heightCm: 130,
  noRotate: true, keepUpright: true, nonStack: true, quantity: 1
};
const request = {
  containers: [container], cargos: [cargo], globalGapCm: 1, utilizationPercent: 100, searchMode: "fast",
  loadingGoal: { mode: "fixed-capacity", containerId: "20gp", containerCount: 1, optionalObjective: "quantity" }
};
const equipment = {
  doorEnd: "max", truckWidthCm: 108, truckHeightCm: 198, truckLengthCm: 230, capacityKg: 2000,
  liftHeightCm: 175, travelLiftCm: 5, sideClearanceCm: 2, forkLengthCm: 120, shiftCm: 0, approachCm: 600
};
function solve(data, accessSettings) {
  const inputs = { ...data, accessSettings };
  const before = structuredClone(inputs);
  const [evaluation] = calculate(inputs).evaluations;
  assert.deepEqual(inputs, before);
  const output = structuredClone(evaluation);
  const [box] = output.packedBoxes;
  const check = planLoadingAccess(output.container, box.placed, accessSettings || equipment);
  return { output, box, check };
}

for (const searchMode of ["fast", "standard"]) {
  for (const loadingGoal of [request.loadingGoal, undefined]) {
    const data = { ...request, searchMode, loadingGoal };
    const baseline = solve(data);
    assert.equal(baseline.box.strategySummary.loadingAccessPenalty, undefined);
    // A lone pallet must already be centred when no forklift was supplied.
    assert.equal(baseline.check.status,"pass");
    assert.equal(baseline.box.balanceValidation.severity,"green");
    assert.ok(!baseline.check.issues.some(i => i.code === "sideShift"));
    for (const doorEnd of ["max", "min"]) {
      // Long forks against a blind wall only need extra depth at one end.
      const settings = { ...equipment, doorEnd, forkLengthCm: 140 };
      const { output, box, check } = solve({ ...data, resumeEvaluations: [baseline.output] }, settings);
      assert.equal(check.status, "pass", JSON.stringify(check.issues));
      assert.equal(output.boxes, 1);
      assert.equal(box.strategySummary.loadingAccessPenalty, 0);
      assert.equal(box.balanceValidation.severity, baseline.box.balanceValidation.severity);
      const [u] = check.units;
      assert.deepEqual([u.l, u.w, u.h, u.weightKg], [120, 90, 130, 900]);
      assert.ok(Math.abs(u.y + u.w / 2 - container.widthCm / 2) < 1e-5);
      assert.ok(Math.abs(u.x + u.l / 2 - container.lengthCm / 2) < 1e-5);
      assert.ok(doorEnd === "max" ? u.x >= 20 : container.lengthCm-u.x-u.l >= 20);
    }
  }
}

// Preserve the full load when one required crate leaves room for an optional
// one beside it. Moving the required crate to the middle too early strands it.
const long = { ...cargo, lengthCm: 320 };
const optional = solve({
  ...request, cargos: [long, { ...long, id: "opt", loadRequirement: "optional" }]
}, { ...equipment, approachCm: 1000 });
assert.equal(optional.output.goalStatus, "complete");
assert.equal(optional.output.optionalLoadedQuantity, 1);
assert.equal(optional.box.placed.length, 2);

// Allocation and payload remain authoritative for multiple boxes.
for (const loadingGoal of [undefined, { ...request.loadingGoal, containerCount: 2 }]) {
  const { output } = solve({
    ...request, loadingGoal, containers: [{ ...container, payloadKg: 950 }], cargos: [{ ...cargo, quantity: 2 }]
  }, equipment);
  assert.equal(output.packedBoxes.length, 2);
  for (const box of output.packedBoxes) {
    assert.equal(box.placed.length, 1);
    assert.equal(planLoadingAccess(output.container, box.placed, equipment).status, "pass");
  }
}

// A short lift must cause the worker to prefer floor positions over the
// default stacked seed, without worsening the rail balance verdict.
const rail = { ...railEquipment(), ...container, outerMm: null, spanMm: 10700, gapCm: 1 };
const { payload } = prepareRailPlan(rail, [{ ...cargo, nonStack: false, heightCm: 95, quantity: 4 }]);
assert.ok(payload);
const shortLift = { ...equipment, liftHeightCm: 80 };
const base = solve(payload);
assert.ok(planLoadingAccess(rail, base.box.placed, shortLift).issues.some(i => i.code === "lift"));
const result = solve(payload, shortLift);
assert.equal(result.output.goalStatus, "complete");
assert.equal(result.check.status, "pass", JSON.stringify(result.check.issues));
assert.equal(result.check.steps.length, 4);
assert.ok(result.check.units.every(u => u.z === 0));
assert.equal(result.box.balanceValidation.rail.totalKg, 3600);
assert.ok(result.box.balanceValidation.rail.withinLimits);
assert.ok(result.box.balanceValidation.rail.score < 1e-8);

const unbalanced = solve({
  ...request, balanceSettings: payload.balanceSettings,
  cargos: [
    { ...cargo, widthCm: 88, lengthCm: 540, weightKg: 9500 },
    { ...cargo, id: "b", widthCm: 135, lengthCm: 548, weightKg: 1000 }
  ]
}, equipment);
assert.equal(unbalanced.output.requiredFulfilled, false);
assert.equal(unbalanced.box.balanceValidation.severity, "red");
assert.equal(unbalanced.box.strategySummary.loadingAccessPenalty, undefined);

// A fixed orientation wider than the opening must remain blocked and auditable.
const blocked = solve({ ...request, cargos: [{ ...cargo, widthCm: 220 }] }, { ...equipment, doorWidthCm: 200 });
assert.equal(blocked.check.status, "blocked");
assert.ok(blocked.check.issues.some(i => i.code === "doorWidth"));
assert.equal(blocked.check.steps.length, 0);
assert.equal(blocked.check.units[0].w, 220);

// All-cargo search may seed only the wide pose. Recover by a legal quarter
// turn, preserving the upright label, and keep direction-locked freight blocked.
const narrow = { ...equipment, doorWidthCm: 200, forkLengthCm: 220 };
for (const searchMode of ["fast", "standard"]) {
  const data = { ...request, loadingGoal: undefined, searchMode };
  const wide = { ...cargo, widthCm: 220, noRotate: false };
  const old = solve({ ...data, cargos: [wide] });
  const turned = solve({ ...data, cargos: [wide] }, narrow);
  assert.equal(turned.check.status, "pass", JSON.stringify(turned.check.issues));
  assert.equal(turned.box.placed[0].unitKey, old.box.placed[0].unitKey);
  const [u] = turned.check.units;
  assert.deepEqual([u.l, u.w, u.h, u.weightKg], [220, 120, 130, 900]);
  assert.equal(turned.box.strategySummary.maxTopCm, 130);
  const locked = solve({ ...data, cargos: [{ ...wide, noRotate: true }] }, narrow);
  assert.equal(locked.check.status, "blocked");
  assert.equal(locked.check.units[0].w, 220);
  const tall = solve({ ...data, cargos: [{ ...wide, heightCm: 228 }] }, narrow);
  assert.equal(tall.check.status, "blocked");
  assert.equal(tall.check.units[0].h, 228);
}

// Door clearance alone must trigger a move away from the entrance. A
// package longer than the remaining usable space cannot be rescued by a shift.
const reserve = { ...equipment, doorEnd: "min", doorReserveCm: 12, shiftCm: 30 };
const moved = solve(request, reserve);
assert.equal(moved.check.status, "pass");
assert.ok(moved.check.units[0].x >= 12);
const fullLength = solve({ ...request, cargos: [{ ...cargo, lengthCm: 580 }] },
  { ...reserve, approachCm: 900 });
assert.ok(fullLength.check.issues.some(issue => issue.code === "doorReserve"));
assert.equal(fullLength.check.steps.length, 0);

const fingerprint = settings => packingResumeFingerprint(container, { ...request, accessSettings: settings });
assert.notEqual(fingerprint(equipment), fingerprint({ ...equipment, doorEnd: "min" }));
assert.notEqual(fingerprint(equipment), fingerprint({ ...equipment, shiftCm: 20 }));
assert.notEqual(fingerprint(equipment), fingerprint(undefined));

console.log("Loading access search passed: sea, rail, orientation, optional cargo, multiple boxes, balance, resume.");

