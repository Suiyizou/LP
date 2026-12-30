// Independent physical checks retained from the 2026-12-29 selection review.
import { cloneDefaultContainers } from "../src/services/localData.js";
import { calculate } from "../src/workers/packingWorker.js";
import { planLoadingAccess } from "../src/services/loadingAccess.js";

export const EPS = 1e-4;
export const ALL_CONTAINERS = cloneDefaultContainers();
export const CONTAINER_BY_ID = new Map(ALL_CONTAINERS.map(c => [c.id, c]));

export function unitQty(u) {
  return Math.max(1, Math.floor(Number(u?.groupQuantity || 1)));
}
export function near(a, b, eps = EPS) {
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
}
export function containerDims(c) {
  return {
    L: Number(c.lengthCm), W: Number(c.widthCm),
    H: Number(c.heightLimitCm ?? c.heightCm),
    payload: Number(c.payloadKg)
  };
}

// Independent balance audit using placed physical coordinates.
function balanceOfBox(box, cont, cargos, gap) {
  const { L, W, H } = containerDims(cont);
  const units = box.placed.map(u => {
    const row = cargos[u.cargoIndex];
    const x = Number(u.physicalXCm), y = Number(u.physicalYCm), z = Number(u.physicalZCm);
    const l = Number(u.physicalLengthCm), w = Number(u.physicalWidthCm), h = Number(u.physicalHeightCm);
    return { x, y, z, l, w, h, m: Number(u.weightKg), nonStack: Boolean(u.nonStack), row };
  });
  const kg = units.reduce((s, u) => s + u.m, 0);
  if (!(kg > 0)) return { kg, severity: null, deviation: 0 };
  const center = axis => {
    const half = axis === "x" ? L / 2 : W / 2;
    const c = units.reduce((s, u) => s + (u[axis] + u[axis === "x" ? "l" : "w"] / 2) * u.m, 0) / kg;
    const side = 100 * units.reduce((s, u) => {
      const len = u[axis === "x" ? "l" : "w"];
      const a = u[axis];
      return s + u.m * Math.max(0, Math.min(1, (half - a) / len));
    }, 0) / kg;
    return { c, side };
  };
  const ax = center("x"), ay = center("y");
  const front = ax.side, left = ay.side;
  const lateralCm = Math.abs(ay.c - W / 2);
  const longitudinalPct = Math.abs(200 * ax.c / L - 100);
  const lateralPct = Math.abs(200 * ay.c / W - 100);
  const deviation = Math.max(
    Math.abs(2 * front - 100),
    Math.abs(2 * left - 100),
    longitudinalPct,
    lateralPct,
    5 * lateralCm / 8
  );
  const is40fr = /40fr/i.test(String(cont.id));
  const red = deviation > 5 + EPS || front > 60 + EPS || (is40fr && (100 - front) < 30 - EPS) || lateralCm > 8 + EPS;
  const yellow = !red && (deviation > 2.5 + EPS || front > 57.5 + EPS || (is40fr && (100 - front) < 32.5 - EPS));
  const computedSeverity = red ? "red" : yellow ? "yellow" : "green";
  return { kg, front, left, lateralCm, longitudinalPct, lateralPct, deviation, computedSeverity };
}

export function auditBox(box, cont, cargos, opts = {}) {
  const gap = Number(opts.gap ?? 1);
  const eps = EPS;
  const { L, W, H, payload } = containerDims(cont);
  const placed = box.placed || [];
  const errors = [], warnings = [];
  if (!placed.length) errors.push("empty-box");
  const counts = cargos.map(() => 0);
  const seenKeys = new Set();
  const positions = [];
  let sumWeight = 0, sumVolume = 0;
  for (let i = 0; i < placed.length; i++) {
    const u = placed[i];
    const row = cargos[u.cargoIndex];
    if (!row) { errors.push("unknown-cargoIndex:" + u.cargoIndex); continue; }
    if (seenKeys.has(u.unitKey)) errors.push("duplicate-unitKey:" + u.unitKey);
    seenKeys.add(u.unitKey);
    if (u.cargoId !== undefined && row.id !== undefined && String(u.cargoId) !== String(row.id)) errors.push("cargoId-mismatch:" + u.unitKey);
    const q = unitQty(u);
    counts[u.cargoIndex] += q;
    // flags / rule preservation
    if (row.keepUpright && !u.keepUpright) errors.push("keepUpright-lost:" + u.unitKey);
    if (row.noRotate && !u.noRotate) errors.push("noRotate-lost:" + u.unitKey);
    if (row.nonStack && !u.nonStack) errors.push("nonStack-lost:" + u.unitKey);
    if (row.type && u.type && row.type !== u.type) errors.push("type-changed:" + u.unitKey);
    const x = Number(u.physicalXCm), y = Number(u.physicalYCm), z = Number(u.physicalZCm);
    const l = Number(u.physicalLengthCm), w = Number(u.physicalWidthCm), h = Number(u.physicalHeightCm);
    if (![x, y, z, l, w, h].every(Number.isFinite)) { errors.push("nonfinite-coords:" + u.unitKey); continue; }
    if (x < gap / 2 - eps || y < gap / 2 - eps || z < -eps ||
        x + l > L - gap / 2 + eps || y + w > W - gap / 2 + eps || z + h > H + eps) {
      errors.push(`out-of-bounds:${u.unitKey}:(${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}) ${l}x${w}x${h} vs ${L}x${W}x${H}`);
    }
    const rawDims = [Number(row.lengthCm), Number(row.widthCm), Number(row.heightCm)];
    if (q === 1) {
      const a = [l, w, h].slice().sort((p, q2) => p - q2).join(",");
      const b = rawDims.slice().sort((p, q2) => p - q2).join(",");
      if (a !== b && !nearDims([l, w, h], rawDims)) errors.push(`dims-changed:${u.unitKey}:${a} vs ${b}`);
      if (row.keepUpright && !near(h, rawDims[2], 0.01)) errors.push(`upright-height:${u.unitKey}`);
      if (row.noRotate && (!near(l, rawDims[0], 0.01) || !near(w, rawDims[1], 0.01) || !near(h, rawDims[2], 0.01))) errors.push(`noRotate-orientation:${u.unitKey}`);
    } else {
      const unitVol = rawDims[0] * rawDims[1] * rawDims[2] * q / 1e6;
      if (!near(Number(u.volumeM3), unitVol, 0.01)) errors.push(`group-volume:${u.unitKey}:${u.volumeM3} vs ${unitVol}`);
    }
    const uw = Number(u.weightKg);
    sumWeight += uw;
    const vol = Number(u.volumeM3 ?? (rawDims[0] * rawDims[1] * rawDims[2] * q / 1e6));
    sumVolume += vol;
    positions.push({ u, row, x, y, z, l, w, h, m: uw, q });
  }
  // pair checks: collision / clearance / nonStack / support
  for (let i = 0; i < positions.length; i++) {
    const A = positions[i];
    const dx = (B) => Math.min(A.x + A.l, B.x + B.l) - Math.max(A.x, B.x);
    const dy = (B) => Math.min(A.y + A.w, B.y + B.w) - Math.max(A.y, B.y);
    const dz = (B) => Math.min(A.z + A.h, B.z + B.h) - Math.max(A.z, B.z);
    for (let j = i + 1; j < positions.length; j++) {
      const B = positions[j];
      const ox = dx(B), oy = dy(B), oz = dz(B);
      if (ox > eps && oy > eps && oz > eps) errors.push(`collision:${A.u.unitKey}/${B.u.unitKey}`);
      // vertical overlap more than touching: need horizontal clearance gap in one axis
      if (oz > eps && ox > -gap + eps && oy > -gap + eps) {
        errors.push(`clearance:${A.u.unitKey}/${B.u.unitKey} dx=${ox.toFixed(2)} dy=${oy.toFixed(2)}`);
      }
      // cannot stack on nonStack: A above B with support overlap
      if (A.z > eps && A.z > B.z + eps && Math.abs(A.z - (B.z + B.h)) <= eps && ox > eps && oy > eps && B.u.nonStack) {
        errors.push(`stack-on-nonStack:${A.u.unitKey} on ${B.u.unitKey}`);
      }
      if (B.z > eps && B.z > A.z + eps && Math.abs(B.z - (A.z + A.h)) <= eps && ox > eps && oy > eps && A.u.nonStack) {
        errors.push(`stack-on-nonStack:${B.u.unitKey} on ${A.u.unitKey}`);
      }
    }
    if (A.z > eps) {
      let support = 0;
      for (let j = 0; j < positions.length; j++) {
        if (j === i) continue;
        const B = positions[j];
        if (Math.abs(B.z + B.h - A.z) > eps) continue;
        const sx = Math.max(0, Math.min(A.x + A.l, B.x + B.l) - Math.max(A.x, B.x));
        const sy = Math.max(0, Math.min(A.y + A.w, B.y + B.w) - Math.max(A.y, B.y));
        if (sx > eps && sy > eps) support += sx * sy;
      }
      const ratio = support / (A.l * A.w);
      const target = A.u.nonStack ? 0.985 : 0.8;
      if (ratio + 1e-4 < target) errors.push(`support:${A.u.unitKey}:${ratio.toFixed(3)}<${target}`);
      // check center point is supported
      const cx = A.x + A.l / 2, cy = A.y + A.w / 2;
      const centerSupported = positions.some((B, j) => j !== i && Math.abs(B.z + B.h - A.z) <= eps &&
        cx >= B.x - eps && cx <= B.x + B.l + eps && cy >= B.y - eps && cy <= B.y + B.w + eps);
      if (!centerSupported) errors.push(`support-center:${A.u.unitKey}`);
    }
  }
  if (sumWeight > payload + 1e-4) errors.push(`payload:${sumWeight}>${payload}`);
  const bal = balanceOfBox(box, cont, cargos, gap);
  if (box.balanceValidation) {
    const sv = box.balanceValidation.severity;
    if (sv === "red") errors.push("reported-red-balance");
    if (bal.computedSeverity === "red" && sv !== "red") errors.push("audit-red-vs-reported-" + sv);
    if (sv === "green" && bal.computedSeverity !== "green" && bal.deviation > 2.5 + 0.02) warnings.push(`balance-grade-mismatch:reported=${sv},audit=${bal.computedSeverity},dev=${bal.deviation.toFixed(2)}`);
    if (sv === "yellow" && bal.deviation > 2.5) warnings.push(`balance-yellow:dev=${bal.deviation.toFixed(2)}`);
    if (box.balanceValidation.checks?.lightLoadSearchMode) errors.push("lightLoadSearchMode-true");
  } else {
    warnings.push("no-balanceValidation");
  }
  if (bal.computedSeverity === "red") errors.push(`audit-balance-red:dev=${bal.deviation.toFixed(2)},front=${bal.front.toFixed(2)},lat=${bal.lateralCm.toFixed(2)}`);
  // access
  let access = null, accessSteps = 0;
  try {
    access = planLoadingAccess(cont, placed, { gapCm: gap, doorEnd: "max", cargos });
    accessSteps = access.steps?.length || 0;
    const special = access.issues?.some(i => i.code === "special") || /^(20|40)(fr|ot)$/.test(String(cont.id));
    if (access.status === "blocked") errors.push("access-blocked:" + (access.issues || []).map(i => i.code).join(","));
    if (!special && accessSteps < placed.length && access.status !== "unknown") warnings.push(`access-steps:${accessSteps}<${placed.length}`);
  } catch (e) {
    warnings.push("access-error:" + e.message);
  }
  return {
    id: cont.id,
    placed: placed.length,
    quantity: counts.reduce((s, n) => s + n, 0),
    weightKg: sumWeight,
    volumeM3: sumVolume,
    capacityM3: L * W * H / 1e6,
    utilPct: L * W * H > 0 ? 100 * sumVolume / (L * W * H / 1e6) : 0,
    balanceSeverity: box.balanceValidation?.severity || null,
    auditBalance: bal,
    accessStatus: access?.status || null,
    accessSteps,
    errors, warnings
  };
}
function nearDims(a, b) {
  const x = a.slice().sort((p, q) => p - q), y = b.slice().sort((p, q) => p - q);
  return x.every((v, i) => Math.abs(v - y[i]) <= 0.02);
}

export function auditEvaluation(e, cargos, allowedIds, opts = {}) {
  const gap = Number(opts.gap ?? 1);
  const boxes = [];
  const errors = [], warnings = [];
  const allowed = new Set(allowedIds);
  const counts = cargos.map(() => 0);
  if (!e) return { ok: false, errors: ["no-evaluation"], warnings, boxes, ids: [], loadedQty: 0 };
  if (!e.packedBoxes?.length) errors.push("no-packedBoxes");
  if (opts.requireFull && e.fitStatus !== "fit") errors.push("fitStatus:" + e.fitStatus);
  if (opts.maxBoxes != null && e.packedBoxes.length > opts.maxBoxes) errors.push(`boxes ${e.packedBoxes.length}>${opts.maxBoxes}`);
  for (const b of e.packedBoxes || []) {
    const cont = b.container || e.container;
    if (!cont || !allowed.has(cont.id)) errors.push("container-not-allowed:" + cont?.id);
    const aud = auditBox(b, cont, cargos, { gap });
    boxes.push(aud);
    errors.push(...aud.errors.map(s => `${cont?.id}:${s}`));
    warnings.push(...aud.warnings.map(s => `${cont?.id}:${s}`));
    for (const u of b.placed || []) counts[u.cargoIndex] = (counts[u.cargoIndex] || 0) + unitQty(u);
  }
  const loadedQty = counts.reduce((s, n) => s + n, 0);
  const totalQty = cargos.reduce((s, c) => s + Number(c.quantity), 0);
  if (opts.requireAll && counts.some((n, i) => n !== Number(cargos[i].quantity))) errors.push("quantity-mismatch:" + JSON.stringify(counts) + " vs " + JSON.stringify(cargos.map(c => c.quantity)));
  if (opts.requireAll && addedSum(counts) !== totalQty) errors.push("total-quantity-mismatch");
  if (e.volumeUtilization && boxes.length) {
    const totalVol = boxes.reduce((s, b) => s + b.volumeM3, 0);
    const totalCap = boxes.reduce((s, b) => s + b.capacityM3, 0);
    const pct = totalCap > 0 ? 100 * totalVol / totalCap : 0;
    if (!near(pct, e.volumeUtilization.overallPercent, 0.03)) errors.push(`pct-mismatch:${pct.toFixed(3)} vs ${e.volumeUtilization.overallPercent.toFixed(3)}`);
  }
  return {
    ok: errors.length === 0,
    errors, warnings, boxes, ids: boxes.map(b => b.id),
    loadedQty, totalQty,
    pct: e.volumeUtilization?.overallPercent ?? null,
    fitStatus: e.fitStatus,
    balance: boxes.map(b => b.balanceSeverity),
    access: boxes.map(b => b.accessStatus)
  };
}
function addedSum(a) { return a.reduce((s, n) => s + n, 0); }

export { calculate };
