// Callers must only combine results for the exact same cargo/settings goal.
// Search-mode changes are allowed; changed geometry or requirements are not.
export function retainPackingCandidates(incoming, previous) {
  if (!incoming && !previous) return null;
  const result = { ...(previous || {}), ...(incoming || {}) };
  const goal = result.loadingGoal || incoming?.evaluations?.[0]?.loadingGoal || previous?.evaluations?.[0]?.loadingGoal || {};
  const compare = goal.mode === "fixed-capacity"
    ? (a, b) => compareFixed(a, b, goal)
    : compareAllCargo;
  const retained = new Map();
  // Insert previous first, so a tie cannot silently replace a verified solution.
  for (const evaluation of [...(previous?.evaluations || []), ...(incoming?.evaluations || [])]) {
    const id = evaluation?.container?.id;
    if (id === undefined || id === null || String(id) === "") continue;
    const key = String(id);
    const current = retained.get(key);
    if (!current || compare(evaluation, current) < 0) retained.set(key, evaluation);
  }
  const evaluations = [...retained.values()].sort(compare);
  return {
    ...result,
    evaluations,
    bestContainerId: evaluations.find((evaluation) => isFeasible(evaluation)
      && (goal.mode !== "fixed-capacity" || evaluation.requiredFulfilled === true))?.container.id || null
  };
}

export function markPackingSearchStopped(result) {
  if (!result || typeof result !== "object") return result;
  return {
    ...result,
    searchStopped: true,
    evaluations: (result.evaluations || []).map((evaluation) => ({ ...evaluation, searchStopped: true }))
  };
}

function compareFixed(a, b, goal) {
  const fulfilled = (evaluation) => evaluation.requiredFulfilled === true && isFeasible(evaluation);
  const fulfilledDiff = Number(fulfilled(b)) - Number(fulfilled(a));
  if (fulfilledDiff) return fulfilledDiff;
  if (!fulfilled(a)) {
    // An optional box never compensates for a missing required box.
    const requiredDiff = requiredQuantity(b) - requiredQuantity(a);
    if (requiredDiff) return requiredDiff;
    return 0;
  }
  const primary = goal.optionalObjective === "quantity" ? "optionalLoadedQuantity" : "optionalLoadedVolumeM3";
  const secondary = goal.optionalObjective === "quantity" ? "optionalLoadedVolumeM3" : "optionalLoadedQuantity";
  return numeric(b[primary]) - numeric(a[primary])
    || numeric(b[secondary]) - numeric(a[secondary])
    || boxCount(a) - boxCount(b);
}

function compareAllCargo(a, b) {
  const feasibleDiff = Number(isFeasible(b)) - Number(isFeasible(a));
  if (feasibleDiff) return feasibleDiff;
  const statusRank = (evaluation) => ({ fit: 0, estimated: 1, "balance-blocked": 2 }[evaluation.fitStatus] ?? 3);
  const statusDiff = statusRank(a) - statusRank(b);
  if (statusDiff) return statusDiff;
  // Match the solver's all-cargo ranking: fewer containers first, then
  // comparable freight, never treating a missing quote as a free shipment.
  const boxes = boxCount(a) - boxCount(b);
  if (boxes) return boxes;
  const priceA = comparablePrice(a);
  const priceB = comparablePrice(b);
  if (priceA && priceB && priceA.currency === priceB.currency) {
    const difference = priceA.amount - priceB.amount;
    if (Math.abs(difference) > 0.0001) return difference;
  }
  const fill = numeric(b.averageFillPercent ?? b.firstBoxFillPercent) - numeric(a.averageFillPercent ?? a.firstBoxFillPercent);
  return Math.abs(fill) > 0.0001 ? fill : 0;
}

function comparablePrice(evaluation) {
  const recommendation = evaluation.recommendation || {};
  if (recommendation.priceAvailable === false || recommendation.priceComparisonEligible === false || evaluation.estimatedBoxes) return null;
  const amount = Number(recommendation.estimatedFreight ?? evaluation.estimatedFreight);
  const currency = String(recommendation.referenceCurrency || evaluation.referenceCurrency || "").trim().toUpperCase();
  return Number.isFinite(amount) && amount > 0 && currency ? { amount, currency } : null;
}

function isFeasible(evaluation) {
  return evaluation.fitStatus === "fit" && evaluation.feasible !== false && evaluation.complianceFeasible !== false;
}

function requiredQuantity(evaluation) {
  if (Array.isArray(evaluation.loadedByCargo)) {
    return evaluation.loadedByCargo.filter((row) => row.requirement === "required").reduce((sum, row) => sum + numeric(row.quantity), 0);
  }
  return numeric(evaluation.requiredLoadedQuantity);
}

function boxCount(evaluation) {
  const count = numeric(evaluation.boxes);
  return count > 0 ? count : Number.MAX_SAFE_INTEGER;
}

function numeric(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}
