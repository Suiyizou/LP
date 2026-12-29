import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { calculate } from '../src/workers/packingWorker.js';
import { buildCargoPrepackPlan } from '../src/services/cargoPrepacking.js';
import { cloneDefaultContainers } from '../src/services/localData.js';

const cargo = (id, name, lengthCm, widthCm, heightCm, quantity, totalWeightKg, type = 'normal') => ({
  id, name, lengthCm, widthCm, heightCm, quantity, totalWeightKg,
  weightKg: totalWeightKg / quantity, type, nonStack: false, keepUpright: type === 'pallet',
  color: ['#2a9d8f', '#3b82f6', '#8b5cf6', '#f97316', '#e11d48'][Number(id)],
});
const source = [
  cargo('0', 'A 货', 53, 34, 42, 200, 3900),
  cargo('1', 'B 货', 36, 28.5, 20.5, 2208, 7160),
  cargo('2', '气动热转印机', 103, 90, 77, 2, 400, 'pallet'),
  cargo('3', '液压热转印机', 113, 91, 156, 7, 2065, 'pallet'),
  cargo('4', '配件', 103, 90, 77, 1, 100, 'pallet'),
];
const prepackingPlan = buildCargoPrepackPlan(source, {}, { labels: {
  fullSuffix: '整木箱', remainderSuffix: '尾箱', modelPieces: '箱/木箱',
  remarkPrefix: '木箱预聚合', reviewReminder: '计算允许堆叠；木箱承重待确认，自重未计入'
} });
assert.equal(prepackingPlan.canApply, true);
const result = calculate({
  cargos: prepackingPlan.cargos, containers: cloneDefaultContainers(),
  utilizationPercent: 98, globalGapCm: 1, supportRatioPercent: 80,
  nonStackSupportRatioPercent: 98.5, balanceSettings: { skipBelowWeightKg: 18000 }
});
const evaluation = result.evaluations.find(e => e.container.id === result.bestContainerId)
  || result.evaluations.find(e => e.fitStatus === 'fit' && !e.balanceBlocked);
assert.ok(evaluation && !evaluation.balanceBlocked);
const placements = evaluation.packedBoxes.flatMap(b => b.placed);
assert.equal(placements.length, 49);
const stacked = placements.filter(p => (p.physicalZCm ?? p.zCm ?? 0) > 0.001);
assert.ok(stacked.length > 0, 'must actually stack, not just change the flag');
for (const p of placements.filter(p => p.id?.includes('--crate-'))) {
  const original = prepackingPlan.cargos.find(c => c.id === p.id);
  if (original) assert.ok(Math.abs((p.physicalHeightCm ?? p.heightCm) - original.heightCm) < 0.001);
}
const summary = { bestContainerId: result.bestContainerId, boxes: evaluation.boxes,
  stackedUnits: stacked.length, handlingUnits: placements.length,
  sourceWeightKg: 13625, averageFillPercent: evaluation.averageFillPercent,
  boxesDetail: evaluation.packedBoxes.map(b => ({ index: b.index, container: b.container?.name || evaluation.container.name,
    units: b.placed.length, stacked: b.placed.filter(p => (p.physicalZCm ?? p.zCm ?? 0) > 0.001).length })) };
await fs.mkdir('../output/packing-stacking', { recursive: true });
await fs.writeFile('../output/packing-stacking/result.json', JSON.stringify({ source, prepackingPlan, evaluation, summary }, null, 2));
console.log(JSON.stringify(summary, null, 2));
