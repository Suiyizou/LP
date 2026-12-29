import assert from "node:assert/strict";
import {
  DEFAULT_BULK_PREPACK_SETTINGS,
  buildCargoPrepackPlan,
  crateCartonPlacements,
  cargoPrepackFingerprint,
  needsBulkCargoPrepack
} from "../src/services/cargoPrepacking.js";
import { parseCargoText } from "../src/services/excelImport.js";

const cargos = [
  {
    id: "cargo-a",
    name: "Cargo A",
    lengthCm: 53,
    widthCm: 34,
    heightCm: 42,
    quantity: 200,
    weightKg: 3900 / 200,
    keepUpright: false,
    nonStack: false
  },
  {
    id: "cargo-b",
    name: "Cargo B",
    lengthCm: 36,
    widthCm: 28.5,
    heightCm: 20.5,
    quantity: 2208,
    weightKg: 7160 / 2208,
    keepUpright: false,
    nonStack: false
  }
];

assert.equal(needsBulkCargoPrepack(cargos), true);

const parsedBulkCargo = parseCargoText("B货 36 * 28.5 * 20.5cm 2208箱 总重7160kg").validRows[0]?.cargo;
assert.equal(parsedBulkCargo?.totalWeightKg, 7160);
assert.ok(Math.abs(parsedBulkCargo?.weightKg * 2208 - 7160) < 0.002);

const plan = buildCargoPrepackPlan(cargos, DEFAULT_BULK_PREPACK_SETTINGS);
assert.equal(plan.canApply, true);
assert.equal(plan.errors.length, 0);
assert.equal(plan.metrics.sourceUnitCount, 2408);
assert.equal(plan.metrics.generatedHandlingUnitCount, 39);
assert.equal(plan.metrics.sourceWeightKg, 11060);
assert.equal(plan.metrics.generatedWeightKg, 11060);
assert.equal(plan.rows[0].piecesPerFullCrate, 24);
assert.equal(plan.rows[0].fullCrates, 8);
assert.equal(plan.rows[0].remainderPieces, 8);
assert.equal(plan.rows[1].piecesPerFullCrate, 75);
assert.equal(plan.rows[1].fullCrates, 29);
assert.equal(plan.rows[1].remainderPieces, 33);

const partialPlan = buildCargoPrepackPlan(cargos, DEFAULT_BULK_PREPACK_SETTINGS, { selectedIndexes: [0] });
assert.equal(partialPlan.canApply, false, "every bulk candidate must be aggregated before the plan can be applied");

for (const row of plan.rows) {
  assert.equal(
    row.fullCrates * row.piecesPerFullCrate + row.remainderPieces,
    row.sourceQuantity,
    `${row.sourceName} quantity must be conserved`
  );
  assert.ok(row.fullCrate.outerDimensionsCm[0] <= DEFAULT_BULK_PREPACK_SETTINGS.maxOuterLengthCm);
  assert.ok(row.fullCrate.outerDimensionsCm[1] <= DEFAULT_BULK_PREPACK_SETTINGS.maxOuterWidthCm);
  assert.ok(row.fullCrate.outerDimensionsCm[2] <= DEFAULT_BULK_PREPACK_SETTINGS.maxOuterHeightCm);
}

assert.ok(plan.cargos.every((cargo) => cargo.packageInfo?.handlingUnitType === "crate"));
assert.ok(plan.cargos.every((cargo) => cargo.packageInfo?.prepacking?.requiresManualConfirmation === true));
assert.ok(plan.cargos.every((cargo) => cargo.nonStack === false));
assert.ok(plan.cargos.every((cargo) => cargo.keepUpright === true));
for (const row of plan.rows) {
  for (const crate of [row.fullCrate, row.remainderCrate].filter(Boolean)) {
    const placements = crateCartonPlacements(crate);
    assert.equal(placements.length, crate.pieces);
    assert.equal(new Set(placements.map(p => p.unitKey)).size, crate.pieces);
    for (const p of placements) {
      assert.ok(p.xCm + p.lengthCm <= crate.innerDimensionsCm[0] + 0.001);
      assert.ok(p.yCm + p.widthCm <= crate.innerDimensionsCm[1] + 0.001);
      assert.ok(p.zCm + p.heightCm <= crate.innerDimensionsCm[2] + 0.001);
    }
  }
}
const partialLayer = crateCartonPlacements({ grid: [3, 2, 2], orientationCm: [10, 20, 30], pieces: 8 }, 1);
assert.equal(partialLayer.filter(p => p.zCm === 0).length, 6);
assert.equal(partialLayer.filter(p => p.zCm === 31).length, 2);
assert.equal(partialLayer[1].xCm, 11);
const forbiddenStacking = buildCargoPrepackPlan(cargos, { allowCrateStacking: false });
assert.ok(forbiddenStacking.cargos.every((cargo) => cargo.nonStack));
const freeOrientation = buildCargoPrepackPlan(cargos, { keepCratesUpright: false });
assert.ok(freeOrientation.cargos.every((cargo) => !cargo.keepUpright));
const nestedRestriction = buildCargoPrepackPlan([{
  ...cargos[0], nonStack: undefined, constraints: { nonStack: true }
}]);
assert.ok(nestedRestriction.cargos.every((cargo) => cargo.nonStack));

assert.equal(needsBulkCargoPrepack([{
  ...cargos[0],
  type: "pallet",
  packageInfo: { handlingUnitType: "crate" }
}]), false, "existing pallets/crates must not be aggregated a second time");
assert.equal(needsBulkCargoPrepack([{ ...cargos[0], type: "wooden" }]), false);
assert.equal(needsBulkCargoPrepack([{ ...cargos[0], type: "木箱" }]), false);

const authoritativeWeightPlan = buildCargoPrepackPlan([{
  ...cargos[1],
  weightKg: 3.24,
  totalWeightKg: 7160
}]);
assert.equal(authoritativeWeightPlan.metrics.sourceWeightKg, 7160);
assert.equal(authoritativeWeightPlan.metrics.generatedWeightKg, 7160);
assert.equal(
  Math.round(authoritativeWeightPlan.cargos.reduce((sum, cargo) => sum + cargo.totalWeightKg, 0) * 1000) / 1000,
  7160
);

const withTare = buildCargoPrepackPlan(cargos, { ...DEFAULT_BULK_PREPACK_SETTINGS, tareWeightKg: 70 });
assert.equal(
  withTare.metrics.generatedWeightKg,
  11060 + withTare.metrics.generatedHandlingUnitCount * 70
);

const uprightNonStack = buildCargoPrepackPlan([{
  id: "upright",
  name: "Upright Cargo",
  lengthCm: 20,
  widthCm: 20,
  heightCm: 30,
  quantity: 101,
  weightKg: 5,
  keepUpright: true,
  nonStack: true
}]);
assert.equal(uprightNonStack.canApply, true);
assert.equal(uprightNonStack.rows[0].fullCrate.grid[2], 1);
assert.ok(uprightNonStack.cargos.every((cargo) => cargo.keepUpright && cargo.nonStack));

const originalFingerprint = cargoPrepackFingerprint(cargos);
const changedFingerprint = cargoPrepackFingerprint(cargos.map((cargo, index) => index === 0
  ? { ...cargo, quantity: cargo.quantity + 1 }
  : cargo));
assert.notEqual(originalFingerprint, changedFingerprint);

const requirementChangedCargos = cargos.map((cargo, index) => index === 0
  ? { ...cargo, loadRequirement: "optional" }
  : cargo);
assert.notEqual(plan.sourceFingerprint, cargoPrepackFingerprint(requirementChangedCargos),
  "changing priority must invalidate a physical crate plan rather than reuse stale required/optional flags");
const updatedRequirementPlan = buildCargoPrepackPlan(requirementChangedCargos);
assert.ok(updatedRequirementPlan.cargos.filter(cargo => cargo.id.startsWith("cargo-a--")).every(cargo => cargo.loadRequirement === "optional"));
const batchChangedCargos = cargos.map((cargo, index) => index === 1
  ? { ...cargo, batchId: "batch-3" }
  : cargo);
assert.notEqual(plan.sourceFingerprint, cargoPrepackFingerprint(batchChangedCargos),
  "changing batch identity must invalidate a physical crate plan");
assert.equal(cargoPrepackFingerprint(cargos), cargoPrepackFingerprint(cargos.map(cargo => ({ ...cargo, loadRequirement: "required", batchId: "" }))),
  "implicit required cargo and an empty batch use the same normalized fingerprint");

const tooLarge = buildCargoPrepackPlan([{
  id: "oversize",
  name: "Oversize",
  lengthCm: 500,
  widthCm: 300,
  heightCm: 200,
  quantity: 101,
  weightKg: 100
}]);
assert.equal(tooLarge.canApply, false);
assert.equal(tooLarge.errors[0]?.code, "ITEM_EXCEEDS_CRATE");

console.log("Cargo crate pre-aggregation contract passed (2,408 source cartons + safety cases). ");
