// Export one evaluation of the real packing-worker result (realdata/pack-result.json) into a compact
// plan JSON (realdata/pack-plan.json) used by the twin page, the Blender scene builder and the video pipeline.
//   node tools/export-plan.mjs            -> pick 40HQ evaluation (PICK=40hq)
import { readFileSync, writeFileSync } from 'node:fs';

const PICK = process.argv[2] || process.env.PICK || '40hq';
const res = JSON.parse(readFileSync('realdata/pack-result.json', 'utf8'));
const meta = JSON.parse(readFileSync('realdata/pack-case.json', 'utf8'));
const ev = res.evaluations.find(e => e.container.id === PICK);
if (!ev) { console.error('no evaluation for', PICK, '| have:', res.evaluations.map(e => e.container.id).join(', ')); process.exit(1); }
const c = ev.container;
const box = ev.packedBoxes[0];
const placed = box.placed || [];
const COLORS = ['#2a9d8f', '#3b82f6', '#f97316', '#a855f7', '#eab308', '#ec4899'];
const TYPE_LABEL = { pallet: 'pallet', normal: 'normal', nonstack: 'nonstack' };

const items = placed.map((q, i) => ({
  i,
  cargoId: q.cargoId,
  name: q.name,
  type: q.type,
  x: +(q.physicalXCm / 100).toFixed(4),   // along container length
  y: +(q.physicalYCm / 100).toFixed(4),   // along container width
  z: +(q.physicalZCm / 100).toFixed(4),   // height, up
  w: +(q.physicalLengthCm / 100).toFixed(4),
  h: +(q.physicalWidthCm / 100).toFixed(4),
  d: +(q.physicalHeightCm / 100).toFixed(4),
  wt: q.weightKg
}));

const vol = items.reduce((s, it) => s + it.w * it.h * it.d, 0);
const wt = items.reduce((s, it) => s + it.wt, 0);
const boxVol = (c.lengthCm * c.widthCm * c.heightCm) / 1e6;

const cargos = meta.cargos.map((cg, i) => ({
  id: cg.id, name: cg.name, type: cg.type || 'normal', color: COLORS[i % COLORS.length],
  lengthCm: cg.lengthCm, widthCm: cg.widthCm, heightCm: cg.heightCm, weightKg: cg.weightKg, quantity: cg.quantity,
  placed: items.filter(it => it.cargoId === cg.id).length,
  dimM: [cg.lengthCm / 100, cg.widthCm / 100, cg.heightCm / 100]
}));

const bv = box.balanceValidation || null;
const plan = {
  source: 'LogisticsPlus 最新装箱算法（海运自动调载版 · 2026-12-29）frontend/src/workers/packingWorker.js · calculate()',
  case: { id: meta.id, group: meta.group, desc: meta.desc },
  generatedAt: new Date().toISOString(),
  request: { utilizationPercent: 90, globalGapCm: 1, optimizationGoal: 'overall', note: '项目自测用例 ' + meta.id + ' 的 40HQ 评估结果（与项目 run-suite 结果一致）' },
  container: { id: c.id, name: c.name, L: +(c.lengthCm / 100).toFixed(4), W: +(c.widthCm / 100).toFixed(4), H: +(c.heightCm / 100).toFixed(4), payloadKg: c.payloadKg },
  cargos,
  evaluation: {
    fitStatus: ev.fitStatus,
    boxes: ev.boxes,
    firstBoxFillPercent: +ev.firstBoxFillPercent.toFixed(2),
    totalWeightKg: ev.totalWeightKg,
    totalRawVolumeM3: +ev.totalRawVolumeM3.toFixed(2),
    utilOverall: res.evaluations.find(e => e.container.id === PICK)?.volumeUtilization?.overallPercent ?? null
  },
  box: {
    placedCount: placed.length,
    unplacedCount: (box.unplacedUnitKeys || []).length,
    strategy: box.strategyName || box.strategyId || '',
    balance: bv ? {
      severity: bv.severity || (bv.valid ? 'valid' : 'invalid'),
      center: bv.center || null,
      offset: bv.offset || null,
      loads: bv.loads || null
    } : null
  },
  items
};

writeFileSync('realdata/pack-plan.json', JSON.stringify(plan));
console.log('case', meta.id, '-> pick', PICK, '| items', items.length, '| vol', vol.toFixed(2), 'm3 /', boxVol.toFixed(2), '=', (vol / boxVol * 100).toFixed(1) + '%', '| wt', wt,
  '| worker fill%', plan.evaluation.firstBoxFillPercent, '| balance', plan.box.balance ? plan.box.balance.severity : 'n/a', '| box', plan.container.L, plan.container.W, plan.container.H);
