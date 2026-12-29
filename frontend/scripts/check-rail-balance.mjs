import assert from "node:assert/strict";
import { measureRailBalance, physicalRailUnit, RAIL_LIMITS } from "../src/utils/railBalance.js";

// Distances in the packing engine are cm. The input span and output offsets are mm.
const box = { lengthCm: 1200, widthCm: 235.2, heightCm: 239.4 };
const span = 10700;
const unit = (weightKg, xCm = 550, yCm = 77.6, lengthCm = 100) => ({
  weightKg, xCm, yCm, lengthCm, widthCm: 80, heightCm: 70, zCm: 0
});
const measure = (items, spanMm = span) => measureRailBalance(box, items, spanMm);
const close = (observed, expected, label) => {
  assert.ok(Number.isFinite(observed) && Math.abs(observed - expected) < 1e-8,
    `${label}: expected ${expected}, got ${observed}`);
};
function verdict(result, lateral, half, bogie, label) {
  assert.equal(result.valid, true, label);
  assert.deepEqual([result.lateralOK, result.halfOK, result.bogieOK],
    [lateral, half, bogie], label);
  assert.equal(result.withinLimits, lateral && half && bogie, label);
}

assert.deepEqual(RAIL_LIMITS, { lateralMm: 50, differenceKg: 4000 });
for (const items of [[], ...[undefined, null, 0, -1, Infinity, NaN].map(m => [unit(50), unit(m)])]) {
  const result = measure(items);
  assert.equal(result.valid, false, "missing or invalid weight must invalidate the entire box");
  assert.equal(result.withinLimits, false);
}
for (const badSpan of [undefined, null, 0, -1, NaN, Infinity]) {
  const result = measureRailBalance(box, [unit(250)], badSpan);
  assert.equal(result.bogieDiffKg, null, "missing span cannot mean zero imbalance");
  assert.equal(result.withinLimits, false);
}
verdict(measure([unit(0.001)]), true, true, true, "centred light load");
verdict(measure([unit(0.001, 550, 71.6)]), false, true, true, "light cargo is still subject to 50 mm");

// Packing clearance must not shift the centre or change the split of the actual cargo.
const padded = physicalRailUnit({
  ...unit(8000, 530, 68, 230),
  physicalXCm: 550, physicalLengthCm: 200, physicalYCm: 77.6, physicalWidthCm: 80
});
assert.deepEqual(measure([padded]), measure([unit(8000, 550, 77.6, 200)]));

// Probe both sides of each threshold at distances too small to distinguish in rounded UI text.
for (const sign of [-1, 1]) {
  for (const delta of [-1e-9, 0, 1e-9]) {
    const pass = delta <= 0;
    const y = (sign === 1 ? 82.6 : 72.6) + sign * delta;
    const lateral = measure([unit(1250.5, 550, y)]);
    close(lateral.lateralMm, sign * (50 + delta * 10), "signed lateral offset");
    verdict(lateral, pass, true, true, `lateral sign=${sign} delta=${delta} cm`);

    // A 200 cm crate spans the centre by 50 cm on one side and 150 cm on the other.
    const crossing = measure([unit(8000 + delta * 2, sign === 1 ? 550 : 450, 77.6, 200)]);
    close(crossing.frontKg, crossing.totalKg * (sign === 1 ? 0.25 : 0.75), "front share");
    close(crossing.rearKg, crossing.totalKg * (sign === 1 ? 0.75 : 0.25), "rear share");
    close(crossing.halfDiffKg, sign * (4000 + delta), "signed split difference");
    verdict(crossing, true, pass, true, `half difference sign=${sign} delta=${delta} kg`);

    // Equal masses 5,350 kg at signed arms +5,000 and -1,000 mm give exactly 4,000 kg.
    // Mirroring the pair reverses both moments while keeping the pass/fail decision.
    const pair = [unit(5350, (sign === 1 ? 1050 : 50) + sign * delta),
      unit(5350, sign === 1 ? 450 : 650)];
    const bogie = measure(pair);
    close(bogie.halfDiffKg, 0, "equal half masses");
    close(bogie.bogieDiffKg, sign * (4000 + delta * 10), "signed bogie difference");
    verdict(bogie, true, true, pass, `bogie sign=${sign} delta=${delta} cm`);
  }
}

// The two longitudinal metrics catch distinct failures.
const unequalArms = [unit(5000, 1050), unit(5000, 500)];
const unequal = measure(unequalArms);
close(unequal.halfDiffKg, 0, "equal masses in opposite halves");
close(unequal.bogieDiffKg, 45000000 / 10700, "unequal arms on the 10,700 mm flatcar");
verdict(unequal, true, true, false, "unequal moments exceed 4 t despite equal half masses");
verdict(measure(unequalArms, 12000), true, true, true, "same load, different bogie centres");
const nearCentre = measure([unit(5000, 600)]);
close(nearCentre.halfDiffKg, 5000, "entire crate in rear half");
close(nearCentre.bogieDiffKg, 5000000 / 10700, "short arm");
verdict(nearCentre, true, false, true, "near-centre cargo still exceeds the half-mass threshold");

// T/CWIAS 0001.2-2023 Annex C.1.2 example. Only the moment conversion is under test here.
const example = measure([unit(30000, 570)]);
close(example.longitudinalMm, 200, "example centre");
close(example.bogieDiffKg, 12000000 / 10700, "example bogie difference");

// Generate disjoint cargo rows. The independent check uses absolute centres, overlap
// lengths, and the two support reactions. Each layout is also mirrored in both axes.
let state = 0xdec1626;
const randomInt = limit => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor(state / 2 ** 32 * limit);
};
const count = 200;
let passing = 0;
for (let test = 0; test < count; test++) {
  const items = Array.from({ length: 12 }, (_, i) => {
    const length = 50 + randomInt(51);
    const y = test % 2 ? 77.6 + randomInt(7) - 3 : randomInt(156);
    return unit(100 + randomInt(1701), i * 100 + randomInt(101 - length), y, length);
  });
  const spanMm = 9000 + randomInt(3501);
  const sum = fn => items.reduce((total, item) => total + fn(item) * item.weightKg, 0);
  const total = sum(() => 1);
  const lateral = 10 * (sum(it => it.yCm + it.widthCm / 2) / total - box.widthCm / 2);
  const centre = 10 * (sum(it => it.xCm + it.lengthCm / 2) / total - box.lengthCm / 2);
  const front = sum(it => Math.max(0, Math.min(it.xCm + it.lengthCm, 600) - it.xCm) / it.lengthCm);
  const halfDifference = total - 2 * front;
  const rearReaction = total * (centre + spanMm / 2) / spanMm;
  const bogieDifference = rearReaction - (total - rearReaction);
  const label = `seeded layout ${test}`;
  for (const sign of [1, -1]) {
    const cargo = sign === 1 ? items : items.map(it => ({
      ...it, xCm: box.lengthCm - it.xCm - it.lengthCm, yCm: box.widthCm - it.yCm - it.widthCm
    }));
    const result = measure(cargo, spanMm);
    close(result.lateralMm, sign * lateral, label);
    close(result.longitudinalMm, sign * centre, label);
    close(result.halfDiffKg, sign * halfDifference, label);
    close(result.bogieDiffKg, sign * bogieDifference, label);
    close(result.frontKg + result.rearKg, total, label);
    verdict(result, Math.abs(lateral) <= 50, Math.abs(halfDifference) <= 4000,
      Math.abs(bogieDifference) <= 4000, label);
    if (sign === 1 && result.withinLimits) passing++;
  }
}
assert.ok(passing > 0 && passing < count, "seed must exercise both acceptance and rejection");
console.log(`Rail balance checks passed. 18 signed boundary cases, ${count} seeded layouts (${passing} within limits) and ${count} mirrors.`);
