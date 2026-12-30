import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { packingAcceptanceCases } from "../test/fixtures/packing-acceptance-v1.mjs";

const script = fileURLToPath(import.meta.url);
const root = path.resolve(path.dirname(script), "../..");
const EPS = 1e-7;
const DISPLAY_EPS = EPS; // DTO is downstream calculation data, so it must preserve source precision.
const rounds = ["original", "reversed", "shuffled-seed-20261202"];
const hash = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
function near(actual, expected, message, eps = EPS) { assert.ok(Number.isFinite(Number(actual)) && Math.abs(Number(actual) - expected) <= eps, `${message}: ${actual} != ${expected}`); }
function overlap(a, b) { const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), x2 = Math.min(a.x + a.l, b.x + b.l), y2 = Math.min(a.y + a.w, b.y + b.w); return x2 > x + EPS && y2 > y + EPS ? { x, y, l: x2 - x, w: y2 - y } : null; }
function unionArea(rects) {
  const xs = [...new Set(rects.flatMap(r => [r.x, r.x + r.l]))].sort((a, b) => a - b);
  let area = 0;
  for (let i = 1; i < xs.length; i++) {
    const left = xs[i - 1], right = xs[i];
    const spans = rects.filter(r => r.x < right - EPS && r.x + r.l > left + EPS).map(r => [r.y, r.y + r.w]).sort((a, b) => a[0] - b[0]);
    let end = -Infinity, covered = 0;
    for (const [start, stop] of spans) { covered += Math.max(0, stop - Math.max(start, end)); end = Math.max(end, stop); }
    area += (right - left) * covered;
  }
  return area;
}
function requestFor(fixture, round) {
  const request = structuredClone(fixture.request);
  if (round === "reversed") { request.cargos.reverse(); request.containers.reverse(); }
  if (round.startsWith("shuffled")) {
    let seed = 20261202;
    for (const array of [request.cargos, request.containers]) for (let i = array.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = seed % (i + 1); [array[i], array[j]] = [array[j], array[i]];
    }
  }
  return request;
}
function expandExact(box, request) {
  return box.placed.flatMap(unit => {
    const source = request.cargos[unit.cargoIndex];
    assert.ok(source, "raw placement cargoIndex must reference an input row");
    assert.equal(unit.cargoId, source.id, "raw cargo identity");
    const quantity = Number(unit.groupQuantity || 1), gap = request.globalGapCm;
    assert.ok(Number.isInteger(quantity) && quantity > 0);
    near(unit.weightKg, source.weightKg * quantity, "raw group weight");
    near(unit.gapCm, gap, "raw horizontal clearance");
    const nonStack = source.nonStack === true || source.type === "nonstack";
    const keepUpright = source.keepUpright === true || source.type === "upright";
    assert.equal(Boolean(unit.nonStack), nonStack, "non-stack preserved");
    assert.equal(Boolean(unit.keepUpright), keepUpright, "upright preserved");
    const dims = { "长": source.lengthCm, "宽": source.widthCm, "高": source.heightCm };
    const axes = [unit.lengthAxis, unit.widthAxis, unit.heightAxis];
    assert.deepEqual([...axes].sort(), ["宽", "长", "高"].sort(), "orientation must be a source dimension permutation");
    if (keepUpright) assert.equal(axes[2], "高", "upright height axis");
    const cols = quantity > 1 ? unit.groupCols : 1, rows = quantity > 1 ? unit.groupRows : 1;
    if (quantity > 1) { assert.equal(cols * rows, quantity, "full source grid"); assert.equal(axes[2], "高", "groups stay on original base"); }
    const yaw = axes[0] === "宽";
    const length = dims[axes[0]], width = dims[axes[1]], height = dims[axes[2]];
    const nx = quantity > 1 ? (yaw ? rows : cols) : 1, ny = quantity > 1 ? (yaw ? cols : rows) : 1;
    near(unit.lengthCm, nx * (length + gap), "raw group occupied length");
    near(unit.widthCm, ny * (width + gap), "raw group occupied width");
    near(unit.heightCm, height, "raw group occupied height");
    return Array.from({ length: quantity }, (_, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const x = unit.x + (quantity > 1 ? (yaw ? row : col) * (length + gap) : 0);
      const y = unit.y + (quantity > 1 ? (yaw ? col : row) * (width + gap) : 0);
      return { key: quantity > 1 ? `${unit.unitKey}-p${i + 1}` : unit.unitKey, row: unit.cargoIndex, cargoId: source.id,
        x: x + gap / 2, y: y + gap / 2, z: unit.z, l: length, w: width, h: height,
        ox: x, oy: y, ol: length + gap, ow: width + gap, weight: source.weightKg, nonStack, keepUpright, axes };
    });
  });
}
function validateGeometry(items, container, request) {
  const limit = container.equipmentClass === "FR" || container.ignoreHeightLimit ? container.heightLimitCm : container.heightCm;
  let weight = 0;
  for (const item of items) {
    for (const field of ["x", "y", "z", "l", "w", "h", "ox", "oy", "ol", "ow", "weight"]) assert.ok(Number.isFinite(item[field]), `finite ${field}`);
    assert.ok(item.l > 0 && item.w > 0 && item.h > 0, "positive dimensions");
    assert.ok(item.ox >= -EPS && item.oy >= -EPS && item.z >= -EPS, "no negative placement");
    assert.ok(item.ox + item.ol <= container.lengthCm + EPS && item.oy + item.ow <= container.widthCm + EPS && item.z + item.h <= limit + EPS, `${item.key} occupied envelope inside container`);
    weight += item.weight;
    for (const other of items) {
      if (item === other) continue;
      const xy = overlap(item, other);
      assert.ok(!(xy && Math.min(item.z + item.h, other.z + other.h) > Math.max(item.z, other.z) + EPS), `${item.key}/${other.key} physical collision`);
      if (item.nonStack && xy) assert.ok(other.z < item.z + item.h - EPS, `${item.key} non-stack item has cargo above it`);
      const occupiedXY = overlap({ ...item, x: item.ox, y: item.oy, l: item.ol, w: item.ow }, { ...other, x: other.ox, y: other.oy, l: other.ol, w: other.ow });
      assert.ok(!(occupiedXY && Math.min(item.z + item.h, other.z + other.h) > Math.max(item.z, other.z) + EPS), `${item.key}/${other.key} requested horizontal gap violated`);
    }
    if (item.z <= EPS) continue;
    const supports = items.filter(other => other !== item && !other.nonStack && Math.abs(other.z + other.h - item.z) <= EPS).map(other => overlap(item, other)).filter(Boolean);
    const ratio = (item.nonStack ? request.nonStackSupportRatioPercent : request.supportRatioPercent) / 100;
    assert.ok(unionArea(supports) + EPS >= item.l * item.w * ratio, `${item.key} insufficient support area`);
    const ix = Math.min(item.l / 2, 15, Math.max(3, item.l * .12)), iy = Math.min(item.w / 2, 15, Math.max(3, item.w * .12));
    const points = [[item.x + ix, item.y + iy], [item.x + item.l - ix, item.y + iy], [item.x + ix, item.y + item.w - iy], [item.x + item.l - ix, item.y + item.w - iy], [item.x + item.l / 2, item.y + item.w / 2]];
    assert.ok(points.every(([x, y]) => supports.some(r => x >= r.x - EPS && x <= r.x + r.l + EPS && y >= r.y - EPS && y <= r.y + r.w + EPS)), `${item.key} unsupported center/corner`);
    const quadrantRatio = Math.max(.25, Math.min(.7, ratio - .35));
    for (const dx of [0, .5]) for (const dy of [0, .5]) {
      const quadrant = { x: item.x + item.l * dx, y: item.y + item.w * dy, l: item.l / 2, w: item.w / 2 };
      assert.ok(unionArea(supports.map(r => overlap(r, quadrant)).filter(Boolean)) + EPS >= quadrant.l * quadrant.w * quadrantRatio, `${item.key} unbalanced support quadrant`);
    }
  }
  assert.ok(weight <= container.payloadKg + EPS, `payload ${weight} exceeds ${container.payloadKg}`);
  return weight;
}
function validateEvaluation(evaluation, request, fixture) {
  const fit = evaluation.fitStatus === "fit", expected = fixture.expect;
  const manifestWeight = request.cargos.reduce((sum, c) => sum + c.quantity * c.weightKg, 0);
  const manifestVolume = request.cargos.reduce((sum, c) => sum + c.quantity * c.lengthCm * c.widthCm * c.heightCm / 1_000_000, 0);
  assert.equal(Boolean(evaluation.feasible), fit, "feasible must mean a complete fit");
  assert.equal(evaluation.totalUnits, request.cargos.reduce((sum, c) => sum + c.quantity, 0));
  near(evaluation.totalWeightKg, manifestWeight, "evaluation full source weight");
  near(evaluation.totalRawVolumeM3, manifestVolume, "evaluation full source volume", 1e-10);
  assert.equal(evaluation.packedBoxes.length, evaluation.resumePackedBoxes.length, "public/full precision box counts");
  const counts = request.cargos.map(() => 0), keys = new Set();
  let totalWeight = 0, publishedWeight = 0, publishedVolume = 0, maximumDisplayError = 0;
  for (let i = 0; i < evaluation.packedBoxes.length; i++) {
    const raw = evaluation.resumePackedBoxes[i], visible = evaluation.packedBoxes[i];
    const containerId = raw.container?.id || visible.container?.id || evaluation.container.id;
    const container = request.containers.find(c => c.id === containerId);
    assert.ok(container, `each box refers to a requested real container: ${containerId}`);
    const exact = expandExact(raw, request);
    assert.equal(exact.length, visible.placed.length, "group expansion count");
    const byKey = new Map(visible.placed.map(p => [p.unitKey, p]));
    assert.equal(byKey.size, visible.placed.length, "visible placement identities unique");
    totalWeight += validateGeometry(exact, container, request);
    for (const item of exact) {
      assert.ok(!keys.has(item.key), "physical item duplicated between boxes"); keys.add(item.key); counts[item.row]++;
      const dto = byKey.get(item.key); assert.ok(dto, `visible item ${item.key} exists`);
      assert.equal(dto.cargoIndex, item.row); assert.equal(dto.cargoId, item.cargoId); assert.equal(dto.groupQuantity, 1);
      assert.equal(dto.keepUpright, item.keepUpright); assert.equal(dto.nonStack, item.nonStack);
      publishedWeight += dto.weightKg; publishedVolume += dto.volumeM3;
      near(dto.volumeM3, item.l * item.w * item.h / 1_000_000, "DTO physical volume precision", 1e-10);
      near(dto.geometryVolumeM3, item.ol * item.ow * item.h / 1_000_000, "DTO occupied volume precision", 1e-10);
      for (const [field, value] of Object.entries({ physicalXCm: item.x, physicalYCm: item.y, physicalZCm: item.z, physicalLengthCm: item.l, physicalWidthCm: item.w, physicalHeightCm: item.h, xCm: item.ox, yCm: item.oy, zCm: item.z, lengthCm: item.ol, widthCm: item.ow, heightCm: item.h, weightKg: item.weight })) {
        const error = Math.abs(dto[field] - value); maximumDisplayError = Math.max(maximumDisplayError, error); near(dto[field], value, `DTO presentation ${field}`, DISPLAY_EPS);
      }
      if (expected.forbiddenCargoIds) assert.ok(!expected.forbiddenCargoIds.includes(item.cargoId), "known impossible item must not be placed");
    }
  }
  counts.forEach((count, i) => assert.ok(count <= request.cargos[i].quantity, "no source row over-count"));
  if (fit) {
    assert.deepEqual(counts, request.cargos.map(c => c.quantity), "complete physical manifest per source row");
    assert.equal(evaluation.boxes, evaluation.packedBoxes.length, "fit has no invented or estimated boxes");
    assert.equal(evaluation.estimatedBoxes, false);
    near(totalWeight, manifestWeight, "exact full manifest weight");
    near(publishedWeight, manifestWeight, "published placements conserve source weight");
    near(publishedVolume, manifestVolume, "published placements conserve source volume", 1e-10);
  }
  if (expected.feasible === false) assert.equal(fit, false, "impossible source cannot be complete");
  else { assert.equal(fit, true, `${fixture.id} expected feasible but got ${evaluation.fitStatus}`); assert.equal(evaluation.boxes, expected.boxesByContainer?.[evaluation.container.id] ?? expected.boxes, "independently proved box count"); }
  if (expected.grouped) assert.ok(evaluation.solverUnits < evaluation.totalUnits && evaluation.groupedBlockCount > 0, "80-piece case must exercise group search");
  if (expected.requireYaw) assert.equal(evaluation.packedBoxes[0].placed[0].xAxis, "宽", "required horizontal rotation exercised");
  return { containerId: evaluation.container.id, fitStatus: evaluation.fitStatus, boxes: evaluation.boxes, placedPhysicalUnits: keys.size, totalExactWeightKg: totalWeight, publishedWeightKg: publishedWeight, publishedVolumeM3: publishedVolume, maximumDisplayError, solverUnits: evaluation.solverUnits };
}

export function validatePackingResult(result, request, fixture) {
  const evaluations = result.evaluations.map(e => validateEvaluation(e, request, fixture));
  assert.equal(result.partial, false); assert.equal(result.pendingContainers, 0);
  for (const container of request.containers) assert.ok(result.evaluations.some(e => e.container.id === container.id), "every requested container evaluated");
  if (fixture.expect.requireMixed) assert.ok(result.evaluations.some(e => e.container.id === "mixed-plan"), "mixed plan must exist");
  if (fixture.expect.bestContainerId) assert.equal(result.bestContainerId, fixture.expect.bestContainerId, "independently expected recommendation");
  if (fixture.expect.mixedContainerIds) {
    const mixed = result.evaluations.find(e => e.container.id === "mixed-plan");
    const ids = mixed.packedBoxes.map(box => box.container.id);
    assert.deepEqual([...ids].sort(), [...fixture.expect.mixedContainerIds].sort(), "mixed plan actual box composition");
    const independentFreight = ids.reduce((sum, id) => sum + request.containers.find(c => c.id === id).referencePrice, 0);
    near(independentFreight, fixture.expect.mixedFreight, "known mixed freight from input prices");
    near(mixed.recommendation.estimatedFreight, independentFreight, "reported mixed freight");
  }
  if (fixture.expect.feasible === false) assert.equal(result.bestContainerId, null, "no impossible best recommendation");
  else assert.ok(result.evaluations.some(e => e.container.id === result.bestContainerId && e.fitStatus === "fit"), "recommended plan is verified");
  return evaluations;
}

function oracleSelfTests(output) {
  const tests = [];
  const rejectMutation = (id, caseId, mutate, message) => {
    const directory = path.join(output, "original", caseId);
    const request = JSON.parse(fs.readFileSync(path.join(directory, "request.json"), "utf8"));
    const result = JSON.parse(fs.readFileSync(path.join(directory, "result.json"), "utf8"));
    const fixture = packingAcceptanceCases.find(c => c.id === caseId);
    mutate(request, result);
    let rejected = false, error = "";
    try { validatePackingResult(result, request, fixture); } catch (caught) { error = String(caught); rejected = message.test(error); }
    tests.push({ id, passed: rejected, detectedError: error });
  };
  rejectMutation("collision", "02", (_q, r) => { const u = r.evaluations[0].resumePackedBoxes[0].placed; Object.assign(u[1], { x: u[0].x, y: u[0].y, z: u[0].z }); }, /physical collision/);
  rejectMutation("outside-container", "01", (_q, r) => { r.evaluations[0].resumePackedBoxes[0].placed[0].x = 1_000_000; }, /inside container/);
  rejectMutation("overweight", "05", (q) => { q.containers[0].payloadKg = 900; }, /payload .* exceeds/);
  rejectMutation("missing-physical-item", "02", (_q, r) => { const e = r.evaluations[0], raw = e.resumePackedBoxes[0].placed; const removed = raw.reduce((a, b) => a.z >= b.z ? a : b); e.resumePackedBoxes[0].placed = raw.filter(u => u !== removed); e.packedBoxes[0].placed = e.packedBoxes[0].placed.filter(u => u.unitKey !== removed.unitKey); }, /complete physical manifest/);
  rejectMutation("duplicate-across-boxes", "04", (_q, r) => { const e = r.evaluations[0]; const key = e.resumePackedBoxes[0].placed[0].unitKey; e.resumePackedBoxes[1].placed[0].unitKey = key; e.packedBoxes[1].placed[0].unitKey = key; }, /physical item duplicated/);
  rejectMutation("floating-item", "02", (q, r) => { q.containers[0].heightCm = 200; q.containers[0].heightLimitCm = 200; const u = r.evaluations[0].resumePackedBoxes[0].placed.find(x => x.z > 0); u.z += .25; }, /insufficient support/);
  rejectMutation("non-stack-bearing-cargo", "02", (q, r) => { q.cargos[0].nonStack = true; for (const box of r.evaluations[0].resumePackedBoxes) for (const u of box.placed) u.nonStack = true; for (const box of r.evaluations[0].packedBoxes) for (const u of box.placed) u.nonStack = true; }, /non-stack item has cargo above/);
  rejectMutation("upright-axis-changed", "06", (_q, r) => { const u = r.evaluations[0].resumePackedBoxes[0].placed[0]; [u.lengthAxis, u.heightAxis] = [u.heightAxis, u.lengthAxis]; }, /upright height axis/);
  rejectMutation("rounded-public-weight", "06", (_q, r) => { r.evaluations[0].packedBoxes[0].placed[0].weightKg = .13; }, /DTO presentation weightKg/);
  rejectMutation("rounded-public-dimension", "06", (_q, r) => { r.evaluations[0].packedBoxes[0].placed[0].physicalHeightCm = 10.01; }, /DTO presentation physicalHeightCm/);
  rejectMutation("rounded-public-volume", "06", (_q, r) => { r.evaluations[0].packedBoxes[0].placed[0].volumeM3 = .01; }, /DTO physical volume precision/);
  rejectMutation("invalid-best-recommendation", "01", (_q, r) => { r.bestContainerId = "invented-container"; }, /recommended plan is verified/);
  return { total: tests.length, passed: tests.filter(t => t.passed).length, allPassed: tests.every(t => t.passed), tests };
}

const isMain = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === script;
if (isMain && process.argv[2] === "--child") {
  const fixture = packingAcceptanceCases.find(c => c.id === process.argv[3]);
  const round = process.argv[4], output = process.argv[5];
  fs.mkdirSync(output, { recursive: true });
  const request = requestFor(fixture, round), started = performance.now();
  write(path.join(output, "request.json"), request);
  const receipt = { id: fixture.id, title: fixture.title, round, proof: fixture.proof, expected: fixture.expect, startedAt: new Date().toISOString() };
  try {
    const { calculate } = await import("../src/workers/packingWorker.js");
    const result = JSON.parse(JSON.stringify(calculate(request)));
    write(path.join(output, "result.json"), result);
    receipt.evaluations = validatePackingResult(result, request, fixture);
    receipt.passed = true;
  } catch (error) { receipt.passed = false; receipt.error = error.stack || String(error); }
  receipt.elapsedMs = Math.round(performance.now() - started);
  write(path.join(output, "receipt.json"), receipt);
  process.exitCode = receipt.passed ? 0 : 1;
} else if (isMain) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const output = path.resolve(process.argv[2] || path.join(root, "output/packing-algorithm-acceptance-20261202", `matrix-${stamp}`));
  fs.mkdirSync(output, { recursive: true });
  const summary = { startedAt: new Date().toISOString(), cases: 14, rounds, sourceHashes: Object.fromEntries(["frontend/src/workers/packingWorker.js", "frontend/src/services/localData.js", "frontend/src/utils/packingResumeFingerprint.js", "frontend/test/fixtures/packing-acceptance-v1.mjs", "frontend/scripts/check-packing-acceptance-matrix.mjs"].map(p => [p, hash(path.join(root, p))])), oracle: { geometryPrecision: "unrounded resumePackedBoxes, independently expanded from source quantities/dimensions", geometryToleranceCm: EPS, displayedDtoTolerance: DISPLAY_EPS, checks: ["source-row counts", "unique physical identities", "source dimensions/weights/flags", "all requested containers", "box count proof", "occupied envelope and global gap", "physical collision", "payload", "upright axis", "non-stack columns", "support union area", "support center/corners/quadrants", "DTO source precision", "public weight/volume conservation", "complete recommendation"] }, results: [] };
  write(path.join(output, "fixtures.json"), packingAcceptanceCases);
  for (const round of rounds) for (const fixture of packingAcceptanceCases) {
    const directory = path.join(output, round, fixture.id);
    const child = spawnSync(process.execPath, [script, "--child", fixture.id, round, directory], { timeout: 60000, encoding: "utf8", windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
    const receiptPath = path.join(directory, "receipt.json");
    const receipt = fs.existsSync(receiptPath) ? JSON.parse(fs.readFileSync(receiptPath, "utf8")) : { id: fixture.id, title: fixture.title, round, passed: false, error: child.error?.message || child.stderr || `exit ${child.status}`, timedOut: child.error?.code === "ETIMEDOUT" };
    receipt.directory = path.relative(root, directory).replaceAll("\\", "/");
    summary.results.push(receipt);
    write(path.join(output, "summary.json"), summary);
    console.log(JSON.stringify({ round, id: fixture.id, passed: receipt.passed, elapsedMs: receipt.elapsedMs, error: receipt.passed ? undefined : receipt.error?.split("\n")[0] }));
  }
  summary.oracleSelfTests = oracleSelfTests(output);
  write(path.join(output, "oracle-self-tests.json"), summary.oracleSelfTests);
  summary.finishedAt = new Date().toISOString(); summary.totalRuns = summary.results.length; summary.passedRuns = summary.results.filter(r => r.passed).length; summary.passed = summary.passedRuns === 42 && summary.oracleSelfTests.allPassed;
  summary.productionSourcesUnchanged = Object.entries(summary.sourceHashes).every(([p, before]) => hash(path.join(root, p)) === before);
  summary.passed &&= summary.productionSourcesUnchanged;
  write(path.join(output, "summary.json"), summary);
  console.log(JSON.stringify({ summary: path.join(output, "summary.json"), totalRuns: 42, passedRuns: summary.passedRuns, passed: summary.passed }));
  process.exitCode = summary.passed ? 0 : 1;
}
