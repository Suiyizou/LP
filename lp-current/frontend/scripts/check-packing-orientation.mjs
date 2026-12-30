import assert from "node:assert/strict";
import { calculate } from "../src/workers/packingWorker.js";
import { buildCargoPrepackPlan, cargoPrepackFingerprint } from "../src/services/cargoPrepacking.js";
import { assignCargoModels } from "../src/utils/cargoModels.js";
import { fitsRailDoor } from "../src/utils/railDoor.js";
import { packingResumeFingerprint } from "../src/utils/packingResumeFingerprint.js";

// Only WLH fits this bin. A direction lock must prevent the solver from quietly
// getting a better result by swapping axes, even in an optimized or resumed run.
const bin = { id: "custom", name: "GP", visualKind: "dry", lengthCm: 200, widthCm: 100, heightCm: 100, payloadKg: 26000 };
const base = { id: "carton", name: "Carton", lengthCm: 70, widthCm: 120, heightCm: 80, quantity: 1, weightKg: 100, keepUpright: true };
const locked = { noRotate: true, keepUpright: false };
let plans = 0;

function run(cargo, { gap = 1, fixed = true, rail = false, container = {}, mode = "standard", resumeEvaluations = [] } = {}) {
  const request = {
    cargos: [{ ...base, ...cargo }], containers: [{ ...bin, ...container }], globalGapCm: gap,
    utilizationPercent: 100, searchMode: mode, resumeEvaluations,
    loadingGoal: fixed ? { mode: "fixed-capacity", containerId: bin.id, containerCount: 1 } : { mode: "all-cargo" },
    balanceSettings: rail ? { profile: "rail", spanMm: 10700 } : { skipBelowWeightKg: 18000 }
  };
  const result = calculate(request);
  const evaluation = result.evaluations[0];
  const units = evaluation.packedBoxes.flatMap(box => box.placed);
  if (evaluation.fitStatus === "fit") {
    assert.equal(units.length, request.cargos[0].quantity);
    assert.equal(result.bestContainerId, bin.id);
  } else {
    assert.equal(result.bestContainerId, null);
  }
  ++plans;
  return { evaluation, units };
}

for (const rail of [false, true]) {
  for (const fixed of [false, true]) {
    for (const mode of ["fast", "standard"]) {
      const options = { rail, fixed, mode };
      const allowed = run({}, options);
      assert.equal(allowed.evaluation.fitStatus, "fit");
      assert.equal(allowed.units[0].orientationKey, "WLH");
      assert.equal(allowed.units[0].noRotate, false);
      for (const restriction of [locked, { rotatable: false }]) {
        const blocked = run(restriction, { ...options, resumeEvaluations: [allowed.evaluation] });
        assert.notEqual(blocked.evaluation.fitStatus, "fit");
        assert.equal(blocked.units.length, 0);
      }
      const legal = run({ ...locked, lengthCm: 120, widthCm: 70 }, options);
      assert.equal(legal.evaluation.fitStatus, "fit");
      const unit = legal.units[0];
      assert.equal(unit.orientationKey, "LWH");
      assert.equal(unit.keepUpright, true);
      assert.equal(unit.noRotate, true);
      assert.deepEqual([unit.physicalLengthCm, unit.physicalWidthCm, unit.physicalHeightCm], [120, 70, 80]);
    }
  }

  // The envelope reserves half of the requested spacing at each side and the
  // entire spacing between neighbours. Do not reserve vertical air below a load.
  const tight = { ...locked, nonStack: true, quantity: 2, lengthCm: 99, widthCm: 99, heightCm: 100 };
  const exact = run(tight, { rail });
  assert.equal(exact.evaluation.fitStatus, "fit");
  const [a, b] = exact.units.sort((x, y) => x.physicalXCm - y.physicalXCm);
  assert.equal(a.physicalXCm, 0.5);
  assert.equal(bin.lengthCm - b.physicalXCm - b.physicalLengthCm, 0.5);
  assert.equal(b.physicalXCm - a.physicalXCm - a.physicalLengthCm, 1);
  assert.ok(exact.units.every(unit => unit.nonStack && unit.physicalZCm === 0 && unit.physicalYCm === 0.5));
  assert.notEqual(run(tight, { rail, gap: 1.01 }).evaluation.fitStatus, "fit");
  const stacked = { ...tight, lengthCm: 199, heightCm: 50, nonStack: false };
  const stack = run(stacked, { rail });
  assert.equal(stack.evaluation.fitStatus, "fit");
  assert.deepEqual(stack.units.map(x => x.physicalZCm).sort((x, y) => x - y), [0, 50]);
  assert.notEqual(run({ ...stacked, nonStack: true }, { rail }).evaluation.fitStatus, "fit");

  // A grouping block is an optimization only. Single pieces must fit the door.
  const batch = run({ ...locked, quantity: 100, lengthCm: 20, widthCm: 12, heightCm: 15 }, {
    rail, fixed: false, container: { lengthCm: 500, widthCm: 225, heightCm: 120, doorWidthCm: 13, doorHeightCm: 16 }
  });
  assert.equal(batch.evaluation.fitStatus, "fit");
  assert.ok(batch.units.some(x => x.parentUnitKey));
  assert.ok(batch.units.every(x => x.noRotate && x.orientationKey === "LWH" && x.horizontalGapCm === 1));
}

const tall = { lengthCm: 90, widthCm: 70, heightCm: 150, keepUpright: false };
assert.equal(run(tall).evaluation.fitStatus, "fit");
assert.notEqual(run({ ...tall, keepUpright: true }).evaluation.fitStatus, "fit");
assert.notEqual(run(tall, { rail: true }).evaluation.fitStatus, "fit");

const door = { widthCm: 150, doorWidthCm: 71, doorHeightCm: 81 };
const usable = run({}, { rail: true, container: door });
assert.equal(usable.evaluation.fitStatus, "fit");
assert.equal(usable.units[0].orientationKey, "WLH");
assert.notEqual(run(locked, { rail: true, container: door }).evaluation.fitStatus, "fit");
for (const reduced of [{ doorWidthCm: 70.9999 }, { doorHeightCm: 80.9999 }]) {
  const container = { ...door, ...reduced };
  assert.equal(run({}, { rail: true, container }).units.length, 0);
  assert.equal(run(locked, { rail: false, container }).evaluation.fitStatus, "fit");
}
assert.equal(fitsRailDoor({ doorWidthCm: 2.3, doorHeightCm: 1.3 }, 2.2, 1.2, 0.1), true);
assert.equal(fitsRailDoor({ doorWidthCm: 2.3, doorHeightCm: 1.3 }, 2.2, 1.2, 0.101), false);
assert.equal(fitsRailDoor({ doorWidthCm: 0, doorHeightCm: null }, 100, 100, 1), true);

const cartons = { ...base, lengthCm: 30, widthCm: 80, heightCm: 20, quantity: 105 };
const fixedCartons = { ...cartons, noRotate: true };
const settings = { maxOuterLengthCm: 100, maxOuterWidthCm: 45, maxOuterHeightCm: 50 };
assert.equal(buildCargoPrepackPlan([cartons], settings).canApply, true);
assert.equal(buildCargoPrepackPlan([fixedCartons], settings).canApply, false);
const crates = buildCargoPrepackPlan([fixedCartons], { ...settings, maxOuterWidthCm: 100 });
assert.equal(crates.canApply, true);
assert.ok(crates.cargos.every(x => x.noRotate && x.keepUpright));
assert.notEqual(cargoPrepackFingerprint([cartons]), cargoPrepackFingerprint([fixedCartons]));
assert.notEqual(packingResumeFingerprint(bin, { cargos: [cartons] }), packingResumeFingerprint(bin, { cargos: [fixedCartons] }));
const [free, fixed] = assignCargoModels([cartons, fixedCartons]);
assert.notEqual(free.model, fixed.model);

const { packingReviewedRows, isImageFieldIssueResolved } = await import("../src/services/packingReconciliation.js");
assert.notDeepEqual(packingReviewedRows([cartons]), packingReviewedRows([fixedCartons]));
assert.equal(isImageFieldIssueResolved(
  { code: "IMAGE_FIELD_MISSING", fields: ["noRotate"], sourceRowNumber: 1 },
  [fixedCartons], [cartons]
), true);

console.log("Passed", plans, "packing runs covering orientation, non-stack, gaps, rail door, grouping, and resume checks.");
