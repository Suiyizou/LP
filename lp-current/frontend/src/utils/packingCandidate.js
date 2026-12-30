import { fixedSeaWarnings, rankSmart } from "./smartRecommendation.js";
// A standard/fast switch may share candidates. Changes to the manifest,
// handling constraints or available equipment invalidate the entire old set,
// including mixed layouts with no per-container resume fingerprint.
export function retainPackingCandidates(incoming, previous) {
  if (!incoming && !previous) return null;
  if (incoming && previous && incoming.contextFingerprint !== previous.contextFingerprint) previous = null;
  const result = { ...(incoming || previous) };
  const goal = result.loadingGoal || incoming?.evaluations?.[0]?.loadingGoal || previous?.evaluations?.[0]?.loadingGoal || {};
  const compare = goal.mode === "fixed-capacity"
    ? (a, b) => compareFixed(a, b, goal)
    : compareAllCargo;
  const retained = new Map();
  // Preserve verified results on a tie, except when a worker refreshes a
  // partial row. Its final quote eligibility and access metadata may change.
  for (const evaluation of [...(previous?.evaluations || []), ...(incoming?.evaluations || [])]) {
    const id = evaluation?.container?.id;
    if (id === undefined || id === null || String(id) === "") continue;
    const key = String(id);
    const current = retained.get(key);
    const comparison = current ? compare(evaluation, current) : -1;
    const refresh = comparison === 0 && previous?.partial && incoming?.contextFingerprint &&
      (evaluation.resumeFingerprint && evaluation.resumeFingerprint === current.resumeFingerprint ||
        incoming.partial === false && goal.mode !== "fixed-capacity");
    if (comparison < 0 || refresh) retained.set(key, evaluation);
  }
  const evaluations = [...retained.values()].sort((a, b) => compare(a, b) ||
    Number(b.container.id === result.bestContainerId) - Number(a.container.id === result.bestContainerId));
  result.smartChoice = rankSmart(evaluations, result.optimizationGoal);
  const winner = evaluations.find((evaluation) => isFeasible(evaluation)
    && (goal.mode !== "fixed-capacity" || evaluation.requiredFulfilled === true));
  // A faster run can beat a later run. Never display a breakdown or an
  // equipment suggestion from a different winner beside the retained one.
  const owner = [incoming, previous].find(r => winner && r?.bestContainerId === winner.container.id &&
    r.evaluations?.includes(winner));
  for (const key of ["advice", "specialSuggestion", "rackSuggestion"]) {
    // Special equipment can be suggested even when every dry container failed.
    const source = !winner && key === "specialSuggestion" ? incoming || previous : owner;
    if (source?.[key]) result[key] = source[key];
    else delete result[key];
  }
  return {
    ...result,
    evaluations,
    bestContainerId: winner?.container.id || null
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
    if (!!a.validPartial !== !!b.validPartial) return a.validPartial ? -1 : 1;
    const requiredDiff = requiredQuantity(b) - requiredQuantity(a);
    if (requiredDiff) return requiredDiff;
    return 0;
  }
  const primary = goal.optionalObjective === "quantity" ? "optionalLoadedQuantity" : "optionalLoadedVolumeM3";
  const secondary = goal.optionalObjective === "quantity" ? "optionalLoadedVolumeM3" : "optionalLoadedQuantity";
  return numeric(b[primary]) - numeric(a[primary])
    || numeric(b[secondary]) - numeric(a[secondary])
    || boxCount(a) - boxCount(b)
    || fixedSeaWarnings(a) - fixedSeaWarnings(b);
}

function compareAllCargo(a, b) {
  const feasibleDiff = Number(isFeasible(b)) - Number(isFeasible(a));
  if (feasibleDiff) return feasibleDiff;
  const statusRank = (evaluation) => ({ fit: 0, estimated: 1, "balance-blocked": 2 }[evaluation.fitStatus] ?? 3);
  const statusDiff = statusRank(a) - statusRank(b);
  if (statusDiff) return statusDiff;
  const goal = a.optimizationGoal || b.optimizationGoal;
  if (goal && a.optimizationGoal === b.optimizationGoal && a.volumeUtilization && b.volumeUtilization) {
    const primary = goal === 'peak' ? 'peakPercent' : 'overallPercent';
    const secondary = goal === 'peak' ? 'overallPercent' : 'peakPercent';
    const primaryDiff = numeric(b.volumeUtilization[primary]) - numeric(a.volumeUtilization[primary]);
    if (Math.abs(primaryDiff) > 0.0001) return primaryDiff;
    const secondaryDiff = numeric(b.volumeUtilization[secondary]) - numeric(a.volumeUtilization[secondary]);
    if (Math.abs(secondaryDiff) > 0.0001) return secondaryDiff;
  }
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
  return evaluation.fitStatus === "fit" && evaluation.feasible !== false && evaluation.complianceFeasible !== false &&
    evaluation.loadingStatus !== "blocked" && !evaluation.boxAccess?.includes("blocked");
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
