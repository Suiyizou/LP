// Freight coordinates are in cm. x increases from the closed end to the doors,
// y from left to right. Mass is distributed uniformly inside each physical unit.
export const RAIL_LIMITS = Object.freeze({ lateralMm: 50, differenceKg: 4000 });

const positive = (value) => Number.isFinite(value) && value > 0;
const finite = Number.isFinite;
const invalid = () => ({
  valid: false,
  withinLimits: false,
  score: Infinity,
  lateralMm: null,
  longitudinalMm: null,
  halfDiffKg: null,
  bogieDiffKg: null,
  totalKg: 0,
});

export function physicalRailUnit(item) {
  return {
    ...item,
    xCm: item.physicalXCm ?? item.xCm,
    yCm: item.physicalYCm ?? item.yCm,
    zCm: item.physicalZCm ?? item.zCm,
    lengthCm: item.physicalLengthCm ?? item.lengthCm,
    widthCm: item.physicalWidthCm ?? item.widthCm,
    heightCm: item.physicalHeightCm ?? item.heightCm,
  };
}

// Avoid reversing a verdict at a decimal boundary (e.g. 117.6 +/- 5 cm).
// Use exact rationals only on the rare near-limit comparisons in the solver.
function decimal(v) {
  const [digits, exponent = '0'] = String(v).toLowerCase().split('e');
  const [whole, fraction = ''] = digits.split('.');
  const scale = fraction.length - Number(exponent);
  return [BigInt(whole + fraction) * 10n ** BigInt(Math.max(0, -scale)), 10n ** BigInt(Math.max(0, scale))];
}
const abs = (n) => (n < 0n ? -n : n);
function rational(n, d) {
  let a = abs(n),
    b = d;
  while (b) [a, b] = [b, a % b];
  return [n / a, d / a];
}
const add = ([a, b], [c, d]) => rational(a * d + b * c, b * d);
const sub = ([a, b], [c, d]) => rational(a * d - b * c, b * d);
const mul = ([a, b], [c, d]) => rational(a * c, b * d);
const div = ([a, b], [c, d]) => rational(a * d, b * c);
const integer = (n) => [BigInt(n), 1n];
// Compare the manifest directly to both nameplate limits without display rounding.
export function exceedsRailCapacity(cargos, box) {
  const mass = cargos.reduce(
    (total, item) => add(total, mul(decimal(item.weightKg), integer(item.quantity))),
    integer(0)
  );
  return (
    sub(mass, decimal(box.payloadKg))[0] > 0n ||
    sub(add(mass, decimal(box.tareKg)), decimal(box.grossKg))[0] > 0n
  );
}

function exactCheck(box, items, span, kind) {
  const lateral = kind === 'lateral';
  const size = decimal(lateral ? box.widthCm : box.lengthCm);
  let total = integer(0),
    moment = integer(0);
  for (const unit of items) {
    const start = decimal(lateral ? unit.yCm : unit.xCm);
    const extent = decimal(lateral ? unit.widthCm : unit.lengthCm);
    const weight = decimal(unit.weightKg);
    const arm = sub(add(mul(start, integer(2)), extent), size);
    total = add(total, weight);
    if (kind === 'half') {
      const [n, d] = div(arm, extent);
      moment = add(moment, mul(weight, abs(n) > d ? integer(n < 0n ? -1 : 1) : [n, d]));
    } else moment = add(moment, mul(weight, arm));
  }
  const maximum = lateral
    ? mul(total, integer(10))
    : kind === 'half'
      ? integer(4000)
      : mul(decimal(span), integer(400));
  return abs(moment[0]) * maximum[1] <= maximum[0] * moment[1];
}

export function measureRailBalance(container, placements, spanMm) {
  const L = container?.lengthCm,
    W = container?.widthCm;
  if (!positive(L) || !positive(W) || !placements?.length) return invalid();
  let total = 0,
    xMoment = 0,
    yMoment = 0,
    half = 0;
  for (const item of placements) {
    const { xCm: x, yCm: y, lengthCm: l, widthCm: w, weightKg: m } = item;
    if (!finite(x) || !finite(y) || !positive(l) || !positive(w) || !positive(m)) return invalid();
    total += m;
    const twiceArm = 2 * x + l - L;
    xMoment += m * twiceArm * 5;
    yMoment += m * (2 * y + w - W) * 5;
    // Cargo crossing the midpoint is split by its actual length on either side.
    half += m * Math.min(1, Math.max(-1, twiceArm / l));
  }
  if (![total, xMoment, yMoment, half].every(finite)) return invalid();
  const lateralMm = yMoment / total,
    longitudinalMm = xMoment / total;
  const bogieDiffKg = positive(spanMm) ? (2 * xMoment) / spanMm : null;
  const { lateralMm: lat, differenceKg: max } = RAIL_LIMITS;
  const under = (value, limit, kind) =>
    finite(value) &&
    (Math.abs(Math.abs(value) - limit) < 1e-7
      ? exactCheck(container, placements, spanMm, kind)
      : Math.abs(value) <= limit);
  const lateralOK = under(lateralMm, lat, 'lateral');
  const halfOK = under(half, max, 'half');
  const bogieOK = under(bogieDiffKg, max, 'bogie');
  const withinLimits = lateralOK && halfOK && bogieOK;
  const lt = Math.abs(lateralMm) / lat,
    hf = Math.abs(half) / max;
  const bg = bogieDiffKg == null ? 0 : Math.abs(bogieDiffKg) / max;
  const score =
    (withinLimits ? 0 : 10) + Math.max(lt, hf, bg) + (lt + hf + bg) / 3 + Math.abs(longitudinalMm) / (5 * L);
  return {
    valid: true,
    withinLimits,
    score,
    lateralMm,
    longitudinalMm,
    halfDiffKg: half,
    bogieDiffKg,
    frontKg: (total - half) / 2,
    rearKg: (total + half) / 2,
    totalKg: total,
    lateralOK,
    halfOK,
    bogieOK,
  };
}
