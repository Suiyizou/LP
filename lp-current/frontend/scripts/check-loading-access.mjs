import assert from 'node:assert/strict';
import { planLoadingAccess as plan } from '../src/services/loadingAccess.js';
import { accessMessage } from '../src/i18n/loadingAccessText.js';
const box = { id: '20gp', lengthCm: 600, widthCm: 235, heightCm: 239, doorWidthCm: 234, doorHeightCm: 228 };
const truck = {
  gapCm: 1,
  truckWidthCm: 95,
  truckHeightCm: 198,
  truckLengthCm: 230,
  capacityKg: 2000,
  liftHeightCm: 170,
  travelLiftCm: 5,
  sideClearanceCm: 2,
  forkLengthCm: 120,
  shiftCm: 12,
  approachCm: 600,
};
const unit = (x = 10, y = 15, z = 0, extra = {}) => ({
  lengthCm: 120,
  widthCm: 100,
  heightCm: 90,
  xCm: x,
  yCm: y,
  zCm: z,
  weightKg: 900,
  ...extra,
});
const run = (pieces, params = {}, container = box) => plan(container, pieces, { ...truck, ...params });
const order = (p) => p.steps.map((s) => s.index);
let checks = 0;
function reason(code, p, status = 'blocked') {
  assert.equal(p.status, status, code);
  const i = p.issues.find((v) => v.code === code);
  assert.ok(i, code + JSON.stringify(p.issues));
  if (status === 'blocked') assert.equal(p.steps.length, 0, code);
  for (const lang of ['zh-CN', 'en-US']) assert.ok(accessMessage(i, lang)?.length > 6);
  checks++;
}
const pair = [unit(155), unit()];
const tips = run([unit(60),unit(181)],{forkLengthCm:130});
assert.equal(tips.issues[0].cause,'forkInterference');
assert.equal(tips.issues[0].required,10);
assert.equal(tips.issues[0].available,1);
assert.deepEqual([tips.issues[0].index,tips.issues[0].otherIndex],[1,0]);
const saved = JSON.stringify(pair);
const right = run(pair),
  left = run(pair, { doorEnd: 'min' });
assert.equal(right.status, 'pass');
assert.equal(left.status, 'pass');
assert.deepEqual(order(right), [1, 0]);
assert.deepEqual(order(left), [0, 1]);
assert.equal(right.steps[0].distanceCm, 470);
assert.equal(left.steps[0].distanceCm, 155);
assert.equal(right.steps[0].outsideLengthCm, 350);
assert.equal(JSON.stringify(pair), saved);
const stack = [unit(10, 15, 90), unit(), unit(175)];
const sort = run(stack);
reason('stack', sort, 'review');
assert.deepEqual(order(sort), [1, 0, 2]);
assert.deepEqual(sort.steps[1].supportIndices, [1]);
const cycle = run([unit(10, 15, 90), unit(10, 15, 0, { lengthCm: 140 })]);
reason('cycle', cycle);
assert.equal(new Set([cycle.issues[0].index, cycle.issues[0].otherIndex]).size, 2);
const stamped = run([unit(170, 15, 0, { loadOrder: 1 }), unit(10, 15, 0, { loadOrder: 2 })]);
reason('orderConflict', stamped, 'review');
assert.deepEqual(order(stamped), [1, 0]);
reason('partialOrder', run([unit(170, 15, 0, { loadOrder: 1 }), unit()]), 'review');
reason('noTop', run([stack[0], { ...stack[1], nonStack: true }]));
reason('support', run([unit(20, 15, 90), unit()]), 'review');
reason('floating', run([stack[0]]));
reason('lift', run(stack, { liftHeightCm: 90 }));
reason('roof', run([unit(10, 15, 90, { heightCm: 149 }), unit()]));
reason('staging', run(pair, { approachCm: 349.99 }));
assert.equal(run(pair, { approachCm: 350, capacityKg: 900 }).status, 'pass');
reason('doorReserve', run(pair, { doorEnd: 'min', doorReserveCm: 10.1 }));
assert.equal(run(pair, { doorEnd: 'min', doorReserveCm: 10 }).status, 'pass');
reason('doorReserve', run([unit(478)], { doorReserveCm: 2.01 }));
reason('capacity', run(pair, { capacityKg: 899.999 }));
reason('truckHeight', run(pair, { truckHeightCm: 229 }));
reason('truckWidth', run(pair, { truckWidthCm: 231 }));
reason('doorHeight', run([unit(10, 15, 0, { heightCm: 224 })]));
reason('doorWidth', run([unit(10, 0, 0, { widthCm: 234 })]));
reason('forkWall', run(pair, { forkLengthCm: 131 }));
reason('forkSupport', run(pair, { forkLengthCm: 100 }), 'review');
reason('sideShift', run([unit(10, 1)], { truckWidthCm: 110, shiftCm: 0 }));
reason('cycle', run([unit(60), unit(181)], { forkLengthCm: 123 }));
reason('collision', run([unit(), unit(121)]));
reason('outside', run([unit(481)]));
reason('geometry', run([unit(null)]));
reason('weight', run([{ ...unit(), weightKg: null }]));
reason('balance', run(pair, { balanceSeverity: 'yellow' }), 'review');
reason('baseBlocked', run(pair, { balanceSeverity: 'red' }));
reason('baseBlocked', run(pair, { baseBlocked: true }));
reason('estimated', run(pair, { estimated: true }), 'review');
reason('equipment', plan(box, pair), 'review');
reason('approach', run(pair, { approachCm: '' }), 'review');
reason('referenceDoor', run(pair, {}, { ...box, doorWidthCm: null }), 'review');
reason('special', run(pair, {}, { ...box, id: '20ot' }), 'review');
reason('grouped', run([{ ...unit(), groupQuantity: 3 }]), 'review');
reason('collision', run(Array(1501).fill(unit())));
reason('batch', run(Array(3001).fill(unit())), 'review');
reason('invalidSettings', run(pair, { shiftCm: -0.5 }));
reason('tightGap', run([unit(), unit(130.5)]), 'review');
assert.match(accessMessage(run(pair, { capacityKg: 850 }).issues[0]), /900 kg.*850 kg/);
reason('gap', run(pair, { gapCm: 0 }), 'review');
const source = run([{ ...unit(), cargoIndex: 0, lengthCm: 121, physicalLengthCm: 120 }], {
  cargos: [{ noRotate: true, keepUpright: true }],
});
assert.equal(source.units[0].x, 10.5);
assert.ok(source.units[0].keepUpright && source.units[0].noRotate);
let seed = 7780799;
function random() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
for (let sample = 0; sample < 100; sample++) {
  const pieces = [];
  for (let col = 0; col < 4; col++)
    for (const y of [12, 120]) {
      const x = 12 + col * 135;
      pieces.push(unit(x, y));
      if (random() < 0.5) pieces.push(unit(x, y, 90));
    }
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
  }
  for (const doorEnd of ['min', 'max']) {
    const p = run(pieces, { doorEnd });
    assert.equal(new Set(order(p)).size, pieces.length);
    const loaded = new Set();
    for (const step of p.steps) {
      const u = pieces[step.index];
      if (u.zCm > 0) assert.ok(step.supportIndices.length);
      for (const s of step.supportIndices) assert.ok(loaded.has(s));
      for (const j of loaded) {
        const b = pieces[j];
        if (u.yCm === b.yCm) assert.ok(doorEnd === 'max' ? u.xCm >= b.xCm : u.xCm <= b.xCm);
      }
      loaded.add(step.index);
    }
    assert.deepEqual(order(run(pieces, { doorEnd })), order(p));
  }
}
console.log(
  checks +
    ' reason checks, exact boundaries, mirrored doors, dependencies and 100 shuffled loads in both directions passed.'
);
