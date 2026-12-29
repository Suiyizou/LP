import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculate } from '../src/workers/packingWorker.js';
import { cloneDefaultContainers } from '../src/services/localData.js';
import { packingResumeFingerprint } from '../src/utils/packingResumeFingerprint.js';

const container = { id: 'test', name: 'Test bin', lengthCm: 100, widthCm: 100, heightCm: 100, payloadKg: 1000 };
const cube = (id, quantity, loadRequirement = 'required', overrides = {}) => ({
  id, name: id, quantity, loadRequirement, lengthCm: 50, widthCm: 50, heightCm: 50,
  weightKg: 10, nonStack: false, keepUpright: true, ...overrides
});
const base = { containers: [container], utilizationPercent: 100, globalGapCm: 0,
  loadingGoal: { mode: 'fixed-capacity', containerId: 'test', containerCount: 1, optionalObjective: 'quantity' } };
for (const searchMode of ['standard', 'fast']) {
  const partials = [];
  const result = calculate({ ...base, searchMode, cargos: [cube('required', 2), cube('optional', 10, 'optional')] },
    { onStageResult: result => partials.push(result) });
  const e = result.evaluations[0];
  assert.equal(result.bestContainerId, 'test');
  assert.equal(e.boxes, 1);
  assert.equal(e.packedBoxes.length, 1);
  assert.equal(e.requiredFulfilled, true);
  assert.equal(e.goalStatus, 'partial');
  assert.equal(e.loadedTotals.totalQuantity, 8);
  assert.equal(e.loadedByCargo.find(row => row.cargoId === 'required').quantity, 2);
  assert.equal(e.unloadedByCargo.find(row => row.cargoId === 'optional').quantity, 4);
  assert.ok(partials.some(p => p.evaluations[0].requiredFulfilled));
  assert.equal(partials.find(p => p.evaluations[0].requiredFulfilled).evaluations[0].optionalLoadedQuantity, 0,
    'required-only viable candidate must be published before optional search');

  const failure = calculate({ ...base, searchMode, cargos: [cube('required', 9), cube('optional', 1, 'optional')] });
  assert.equal(failure.bestContainerId, null);
  assert.equal(failure.evaluations[0].requiredFulfilled, false);
  assert.equal(failure.evaluations[0].fitStatus, 'required-unfulfilled');
  assert.equal(failure.evaluations[0].optionalLoadedQuantity, 0);
  assert.ok(failure.evaluations[0].boxes <= 1, 'cannot allocate another bin');
  const weightFailure = calculate({ ...base, searchMode, cargos: [cube('heavy', 1, 'required', { totalWeightKg: 1001 })] });
  assert.equal(weightFailure.bestContainerId, null, 'must honor source total weight, not rounded unit weight');
  const nonstack = calculate({ ...base, searchMode, cargos: [cube('nonstack', 4, 'required', { nonStack: true }), cube('optional', 1, 'optional')] });
  assert.equal(nonstack.evaluations[0].loadedTotals.totalQuantity, 4, 'fast mode cannot bypass nonstack safety');
}
assert.notEqual(packingResumeFingerprint(container, base), packingResumeFingerprint(container, { ...base, searchMode: 'fast' }));
assert.notEqual(packingResumeFingerprint(container, base), packingResumeFingerprint(container, { ...base, loadingGoal: { mode: 'all-cargo' } }));
assert.notEqual(packingResumeFingerprint(container, { ...base, cargos: [cube('a', 1)] }), packingResumeFingerprint(container, { ...base, cargos: [cube('a', 1, 'optional')] }));
const twoBins = calculate({ ...base, searchMode: 'fast', loadingGoal: { ...base.loadingGoal, containerCount: 2 },
  cargos: [cube('required', 10), cube('optional', 10, 'optional')] });
assert.equal(twoBins.evaluations[0].boxes, 2);
assert.equal(twoBins.evaluations[0].requiredFulfilled, true);
assert.equal(twoBins.evaluations[0].loadedTotals.totalQuantity, 16);
const impossibleOptional = calculate({ ...base, cargos: [cube('optional-only', 1, 'optional', { lengthCm: 101, widthCm: 101, heightCm: 101 })] });
assert.equal(impossibleOptional.bestContainerId, null, 'empty containers are not a usable load plan');
for (const searchMode of ['standard', 'fast']) {
  const allCargo = calculate({ ...base, searchMode, loadingGoal: { mode: 'all-cargo' }, cargos: [cube('all', 10)] });
  assert.equal(allCargo.evaluations[0].boxes, 2, 'all-cargo mode retains auto-container allocation');
  assert.equal(allCargo.evaluations[0].packedBoxes.flatMap(box => box.placed).length, 10);
}
const objectiveCargos = [cube('required', 1), cube('large-optional', 7, 'optional'),
  cube('small-optional', 16, 'optional', { lengthCm: 25, widthCm: 25, heightCm: 25 })];
const quantityPlan = calculate({ ...base, searchMode: 'fast', cargos: objectiveCargos });
const volumePlan = calculate({ ...base, searchMode: 'fast', cargos: objectiveCargos,
  loadingGoal: { ...base.loadingGoal, optionalObjective: 'volume' } });
assert.ok(quantityPlan.evaluations[0].optionalLoadedQuantity > volumePlan.evaluations[0].optionalLoadedQuantity);
console.log('Fixed-capacity tests passed: priority, hard bin cap, optional remainder, fast safety, source weight, partial and fingerprints.');

if (process.argv.includes('--sample')) {
  const cargo = (id, name, lengthCm, widthCm, heightCm, quantity, totalWeightKg, loadRequirement, type = 'normal') => ({
    id, name, lengthCm, widthCm, heightCm, quantity, totalWeightKg, weightKg: totalWeightKg / quantity,
    loadRequirement, type, nonStack: false, keepUpright: type === 'pallet'
  });
  const source = [
    cargo('batch-a', 'A 货', 53, 34, 42, 200, 3900, 'required'),
    cargo('batch-b', 'B 货', 36, 28.5, 20.5, 2208, 7160, 'required'),
    cargo('batch-c-pneumatic', '气动热转印机', 103, 90, 77, 2, 400, 'optional', 'pallet'),
    cargo('batch-c-hydraulic', '液压热转印机', 113, 91, 156, 7, 2065, 'optional', 'pallet'),
    cargo('batch-c-accessories', '配件', 103, 90, 77, 1, 100, 'optional', 'pallet')
  ];
  const request = { cargos: source, containers: cloneDefaultContainers(), utilizationPercent: 98,
    globalGapCm: 1, supportRatioPercent: 80, nonStackSupportRatioPercent: 98.5,
    balanceSettings: { skipBelowWeightKg: 18000 }, searchMode: process.argv.includes('--fast') ? 'fast' : 'standard',
    loadingGoal: { mode: 'fixed-capacity', containerId: '40hq', containerCount: 1, optionalObjective: 'volume' } };
  const started = Date.now();
  const result = calculate(request, { onStageResult: partial => {
    const e = partial.evaluations[0];
    console.log(JSON.stringify({ elapsedSeconds: (Date.now() - started) / 1000, stage: partial.stage,
      requiredFulfilled: e.requiredFulfilled, loadedTotals: e.loadedTotals, unloaded: e.unloadedByCargo }));
  } });
  const evaluation = result.evaluations[0];
  assert.ok(evaluation.boxes <= 1);
  const placements = evaluation.packedBoxes.flatMap(box => box.placed);
  assert.equal(new Set(placements.map(item => item.unitKey)).size, placements.length);
  assert.equal(placements.length, evaluation.loadedTotals.totalQuantity);
  const selectedContainer = evaluation.container;
  for (const p of placements) {
    const original = source[p.cargoIndex];
    assert.equal(p.groupQuantity, 1, 'computational groups must expand to original cartons');
    assert.ok(Math.abs(p.physicalLengthCm * p.physicalWidthCm * p.physicalHeightCm
      - original.lengthCm * original.widthCm * original.heightCm) < 1e-4, 'no packaging geometry added');
    assert.ok(p.xCm >= 0 && p.yCm >= 0 && p.zCm >= 0);
    assert.ok(p.xCm + p.lengthCm <= selectedContainer.lengthCm + 0.02);
    assert.ok(p.yCm + p.widthCm <= selectedContainer.widthCm + 0.02);
    assert.ok(p.zCm + p.heightCm <= selectedContainer.heightCm + 0.02);
    if (original.keepUpright) assert.ok(Math.abs(p.physicalHeightCm - original.heightCm) < 0.02);
    if (p.physicalZCm > 0.02) {
      const supporters = placements.filter(b => !b.nonStack && Math.abs(b.physicalZCm + b.physicalHeightCm - p.physicalZCm) < 0.02);
      const area = supporters.reduce((sum, b) => {
        const overlapX = Math.max(0, Math.min(p.physicalXCm + p.physicalLengthCm, b.physicalXCm + b.physicalLengthCm) - Math.max(p.physicalXCm, b.physicalXCm));
        const overlapY = Math.max(0, Math.min(p.physicalYCm + p.physicalWidthCm, b.physicalYCm + b.physicalWidthCm) - Math.max(p.physicalYCm, b.physicalYCm));
        return sum + overlapX * overlapY;
      }, 0);
      assert.ok(area + 0.02 >= p.physicalLengthCm * p.physicalWidthCm * 0.8, 'each carton needs actual support, not a virtual group shell');
      for (const [fx, fy] of [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9], [0.5, 0.5]]) {
        const x = p.physicalXCm + fx * p.physicalLengthCm;
        const y = p.physicalYCm + fy * p.physicalWidthCm;
        assert.ok(supporters.some(b => x >= b.physicalXCm - 0.02 && x <= b.physicalXCm + b.physicalLengthCm + 0.02
          && y >= b.physicalYCm - 0.02 && y <= b.physicalYCm + b.physicalWidthCm + 0.02), 'distributed corner and center support');
      }
    }
  }
  assert.ok(placements.reduce((sum, item) => sum + item.weightKg, 0) <= selectedContainer.payloadKg + 0.002);
  assert.ok(Math.abs(placements.reduce((sum, item) => sum + item.weightKg, 0) - evaluation.loadedTotals.totalWeightKg) < 0.002);
  for (let i = 0; i < placements.length; i += 1) {
    for (let j = i + 1; j < placements.length; j += 1) {
      const a = placements[i], b = placements[j];
      assert.ok(!(a.xCm < b.xCm + b.lengthCm - 0.02 && a.xCm + a.lengthCm > b.xCm + 0.02
        && a.yCm < b.yCm + b.widthCm - 0.02 && a.yCm + a.widthCm > b.yCm + 0.02
        && a.zCm < b.zCm + b.heightCm - 0.02 && a.zCm + a.heightCm > b.zCm + 0.02), 'original carton placements cannot overlap');
    }
  }
  for (const row of evaluation.loadedByCargo) {
    const remaining = evaluation.unloadedByCargo.find(item => item.cargoIndex === row.cargoIndex)?.quantity || 0;
    assert.equal(row.quantity + remaining, source[row.cargoIndex].quantity);
  }
  const outputDir = fileURLToPath(new URL('../../output/fixed-capacity/', import.meta.url));
  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(path.join(outputDir, 'result.json'), JSON.stringify({ source, request, result, evaluation,
    summary: { elapsedSeconds: (Date.now() - started) / 1000, goalStatus: evaluation.goalStatus,
      requiredFulfilled: evaluation.requiredFulfilled, loadedTotals: evaluation.loadedTotals,
      unloadedByCargo: evaluation.unloadedByCargo } }, null, 2));
  console.log(JSON.stringify({ elapsedSeconds: (Date.now() - started) / 1000, file: path.join(outputDir, 'result.json'),
    requiredFulfilled: evaluation.requiredFulfilled, loadedTotals: evaluation.loadedTotals, unloaded: evaluation.unloadedByCargo }, null, 2));
}
