// Transverse patterns for repeated long panels. Return physical pieces to the
// worker for the usual orientation, support, access and balance checks.
const EPS = 1e-6;
const fit = (room, step) => Math.floor((room + EPS) / step);
const split = (n, count, i) => Math.floor(n / count) + Number(i < n % count);

// Some flat stacks must reach an exact platform height. Level the others
// within the remaining headroom. Never round a dimension to make it fit.
function fillStacks(a, b, t, s, fixed, free, limit) {
  const remaining = a * t + b * s - fixed.reduce((x, y) => x + y, 0);
  if (remaining < -EPS || remaining > free * limit + EPS || a + b < fixed.length + free) return null;
  const failed = new Set();
  let budget = 1800;
  function visit(i, x, y) {
    if (i === fixed.length + free) return x || y ? null : [];
    const key = [i, x, y].join("/");
    if (--budget < 0 || failed.has(key)) return null;
    const slots = fixed.length + free - i;
    const exact = i < fixed.length;
    const desired = exact ? fixed[i] : (x * t + y * s) / slots;
    const upper = exact ? desired : limit;
    const lower = exact ? desired : x * t + y * s - (slots - 1) * limit;
    const options = [];
    for (let m = Math.min(x, fit(upper, t)); m >= 0; m--) {
      const min = Math.max(0, Math.ceil((lower - m * t - EPS) / s));
      const max = Math.min(y, fit(upper - m * t, s));
      for (let n = max; n >= min; n--) {
        if (m || n) options.push({ m, n, deviation: Math.abs(m * t + n * s - desired) });
      }
    }
    options.sort((u, v) => u.deviation - v.deviation ||
      (fixed.length ? v.m - u.m : Math.abs(u.m * slots - x) - Math.abs(v.m * slots - x)));
    for (const { m, n } of options) {
      const next = visit(i + 1, x - m, y - n);
      if (next) return [[m, n], ...next];
      if (budget < 0) break;
    }
    failed.add(key);
    return null;
  }
  return visit(0, a, b);
}

// Put the least typical stack in the middle, with similar stacks on either side.
function pairEnds(stacks) {
  const total = stacks.reduce((n, x) => n + x[0], 0);
  const delta = x => Math.abs(x[0] * stacks.length - total);
  const paired = [];
  for (const item of [...stacks].sort((x, y) => delta(y) - delta(x))) {
    if (paired.length % 2) paired.push(item);
    else paired.unshift(item);
  }
  return paired;
}

function flat(out, p, y, z, counts) {
  for (const [k, count] of counts.entries()) {
    for (let i = 0; i < count; i++) {
      out.push({ k, y, z, edge: false });
      z += p.rows[k].t;
    }
  }
}

function edge(out, p, k, y, z, levels, drift = 0) {
  for (let i = 0; i < levels; i++) {
    out.push({ k, y: y + i * drift, z: z + i * p.face, edge: true });
  }
}

// Prefer aligned stacks with full contact. Split edge stacks across both
// sides and centre the whole footprint by mass within the spare width.
function* straight(p, a, b) {
  const { width, height, face, pitch, rows: [r, q] } = p;
  const levels = fit(height, face);
  for (let f = Math.min(fit(width, pitch), a + b); f > 0; f--) {
    const spare = width - f * pitch;
    const total = a * r.t + b * q.t;
    if (total > f * height + spare * levels + EPS) continue;
    const choices = [];
    for (let i = 0; i <= (r.edge ? Math.min(a, levels * fit(spare, r.pitch)) : 0); i++) {
      const left = Math.ceil(i / levels);
      const room = spare - left * r.pitch;
      for (let j = 0; j <= (q.edge ? Math.min(b, levels * fit(room, q.pitch)) : 0); j++) {
        const right = Math.ceil(j / levels);
        const flatHeight = (total - i * r.t - j * q.t) / f;
        if (flatHeight > height + EPS) continue;
        const edgeHeight = Math.max(Math.ceil(i / (left || 1)), Math.ceil(j / (right || 1))) * face;
        choices.push({ i, j, height: Math.max(edgeHeight, flatHeight) });
      }
    }
    choices.sort((u, v) => u.height - v.height || u.i + u.j - v.i - v.j || v.i - u.i);
    for (const { i, j } of choices.slice(0, 64)) {
      const stacks = fillStacks(a - i, b - j, r.t, q.t, [], f, height);
      if (!stacks) continue;
      const ordered = !i && !j ? pairEnds(stacks) : stacks;
      const edges = [];
      for (const [k, n] of [i, j].entries()) {
        const cols = Math.ceil(n / levels);
        for (let h = 0; h < cols; h++) edges.push([k, split(n, cols, h)]);
      }
      const options = [];
      for (let l = 0; l <= edges.length; l++) {
        const out = [];
        let y = 0;
        for (let h = 0; h <= edges.length; h++) {
          if (h === l) for (const counts of ordered) {
            flat(out, p, y, 0, counts);
            y += pitch;
          }
          if (h === edges.length) break;
          const [k, n] = edges[h];
          edge(out, p, k, y, 0, n);
          y += p.rows[k].pitch;
        }
        const mass = out.reduce((v, u) => v + p.rows[u.k].weight, 0);
        const centre = out.reduce((v, u) => v + p.rows[u.k].weight *
          (u.y + (u.edge ? p.rows[u.k].pitch : pitch) / 2), 0) / mass;
        // Zero centre-of-mass offset alone can still overload one half.
        const free = Math.max(0, width - y);
        for (const shift of [Math.max(0, Math.min(free, width / 2 - centre)), 0, free / 2, free]) {
          const left = out.reduce((v, u) => {
            const w = u.edge ? p.rows[u.k].pitch : pitch;
            return v + p.rows[u.k].weight * Math.max(0, Math.min(1, (width / 2 - u.y - shift) / w));
          }, 0);
          const offset = Math.max(Math.abs(centre + shift - width / 2) / width, Math.abs(left / mass - 0.5));
          options.push({ out, offset, shift });
        }
      }
      const best = options.sort((u, v) => u.offset - v.offset)[0];
      for (const unit of best.out) unit.y += best.shift;
      yield best.out;
    }
  }
}

// Interlock two groups of edge stacks. A low flat platform raises the
// right-hand group. The inner flat stacks bridge the height difference.
// The column on the seam can step out above the platform if supported.
function* interlocked(p, a, b) {
  const { width, height, face, pitch, rows: [r, q] } = p;
  const levels = fit(height, face);
  const deck = levels * face;
  const above = height - deck;
  const topCols = fit(width, pitch);
  const baseCols = topCols - 1;
  if (!r.edge || !q.edge || levels < 2 || baseCols < 2 || above < q.t - EPS) return;
  const leftEnd = width - baseCols * pitch;
  const left = fit(leftEnd, r.pitch);
  const right = fit(width - topCols * pitch, r.pitch);
  const seam = width - right * r.pitch - (baseCols - 1) * pitch - q.pitch;
  const step = (seam - leftEnd) / (levels - 1);
  if (left < 1 || right < 1 || step < -EPS || step >= r.t) return;
  const na = a - levels * (left + right);
  const nb = b - (levels - 1);
  if (na < 0 || nb < 0) return;
  const heights = new Set();
  for (let m = 0; m <= Math.min(na, fit(above, r.t)); m++) {
    for (let n = 0; n <= Math.min(nb, fit(above - m * r.t, q.t)); n++) {
      if (m || n) heights.add(m * r.t + n * q.t);
    }
  }
  for (const h of [...heights].sort((u, v) => v - u).slice(0, 32)) {
    const platforms = [...Array(baseCols).fill(h), ...Array(baseCols - 1).fill(deck - h)];
    const stacks = fillStacks(na, nb, r.t, q.t, platforms, topCols, above);
    if (!stacks) continue;
    const out = [];
    for (let j = 0; j < left; j++) {
      edge(out, p, 0, leftEnd - (left - j) * r.pitch, 0, levels, j === left - 1 ? step : 0);
    }
    for (let j = 0; j < baseCols; j++) flat(out, p, leftEnd + j * pitch, 0, stacks.shift());
    for (let j = 0; j < right; j++) edge(out, p, 0, width - (right - j) * r.pitch, h, levels);
    edge(out, p, 1, seam, h, levels - 1);
    for (let j = 0; j < baseCols - 1; j++) flat(out, p, seam + q.pitch + j * pitch, h, stacks.shift());
    for (let j = 0; j < topCols; j++) flat(out, p, j * pitch, deck, stacks.shift());
    yield out;
  }
}

// Search small displacements from an even split for a peak-volume goal.
// Each extra piece in the first bay must still fit in the manifest.
function distributions(p, count, peak) {
  const [r, q] = p.rows;
  const a = r.units.length, b = q.units.length;
  const even = Array.from({ length: count }, (_, i) => [split(a, count, i), split(b, count, count - i - 1)]);
  // A level deck can require unequal counts. Keep a different bay in the
  // middle for an odd split so the end loads remain paired.
  if (count > 2 && !r.edge && !q.edge) {
    const level = fillStacks(a, b, r.t, q.t, [], count, (a * r.t + b * q.t) / count);
    if (level) return [pairEnds(level), even];
  }
  if (count !== 2 || !peak) return [even];
  const candidates = [];
  for (let i = 0; i <= Math.min(8, Math.floor(a / 2)); i++) {
    for (let j = -Math.min(6, Math.floor(b / 2)); j <= Math.min(6, Math.ceil(b / 2)); j++) {
      const x = even[0][0] + i, y = even[0][1] + j;
      const thick = r.t * x + q.t * y;
      if (x + y === a + b || thick * p.face > p.height * p.width + EPS) continue;
      candidates.push({ thick, split: [[x, y], [a - x, b - y]] });
    }
  }
  return [...candidates.sort((u, v) => v.thick - u.thick).map(c => c.split), even];
}

export function panelLayouts(p, allowed, peak) {
  const cache = new Map();
  function section([a, b]) {
    const key = [a, b].join("/");
    if (!cache.has(key)) {
      let result = null;
      for (const patterns of [straight, interlocked]) {
        let tried = 0;
        for (const pattern of patterns(p, a, b)) {
          if (allowed(pattern)) { result = pattern; break; }
          if (++tried >= 8) break;
        }
        if (result) break;
      }
      cache.set(key, result);
    }
    return cache.get(key);
  }
  const area = p.rows.reduce((v, r) => v + r.t * p.face * r.units.length, 0);
  const minBays = Math.max(1, Math.ceil((area - EPS) / (p.width * p.height)));
  // At most two additional bays for clearance/stackability losses.
  for (let n = minBays; n <= Math.min(8, minBays + 2); n++) {
    for (const counts of distributions(p, n, peak && p.capacity === 1)) {
      const patterns = [];
      for (const count of counts) {
        const layout = section(count);
        if (!layout) break;
        patterns.push(layout);
      }
      if (patterns.length === n) return patterns;
    }
  }
  return null;
}

// For an open deck, try a full-width level bed before standing panels on
// their short end. The worker still has to validate each physical unit.
export function* rackPanelGrids(rows, length, width, height) {
  const [a, b] = rows;
  for (const upright of [false, true]) {
    const pose = upright ? "standing" : "flat";
    if (!a[pose] || !b[pose] || a[pose].heightCm > height + EPS) continue;
    const depth = a[pose].lengthCm;
    const pitch = a[pose].widthCm;
    const limit = upright ? width : height;
    const t = upright ? pitch : a.t;
    const s = upright ? b[pose].widthCm : b.t;
    const total = a.units.length + b.units.length;
    const maxAcross = upright ? 1 : fit(width, pitch);
    const maxBays = Math.min(total, fit(length, depth), 32);
    if (!maxBays || !maxAcross) continue;
    for (let bays = maxBays; bays >= 1; bays--) {
      const across = Math.min(maxAcross, Math.floor(total / bays));
      const slots = bays * across;
      if (a.units.length * t + b.units.length * s > slots * limit + EPS) continue;
      const stacks = fillStacks(a.units.length, b.units.length, t, s, [], slots, limit);
      if (!stacks) continue;
      const positions = [];
      const ordered = pairEnds(stacks);
      for (let j = 0; j < bays; j++) {
        const x = (length - bays * depth) / 2 + j * depth;
        for (let col = 0; col < across; col++) {
          const counts = ordered[j * across + col];
          let y = upright ? (width - counts[0] * t - counts[1] * s) / 2 : (width - across * pitch) / 2 + col * pitch;
          let z = 0;
          // Alternate the row order across paired bays to limit eccentricity.
          for (const k of (upright && j % 2 ? [1, 0] : [0, 1])) {
            for (let i = 0; i < counts[k]; i++) {
              positions.push({ k, x, y, z, pose });
              if (upright) y += rows[k][pose].widthCm;
              else z += rows[k].t;
            }
          }
        }
      }
      yield positions;
    }
  }
}
