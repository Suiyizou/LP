import assert from 'node:assert/strict';
import { railRow, railEquipment, prepareRailPlan, auditRailPlan } from '../src/services/railPlan.js';
import { calculate } from '../src/workers/packingWorker.js';

const equipment = railEquipment('20gp');
const crate = railRow({
  name: 'Pallet',
  lengthCm: 120,
  widthCm: 100,
  heightCm: 115,
  weightKg: 900,
  quantity: 8,
  nonStack: true,
});
const plan = prepareRailPlan(equipment, [crate]);
const result = calculate(plan.payload).evaluations[0];
const audit = (r = result, dx = 0, dy = 0) => auditRailPlan(plan, r, dx, dy);
let checks = 0;
function test(label, condition) {
  assert.ok(condition, label);
  ++checks;
}
test('All eight pieces fit', audit().pass && audit().units.length === 8);
test('Right at the limit', audit(result, 0, 50).pass);
test('Left at the limit', audit(result, 0, -50).pass);
test('Right over', !audit(result, 0, 50.001).pass);
test('Left over', !audit(result, 0, -50.001).pass);
test('Cannot move through a wall', audit(result, 0, 300).issues.includes('geometry'));
const spaced = prepareRailPlan({ ...equipment, gapCm: 2 }, [crate]);
const placed = calculate(spaced.payload).evaluations[0];
const leftmost = Math.min(...placed.packedBoxes[0].placed.map((x) => x.physicalYCm));
test('With horizontal gap', auditRailPlan(spaced, placed).pass);
test(
  'Keep half the gap at side wall',
  auditRailPlan(spaced, placed, 0, -10 * leftmost + 5).issues.includes('geometry')
);
test('Reject malformed displacement', !audit(result, 0, '').pass);
test('Reject unknown displacement', !audit(result, NaN, 0).pass);
test('No result', !auditRailPlan(plan, null).pass);
test('Missing span', prepareRailPlan({ ...equipment, spanMm: '' }, [crate]).error === 'equipment');
test('Unknown tare', prepareRailPlan({ ...equipment, tareKg: null }, [crate]).error === 'equipment');
test('Negative clearance', prepareRailPlan({ ...equipment, gapCm: -1 }, [crate]).error === 'equipment');
test('Use 1 cm instead of zero gap on new plans', equipment.gapCm === 1);
test(
  'Separate standard envelope from door',
  equipment.outerMm[1] === 2438 && equipment.widthCm === 235 && equipment.doorWidthCm === 233.7
);
const wide = railEquipment('20wide');
test(
  'Wide reference requires actual dimensions',
  wide.outerMm[1] === 2550 && wide.grossKg === 35000 && prepareRailPlan(wide, [crate]).error === 'equipment'
);
test(
  'Reject outside measurements used as interior',
  prepareRailPlan({ ...equipment, widthCm: 243.8 }, [crate]).error === 'outside'
);
test(
  'Door height includes clearance',
  prepareRailPlan(equipment, [{ ...crate, heightCm: 226 }]).problems.includes('doorBlocked')
);
const fixed = { ...crate, lengthCm: 125, widthCm: 255, quantity: 1, noRotate: true };
test(
  'Horizontal lock prevents long side swap',
  prepareRailPlan(equipment, [fixed]).problems.includes('locked')
);
const rotating = prepareRailPlan(equipment, [{ ...fixed, noRotate: false }]);
const rotated = calculate(rotating.payload).evaluations[0];
test('Allowed to turn in plane', auditRailPlan(rotating, rotated).pass);
rotating.payload.cargos[0].noRotate = true;
test(
  'Independent audit rejects a turned fixed unit',
  auditRailPlan(rotating, rotated).issues.includes('mismatch')
);
test(
  'Door width below internal width',
  prepareRailPlan(equipment, [{ ...fixed, widthCm: 233 }]).problems.includes('doorBlocked')
);
test(
  'Missing clear opening',
  prepareRailPlan({ ...equipment, doorWidthCm: '' }, [crate]).error === 'equipment'
);
test('Empty manifest', prepareRailPlan(equipment, []).error === 'empty');
for (const [key, value] of [
  ['quantity', 1.5],
  ['weightKg', 0],
  ['weightKg', -1],
  ['weightKg', NaN],
  ['widthCm', Infinity],
  ['heightCm', ''],
  ['lengthCm', null],
  ['name', ' '],
]) {
  test('Invalid ' + key, prepareRailPlan(equipment, [{ ...crate, [key]: value }]).error === 'invalid');
}
test(
  'Total overrides unit mass on import',
  railRow({ ...crate, weightKg: 1, totalWeightKg: 7200 }).weightKg === 900
);
test(
  'Changes do not retain old total',
  prepareRailPlan(equipment, [{ ...crate, weightKg: 800, totalWeightKg: 7200 }]).totalKg === 6400
);
test(
  'Gross includes tare',
  prepareRailPlan({ ...equipment, grossKg: 9399 }, [crate]).problems.includes('overweight')
);
test('Gross exactly full', !prepareRailPlan({ ...equipment, grossKg: 9400 }, [crate]).problems.length);
test('Payload exactly full', !prepareRailPlan({ ...equipment, payloadKg: 7200 }, [crate]).problems.length);
test(
  'Payload slightly exceeded',
  prepareRailPlan({ ...equipment, payloadKg: 7199.99999999999 }, [crate]).problems.includes('overweight')
);
test(
  'Piece taller than clearance',
  prepareRailPlan(equipment, [{ ...crate, heightCm: 240 }]).problems.includes('oversize')
);
test(
  'Volume above total',
  prepareRailPlan(equipment, [{ ...crate, quantity: 32, weightKg: 1 }]).problems.includes('volume')
);
for (const [label, mutate] of [
  [
    'duplicate unit',
    (e, u) => {
      u[1].unitKey = u[0].unitKey;
    },
  ],
  [
    'wrong mass',
    (e, u) => {
      u[1].weightKg--;
    },
  ],
  [
    'unknown cargo',
    (e, u) => {
      u[1].cargoId = 'other';
    },
  ],
  [
    'wrong footprint',
    (e, u) => {
      u[1].physicalLengthCm--;
    },
  ],
  [
    'missing item',
    (e, u) => {
      u.pop();
    },
  ],
  [
    'estimated',
    (e) => {
      e.estimatedBoxes = true;
    },
  ],
  [
    'partial',
    (e) => {
      e.requiredFulfilled = false;
    },
  ],
  [
    'additional box',
    (e) => {
      e.packedBoxes.push(e.packedBoxes[0]);
    },
  ],
  [
    'unloaded line',
    (e) => {
      e.unloadedByCargo = [{ quantity: 1 }];
    },
  ],
  [
    'remaining key',
    (e) => {
      e.packedBoxes[0].unplacedUnitKeys = ['remaining'];
    },
  ],
  [
    'suspended',
    (e, u) => {
      u[0].physicalZCm = 1;
    },
  ],
  [
    'outside walls',
    (e, u) => {
      u[1].physicalXCm = -1;
    },
  ],
  [
    'overlap',
    (e, u) => {
      u[1].physicalXCm = u[0].physicalXCm;
      u[1].physicalYCm = u[0].physicalYCm;
    },
  ],
  [
    'load stacked on top-only',
    (e, u) => {
      u[1].physicalXCm = u[0].physicalXCm;
      u[1].physicalYCm = u[0].physicalYCm;
      u[1].physicalZCm = u[0].physicalHeightCm;
    },
  ],
]) {
  const copy = structuredClone(result);
  mutate(copy, copy.packedBoxes[0].placed);
  test('Reject ' + label, !audit(copy).pass);
}
test('Changes never mutate the baseline', audit().pass);
console.log('Rail manifest, adjustment and delivered geometry:', checks, 'checks passed.');
