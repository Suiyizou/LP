import assert from 'node:assert/strict';
import { paginateReport } from '../src/utils/reportPagination.js';
import { packingReportSummary } from '../src/utils/reportSummary.js';

assert.deepEqual(paginateReport(3100, 1000, [0, 300, 3100]), [
  { y: 0, height: 300, scale: 1 }, { y: 300, height: 2800, scale: 1000 / 2800 }
]);
assert.deepEqual(paginateReport(1200, 1000, [0, 600, 1200]).map(s => s.height), [600, 600]);
assert.equal(paginateReport(1200, 1000).length, 1, 'unmarked images scale down, never split');
assert.deepEqual(paginateReport(0, 1000), []);
for (const breaks of [[0, 90, 800, 1600, 3500], [0, 20, 80, 600, 3500], [0, 3500]]) {
  const pages = paginateReport(3500, 1000, breaks);
  assert.equal(pages.reduce((n, p) => n + p.height, 0), 3500);
  for (const p of pages) {
    assert.ok(breaks.includes(p.y) && breaks.includes(p.y + p.height));
    assert.ok(p.height * p.scale <= 1000.0001);
  }
}
const box = (currency, price) => ({ container: { id: '40gp', name: '40GP', referenceCurrency: currency, referencePrice: price }, placed: [{}] });
const options = { evaluation: { boxes: 2, packedBoxes: [box('USD', 6687), box('USD', 6687)] }, cargos: [{ quantity: 49 }], prepackingPlan: { metrics: { sourceUnitCount: 2408, generatedHandlingUnitCount: 39 } } };
const result = packingReportSummary(options);
assert.equal(result.sourceUnits, 2418);
assert.equal(result.subtotals.USD, 13374);
assert.equal(result.rates[0].count, 2);
assert.equal(result.quoted, true);
const partial = packingReportSummary({ evaluation: { packedBoxes: [box('USD', 100), box('USD', null)] } });
assert.equal(partial.quoted, false);
assert.equal(partial.subtotals.USD, 100);
const mixed = packingReportSummary({ evaluation: { packedBoxes: [box('USD', 100), box('CNY', 200)] } });
assert.deepEqual(mixed.subtotals, { USD: 100, CNY: 200 });
assert.equal(packingReportSummary({ evaluation: { packedBoxes: [box('', 100)] } }).quoted, false);
const container = { id: '40hq', name: '40HQ', lengthCm: 1200, widthCm: 235, heightCm: 270, referenceCurrency: 'USD', referencePrice: 4000 };
const cargos = [
  { id: 'a', name: 'A', quantity: 200, weightKg: 19.5, totalWeightKg: 3900, lengthCm: 53, widthCm: 34, heightCm: 42, loadRequirement: 'required' },
  { id: 'b', name: 'B', quantity: 2208, weightKg: 3.24, totalWeightKg: 7160, lengthCm: 36, widthCm: 28.5, heightCm: 20.5, loadRequirement: 'required' },
  { id: 'c', name: 'C', quantity: 7, weightKg: 295, lengthCm: 113, widthCm: 91, heightCm: 156, loadRequirement: 'optional' },
];
const placed = [
  { cargoId: 'a', cargoIndex: 0, groupQuantity: 200, weightKg: 3900, volumeM3: 15.14 },
  { cargoId: 'b', cargoIndex: 1, groupQuantity: 2208, weightKg: 7153.92, volumeM3: 46.44 },
  { cargoId: 'c', cargoIndex: 2, groupQuantity: 2, weightKg: 590, volumeM3: 3.21 },
];
const fixedOptions = { cargos, container, evaluation: {
  boxes: 1, totalWeightKg: 13125, totalRawVolumeM3: 72.8067,
  loadingGoal: { mode: 'fixed-capacity', containerId: '40hq', containerCount: 1, optionalObjective: 'volume' },
  requiredFulfilled: true, goalStatus: 'partial', searchMode: 'fast',
  packedBoxes: [{ container, placed }],
  unloadedByCargo: [{ cargoId: 'c', cargoIndex: 2, quantity: 5, requirement: 'optional', reason: 'capacity-or-constraints' }],
} };
const fixed = packingReportSummary(fixedOptions);
assert.equal(fixed.fixedCapacity, true);
assert.equal(fixed.requiredFulfilled, true);
assert.equal(fixed.goalStatus, 'partial');
assert.equal(fixed.plannedUnits, 2415);
assert.equal(fixed.loadedUnits, 2410);
assert.equal(fixed.loadedSourceUnits, 2410);
assert.equal(fixed.remainingUnits, 5);
assert.equal(fixed.weightKg, 11650, 'use placed cargo count and authoritative source total, never requested evaluation total');
assert.ok(Math.abs(fixed.volumeM3 - (15.1368 + 46.440864 + 1.604148 * 2)) < 1e-8);
assert.equal(fixed.rows[2].unloaded, 5);
assert.equal(fixed.rows[2].reason, 'capacity-or-constraints');
assert.equal(fixed.subtotals.USD, 4000, 'charge only the actually used container');
assert.equal(fixed.crateCount, 0, 'virtual groups are not new wooden crates');
assert.equal(fixed.tareKg, 0);
assert.equal(fixed.virtualGrouping, true);
assert.equal(fixed.searchMode, 'fast');
const fullFixed = packingReportSummary({ ...fixedOptions, evaluation: { ...fixedOptions.evaluation, packedBoxes: [{ container, placed: [...placed.slice(0, 2), { ...placed[2], groupQuantity: 7 }] }] } });
assert.equal(fullFixed.goalStatus, 'complete');
assert.equal(fullFixed.remainingUnits, 0);
assert.equal(fullFixed.weightKg, 13125);
const stopped = packingReportSummary({ ...fixedOptions, evaluation: { ...fixedOptions.evaluation, searchStopped: true, packedBoxes: [{ container, placed: [{ ...placed[0], groupQuantity: 190 }] }] } });
assert.equal(stopped.requiredFulfilled, false, 'do not trust a stale success flag when required placements are missing');
assert.equal(stopped.goalStatus, 'required-unfulfilled');
assert.equal(stopped.userStopped, true);
assert.equal(stopped.rows[0].reason, 'required-not-packed');
const fallback = packingReportSummary({ container, placements: [{ cargoId: 'a', groupQuantity: 2, weightKg: 39, volumeM3: .151368 }], cargos: [cargos[0]] });
assert.equal(fallback.actualBoxes, 1);
assert.equal(fallback.loadedUnits, 2);
assert.equal(fallback.weightKg, 39);
assert.equal(fallback.subtotals.USD, 4000);
const empty = packingReportSummary({ ...fixedOptions, evaluation: { ...fixedOptions.evaluation, packedBoxes: [] } });
assert.equal(empty.loadedUnits, 0);
assert.equal(empty.weightKg, 0);
assert.equal(empty.actualBoxes, 0);
assert.deepEqual(empty.subtotals, {});
assert.equal(empty.requiredFulfilled, false);
const crateCargo = { id: 'crate', quantity: 5, weightKg: 850, lengthCm: 112, widthCm: 142, heightCm: 226, packageInfo: { algorithmBasis: 'derived-crate-plan', innerCargo: { piecesPerPackage: 40 }, prepacking: { tareWeightKg: 70 } } };
const crateSummary = packingReportSummary({ cargos: [crateCargo], container, placements: [{ cargoId: 'crate', groupQuantity: 2 }], prepackingPlan: { metrics: { sourceUnitCount: 200, generatedHandlingUnitCount: 5 } } });
assert.equal(crateSummary.loadedSourceUnits, 80);
assert.equal(crateSummary.crateCount, 2);
assert.equal(crateSummary.tareKg, 140);
assert.equal(crateSummary.virtualGrouping, false);
console.log('Chart-safe pagination and price summary checks passed.');
