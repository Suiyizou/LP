import test from "node:test";
import assert from "node:assert/strict";
import { cloneDefaultContainers } from "../src/services/localData.js";
import { retainPackingCandidates } from "../src/utils/packingCandidate.js";
import { packingContextFingerprint, packingLayoutFingerprint, packingResumeFingerprint } from "../src/utils/packingResumeFingerprint.js";
import { calculate } from "../src/workers/packingWorker.js";

const dry = cloneDefaultContainers().find(c => c.id === "20gp");
const request = {
  containers: [dry],
  cargos: [{ id: "A", quantity: 1, lengthCm: 61, widthCm: 22, heightCm: 32, weightKg: 500 }],
  globalGapCm: 1, accessSettings: { doorEnd: "max" }, optimizationGoal: "overall", searchMode: "fast"
};

test("only search mode may change while retaining verified candidates", () => {
  const key = packingContextFingerprint(request);
  const slower = { ...request, searchMode: "standard", resumeEvaluations: [{}] };
  assert.equal(key, packingContextFingerprint(slower));
  assert.notEqual(packingResumeFingerprint(dry, request), packingResumeFingerprint(dry, slower));
  for (const change of [
    { accessSettings: { capacityKg: 499 } },
    { globalGapCm: 1.00001 },
    { balanceSettings: { profile: "rail" } },
    { supportRatioPercent: 95 },
    { cargos: [{ ...request.cargos[0], nonStack: true }] },
    { containers: [{ ...dry, payloadKg: 480 }] },
    { containers: [{ ...dry, referenceCurrency: "EUR" }] },
    { rackOptions: [{ id: "rack" }] },
    { specialOptions: [{ id: "open-top" }] },
    { optimizationGoal: "peak" },
    { loadingGoal: { mode: "fixed-capacity" } }
  ]) assert.notEqual(key, packingContextFingerprint({ ...request, ...change }));
});

test("forklift limit changes remove all old winners, mixed plans and stale suggestions", () => {
  const before = calculate(request);
  assert.equal(before.bestContainerId, dry.id);
  before.evaluations.push({ ...before.evaluations[0], container: { id: "mixed-plan" } });
  before.specialSuggestion = { ids: ["20ot"] };
  const blocked = calculate({ ...request, searchMode: "standard", accessSettings: { capacityKg: 499 } });
  assert.equal(blocked.bestContainerId, null);
  assert.notEqual(blocked.contextFingerprint, before.contextFingerprint);
  const result = retainPackingCandidates(blocked, before);
  assert.equal(result.bestContainerId, null);
  assert.equal(result.evaluations.length, 1);
  assert.equal(result.evaluations[0].fitStatus, "loading-blocked");
  assert.equal(result.advice, undefined);
  assert.equal(result.specialSuggestion, undefined);
});

test("detached partial messages cannot restore comparative freight across currencies", () => {
  const input = { ...request, containers: [dry, { ...dry, id: "other", referenceCurrency: "EUR" }] };
  let retained;
  const final = calculate(input, {
    onStageResult(stage) {
      assert.equal(stage.contextFingerprint, packingContextFingerprint(input));
      retained = retainPackingCandidates(structuredClone(stage), retained);
    }
  });
  const merged = retainPackingCandidates(structuredClone(final), retained);
  assert.ok(merged.advice);
  assert.equal(merged.partial, false);
  assert.equal(merged.stage, undefined);
  assert.equal(merged.bestContainerId, final.bestContainerId);
  for (const row of merged.evaluations.filter(e => e.fitStatus === "fit")) {
    assert.equal(row.recommendation.priceComparisonEligible, false);
    assert.equal(row.recommendation.priceExclusionReason, "currency-set-mismatch");
  }
});

test("the same resume input does not imply the same winning layout or breakdown", () => {
  const row = percent => ({
    container: { id: "20gp" }, fitStatus: "fit", boxes: percent === 80 ? 1 : 2,
    optimizationGoal: "overall", resumeFingerprint: "same-request",
    volumeUtilization: { overallPercent: percent, peakPercent: percent }
  });
  const better = { bestContainerId: "20gp", contextFingerprint: "a", partial: true, evaluations: [row(80)] };
  const worse = { ...better, partial: false, evaluations: [row(40)], advice: { overall: 40 }, rackSuggestion: { id: "x" } };
  const merged = retainPackingCandidates(worse, better);
  assert.equal(merged.evaluations[0], better.evaluations[0]);
  assert.equal(merged.advice, undefined);
  assert.equal(merged.rackSuggestion, undefined);
});

test("a fresh special-equipment alternative must not persist after it is ruled out", () => {
  const noFit = { bestContainerId: null, evaluations: [], contextFingerprint: "a" };
  const alt = { ...noFit, specialSuggestion: { ids: ["20ot"] } };
  assert.deepEqual(retainPackingCandidates(alt, noFit).specialSuggestion, alt.specialSuggestion);
  assert.equal(retainPackingCandidates(noFit, alt).specialSuggestion, undefined);
});

test("layout fingerprints cover physical and resumable placements but ignore quote and progress changes", () => {
  const row = calculate(request).evaluations[0];
  const hash = packingLayoutFingerprint(row);
  const restored = JSON.parse(JSON.stringify(row));
  restored.recommendation = { priceAvailable: false };
  restored.container.referenceCurrency = "CHF";
  restored.trace = [];
  restored.searchStopped = true;
  assert.equal(hash, packingLayoutFingerprint(restored));
  for (const change of [
    e => { e.packedBoxes[0].placed[0].physicalXCm += 1; },
    e => { e.packedBoxes[0].placed.length = 0; },
    e => { e.resumePackedBoxes[0].placed.length = 0; },
    e => { e.container.widthCm += 5; },
    e => { e.totalUnits++; },
    e => { e.requiredFulfilled = false; },
    e => { e.volumeUtilization.overallPercent = 100; },
    e => { e.boxAccess = ["blocked"]; },
    e => { e.complianceFeasible = false; }
  ]) {
    const copy = structuredClone(restored);
    change(copy);
    assert.notEqual(hash, packingLayoutFingerprint(copy));
  }
});

test("a stage from another manifest may not replace a verified result when its context is absent", () => {
  const latest = {contextFingerprint: "current", evaluations: [], bestContainerId: null};
  const old = {bestContainerId: "20gp", evaluations: [{container: dry, fitStatus: "fit"}]};
  const merged = retainPackingCandidates(latest, old);
  assert.deepEqual(merged.evaluations, []);
  assert.equal(merged.bestContainerId, null);
});

test("fixed capacity and unrestricted runs cannot carry over each other's layouts", () => {
  const full = calculate(request);
  const fixed = calculate({ ...request, loadingGoal: { mode: "fixed-capacity", containerId: dry.id, containerCount: 1 } });
  assert.ok(fixed.contextFingerprint && full.contextFingerprint);
  assert.notEqual(fixed.contextFingerprint, full.contextFingerprint);
  assert.equal(retainPackingCandidates(fixed, full).evaluations[0], fixed.evaluations[0]);
  assert.equal(retainPackingCandidates(full, fixed).evaluations[0], full.evaluations[0]);
});
