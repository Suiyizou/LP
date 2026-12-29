import { fitsRailDoor } from '../utils/railDoor.js';
import { cargoConstraintFlags } from '../utils/cargoConstraints.js';
import { measureRailBalance, physicalRailUnit, exceedsRailCapacity } from '../utils/railBalance.js';

// ISO general-purpose footprints use published minimum clear dimensions, in cm.
// The national rail operator also uses wider domestic equipment. Never derive
// inside space, door or tare from the nominal outside dimensions of a wide box.
export const railSources = {
  rail: 'https://www.nra.gov.cn/ztzl/hy/khys/hwys/zxys/201601/t20160119_145994.shtml',
  iso: 'https://www.hapag-lloyd.com/content/dam/website/downloads/pdf/17038_Update_Container_Specification_engl_sRGB.pdf#page=4',
  series1: 'https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=09358C7CA8F225135F9DB974A643AB0C',
  series2: 'https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=58D5758A04A31B820ED24C8D3717F5A9',
};
export const railTypes = [
  {
    id: '20gp',
    outerMm: [6058, 2438, 2591],
    lengthCm: 589.8,
    widthCm: 235,
    heightCm: 235,
    doorWidthCm: 233.7,
    doorHeightCm: 226.1,
    grossKg: 30480,
    tareKg: 2200,
    payloadKg: 18000,
  },
  {
    id: '40gp',
    outerMm: [12192, 2438, 2591],
    lengthCm: 1202.9,
    widthCm: 235,
    heightCm: 235,
    doorWidthCm: 233.7,
    doorHeightCm: 226.1,
    grossKg: 30480,
    tareKg: 3750,
    payloadKg: 26000,
  },
  {
    id: '40hq',
    outerMm: [12192, 2438, 2896],
    lengthCm: 1202.9,
    widthCm: 235,
    heightCm: 266.7,
    doorWidthCm: 233.7,
    doorHeightCm: 256.5,
    grossKg: 30480,
    tareKg: 3900,
    payloadKg: 26000,
  },
  {
    id: '20wide',
    outerMm: [6058, 2550, 2896],
    lengthCm: '',
    widthCm: '',
    heightCm: '',
    doorWidthCm: '',
    doorHeightCm: '',
    grossKg: 35000,
    tareKg: '',
    payloadKg: '',
  },
];
export const railColors = ['#2167bd', '#d17924', '#187d8d', '#735eb3', '#b84452', '#576982'];

export function railEquipment(id = '40gp') {
  const box = railTypes.find((b) => b.id === id);
  if (!box) throw new RangeError('Unknown rail container');
  return {
    ...box,
    name: id.toUpperCase(),
    visualKind: id === '40hq' ? 'high-cube' : 'dry',
    outerMm: [...box.outerMm],
    spanMm: 10700,
    gapCm: 1,
  };
}

export function railRow(source = {}, index = 0) {
  const flags = cargoConstraintFlags(source);
  const qty = Number(source.quantity ?? 1);
  const hasTotal = source.totalWeightKg != null && source.totalWeightKg !== '';
  return {
    name: String(source.name ?? ''),
    quantity: qty,
    weightKg: hasTotal && qty > 0 ? Number(source.totalWeightKg) / qty : (source.weightKg ?? ''),
    lengthCm: source.lengthCm ?? '',
    widthCm: source.widthCm ?? '',
    heightCm: source.heightCm ?? '',
    nonStack: flags.nonStack,
    noRotate: flags.noRotate === true,
    type: source.type === 'pallet' || source.packageInfo?.handlingUnitType === 'pallet' ? 'pallet' : 'normal',
    color: railColors[index % railColors.length],
  };
}

const positive = (v) => Number.isFinite(v) && v > 0;
const dims = ['lengthCm', 'widthCm', 'heightCm'];
const numeric = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN);
const close = (a, b) => Math.abs(a - b) <= Number.EPSILON * 32 * Math.max(1, Math.abs(a), Math.abs(b));

export function prepareRailPlan(input, rows) {
  const box = { ...input };
  for (const k of [
    ...dims,
    'doorWidthCm',
    'doorHeightCm',
    'tareKg',
    'grossKg',
    'payloadKg',
    'spanMm',
    'gapCm',
  ])
    box[k] = numeric(box[k]);
  if (
    ![...dims, 'doorWidthCm', 'doorHeightCm', 'payloadKg', 'tareKg', 'grossKg', 'spanMm'].every((k) =>
      positive(box[k])
    ) ||
    box.tareKg >= box.grossKg ||
    !Number.isFinite(box.gapCm) ||
    box.gapCm < 0
  )
    return { error: 'equipment' };
  if (
    box.outerMm &&
    (box.lengthCm * 10 >= box.outerMm[0] ||
      box.widthCm * 10 >= box.outerMm[1] ||
      box.heightCm * 10 >= box.outerMm[2] ||
      box.doorWidthCm * 10 >= box.outerMm[1] ||
      box.doorHeightCm * 10 >= box.outerMm[2])
  )
    return { error: 'outside' };
  const rated = { ...box };
  box.payloadKg = Math.min(box.payloadKg, box.grossKg - box.tareKg);
  box.heightLimitCm = box.heightCm;
  box.ignoreHeightLimit = false;
  if (!rows.length) return { error: 'empty' };
  const cargos = [],
    problems = [];
  let totalKg = 0,
    quantity = 0,
    volume = 0;
  for (const [index, row] of rows.entries()) {
    const cargo = {
      ...row,
      id: 'rail-' + (index + 1),
      name: String(row.name || '').trim(),
      noRotate: cargoConstraintFlags(row).noRotate === true,
      keepUpright: true,
      loadRequirement: 'required',
    };
    for (const k of [...dims, 'weightKg', 'quantity']) cargo[k] = numeric(row[k]);
    if (
      !cargo.name ||
      ![...dims, 'weightKg', 'quantity'].every((k) => positive(cargo[k])) ||
      !Number.isSafeInteger(cargo.quantity)
    ) {
      return { error: 'invalid', line: index + 1 };
    }
    // Editing piece mass or quantity must never reuse a stale row total.
    delete cargo.totalWeightKg;
    const { lengthCm: l, widthCm: w, heightCm: h, weightKg: m, quantity: n } = cargo;
    const gap = box.gapCm;
    const fits = (length, width) =>
      length + gap <= box.lengthCm && width + gap <= box.widthCm && h <= box.heightCm;
    const throughDoor = (width) => fitsRailDoor(box, width, h);
    const straight = fits(l, w),
      turned = !cargo.noRotate && fits(w, l);
    if (!straight && !turned) problems.push(cargo.noRotate && fits(w, l) ? 'locked' : 'oversize');
    else if (!(straight && throughDoor(w)) && !(turned && throughDoor(l))) problems.push('doorBlocked');
    totalKg += m * n;
    volume += l * w * h * n;
    quantity += n;
    cargos.push(cargo);
  }
  if (!Number.isSafeInteger(quantity) || !positive(volume) || !positive(totalKg)) return { error: 'invalid' };
  if (exceedsRailCapacity(cargos, rated)) problems.push('overweight');
  if (
    volume > box.lengthCm * box.widthCm * box.heightCm &&
    !close(volume, box.lengthCm * box.widthCm * box.heightCm)
  )
    problems.push('volume');
  const payload = {
    containers: [box],
    cargos,
    globalGapCm: box.gapCm,
    utilizationPercent: 100,
    supportRatioPercent: 100,
    nonStackSupportRatioPercent: 100,
    searchMode: 'standard',
    balanceSettings: { profile: 'rail', spanMm: box.spanMm },
    loadingGoal: { mode: 'fixed-capacity', containerCount: 1, containerId: box.id },
  };
  return { payload, box, quantity, totalKg, volumeM3: volume / 1e6, problems: [...new Set(problems)] };
}

const spatialTolerance = 1e-7; // cm, exclusively for floating point contact between faces
function geometryOK(box, units) {
  const tol = spatialTolerance;
  // The solver reserves half the horizontal gap on either side of a piece.
  const margin = box.gapCm / 2;
  const support = new Map();
  const sweep = [...units].sort((a, b) => a.xCm - b.xCm);
  for (let i = 0; i < sweep.length; i++) {
    const a = sweep[i];
    const { xCm: x, yCm: y, zCm: z, lengthCm: l, widthCm: w, heightCm: h } = a;
    if (
      ![x, y, z].every(Number.isFinite) ||
      z < -tol ||
      Math.min(x, y) < margin - tol ||
      x + l + margin > box.lengthCm + tol ||
      y + w + margin > box.widthCm + tol ||
      z + h > box.heightCm + tol
    )
      return false;
    for (let j = i + 1; j < sweep.length && sweep[j].xCm < x + l + box.gapCm - tol; j++) {
      const b = sweep[j];
      const dy = Math.min(y + w, b.yCm + b.widthCm) - Math.max(y, b.yCm);
      if (dy + box.gapCm <= tol) continue;
      if (dy <= tol || b.xCm >= x + l - tol) {
        // Non-touching solids can still violate the requested horizontal clearance.
        if (Math.min(z + h, b.zCm + b.heightCm) - Math.max(z, b.zCm) > tol) return false;
        continue;
      }
      const low = z < b.zCm ? a : b,
        high = low === a ? b : a;
      const dz = high.zCm - low.zCm - low.heightCm;
      if (dz < -tol || low.nonStack) return false;
      if (Math.abs(dz) <= tol) {
        const dx = Math.min(x + l, b.xCm + b.lengthCm) - b.xCm;
        support.set(high, (support.get(high) || 0) + dx * dy);
      }
    }
  }
  return units.every((a) => a.zCm <= tol || (support.get(a) || 0) >= a.lengthCm * a.widthCm * (1 - 1e-8));
}

// Verify the delivered units, not a candidate's rounded summary or a sea-mode traffic light.
export function auditRailPlan(plan, evaluation, dxMm = 0, dyMm = 0) {
  if (!plan?.payload) return { pass: false, issues: [plan?.error || 'empty'], units: [] };
  const { box, quantity, totalKg, payload } = plan;
  const boxes = evaluation?.packedBoxes || [];
  const list = boxes[0]?.placed || [];
  const issues = new Set(plan.problems);
  const units = [],
    counts = payload.cargos.map(() => 0),
    keys = new Set();
  if (
    evaluation?.estimatedBoxes ||
    boxes.length !== 1 ||
    Number(evaluation?.boxes) !== 1 ||
    evaluation?.unloadedByCargo?.some((row) => Number(row.quantity) > 0) ||
    list.length !== quantity ||
    evaluation?.remainingUnitCountAfterDetailed > 0 ||
    (boxes[0]?.unplacedUnitKeys?.length || 0) > 0
  )
    issues.add('incomplete');
  if (evaluation?.fitStatus !== 'fit' && evaluation?.fitStatus !== 'balance-blocked')
    issues.add('incomplete');
  if (
    evaluation?.fitStatus === 'fit' &&
    (evaluation.feasible === false || evaluation.requiredFulfilled === false)
  )
    issues.add('incomplete');
  if (boxes[0]?.container?.id && boxes[0].container.id !== box.id) issues.add('incomplete');
  for (const dto of list) {
    const unit = physicalRailUnit(dto);
    const i = unit.cargoIndex,
      cargo = payload.cargos[i];
    if (
      !cargo ||
      !Number.isInteger(i) ||
      cargo.id !== unit.cargoId ||
      !unit.unitKey ||
      keys.has(unit.unitKey) ||
      !positive(unit.weightKg) ||
      !close(unit.weightKg, cargo.weightKg) ||
      !dims.every((k) => positive(unit[k])) ||
      !close(unit.heightCm, cargo.heightCm) ||
      !fitsRailDoor(box, unit.widthCm, unit.heightCm) ||
      !(
        (close(unit.lengthCm, cargo.lengthCm) && close(unit.widthCm, cargo.widthCm)) ||
        (!cargo.noRotate && close(unit.lengthCm, cargo.widthCm) && close(unit.widthCm, cargo.lengthCm))
      )
    ) {
      issues.add('mismatch');
      continue;
    }
    keys.add(unit.unitKey);
    counts[i]++;
    unit.nonStack = cargo.nonStack;
    unit.noRotate = cargo.noRotate;
    unit.color = cargo.color;
    unit.name = cargo.name;
    unit.xCm += dxMm / 10;
    unit.yCm += dyMm / 10;
    if (![dxMm, dyMm].every(Number.isFinite)) issues.add('geometry');
    unit.physicalXCm = unit.xCm;
    unit.physicalYCm = unit.yCm;
    units.push(unit);
  }
  if (counts.some((n, i) => n !== payload.cargos[i].quantity)) issues.add('incomplete');
  if (!geometryOK(box, units)) issues.add('geometry');
  const balance = measureRailBalance(box, units, box.spanMm);
  if (
    !balance.valid ||
    Math.abs(balance.totalKg - totalKg) > Number.EPSILON * Math.max(32, quantity * 2) * totalKg
  )
    issues.add('incomplete');
  if (balance.valid) {
    if (!balance.lateralOK) issues.add('lateral');
    if (!balance.halfOK) issues.add('half');
    if (!balance.bogieOK) issues.add('bogie');
  }
  return { pass: issues.size === 0 && balance.withinLimits, issues: [...issues], units, balance, counts };
}
