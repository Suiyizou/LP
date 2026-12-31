// One allowed pose per column. Split the available top into rectangles for
// smaller units. No top is created on a non-stackable item.
const EPS = 1e-7;
const fit = (room, size) => Math.floor((Number(room) + EPS) / size);
const validPose = p => [p.lengthCm,p.widthCm,p.heightCm,
  p.physicalLengthCm,p.physicalWidthCm,p.physicalHeightCm].every(x=>Number.isFinite(x) && x>0);
// Items of equal size may carry different orientation permissions. Share a
// stack only if it preserves the actual permitted poses of every item.
function poseSignature(poses) {
  return JSON.stringify(poses.map(p=>[p.orientationKey,p.lengthCm,p.widthCm,p.heightCm,
    p.physicalLengthCm,p.physicalWidthCm,p.physicalHeightCm]));
}

function classify(units, orientations, L, W, H) {
  const groups = new Map(), cache = new Map();
  for (const u of units) {
    if (u.groupQuantity > 1) return [];
    const allowed=orientations(u);
    const poseKey = [u.baseLengthCm, u.baseWidthCm, u.baseHeightCm, u.gapCm,
      u.rotatable, u.keepUpright, poseSignature(allowed)].join("/");
    if (!cache.has(poseKey)) {
      cache.set(poseKey, allowed.filter(p => validPose(p) && p.lengthCm <= L + EPS &&
        p.widthCm <= W + EPS && p.heightCm <= H + EPS));
    }
    const poses = cache.get(poseKey);
    if (!poses.length) continue;
    const key = [poseKey, u.nonStack, u.weightKg, u.loadRequirement].join("/");
    if (!groups.has(key)) {
      const p = poses[0];
      const volume = p.physicalLengthCm * p.physicalWidthCm * p.physicalHeightCm;
      groups.set(key, {
        poses, volume, items: [], mass: Number(u.weightKg) || 0,
        noTop: u.nonStack, required: u.loadRequirement !== "optional"
      });
    }
    groups.get(key).items.push(u);
  }
  return [...groups.values()];
}

// Free rectangles overlap. Trim all intersected rectangles, then remove
// duplicates and contained alternatives to keep the frontier small.
function cut(plane, x, y, ex, ey) {
  const next = [];
  for (const r of plane.free) {
    if (ex <= r.x + EPS || ey <= r.y + EPS || x >= r.ex - EPS || y >= r.ey - EPS) {
      next.push(r);
      continue;
    }
    if (r.x < x - EPS) next.push({ ...r, ex: x });
    if (r.y < y - EPS) next.push({ ...r, ey: y });
    if (r.ex > ex + EPS) next.push({ ...r, x: ex });
    if (r.ey > ey + EPS) next.push({ ...r, y: ey });
  }
  plane.free = next.filter((r, i) => !next.some((s, j) =>
    i !== j && r.x >= s.x && r.y >= s.y && r.ex <= s.ex && r.ey <= s.ey &&
    (j < i || r.x > s.x || r.y > s.y || r.ex < s.ex || r.ey < s.ey)));
}

function choose(plane, groups, mass, height, variant) {
  let high = -Infinity, choice;
  const freeH = height - plane.z;
  for (const g of groups) {
    const remaining = g.items.length - g.used;
    if (!remaining || g.mass > mass + EPS) continue;
    const limit = g.mass > 0 ? Math.min(remaining, fit(mass, g.mass)) : remaining;
    for (const p of g.poses) {
      const { lengthCm: l, widthCm: w, heightCm: h } = p;
      if (h > freeH + EPS) continue;
      const n = g.noTop ? 1 : Math.min(limit, fit(freeH, h));
      if (!n) continue;
      const density = n * g.volume / (l * w * freeH);
      // Physical footprint support also holds for differing clearances.
      const inset = Math.max(0, (plane.gap - (l - p.physicalLengthCm)) / 2);
      for (const r of plane.free) {
        const x = Math.max(r.x, plane.x + inset), y = Math.max(r.y, plane.y + inset);
        const L = Math.min(r.ex, plane.ex - inset) - x;
        const W = Math.min(r.ey, plane.ey - inset) - y;
        if (l > L + EPS || w > W + EPS) continue;
        const strip = fit(W, w) * w / W, row = fit(L, l) * l / L;
        const seam = Math.max(l / L, w / W);
        // Prefer dense columns, large pieces or well-tiled rows in turn.
        let score;
        switch (variant % 6) {
          case 0: score = 5 * g.size + 3 * density + strip + row + seam; break;
          case 1: score = 2 * g.size + 4 * density + 3 * strip + row + seam; break;
          case 2: score = 4 * g.size + 2 * density + strip + 2 * row + seam + g.lightness * 3; break;
          case 3: score = g.size + 6 * density + 2 * strip + row + 2 * seam; break;
          case 4: score = 3 * g.size + 3 * density + row + strip + seam + (g.noTop ? 4 : 0); break;
          default: score = 3 * g.size + 4 * density + strip + 2 * row + seam - g.lightness * 2;
        }
        if (g.required) score += 30;
        if (variant >= 6) score += (variant % 2 ? l / L : w / W) * 2 + g.bias;
        if (score > high) { high = score; choice = { g, n, p, x, y }; }
      }
    }
  }
  return choice;
}

// Translate the entire rigid arrangement, trading mass split against
// centre-of-gravity error without changing support or clearances.
function shift(placed, axis, dimension, extent) {
  let end = 0, mass = 0, moment = 0;
  for (const p of placed) {
    end = Math.max(end, p[axis] + p[dimension]);
    mass += p.weightKg;
    moment += p.weightKg * (p[axis] + p[dimension] / 2);
  }
  let hi = Math.max(0, extent - end), lo = 0;
  if (hi < EPS || mass < EPS) return hi / 2;
  const centre = moment / mass;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    let left = 0;
    for (const p of placed) {
      const share = (extent / 2 - mid - p[axis]) / p[dimension];
      left += p.weightKg * Math.max(0, Math.min(1, share));
    }
    if (left / mass > (centre + mid) / extent) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// With dense freight, independent rows can be reflected about the centre
// line. This preserves the footprint and support of every column in the row.
function balanceRows(rows, width) {
  let load = 0, moment = 0;
  for (const row of rows) {
    const dy = shift(row, "y", "widthCm", width);
    let split = 0, offset = 0;
    for (const p of row) {
      p.y += dy;
      const share = (width / 2 - p.y) / p.widthCm;
      split += p.weightKg * (2 * Math.max(0, Math.min(1, share)) - 1);
      offset += p.weightKg * (2 * (p.y + p.widthCm / 2) / width - 1);
    }
    if (load * split + moment * offset > 0) {
      for (const p of row) p.y = width - p.y - p.widthCm;
      split = -split;
      offset = -offset;
    }
    load += split;
    moment += offset;
  }
}

// At disjoint longitudinal cuts we may reflect, centre or swap whole rows.
// Never split a footprint or a support relationship. The caller rechecks
// door, weight split and handling after any such movement.
export function rebalanceRows(c, placed, assess) {
  if (placed.length < 2 || placed.length > 350) return placed;
  const rows = [];
  let end = -Infinity;
  for (const p of placed.slice().sort((a,b) => a.x-b.x)) {
    if (p.x >= end-EPS) rows.push([]);
    rows.at(-1).push({ ...p });
    end = Math.max(end, p.x+p.lengthCm);
  }
  if (rows.length < 2 || rows.length > 30) return placed;
  const L = Number(c.lengthCm);
  for (const row of rows) {
    const x = Math.min(...row.map(p=>p.x)), y = Math.min(...row.map(p=>p.y));
    for (const p of row) { p.x-=x; p.y-=y; }
  }
  balanceRows(rows, Number(c.widthCm));
  const span = rows.map(r=>Math.max(...r.map(p=>p.x+p.lengthCm)));
  const order = rows.map((_,i)=>i);
  let best = placed, score = assess(c,placed).score;
  function check() {
    let x = 0;
    const trial = [];
    for (const i of order) {
      for (const p of rows[i]) trial.push({ ...p, x:x+p.x });
      x += span[i];
    }
    const dx=shift(trial,"x","lengthCm",L);
    for (const p of trial) p.x+=dx;
    const value=assess(c,trial);
    if (value.score < score && value.severity !== "red") {best=trial;score=value.score;}
  }
  check();
  for (let i=0; i<order.length && score>2.5; i++) {
    const j = order.length-1-i;
    [order[i],order[j]]=[order[j],order[i]];
    check();
    [order[i],order[j]]=[order[j],order[i]];
  }
  return best;
}

// Equal-footprint grids also avoid interleaved truck paths near a tight
// doorway. Try every permitted pose instead of a single greedy rotation.
// A flat rack has a configured cargo height limit, not a door header.
// Horizontal spacing remains part of the footprint, even at this limit.
function stackCeiling(c, gap) {
  const limit = Number(c.heightLimitCm || c.heightCm);
  return c.equipmentClass === "FR" || c.visualKind === "flat-rack" ? limit : limit - gap;
}

export function* uniformGrids(c, units, place) {
  const base = units[0];
  if (!base || c.packingEligible===false || c.balanceSettings?.profile==="rail" ||
      ![Number(c.payloadKg),base.weightKg].every(x=>Number.isFinite(x) && x>0)) return;
  const signature=poseSignature(base.orientations);
  if (units.some(p=>p.cargoIndex!==base.cargoIndex || p.nonStack!==base.nonStack ||
      p.groupQuantity>1 || p.weightKg!==base.weightKg || p.gapCm!==base.gapCm ||
      poseSignature(p.orientations)!==signature)) return;
  for (const pose of base.orientations) {
    if (!validPose(pose)) continue;
    const nx=fit(c.lengthCm,pose.lengthCm), ny=fit(c.widthCm,pose.widthCm);
    const nz=Math.min(base.nonStack ? 1 : Infinity,fit(stackCeiling(c,base.gapCm || 0),pose.heightCm));
    if (!(nx>0 && ny>0 && nz>0)) continue;
    const n=Math.min(nx*ny*nz, units.length, fit(c.payloadKg,base.weightKg));
    if (n<=0) continue;
    const across=Math.min(ny,Math.ceil(n/nz));
    const columns=Math.ceil(n/nz);
    const result=[];
    for (let j=0; j<columns; j++) {
      const high=Math.floor(n/columns)+Number(j<n%columns);
      const x=Math.floor(j/across)*pose.lengthCm, y=(j%across)*pose.widthCm;
      for (let k=0;k<high;k++) result.push(place(units[result.length],{...pose,x,y,z:k*pose.heightCm}));
    }
    const dx=shift(result,"x","lengthCm",c.lengthCm),dy=shift(result,"y","widthCm",c.widthCm);
    for (const p of result) { p.x+=dx; p.y+=dy; }
    yield result;
  }
}

function surface(x, y, ex, ey, z, gap) {
  return { x, y, ex, ey, z, gap, free: [{ x, y, ex, ey }] };
}

export function* mixedStackSearch(container, units, options) {
  const L = Number(container.lengthCm), W = Number(container.widthCm);
  const H = Number(container.heightLimitCm || container.heightCm);
  if (![L,W,H,Number(container.payloadKg)].every(x=>Number.isFinite(x) && x>0) ||
      !units.length || container.packingEligible===false || container.balanceSettings?.profile === "rail" ||
      units.some(u=>!Number.isFinite(u.weightKg) || u.weightKg<=0)) return;
  const groups = classify(units, options.orientations, L, W, H);
  if (!groups.length) return;
  const maxVolume = groups.reduce((max, g) => Math.max(max, g.volume), EPS);
  const maxDensity = groups.reduce((max, g) => Math.max(max, g.mass / g.volume), EPS);
  for (const g of groups) {
    g.size = Math.cbrt(g.volume / maxVolume);
    g.lightness = 1 - g.mass / g.volume / maxDensity;
  }
  // With a dominant, repeatable SKU try interleaving size groups instead
  // of exhausting all large items at one end. A non-exact quarter turn
  // avoids ties in successive groups of four.
  const repeatable = groups.length > 1 && groups.some(g => 2 * g.items.length >= units.length);
  const heavy = units.reduce((s, u) => s + u.weightKg, 0) > (container.balanceSettings?.skipBelowWeightKg ?? 18000);
  const clearance = units.reduce((max, u) => Math.max(max, u.gapCm || 0), 0);
  const ceiling = stackCeiling(container,clearance);
  const start = Number.isSafeInteger(options.start) ? Math.max(0, options.start) : 0;
  const rounds = Number.isSafeInteger(options.rounds) ? Math.max(0, options.rounds) : 8;
  for (let offset = 0; offset < rounds; offset++) {
    const round = start + offset;
    const stagger = round === 4 && repeatable;
    const variant = stagger ? 7 : round;
    const rows = heavy && variant % 4 !== 3 ? [[]] : null;
    let end = 0;
    let mass = Number(container.payloadKg);
    const placed = [], planes = [surface(0, 0, L, W, 0, 0)];
    const phase = stagger ? 92 * Math.PI / 180 : (variant + 1) * 13.27;
    groups.forEach((g, i) => {
      g.used = 0;
      g.bias = Math.sin((i + 1) * phase);
    });
    while (planes.length && placed.length < units.length) {
      const plane = planes[planes.length - 1];
      const pick = choose(plane, groups, mass, ceiling, variant);
      if (!pick) {
        if (rows && plane.z === 0 && rows.at(-1).length && end < L - EPS) {
          rows.push([]);
          plane.free = [{ x: end, y: 0, ex: L, ey: W }];
        } else planes.pop();
        continue;
      }
      const { g, n, p, x, y } = pick;
      const ex = x + p.lengthCm, ey = y + p.widthCm;
      if (rows && plane.z === 0) {
        end = Math.max(end, ex);
        plane.free = [{ x, y: ey, ex: L, ey: W }];
      } else cut(plane, x, y, ex, ey);
      for (let i = 0; i < n; i++) {
        const unit = g.items[g.used++];
        const item = options.place(unit, { ...p, x, y, z: plane.z + i * p.heightCm });
        placed.push(item);
        if (rows) rows.at(-1).push(item);
      }
      mass -= n * g.mass;
      const top = plane.z + n * p.heightCm;
      if (!g.noTop && top < H - EPS) planes.push(surface(x, y, ex, ey, top, p.lengthCm - p.physicalLengthCm));
    }
    if (!placed.length) continue;
    if (rows) balanceRows(rows, W);
    const dx = shift(placed, "x", "lengthCm", L), dy = rows ? 0 : shift(placed, "y", "widthCm", W);
    for (const p of placed) { p.x += dx; p.y += dy; }
    yield placed;
  }
}
