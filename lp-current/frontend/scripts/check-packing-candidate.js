import assert from "node:assert/strict";
import { markPackingSearchStopped, retainPackingCandidates } from "../src/utils/packingCandidate.js";

const goal = { mode: "fixed-capacity", containerId: "40hq", containerCount: 1, optionalObjective: "volume" };
const fixed = (overrides = {}) => ({
  container: { id: "40hq" }, loadingGoal: goal, fitStatus: "fit", requiredFulfilled: true,
  optionalLoadedVolumeM3: 7, optionalLoadedQuantity: 3, boxes: 1, searchMode: "standard",
  loadedByCargo: [{ requirement: "required", quantity: 2408 }], ...overrides
});
const result = (evaluation, overrides = {}) => ({ loadingGoal: goal, evaluations: [evaluation], partial: true, ...overrides });
const previous = fixed();
const weaker = fixed({ optionalLoadedVolumeM3: 3, optionalLoadedQuantity: 2, searchMode: "fast" });
let merged = retainPackingCandidates(result(weaker, { partial: false, stage: "complete", searchMode: "fast" }), result(previous));
assert.equal(merged.evaluations[0], previous, "worse fast candidate cannot overwrite the standard candidate");
assert.equal(merged.evaluations[0].searchMode, "standard", "candidate retains its actual search source");
assert.equal(merged.partial, false, "incoming lifecycle metadata wins");
assert.equal(merged.searchMode, "fast");
assert.equal(merged.stage, "complete");
assert.equal(merged.bestContainerId, "40hq");

const improved = fixed({ optionalLoadedVolumeM3: 8, searchMode: "fast" });
assert.equal(retainPackingCandidates(result(improved), result(previous)).evaluations[0], improved);
const temptingFailure = fixed({ requiredFulfilled: false, fitStatus: "required-unfulfilled", optionalLoadedVolumeM3: 30 });
assert.equal(retainPackingCandidates(result(temptingFailure), result(previous)).evaluations[0], previous, "required completeness dominates optional volume");
assert.equal(retainPackingCandidates(result(previous), result(temptingFailure)).evaluations[0], previous);
const unsafe = fixed({ complianceFeasible: false, optionalLoadedVolumeM3: 100 });
assert.equal(retainPackingCandidates(result(unsafe), result(previous)).evaluations[0], previous, "invalid candidates cannot displace a feasible candidate");

const fewerRequired = fixed({ requiredFulfilled: false, fitStatus: "required-unfulfilled", loadedByCargo: [{ requirement: "required", quantity: 2300 }, { requirement: "optional", quantity: 100 }] });
const moreRequired = fixed({ requiredFulfilled: false, fitStatus: "required-unfulfilled", loadedByCargo: [{ requirement: "required", quantity: 2400 }] });
merged = retainPackingCandidates(result(fewerRequired), result(moreRequired));
assert.equal(merged.evaluations[0], moreRequired);
assert.equal(merged.bestContainerId, null, "incomplete required cargo is not a feasible recommendation");

const manySmall = fixed({ optionalLoadedQuantity: 7, optionalLoadedVolumeM3: 3 });
const quantityGoal = { ...goal, optionalObjective: "quantity" };
assert.equal(retainPackingCandidates(result(manySmall, { loadingGoal: quantityGoal }), result(previous)).evaluations[0], manySmall, "quantity objective prioritizes count");
assert.equal(retainPackingCandidates(result(manySmall), result(previous)).evaluations[0], previous, "volume objective prioritizes volume");
const tie = fixed({ searchMode: "fast" });
assert.equal(retainPackingCandidates(result(tie), result(previous)).evaluations[0], previous, "ties preserve the existing candidate");

const allCargo = { mode: "all-cargo" };
const all = (overrides = {}) => ({
  container: { id: "40hq" }, fitStatus: "fit", boxes: 2, searchMode: "standard", averageFillPercent: 75,
  recommendation: { estimatedFreight: 4000, referenceCurrency: "USD", priceAvailable: true, priceComparisonEligible: true },
  ...overrides
});
const allResult = (evaluations) => ({ loadingGoal: allCargo, evaluations });
const complete = all();
assert.equal(retainPackingCandidates(allResult([all({ fitStatus: "estimated", boxes: 1 })]), allResult([complete])).evaluations[0], complete, "estimated fit cannot replace verified fit");
const oneBox = all({ boxes: 1 });
assert.equal(retainPackingCandidates(allResult([oneBox]), allResult([complete])).evaluations[0], oneBox);
const cheaper = all({ recommendation: { ...complete.recommendation, estimatedFreight: 3500 } });
assert.equal(retainPackingCandidates(allResult([cheaper]), allResult([complete])).evaluations[0], cheaper);
const missingQuote = all({ recommendation: { estimatedFreight: null, referenceCurrency: "USD", priceAvailable: false } });
assert.equal(retainPackingCandidates(allResult([missingQuote]), allResult([complete])).evaluations[0], complete, "null price must not look cheaper than a real quote");
const differentCurrency = all({ recommendation: { ...complete.recommendation, estimatedFreight: 100, referenceCurrency: "CNY" } });
assert.equal(retainPackingCandidates(allResult([differentCurrency]), allResult([complete])).evaluations[0], complete, "currencies cannot be compared numerically");
const otherContainer = all({ container: { id: "20gp" }, boxes: 1 });
merged = retainPackingCandidates(allResult([otherContainer]), allResult([complete]));
assert.equal(merged.evaluations.length, 2, "candidates from other container types remain available");
assert.equal(merged.bestContainerId, "20gp");

const before = JSON.stringify(result(previous));
const stopped = markPackingSearchStopped(result(previous));
assert.equal(stopped.searchStopped, true);
assert.equal(stopped.evaluations[0].searchStopped, true);
assert.equal(stopped.evaluations[0].searchMode, "standard");
assert.equal(JSON.stringify(result(previous)), before, "stop markers do not mutate original candidates");
assert.equal(markPackingSearchStopped(null), null);
assert.equal(retainPackingCandidates(null, null), null);
assert.equal(retainPackingCandidates(null, result(previous)).evaluations[0], previous);
assert.equal(retainPackingCandidates(result(previous), null).evaluations[0], previous);
console.log("Packing candidate retention: 30 checks passed (fixed priorities, objective, safety, price, source mode and immutability).");
