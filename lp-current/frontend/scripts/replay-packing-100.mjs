// Frozen synthetic cargo lists and reviewed recommendations from 20261231-info-v1.
// Execute with Node, without a browser, an API or any production accounts.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { isDeepStrictEqual } from "node:util";
import { ALL_CONTAINERS, calculate, auditEvaluation } from "./packing-history-audit.mjs";

const url = new URL("../test/fixtures/packing-100-info-v1.jsonl", import.meta.url);
const source = readFileSync(url, "utf8").replaceAll("\r\n", "\n");
const sha = value => createHash("sha256").update(value).digest("hex");
const input = sha(source);
assert.equal(input, "da4f1bb089814d317c4324fb45bd68df3383adcc35824254a00359d21551c5c8");
const cases = source.trim().split("\n").map(line => JSON.parse(line));
assert.equal(cases.length, 100);
assert.equal(new Set(cases.map(row => row.id)).size, 100);
const dry = ALL_CONTAINERS.filter(c => ["20gp", "20hq", "40gp", "40hq", "45hq"].includes(c.id));
const racks = ALL_CONTAINERS.filter(c => c.equipmentClass === "FR");
const special = ALL_CONTAINERS.filter(c => ["FR", "OT"].includes(c.equipmentClass));

function solve(cargos, containers) {
  const request = {
    cargos, containers, rackOptions: racks, specialOptions: special,
    globalGapCm: 1, searchMode: "standard", optimizationGoal: "smart",
    utilizationPercent: 90, supportRatioPercent: 80, nonStackSupportRatioPercent: 98.5,
    accessSettings: { doorEnd: "max" },
    balanceSettings: {
      greenLimitPercent: 2.5, redLimitPercent: 5, frontMaxPercent: 60,
      rearMinPercent40FR: 30, lateralOffsetLimitCm: 8, skipBelowWeightKg: 18000
    },
    loadingGoal: { mode: "all-cargo", containerId: "40hq", containerCount: 1, optionalObjective: "volume" }
  };
  const start = performance.now();
  const result = calculate(request);
  const ms = Math.round(performance.now() - start);
  const qty = cargos.reduce((n, c) => n + c.quantity, 0);
  const fits = result.evaluations.filter(e => e.fitStatus === "fit").map(e => {
    const checks = auditEvaluation(e, cargos, containers.map(c => c.id),
      { gap: 1, requireAll: true, requireFull: true });
    assert.deepEqual(checks.errors, []);
    assert.equal(checks.loadedQty, qty);
    assert.equal(checks.ids.length, e.boxes);
    assert.ok(!checks.balance.includes("red"), "Red balance on a feasible plan");
    return { id: e.container.id, boxes: checks.ids, util: +checks.pct.toFixed(4),
      balance: checks.balance, access: checks.access, status: e.loadingStatus, warnings: checks.warnings };
  });
  return { result, fits, ms };
}

function inspect({ cargos, expected }) {
  const { result, fits, ms } = solve(cargos, dry);
  const best = result.bestContainerId || null;
  const pick = fits.find(e => e.id === best);
  assert.equal(Boolean(best), fits.length > 0, "Missing or invalid recommendation");
  if (best) assert.ok(pick, "Selected plan did not pass the audit");
  const fr = best ? [] : solve(cargos, racks).fits;
  const specialIds = result.specialSuggestion?.ids ?? [];
  if (specialIds.length) {
    if (pick) assert.ok(fits.every(e => e.boxes.length > specialIds.length), "Special equipment saves no boxes");
    else assert.ok(fr.some(e => isDeepStrictEqual(e.boxes, specialIds)), "Unconfirmed rack suggestion");
  }
  const smart = result.smartChoice;
  if (smart) {
    const alt = fits.find(e => e.id === smart.alternative);
    assert.ok(alt && alt.boxes.length > pick.boxes.length);
    assert.ok(smart.difference <= 2 + 1e-9 && alt.util - pick.util <= 2.0001);
    assert.ok(!pick.balance.includes("yellow") || alt.balance.includes("yellow"));
  }
  const actual = { best, boxes: pick?.boxes ?? [], util: pick?.util ?? null,
    balance: pick?.balance ?? [], access: pick?.access ?? [], status: pick?.status ?? null,
    special: specialIds, smart: smart?.alternative ?? null };
  const changes = Object.keys(expected).filter(key => !isDeepStrictEqual(actual[key], expected[key]));
  return { actual, changes, ms, fits, fr, ...(changes.length ? { expected } : {}) };
}

if (!isMainThread) {
  for (const index of workerData) {
    const row = cases[index];
    try {
      parentPort.postMessage({ id: row.id, ...inspect(row) });
    } catch (e) {
      parentPort.postMessage({ id: row.id, error: e.stack || String(e) });
    }
  }
} else {
  const workers = Math.min(8, Math.max(1, availableParallelism() - 1));
  const base = fileURLToPath(new URL("../../output/packing-history/", import.meta.url));
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, "info-v1-"));
  console.log(dir);
  const rows = [];
  await Promise.all(Array.from({ length: workers }, (_, i) => new Promise((resolve, reject) => {
    const indices = cases.map((_, n) => n).filter(n => n % workers === i);
    const thread = new Worker(new URL(import.meta.url), { workerData: indices });
    thread.on("message", row => {
      rows.push(row);
      if (rows.length % 10 === 0) console.log(rows.length, "/", cases.length);
    });
    thread.on("error", reject);
    thread.on("exit", code => code ? reject(Error("Worker exit " + code)) : resolve());
  })));
  rows.sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(rows.map(r => r.id), cases.map(r => r.id));
  const selected = rows.filter(r => r.actual?.best);
  const times = rows.filter(r => !r.error).map(r => r.ms).sort((a, b) => a - b);
  const summary = {
    baseline: "20261231-info-v1", input, workers, node: process.version,
    worker: sha(readFileSync(new URL("../src/workers/packingWorker.js", import.meta.url))),
    cases: rows.length, dry: selected.length,
    green: selected.filter(r => r.actual.balance.every(c => c === "green")).length,
    rackHints: rows.filter(r => r.actual && !r.actual.best && r.actual.special.length).length,
    specialWithDry: selected.filter(r => r.actual.special.length).length,
    smart: selected.filter(r => r.actual.smart).length,
    dryCandidates: rows.flatMap(r => r.fits ?? []).length,
    rackCandidates: rows.flatMap(r => r.fr ?? []).length,
    medianMs: times.length === 100 ? (times[49] + times[50]) / 2 : null,
    errors: rows.filter(r => r.error).map(r => r.id),
    reviewChanges: rows.filter(r => r.changes?.length).map(r => r.id)
  };
  writeFileSync(join(dir, "report.json"), JSON.stringify({ summary, rows }, null, 2) + "\n");
  console.log(JSON.stringify(summary));
  if (summary.errors.length || summary.reviewChanges.length) process.exitCode = summary.errors.length ? 1 : 2;
}
