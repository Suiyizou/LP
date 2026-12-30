// Offline test suite. The web page always receives a verified workspace plan.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { resolve } from 'node:path';
const PROJ = resolve(import.meta.dirname,'../..');
const SRC = process.env.LP_SRC || resolve(PROJ,'lp-current/frontend');
mkdirSync('realdata',{recursive:true});
const SUITE = resolve(import.meta.dirname,'examples.json');
const CASE_ID = process.argv[2] || 'mixed-50';

const { calculate } = await import(pathToFileURL(SRC + '/src/workers/packingWorker.js').href);
const { cloneDefaultContainers } = await import(pathToFileURL(SRC + '/src/services/localData.js').href);

const cases = JSON.parse(readFileSync(SUITE, 'utf8'));
const cdef = cases.find(c => c.id === CASE_ID);
if (!cdef) { console.error('case not found:', CASE_ID, '| available:', cases.map(c => c.id).join(', ')); process.exit(1); }

const all = cloneDefaultContainers();
const byId = new Map(all.map(c => [c.id, c]));
const containers = cdef.containers.map(id => byId.get(id));
if(containers.some(c => !c))throw Error("Unknown container in "+CASE_ID);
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
  accessSettings: cdef.accessSettings || { doorEnd: 'max' },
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
writeFileSync('realdata/pack-case.json', JSON.stringify({ id: cdef.id, request, group: cdef.group, desc: cdef.desc, cargos: cdef.cargos, containers: cdef.containers }));
