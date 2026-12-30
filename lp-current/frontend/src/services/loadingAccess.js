import { cargoConstraintFlags } from '../utils/cargoConstraints.js';

// Straight entry through one end door. Positions and dimensions in cm, weights in kg.
// The drawing keeps the original coordinates. Only the reachability calculation
// mirrors X, so depth always increases from the closed wall toward the door.
const EPS = 1e-6;
// Scope the quadratic precedence graph to one cabinet. Dense carton loads
// are checked individually even when the packing search used groups.
const MAX_PIECES = 3000;
const num = (x) =>
  (typeof x === 'number' || (typeof x === 'string' && x.trim())) && Number.isFinite(+x) ? +x : null;
const positive = (x) => num(x) > 0;
const cap = (x, min, max) => Math.min(max, Math.max(min, x));
const span = (a, b, c, d) => Math.min(b, d) - Math.max(a, c);
const keys = [
  'truckWidthCm',
  'truckHeightCm',
  'truckLengthCm',
  'capacityKg',
  'liftHeightCm',
  'travelLiftCm',
  'sideClearanceCm',
  'forkLengthCm',
  'shiftCm',
];
export const defaultAccessSettings = () => ({ doorEnd: 'max' });

function piece(item, index, cargos, flags) {
  const src = cargos?.[item.cargoIndex] ?? {};
  const rules = flags?.[item.cargoIndex];
  const noRotate = item.noRotate === true || item.rotatable === false || rules?.noRotate === true;
  const size = (k) => num(item['physical' + k + 'Cm'] ?? item[k.toLowerCase() + 'Cm']);
  const coord = (axis, n, k) => {
    const p = item['physical' + axis + 'Cm'];
    if (p != null) return num(p);
    const position = num(item[axis.toLowerCase() + 'Cm']);
    return position === null ? null : position + (k ? Math.max(0, (num(item[k + 'Cm']) ?? n) - n) / 2 : 0);
  };
  const l = size('Length'),
    w = size('Width'),
    h = size('Height');
  return {
    index,
    x: coord('X', l, 'length'),
    y: coord('Y', w, 'width'),
    z: coord('Z', h),
    l,
    w,
    h,
    weightKg: num(item.weightKg),
    name: item.name || src.name || item.cargoId || '',
    color: item.color || src.color || '#3378be',
    cargoNo: item.cargoNo ?? (num(item.cargoIndex) !== null ? Number(item.cargoIndex) + 1 : null),
    noRotate,
    keepUpright: noRotate || item.keepUpright === true || rules?.keepUpright === true,
    nonStack: item.nonStack === true || rules?.nonStack === true || item.type === 'nonstack',
    upstream: num(item.loadingOrder ?? item.loadOrder),
    unitKey: item.unitKey,
    count: item.groupQuantity == null ? 1 : num(item.groupQuantity),
  };
}

export function planLoadingAccess(container, placements, options = {}) {
  const box = container ?? {};
  const L = num(box.lengthCm),
    W = num(box.widthCm),
    H = num(box.heightCm);
  const doorEnd = options.doorEnd === 'min' ? 'min' : 'max';
  const minDoor = /^(20|40)(gp|hq)$/i.test(box.id || '') || /^45hq$/i.test(box.id || '');
  const high = /hq$/i.test(box.id || '');
  const settings = { doorEnd };
  // A map supersedes the active form's fields. An unmeasured cabinet must
  // fall back to its own spec, not the opening on the currently visible tab.
  const doors = options.doorsByContainer;
  const door = doors != null
    ? (box.id != null && Object.hasOwn(doors, box.id) ? doors[box.id] : null)
    : (!options.doorContainerId || options.doorContainerId === box.id ? options : null);
  const validList = Array.isArray(placements);
  const rows = validList && placements.length <= MAX_PIECES ? Array.from(placements) : [];
  const gaps = rows.map((x) => num(x?.horizontalGapCm)).filter((x) => x !== null);
  const gap = Math.max(0, num(options.gapCm ?? box.gapCm) ?? 0, ...gaps);
  const issues = [],
    seen = new Set();
  let blocked = false,
    review = false;
  function flag(code, index, otherIndex, stop = false, measurement) {
    if (stop) blocked = true;
    else review = true;
    // One example of each reason. Keep hard failures ahead of advisory checks.
    if (seen.has(code)) return;
    seen.add(code);
    const item = { code, index, otherIndex, ...measurement, severity: stop ? 'blocked' : 'review' };
    if (stop) issues.unshift(item);
    else issues.push(item);
  }
  const hard = (code, index, otherIndex) => flag(code, index, otherIndex, true);
  const exceeded = (code, index, required, available, unit = 'cm') =>
    flag(code, index, undefined, true, { required, available, unit });
  const option = (key, source = options) => {
    const v = source?.[key];
    if (v == null || v === '') return null;
    if (!positive(v) && !(key === 'shiftCm' && num(v) === 0)) hard('invalidSettings');
    return num(v);
  };
  const ownW = option('doorWidthCm', door) ?? num(box.doorWidthCm);
  const ownH = option('doorHeightCm', door) ?? num(box.doorHeightCm);
  const doorW = ownW ?? (minDoor ? Math.min(W, 233.7) : W);
  const doorH = ownH ?? (minDoor ? Math.min(H, high ? 256.5 : 226.1) : H);
  const flags = Array.isArray(options.cargos) && rows.length ? options.cargos.map(cargoConstraintFlags) : null;
  const units = rows.map((u, i) => piece(u ?? {}, i, options.cargos, flags));
  const result = (steps = []) => ({
    status: blocked ? 'blocked' : review ? 'review' : 'pass',
    issues,
    units,
    steps: blocked ? [] : steps,
    lengthCm: L,
    widthCm: W,
    heightCm: H,
    doorEnd,
    doorWidthCm: doorW,
    doorHeightCm: doorH,
    settings,
    gapCm: gap,
  });
  if (options.estimated) flag('estimated');
  if (options.baseBlocked || options.balanceSeverity === 'red') hard('baseBlocked');
  else if (options.exemptOutsideLimits) flag('balanceExemption');
  else if (options.balanceSeverity === 'yellow') flag('balance');
  if (!validList && placements != null) {
    hard('geometry');
    return result();
  }
  if (!placements?.length) {
    flag('empty');
    return result();
  }
  if (placements.length > MAX_PIECES) {
    flag('batch');
    return result();
  }
  if (
    ![L, W, H, doorW, doorH].every(positive) ||
    (options.doorEnd && !['max', 'min'].includes(options.doorEnd))
  ) {
    hard('dimensions');
    return result();
  }
  const unitKeys = new Set();
  let totalKg = 0;
  for (const u of units) {
    const key = u.unitKey;
    if (key != null && key !== '') {
      if (unitKeys.has(key)) hard('duplicate', u.index);
      unitKeys.add(key);
    }
    if (![u.x, u.y, u.z].every(Number.isFinite) || ![u.l, u.w, u.h].every(positive)) hard('geometry', u.index);
    if (!(u.weightKg > 0)) hard('weight', u.index);
    totalKg += u.weightKg;
    const pose = rows[u.index]?.orientationKey;
    if (pose && ((u.noRotate && pose !== 'LWH') || (u.keepUpright && !['LWH', 'WLH'].includes(pose))))
      hard('orientation', u.index);
  }
  if (box.payloadKg != null && box.payloadKg !== '' && !positive(box.payloadKg)) hard('invalidPayload');
  if (positive(box.payloadKg) && totalKg > Number(box.payloadKg) + EPS)
    exceeded('payload', undefined, totalKg, Number(box.payloadKg), 'kg');
  if (blocked) return result();
  if (
    ['flat-rack', 'tank', 'open-top', 'garment', 'platform'].includes(String(box.visualKind).toLowerCase()) ||
    ['FR', 'OT', 'TANK', 'GARMENT', 'PLATFORM'].includes(String(box.equipmentClass).trim().toUpperCase()) ||
    box.ignoreHeightLimit === true ||
    /(?:^|\d|[-_ ])(?:fr|ot|tank|garment)$/i.test(box.id || '')
  ) {
    flag('special');
    return result();
  }
  if (units.some((u) => u.count !== 1)) {
    flag('grouped');
    return result();
  }
  if (options.referenceDoor && ownW && ownH) flag('referenceDoor');
  if (!ownW || !ownH) flag(minDoor ? 'referenceDoor' : 'unknownDoor');
  if (gap <= 0) flag('gap');
  for (const key of keys) settings[key] = option(key);
  if (keys.some((k) => settings[k] === null)) flag('equipment');
  settings.approachCm = option('approachCm');
  settings.doorReserveCm = option('doorReserveCm');
  if (settings.approachCm === null) flag('approach');
  const {
    truckWidthCm: tw,
    truckHeightCm: th,
    truckLengthCm: tl,
    capacityKg: capacity,
    liftHeightCm: lift,
    travelLiftCm: carry,
    sideClearanceCm: clearance,
    forkLengthCm: fork,
    shiftCm: shift,
  } = settings;
  const opening = Math.min(W, doorW),
    headroom = Math.min(H, doorH);
  const side = clearance ?? 0;
  const radius = tw !== null ? tw / 2 + side : 0;
  if (2 * radius > opening + EPS) exceeded('truckWidth', undefined, 2 * radius, opening);
  if (th !== null && th > headroom + EPS) exceeded('truckHeight', undefined, th, headroom);
  if (lift !== null && carry !== null && carry > lift + EPS) hard('lift');
  if (blocked) return result();
  const doorStart = (W - opening) / 2;
  const wallX = (u) => (doorEnd === 'max' ? u.x : L - u.x - u.l);
  const movement = [];
  const stack = units.some((u) => u.z > EPS);
  const predecessors = units.map(() => 0),
    edges = units.map(() => []);
  const before = (a, b) => {
    edges[a].push(b);
    predecessors[b]++;
  };
  // Truck stays on a straight line; the carriage can only shift within its
  // configured stroke. Approach through the centered aperture, then align.
  for (const u of units) {
    const { index: i, y, z, w, l, h } = u;
    const x = wallX(u);
    if (Math.min(x, y, z) < -EPS || x + l > L + EPS || y + w > W + EPS || z + h > H + EPS) hard('outside', i);
    if (settings.doorReserveCm !== null && L - x - l + EPS < settings.doorReserveCm)
      exceeded('doorReserve', i, settings.doorReserveCm, L - x - l);
    if (capacity !== null && u.weightKg > capacity) exceeded('capacity', i, u.weightKg, capacity, 'kg');
    if (w + gap > opening + EPS) exceeded('doorWidth', i, w + gap, opening);
    if (h + Math.max(gap, carry ?? 0) > headroom + EPS)
      exceeded('doorHeight', i, h + Math.max(gap, carry ?? 0), headroom);
    const level = z > EPS ? z + gap : 0;
    if (lift !== null && level > lift + EPS) exceeded('lift', i, level, lift);
    if (level + h > H + EPS) hard('roof', i);
    if (z > EPS && (level + h > headroom + EPS || x + 2 * l > L + EPS)) flag('stackAtDoor', i);
    const outside = tl !== null ? tl + Math.max(l, fork ?? 0) : null;
    if (settings.approachCm !== null && outside !== null && outside > settings.approachCm + EPS)
      exceeded('staging', i, outside, settings.approachCm);
    const overhang = Math.max(0, (fork ?? 0) - l);
    if (overhang > x + EPS) hard('forkWall', i);
    if (fork !== null && fork < l - EPS) flag('forkSupport', i);
    const target = y + w / 2;
    const entry = cap(target, doorStart + (w + gap) / 2, W - doorStart - (w + gap) / 2);
    // Minimize the larger of the two carriage strokes about the same
    // straight truck centerline. Prefer zero final offset when feasible.
    const center = (y) => cap(y, doorStart + radius, W - doorStart - radius);
    let truckY = center(target);
    if (shift !== null && Math.max(Math.abs(target - truckY), Math.abs(entry - truckY)) > shift + EPS)
      truckY = center((target + entry) / 2);
    const reach = Math.max(Math.abs(target - truckY), Math.abs(entry - truckY));
    if (Math.abs(target - entry) > EPS && L - x - l < gap - EPS) flag('jamb', i);
    if (shift !== null && reach > shift + EPS) exceeded('sideShift', i, reach, shift);
    else if (shift === null && reach > EPS) flag('confirmShift', i);
    const y0 = Math.min(y, entry - w / 2),
      y1 = Math.max(y + w, entry + w / 2);
    const truck0 = truckY - radius,
      truck1 = truckY + radius;
    movement.push({
      index: i,
      x,
      front: x + l,
      truckYCm: truckY,
      entryYCm: entry,
      sideShiftCm: target - truckY,
      y0,
      y1,
      truck0,
      truck1,
      tip: x - overhang,
      pathY0: Math.min(y0, truck0),
      pathY1: Math.max(y1, truck1),
      travelZCm: carry,
      supportIndices: [],
      distanceCm: L - x - l,
      outsideLengthCm: outside,
    });
  }
  if (blocked) return result();
  // Recheck area on physical footprints. Saved reports need not retain
  // the worker's original support verdict. Keep the worker's ranges.
  const supportLimit = (prefix, minimum, fallback) => {
    for (const src of [options.supportSettings, options, box.supportSettings]) {
      const percentage = num(src?.[prefix + 'RatioPercent'] ?? src?.[prefix + 'Percent']);
      if (percentage !== null) return cap(percentage / 100, minimum, 1);
      const ratio = num(src?.[prefix + 'Ratio']);
      if (ratio !== null) return cap(ratio, minimum, 1);
    }
    return fallback;
  };
  const support = supportLimit('support', 0.5, 0.8);
  const delicate = supportLimit('nonStackSupport', 0.8, 0.985);
  // At final insertion the truck body may occupy the full space between the
  // load's near face and the threshold. Its withdrawal sweeps the same lane.
  // A blocker must be loaded later. Contradictory precedence means no schedule
  // within this straight-line model. No lifting over unrelated loads is assumed.
  for (const a of units) {
    const i = a.index,
      m = movement[i];
    let area = 0;
    for (const b of units) {
      const j = b.index;
      if (i === j) continue;
      const n = movement[j];
      const dx = span(m.x, m.front, n.x, n.front);
      const dy = span(a.y, a.y + a.w, b.y, b.y + b.w);
      const overlaps = dx > EPS && dy > EPS;
      if (
        gap > 0 &&
        dx > EPS - gap &&
        dy > EPS - gap &&
        !overlaps &&
        span(a.z, a.z + a.h, b.z, b.z + b.h) > EPS
      )
        flag('tightGap', i, j);
      if (overlaps) {
        if (span(a.z, a.z + a.h, b.z, b.z + b.h) > EPS) hard('collision', i, j);
        if (b.z + b.h <= a.z + EPS) {
          if (b.nonStack) hard('noTop', i, j);
          if (Math.abs(a.z - b.z - b.h) <= EPS) {
            area += dx * dy;
            m.supportIndices.push(j);
            before(j, i);
          }
        }
      }
      const blocksBody =
        radius > 0 &&
        n.front > m.front + EPS &&
        span(m.truck0, m.truck1, b.y, b.y + b.w) > EPS &&
        (th === null || b.z < th - EPS);
      // Once engaged, forks protruding past this unit can hit cargo deeper in the box.
      const blocksTips =
        m.tip < m.x - EPS &&
        span(m.tip, m.x, n.x, n.front) > EPS &&
        span(m.y0, m.y1, b.y, b.y + b.w) > EPS &&
        b.z <= a.z + EPS &&
        b.z + b.h > a.z + EPS;
      const underneath = overlaps && b.z + b.h <= a.z + EPS;
      const blocksLoad =
        !underneath &&
        n.front > m.x + EPS &&
        span(m.y0, m.y1, b.y, b.y + b.w) > EPS &&
        b.z < Math.max(a.z + gap, carry ?? 0) + a.h - EPS;
      if (blocksLoad || blocksBody || blocksTips) before(i, j);
    }
    if (a.z > EPS) {
      const required = a.nonStack ? delicate : support;
      if (!area) hard('floating', i);
      else if (area + EPS < a.l * a.w * required)
        exceeded('supportLimit', i, required * 100, 100 * area / (a.l * a.w), '%');
      else if (area < a.l * a.w - EPS * Math.max(a.l, a.w)) flag('support', i);
    }
    if (blocked) return result();
  }
  if (stack) flag('stack');
  const source = units.filter((u) => u.upstream !== null);
  const ranked =
    source.length === units.length &&
    new Set(source.map((u) => u.upstream)).size === units.length &&
    source.every((u) => Number.isInteger(u.upstream) && u.upstream > 0);
  if (source.length && !ranked) flag('partialOrder');
  const priority = (i, j) =>
    (ranked ? units[i].upstream - units[j].upstream : 0) ||
    movement[i].x - movement[j].x ||
    units[i].z - units[j].z ||
    units[i].y - units[j].y ||
    i - j;
  const ready = [],
    steps = [];
  predecessors.forEach((n, i) => {
    if (n === 0) ready.push(i);
  });
  while (ready.length) {
    let pick = 0;
    for (let k = 1; k < ready.length; k++) if (priority(ready[k], ready[pick]) < 0) pick = k;
    const i = ready.splice(pick, 1)[0];
    steps.push({ ...movement[i], order: steps.length + 1 });
    for (const j of edges[i]) if (--predecessors[j] === 0) ready.push(j);
  }
  if (steps.length !== units.length) {
    // Follow the unfulfilled prerequisites until a genuine cycle is found.
    const prior = new Map();
    edges.forEach((list, source) => {
      if (predecessors[source] > 0) {
        for (const target of list) if (!prior.has(target)) prior.set(target, source);
      }
    });
    let at = predecessors.findIndex((v) => v > 0);
    const chain = new Set();
    while (!chain.has(at)) {
      chain.add(at);
      at = prior.get(at);
    }
    // Only the closed part of the chain represents a conflict. Report both
    // positions, and quantify a protruding fork if that is the limiting edge.
    const start = at;
    do {
      const from = prior.get(at);
      const m = movement[from];
      const space = m.x - movement[at].front;
      if (space >= -EPS && m.x - m.tip > space + EPS) {
        flag('cycle', from, at, true, {
          cause: 'forkInterference', required: m.x - m.tip, available: Math.max(0, space), unit: 'cm'
        });
        return result();
      }
      at = from;
    } while (at !== start);
    hard('cycle', prior.get(start), start);
    return result();
  }
  if (ranked && steps.some((s, k) => k && units[s.index].upstream < units[steps[k - 1].index].upstream))
    flag('orderConflict');
  return result(steps);
}
