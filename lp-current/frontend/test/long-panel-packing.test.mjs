import assert from "node:assert/strict";
import test from "node:test";
import { calculate } from "../src/workers/packingWorker.js";
import { cloneDefaultContainers } from "../src/services/localData.js";
import { buildPackingReportModel } from "../src/services/packingReportModel.js";
import { packingReportSummary } from "../src/utils/reportSummary.js";
import { analyzeRemainingSpace, validateRemainingSpacePartition } from "../src/utils/remainingSpace.js";

const EPS = 1e-6;
const near = (a, b, tolerance = EPS) =>
  assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tolerance, "expected " + b + ", got " + a);
const overlap = (x, size, y, span) => Math.max(0, Math.min(x + size, y + span) - Math.max(x, y));

function request(id, options = {}) {
  const container = cloneDefaultContainers().find((item) => item.id === id);
  assert.ok(container, id);
  return {
    containers: [container],
    // Preserve the original measurement order. The 300 cm axis is initially vertical.
    cargos: [
      { id: "outer", name: "外墙板", type: "normal", lengthCm: 15, widthCm: 60, heightCm: 300, quantity: 86, weightKg: 130 },
      { id: "inner", name: "内墙板", type: "normal", lengthCm: 10, widthCm: 60, heightCm: 300, quantity: 42, weightKg: 125 }
    ],
    optimizationGoal: "overall",
    searchMode: "standard",
    accessSettings: { doorEnd: "max" },
    utilizationPercent: 90,
    globalGapCm: 1,
    supportRatioPercent: 80,
    ...options
  };
}

function fixed(id) {
  return request(id, {
    searchMode: "fast",
    loadingGoal: { mode: "fixed-capacity", containerId: id, containerCount: 1, optionalObjective: "volume" }
  });
}

// Check occupied envelopes for clearance but only physical footprints for support.
// Supporters at one height cannot overlap because every pair is collision checked.
function checkGeometry(input, box, keys) {
  const [container] = input.containers;
  const gap = input.globalGapCm;
  const counts = { outer: 0, inner: 0 };
  let weight = 0;
  let minSupport = 1;
  for (const p of box.placed) {
    const source = input.cargos[p.cargoIndex];
    assert.equal(p.cargoId, source.id);
    assert.ok(p.unitKey && !keys.has(p.unitKey), "duplicate physical piece " + p.unitKey);
    keys.add(p.unitKey);
    assert.equal(p.groupQuantity, 1);
    counts[source.id]++;
    near(p.weightKg, source.weightKg);
    weight += p.weightKg;
    const dims = { L: source.lengthCm, W: source.widthCm, H: source.heightCm };
    assert.equal([...p.orientationKey].sort().join(""), "HLW");
    near(p.physicalLengthCm, dims[p.orientationKey[0]]);
    near(p.physicalWidthCm, dims[p.orientationKey[1]]);
    near(p.physicalHeightCm, dims[p.orientationKey[2]]);
    if (source.keepUpright) assert.equal(p.orientationKey[2], "H");
    if (source.noRotate) assert.equal(p.orientationKey, "LWH");
    if (source.heightCm === 300 && container.heightCm < 300) assert.equal(p.orientationKey[0], "H");
    near(p.lengthCm, p.physicalLengthCm + gap);
    near(p.widthCm, p.physicalWidthCm + gap);
    near(p.heightCm, p.physicalHeightCm);
    near(p.physicalXCm, p.xCm + gap / 2);
    near(p.physicalYCm, p.yCm + gap / 2);
    near(p.physicalZCm, p.zCm);
    assert.ok(Math.min(p.xCm, p.yCm, p.zCm) >= -EPS);
    assert.ok(p.xCm + p.lengthCm <= container.lengthCm + EPS);
    assert.ok(p.yCm + p.widthCm <= container.widthCm + EPS);
    assert.ok(p.zCm + p.heightCm <= container.heightCm + EPS);
    let supported = 0;
    for (const q of box.placed) {
      if (q === p) continue;
      const dx = overlap(p.xCm, p.lengthCm, q.xCm, q.lengthCm);
      const dy = overlap(p.yCm, p.widthCm, q.yCm, q.widthCm);
      if (dx <= EPS || dy <= EPS) continue;
      assert.ok(overlap(p.zCm, p.heightCm, q.zCm, q.heightCm) <= EPS, p.unitKey + " overlaps " + q.unitKey);
      if (Math.abs(q.zCm + q.heightCm - p.zCm) > EPS) continue;
      assert.ok(!q.nonStack);
      supported += overlap(p.physicalXCm, p.physicalLengthCm, q.physicalXCm, q.physicalLengthCm)
        * overlap(p.physicalYCm, p.physicalWidthCm, q.physicalYCm, q.physicalWidthCm);
    }
    if (p.zCm > EPS) minSupport = Math.min(minSupport, supported / (p.physicalLengthCm * p.physicalWidthCm));
  }
  assert.ok(minSupport + EPS >= input.supportRatioPercent / 100, "insufficient physical support " + minSupport);
  assert.ok(weight <= container.payloadKg + EPS);
  assert.notEqual(box.balanceValidation?.severity, "red");
  return { counts, weight, minSupport };
}

function checkCompact(input, result, boxCount) {
  const [container] = input.containers;
  const [plan] = result.evaluations;
  assert.equal(result.bestContainerId, container.id);
  assert.equal(plan.fitStatus, "fit");
  assert.equal(plan.estimatedBoxes, false);
  assert.equal(plan.boxes, boxCount);
  assert.equal(plan.packedBoxes.length, boxCount);
  const keys = new Set();
  const bays = 2 / boxCount;
  for (const box of plan.packedBoxes) {
    const { counts, weight, minSupport } = checkGeometry(input, box, keys);
    assert.deepEqual(counts, { outer: 43 * bays, inner: 21 * bays });
    near(weight, 8215 * bays);
    const section = box.strategySummary?.panelSection;
    assert.ok(section, "missing panel section for " + container.id);
    assert.equal(Array.isArray(section.bays) ? section.bays.length : section.bays, bays);
    const flat = box.placed.filter((p) => p.physicalHeightCm < 60).length;
    assert.ok(flat > 0 && flat < box.placed.length, "both flat and edge placements are required");
    assert.equal(section.flatCount, flat);
    assert.equal(section.edgeCount, box.placed.length - flat);
    const left = Math.min(...box.placed.map((p) => p.xCm));
    const right = Math.max(...box.placed.map((p) => p.xCm + p.lengthCm));
    near(right - left, bays * (300 + input.globalGapCm));
    near(section.lengthCm, right - left, 0.01);
    near(section.frontFreeCm + section.rearFreeCm + section.lengthCm, container.lengthCm, 0.02);
    assert.ok(section.widthCm > 0 && section.widthCm <= container.widthCm + EPS);
    assert.ok(section.heightCm > 0 && section.heightCm <= container.heightCm + EPS);
    assert.ok(section.densityPercent > 0 && section.densityPercent <= 100 + EPS);
    near(section.minSupportPercent, 100 * minSupport, 0.1);
    assert.ok(["pass", "review"].includes(section.accessStatus));
    assert.ok(section.doorHeightCm > 0 && section.doorHeightCm <= container.heightCm);
    const space = analyzeRemainingSpace(container, box.placed);
    const partition = validateRemainingSpacePartition(container, box.placed, space);
    assert.ok(partition.valid, partition.errors.join(", "));
    near(space.physicalOccupiedUnionVolumeM3, 15.39 * bays);
    near(space.usableFreeVolumeM3 + space.reservedEnvelopeVolumeM3 + 15.39 * bays, space.containerVolumeM3);
  }
  assert.equal(keys.size, 128);
  const opts = { ...input, container, evaluation: plan };
  const report = buildPackingReportModel(opts, plan.packedBoxes);
  const summary = packingReportSummary(opts);
  assert.equal(report.quantity, 128);
  assert.equal(summary.loadedUnits, 128);
  assert.equal(summary.remainingUnits, 0);
  for (const item of [report, summary]) {
    near(item.weightKg, 16430);
    near(item.volumeM3, 30.78);
  }
  for (const box of report.boxes) {
    assert.notEqual(box.access.status, "blocked");
    assert.equal(box.access.steps.length, box.quantity);
  }
  near(summary.fillPercent, 30.78e8 / (boxCount * container.lengthCm * container.widthCm * container.heightCm));
  near(plan.volumeUtilization.overallPercent, summary.fillPercent);
  near(plan.volumeUtilization.peakPercent, summary.fillPercent);
}

for (const [id, count] of [["20gp", 2], ["20hq", 2], ["40gp", 1]]) {
  test("long panels preserve all 128 pieces and compact mixed sections in " + id, () => {
    const input = request(id);
    const result = calculate(input);
    checkCompact(input, result, count);
    const saved = JSON.parse(JSON.stringify(result.evaluations));
    const resumed = calculate({ ...input, resumeEvaluations: saved });
    assert.deepEqual(resumed.evaluations[0].packedBoxes, saved[0].packedBoxes);
  });
}

test("fixed 40GP honors a fractional gap and reversed manifest order", () => {
  const input = fixed("40gp");
  input.cargos.reverse();
  input.globalGapCm = 0.7;
  const result = calculate(input);
  assert.equal(result.evaluations[0].requiredFulfilled, true);
  checkCompact(input, result, 1);
});

test("a peak run cannot reuse a different gap or optimization goal", () => {
  const input = request("40hq", { searchMode: "fast" });
  const saved = calculate(input).evaluations;
  const next = { ...input, optimizationGoal: "peak", globalGapCm: 0.7, resumeEvaluations: saved };
  const result = calculate(next);
  assert.notEqual(result.evaluations[0].resumeFingerprint, saved[0].resumeFingerprint);
  assert.equal(result.evaluations[0].optimizationGoal, "peak");
  checkCompact(next, result, 1);
});

for (const limit of ["single-20gp", "payload", "keepUpright", "noRotate", "nonStack"]) {
  test("fixed capacity cannot bypass " + limit, () => {
    const input = fixed(limit === "single-20gp" ? "20gp" : "40gp");
    if (limit === "payload") input.containers[0].payloadKg = 16429;
    if (["keepUpright", "noRotate", "nonStack"].includes(limit)) {
      for (const cargo of input.cargos) cargo[limit] = true;
    }
    const result = calculate(input);
    const [plan] = result.evaluations;
    assert.equal(result.bestContainerId, null);
    assert.equal(plan.requiredFulfilled, false);
    assert.equal(plan.fitStatus, "required-unfulfilled");
    assert.ok(plan.packedBoxes.length <= 1);
    const loaded = plan.packedBoxes.flatMap((box) => box.placed);
    assert.equal(loaded.length + plan.unloadedByCargo.reduce((n, row) => n + row.quantity, 0), 128);
    assert.ok(loaded.length < 128);
    if (limit === "keepUpright" || limit === "noRotate") assert.equal(loaded.length, 0);
    if (limit === "nonStack") assert.ok(loaded.every((p) => p.nonStack && p.zCm <= EPS));
    for (const box of plan.packedBoxes) checkGeometry(input, box, new Set());
  });
}

test("two fixed cabinets and a single cabinet distinguish complete from partial loads", () => {
  const input = fixed("20gp");
  input.loadingGoal.containerCount = 2;
  checkCompact(input, calculate(input), 2);
  input.loadingGoal.containerCount = 1;
  for (const cargo of input.cargos) cargo.loadRequirement = "optional";
  const [single] = calculate(input).evaluations;
  assert.equal(single.goalStatus, "partial");
  assert.ok(single.loadedTotals.totalRawVolumeM3 >= 15.66 - EPS);
  assert.ok(single.unloadedByCargo.length > 0);
  assert.equal(single.loadedTotals.totalQuantity + single.unloadedByCargo.reduce((n, r) => n + r.quantity, 0), 128);
});

test("peak 20GP uses complementary splits while keeping two verified cabinets", () => {
  const input = request("20gp", { optimizationGoal: "peak", searchMode: "fast" });
  const [plan] = calculate(input).evaluations;
  assert.equal(plan.boxes, 2);
  assert.ok(plan.volumeUtilization.peakPercent > 47);
  const keys = new Set();
  for (const box of plan.packedBoxes) checkGeometry(input, box, keys);
  assert.equal(keys.size, 128);
});

test("stricter support and flat-only inputs do not inherit the two-section solution", () => {
  const input = request("40gp", { searchMode: "fast", supportRatioPercent: 100 });
  const [strict] = calculate(input).evaluations;
  const [box] = strict.packedBoxes;
  assert.equal(strict.boxes, 1);
  near(checkGeometry(input, box, new Set()).minSupport, 1);
  for (const row of input.cargos) {
    row.heightCm = row.lengthCm;
    row.lengthCm = 300;
    row.keepUpright = true;
  }
  const [flat] = calculate({ ...input, supportRatioPercent: 80 }).evaluations;
  assert.equal(flat.boxes, 1);
  const section = flat.packedBoxes[0].strategySummary.panelSection;
  assert.equal(section.edgeCount, 0);
  assert.equal(section.bays, 3);
  near(section.heightCm, 190);
  near(section.widthCm, 183);
  assert.ok(flat.packedBoxes[0].placed.every(u => u.physicalHeightCm === input.cargos[u.cargoIndex].heightCm));
});

test("full set ranks by real volume and recalculates access and clearances per replacement", () => {
  const input = request("20gp");
  input.containers = cloneDefaultContainers().filter(c => ["20gp", "20hq", "40gp", "40hq", "45hq"].includes(c.id));
  const result = calculate(input);
  assert.equal(result.bestContainerId, "20gp");
  for (const e of result.evaluations) {
    assert.equal(e.packedBoxes.reduce((n, b) => n + b.placed.length, 0), 128);
    for (const b of e.packedBoxes) {
      const c = b.container || e.container;
      const section = b.strategySummary.panelSection;
      near(section.frontFreeCm + section.rearFreeCm + section.lengthCm, c.lengthCm);
      near(section.frontFreeCm, section.rearFreeCm);
      assert.equal(b.balanceValidation.severity, "green");
      near(section.doorHeightCm, c.id.endsWith("gp") ? 226.1 : 256.5);
    }
  }
});

test("a rack is conditional advice and never changes the active or fixed equipment list", () => {
  const input = request("20gp");
  input.rackOptions = cloneDefaultContainers().filter(x => x.id.endsWith("fr"));
  const result = calculate(input);
  assert.equal(result.bestContainerId, "20gp");
  assert.equal(result.evaluations.length, 1);
  assert.equal(result.rackSuggestion.id, "20fr");
  assert.equal(result.rackSuggestion.standing, 128);
  near(result.rackSuggestion.percent, 74.64291440858504);
  near(result.rackSuggestion.deckPercent, 81.56739062048486);
  const explicit = calculate({ ...input, containers: [...input.containers, ...input.rackOptions] });
  assert.equal(explicit.bestContainerId, "20fr");
  assert.equal(explicit.rackSuggestion, undefined);
  const first = explicit.evaluations[0].packedBoxes[0];
  assert.equal(first.balanceValidation.severity, "green");
  assert.equal(first.strategySummary.panelSection.accessStatus, "review");
  assert.equal(first.strategySummary.panelSection.standingCount, 128);
  const rack = input.rackOptions.find(x => x.id === "20fr");
  checkGeometry({ ...input, containers: [rack] }, first, new Set());
  const { loadingGoal } = fixed("20gp");
  assert.equal(calculate({ ...input, loadingGoal: { ...loadingGoal, containerCount: 2 } }).rackSuggestion, undefined);
  rack.heightLimitCm = 299;
  assert.equal(calculate(input).rackSuggestion, undefined);
  rack.heightLimitCm = 300;
  rack.payloadKg = 16429;
  assert.equal(calculate(input).rackSuggestion, undefined);
  rack.payloadKg = 22000;
  input.cargos[0].nonStack = true;
  assert.equal(calculate({ ...input, searchMode: "fast" }).rackSuggestion, undefined);
});

test("240 cm high flat rack allows nine level stacks without standing panels on end", () => {
  const input = request("40fr");
  input.containers[0].heightLimitCm = 240;
  const [e] = calculate(input).evaluations;
  assert.equal(e.boxes, 1);
  const b = e.packedBoxes[0];
  const p = b.strategySummary.panelSection;
  assert.equal(p.standingCount, 0);
  assert.equal(p.heightCm, 190);
  assert.equal(p.flatCount, 128);
  checkGeometry({ ...input, containers: [e.container] }, b, new Set());
});

test("different panel sizes and quantities are solved from their actual dimensions", () => {
  for (const [l, w, t, count] of [[330, 55, 12, 42], [410, 48, 8, 65], [280, 64, 16, 28]]) {
    const input = request("20gp");
    input.cargos = [{ ...input.cargos[0], lengthCm: l, widthCm: w, heightCm: t, quantity: count, keepUpright: true }];
    const e = calculate(input).evaluations[0];
    assert.equal(e.boxes, 1);
    const b = e.packedBoxes[0];
    assert.equal(b.placed.length, count);
    near(b.strategySummary.panelSection.lengthCm, l+1);
    near(b.strategySummary.panelSection.minSupportPercent, 100);
    assert.equal(b.strategySummary.panelSection.flatCount, count);
    checkGeometry(input,b,new Set());
  }
});
