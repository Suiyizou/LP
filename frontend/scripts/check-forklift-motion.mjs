import { buildMotion, sampleMotion, sweepContact } from '../src/services/forkliftMotion.js';
import assert from 'node:assert/strict';
import { planLoadingAccess } from '../src/services/loadingAccess.js';
import { auditRailPlan, prepareRailPlan, railEquipment, railRow } from '../src/services/railPlan.js';
import { calculate } from '../src/workers/packingWorker.js';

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
const unit = (xCm, yCm = 15, zCm = 0, extra = {}) => ({
  xCm,
  yCm,
  zCm,
  lengthCm: 120,
  widthCm: 100,
  heightCm: 90,
  weightKg: 900,
  ...extra,
});
const access = (placements, settings = {}, container = box) =>
  planLoadingAccess(container, placements, { ...truck, ...settings });
const mirror = (units) => units.map((u) => ({ ...u, xCm: box.lengthCm - u.xCm - u.lengthCm }));

function railFixture() {
  const equipment = { ...railEquipment('20gp'), doorWidthCm: 234, doorHeightCm: 228 };
  const rows = [
    railRow({
      name: 'Pallet',
      lengthCm: 120,
      widthCm: 100,
      heightCm: 115,
      weightKg: 900,
      quantity: 8,
      nonStack: true,
      noRotate: true,
    }),
  ];
  const plan = prepareRailPlan(equipment, rows);
  const settings = { ...truck, doorReserveCm: 12 };
  const result = calculate({ ...plan.payload, accessSettings: settings }).evaluations[0];
  const audit = auditRailPlan(plan, result);
  assert.ok(audit.pass);
  assert.equal(audit.units.length, 8);
  return (changes) => access(audit.units, { ...settings, ...changes }, plan.box);
}
const rail = railFixture();
const sea = [unit(175), unit(10, 15, 90), unit(10), unit(10, 119), unit(10, 119, 90)];
const EPS = 1e-5;
const near = (a, b, why) => assert.ok(Math.abs(a - b) < EPS, `${why}: got ${a}, expected ${b}`);
const canonicalX = (p, u) => (p.doorEnd === 'max' ? u.x : p.lengthCm - u.x - u.l);
let checkedCycles = 0;
function replay(p) {
  const copy = structuredClone(p);
  const m = buildMotion(p);
  assert.deepEqual(p, copy);
  assert.equal(m.hit, null, JSON.stringify(m.hit));
  assert.ok(p.steps.length);
  assert.deepEqual(
    m.cycles.map((c) => [c.order, c.index]),
    p.steps.map((s) => [s.order, s.index])
  );
  const placed = new Set();
  for (const c of m.cycles) {
    const u = p.units[c.index];
    const step = p.steps[c.order - 1];
    assert.ok(step.supportIndices.every((i) => placed.has(i)));
    assert.ok(c.duration > 0);
    assert.equal(c.hit, null);
    const first = sampleMotion(c, 0),
      last = sampleMotion(c, c.duration);
    assert.deepEqual(sampleMotion(c, -10), first);
    assert.deepEqual(sampleMotion(c, c.duration + 10), last);
    assert.equal(first.attached, false);
    assert.ok(first.loadX + u.l >= p.lengthCm - EPS);
    near(first.loadZ, 0, 'ready on dock');
    assert.equal(last.attached, false);
    near(last.loadX, canonicalX(p, u), 'final distance from end wall');
    near(last.loadY, u.y, 'final transverse placement');
    near(last.loadZ, u.z, 'final bottom elevation');
    assert.ok(last.x - m.settings.forkLengthCm >= p.lengthCm - EPS, 'forks must clear the doors');
    const times = new Set();
    let at = 0;
    for (const phase of c.phases) {
      near(phase.start, at, 'gap in one cycle');
      assert.ok(phase.end >= phase.start);
      at = phase.end;
      times.add(phase.start);
      times.add((phase.start + phase.end) / 2);
      times.add(phase.end);
    }
    near(at, c.duration, 'cycle duration');
    for (let j = 0; j < 24; j++) times.add((c.duration * j) / 24);
    let held = false,
      dropped = false,
      highest = 0;
    const frames = [...times].sort((a, b) => a - b).map((t) => [t, sampleMotion(c, t)]);
    for (const [, s] of frames) {
      assert.ok([s.x, s.y, s.z, s.shift, s.loadX, s.loadY, s.loadZ].every(Number.isFinite));
      assert.ok(Math.abs(s.shift) <= m.settings.shiftCm + EPS);
      assert.ok(s.z <= m.settings.liftHeightCm + EPS);
      if (s.attached) {
        assert.equal(dropped, false, 'only one pickup per delivery');
        held = true;
        highest = Math.max(highest, s.loadZ);
        near(s.x, s.loadX + u.l, 'load must follow truck');
        near(s.y + s.shift, s.loadY + u.w / 2, 'carriage must carry load center');
      } else if (held) {
        dropped = true;
        near(s.loadX, last.loadX, 'cargo followed withdrawing fork along X');
        near(s.loadY, last.loadY, 'cargo followed sideways movement');
        near(s.loadZ, last.loadZ, 'cargo followed lowering forks');
      }
      // Independent check against the settled boxes. Face contact alone is valid.
      for (const i of placed) {
        const b = p.units[i];
        const x = canonicalX(p, b);
        const overlaps =
          s.loadX < x + b.l - EPS &&
          s.loadX + u.l > x + EPS &&
          s.loadY < b.y + b.w - EPS &&
          s.loadY + u.w > b.y + EPS &&
          s.loadZ < b.z + b.h - EPS &&
          s.loadZ + u.h > b.z + EPS;
        assert.ok(!overlaps, `moving piece ${u.index} clipped ${i} during ${s.phase}`);
      }
    }
    assert.ok(held && dropped);
    assert.ok(highest >= Math.max(m.settings.travelLiftCm, u.z) - EPS);
    // Scrubbing backwards and replaying must not rely on accumulated integration.
    for (const [t, s] of frames.reverse()) assert.deepEqual(sampleMotion(c, t), s);
    checkedCycles++;
    placed.add(c.index);
  }
  return m;
}
const regular = replay(rail());
assert.equal(regular.estimated, false);
const stack = replay(access(sea));
const flipped = replay(access(mirror(sea), { doorEnd: 'min' }));
for (const [i, c] of stack.cycles.entries()) {
  const mirrored = flipped.cycles[i];
  assert.equal(c.index, mirrored.index);
  near(c.duration, mirrored.duration, 'equivalent door trajectories');
  for (const f of [0, 0.25, 0.5, 0.75, 1]) {
    const a = sampleMotion(c, c.duration * f),
      b = sampleMotion(mirrored, mirrored.duration * f);
    for (const k of ['x', 'y', 'z', 'shift', 'loadX', 'loadY', 'loadZ']) near(a[k], b[k], k);
  }
}
const pair = [unit(155), unit(10)];
assert.deepEqual(
  replay(access(pair)).cycles.map((c) => c.index),
  [1, 0]
);
assert.deepEqual(
  replay(access(pair, { doorEnd: 'min' })).cycles.map((c) => c.index),
  [0, 1]
);
const offset = replay(access([unit(20, 1)], { truckWidthCm: 110 })).cycles[0];
assert.ok(offset.phases.some((p) => sampleMotion(offset, (p.start + p.end) / 2).shift < -6));
replay(access([unit(10, 15, 0, { lengthCm: 121, physicalLengthCm: 120 })]));
const incomplete = buildMotion(planLoadingAccess(box, pair));
assert.equal(incomplete.estimated, true);
assert.ok(incomplete.cycles.length);
for (const p of [
  access([]),
  access(pair, { capacityKg: 850 }),
  access(pair, { baseBlocked: true }),
  access([unit(20, 15, 0, { weightKg: null })]),
]) {
  assert.deepEqual(buildMotion(p).cycles, []);
}
function blocked(p) {
  const copy = structuredClone(p);
  const m = buildMotion(p);
  assert.deepEqual(p, copy);
  assert.equal(p.status, 'blocked');
  assert.equal(p.steps.length, 0);
  assert.ok(m.hit, JSON.stringify(p.issues));
  const c = m.cycles.at(-1);
  assert.ok(m.cycles.slice(0, -1).every((previous) => !previous.hit));
  assert.deepEqual(c.hit, m.hit);
  assert.ok(c.hit.part && c.hit.obstacle && c.hit.phase);
  near(c.hit.time, c.duration, 'simulation must end on first contact');
  const impact = sampleMotion(c, c.duration);
  assert.deepEqual(sampleMotion(c, c.duration + 30), impact);
  assert.deepEqual(buildMotion(p).hit, m.hit, 'repeatable contact');
  return { m, c, impact };
}
const tip = blocked(rail({ forkLengthCm: 130 }));
assert.equal(tip.c.index, 2);
assert.equal(tip.c.hit.otherIndex, 0);
const obstacle = rail().units[0];
near(tip.impact.x - 130, obstacle.x + obstacle.l, 'first fork contact');
const head = blocked(access([unit(100, 15, 0, { heightCm: 224 })]));
const truckTop = blocked(access([unit(100)], { truckHeightCm: 230 }));
const wall = blocked(access([unit(8)], { forkLengthCm: 130 }));
near(wall.impact.x, 130, 'fork cannot cross end wall');
assert.deepEqual([tip.m.hit.part, tip.m.hit.obstacle], ['fork', 'cargo']);
assert.deepEqual([head.m.hit.part, head.m.hit.obstacle], ['load', 'header']);
assert.deepEqual([truckTop.m.hit.part, truckTop.m.hit.obstacle], ['body', 'header']);
assert.deepEqual([wall.m.hit.part, wall.m.hit.obstacle], ['fork', 'end']);
const side = blocked(access([unit(100, 0.2, 0, { widthCm: 234.5 })]));
assert.deepEqual([side.m.hit.part, side.m.hit.obstacle], ['load', 'post']);

// The mast extends while the upper box is raised. Each box and the lowered
// vehicle fit the door individually. Check the actual moving combination.
const raised = [unit(469, 15, 0, { heightCm: 150 }), unit(469, 15, 150, { heightCm: 75 })];
for (const [p, doorEnd] of [
  [raised, 'max'],
  [mirror(raised), 'min'],
]) {
  const plan = access(p, { doorEnd });
  assert.ok(plan.issues.some((i) => i.code === 'motion' && i.severity === 'blocked'));
  assert.deepEqual(
    plan.interruptedSteps.map((s) => s.index),
    [0, 1]
  );
  const { m } = blocked(plan);
  assert.equal(m.diagnostic, true);
  assert.deepEqual([m.hit?.index, m.hit?.part, m.hit?.obstacle], [1, 'mast', 'header']);
  near(m.cycles.at(-1).duration, m.hit.time, 'mast stops on first contact');
}

const lowGap = replay(access([unit(100), unit(100, 15, 90)], { gapCm: 0.1, liftHeightCm: 90.1 }));
near(Math.max(...lowGap.cycles[1].phases.map((p) => p.b.z)), 90.1, 'fractional clearance at maximum lift');
const slim = access([unit(100, 60, 0, { widthCm: 15 })]);
assert.equal(slim.status, 'review');
assert.ok(slim.issues.some((i) => i.code === 'narrowFork' && i.index === 0));
assert.deepEqual(buildMotion(slim).cycles, []);
const fallback = planLoadingAccess(box, [unit(100, 10, 0, { widthCm: 65 })], { gapCm: 1 });
const preview = buildMotion(fallback);
assert.equal(preview.estimated, true);
assert.equal(preview.hit, null, 'estimated truck must use a centerline that clears the jamb');
const guess = access(raised, { truckHeightCm: null });
assert.equal(guess.status, 'review');
assert.equal(buildMotion(guess).estimated, true);
assert.ok(buildMotion(guess).hit, 'example truck may hit the lintel but cannot invalidate a real load plan');
// A thin obstacle crossed completely between two sampled positions must be
// found independently of FPS. A tangent is not a volume collision.
const a = [1000, 0, 0, 1002, 2, 2],
  b = [-1000, 0, 0, -998, 2, 2],
  thin = [12, 1, 1, 12.01, 2, 2];
near(sweepContact(a, b, thin), (1000 - 12.01) / 2000, 'thin obstruction on entry');
near(sweepContact(b, a, thin), 1010 / 2000, 'thin obstruction on exit');
assert.equal(sweepContact(a, b, [12, 0, 2, 12.01, 2, 3]), null);
assert.equal(sweepContact(a, b, [12, 2, 0, 12.01, 3, 2]), null);
assert.equal(sweepContact(a, a, a), 0);
near(sweepContact([1, 1, 0, 3, 3, 4], [1, 1, 0, 3, 3, 10], [0, 0, 7, 4, 4, 9]), 0.5, 'extending mast');
// Reproducible nonuniform cargo heights in shuffled input order, two lanes,
// mixed single/double layers, both entrance directions.
let seed = 7780799;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let run = 0; run < 20; run++) {
  const batch = [];
  for (let column = 0; column < 4; column++) {
    const x = 12 + column * 135;
    for (const y of [12, 120]) {
      const heightCm = 75 + Math.floor(20 * random());
      batch.push(unit(x, y, 0, { heightCm }));
      if (column > 0 && column < 3 && random() < 0.5) batch.push(unit(x, y, heightCm));
    }
  }
  for (let i = batch.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [batch[i], batch[j]] = [batch[j], batch[i]];
  }
  for (const doorEnd of ['max', 'min']) replay(access(batch, { doorEnd }));
}
console.log(
  'Forklift motion passed:',
  checkedCycles,
  'successful loading cycles, mirrored routes, scrub/replay, support and collision stops.'
);
