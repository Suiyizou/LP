import { calculate } from '../src/workers/packingWorker.js';
import { railRow, railEquipment, prepareRailPlan, auditRailPlan } from '../src/services/railPlan.js';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
let seed = 1216;
const random = (n) => (seed = (seed * 16807) % 2147483647) % n;
const results = [];
for (let i = 0; i < 80; i++) {
  const inputs = Array.from({ length: 2 + random(4) }, () => [
    60 + random(135),
    51 + random(65),
    90 + random(90),
    500 + random(2700),
    1 + random(4),
  ]);
  const rows = inputs.map(([lengthCm, widthCm, heightCm, weightKg, quantity], j) =>
    railRow(
      {
        name: 'Item ' + (j + 1),
        lengthCm,
        widthCm,
        heightCm,
        weightKg,
        quantity,
        noRotate: (i + j) % 4 === 0,
        nonStack: (i + j) % 3 === 1,
      },
      j
    )
  );
  const box = { ...railEquipment(['20gp', '40gp', '40hq'][i % 3]), gapCm: [1, 1.5, 2][random(3)] };
  const p = prepareRailPlan(box, rows);
  const r = p.problems.length ? null : calculate(p.payload).evaluations[0];
  const a = r ? auditRailPlan(p, r) : { pass: false, issues: p.problems, units: [] };
  if (r) assert.equal(a.pass, r.feasible, '#' + i + JSON.stringify(a.issues));
  if (a.pass) {
    assert.equal(a.units.length, p.quantity);
    for (const u of a.units) {
      const src = rows[u.cargoIndex];
      assert.equal(src.heightCm, u.heightCm);
      if (src.noRotate) assert.equal(src.lengthCm, u.lengthCm);
      assert(u.widthCm + box.gapCm <= box.doorWidthCm && u.heightCm + box.gapCm <= box.doorHeightCm);
      assert(u.weightKg === src.weightKg);
    }
  }
  results.push({
    n: i + 1,
    type: box.id,
    gapCm: box.gapCm,
    rows,
    weightKg: p.totalKg,
    quantity: p.quantity,
    placed: a.units.length,
    verdict: a.pass ? 'pass' : a.issues.join('+'),
    balance: a.balance,
  });
}

const count = Object.create(null);
for (const row of results) count[row.verdict] = (count[row.verdict] || 0) + 1;
assert.equal(results.length, 80);
for (const kind of ['pass', 'lateral', 'overweight', 'incomplete']) assert.ok(count[kind] > 0, kind);
console.log('Rail presets with positive clearances, orientation and top-load restrictions:', count);
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(results, null, 2));
