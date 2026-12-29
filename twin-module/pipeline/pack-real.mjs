// Run the project's LATEST packing worker (海运自动调载版, frontend/src/workers/packingWorker.js) in Node
// on a scenario from the project's own test suite (output/LP-装箱复核-20261228/new-suite-20261229/new-suite-cases.json)
// and write the raw calculation result to realdata/pack-result.json.
//
//   node tools/pack-real.mjs                         -> default case gp20x2-full-96 (40HQ evaluation, 96 件)
//   node tools/pack-real.mjs hq40-long-87            -> another case id
//   LP_SRC=<frontend dir> node tools/pack-real.mjs   -> point to another frontend source (default: tmp/lp-bind-release/frontend)
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const PROJ = 'C:/Users/ASUS/Documents/ThirtyPartyShippmentTracking';
const SRC = process.env.LP_SRC || (PROJ + '/tmp/lp-bind-release/frontend'); // 最新装箱源码（2026-12-29 海运自动调载）
const SUITE = PROJ + '/output/LP-装箱复核-20261228/new-suite-20261229/new-suite-cases.json';
const CASE_ID = process.argv[2] || 'gp20x2-full-96';

const { calculate } = await import(pathToFileURL(SRC + '/src/workers/packingWorker.js').href);
const { cloneDefaultContainers } = await import(pathToFileURL(SRC + '/src/services/localData.js').href);

const cases = JSON.parse(readFileSync(SUITE, 'utf8'));
const cdef = cases.find(c => c.id === CASE_ID);
if (!cdef) { console.error('case not found:', CASE_ID, '| available:', cases.map(c => c.id).join(', ')); process.exit(1); }

const all = cloneDefaultContainers();
const byId = new Map(all.map(c => [c.id, c]));
const containers = cdef.containers.map(id => byId.get(id)).filter(Boolean);
const cargos = cdef.cargos.map(c => ({ ...c }));

// same request shape as the project's own run-suite.mjs (new-suite-20261229)
const gap = cdef.gap ?? 1;
const request = {
  cargos,
  containers,
  globalGapCm: gap,
  utilizationPercent: 90,
  supportRatioPercent: 80,
  nonStackSupportRatioPercent: 98.5,
  accessSettings: { doorEnd: 'max' },
  optimizationGoal: cdef.goal || 'overall',
  searchMode: cdef.mode || 'standard'
};

const t0 = Date.now();
let res;
try { res = calculate(request, {}); } catch (e) { console.log('CALC ERROR', e && e.stack || e); process.exit(1); }
console.log('case', CASE_ID, '| done in', Date.now() - t0, 'ms | best:', res.bestContainerId);

const summary = (res.evaluations || []).map(e => ({
  id: e.container.id, fit: e.fitStatus, boxes: e.boxes, fill: +(e.firstBoxFillPercent || 0).toFixed(2), avg: +(e.averageFillPercent || 0).toFixed(2),
  wt: e.totalWeightKg, perBox: (e.packedBoxes || []).map(b => (b.placed || []).length),
  bal: (e.packedBoxes || []).map(b => b.balanceValidation ? (b.balanceValidation.valid ? 'valid' : 'invalid') : null)
}));
console.log(JSON.stringify(summary));

writeFileSync('realdata/pack-result.json', JSON.stringify(res));
writeFileSync('realdata/pack-case.json', JSON.stringify({ id: cdef.id, group: cdef.group, desc: cdef.desc, cargos: cdef.cargos, containers: cdef.containers }));
