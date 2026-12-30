// Compare every alternative to the same utilization maximum. A pairwise
// "within two points" comparator would be non-transitive.
export const SMART_MARGIN = 2;

// Use the same tie-break in fixed-capacity search and in retained UI results.
// Rail plans have a separate balance score.
export function fixedSeaWarnings(evaluation) {
  if (evaluation.container?.balanceSettings?.profile === "rail") return 0;
  return (evaluation.packedBoxes || []).filter(b => b.balanceValidation?.severity === "yellow").length;
}

const access = { ready: 0, review: 1, special: 2 };
function severity(e) {
  return Math.max(...e.packedBoxes.map(b =>
    ({green:0, yellow:1})[b.balanceValidation?.severity] ?? Infinity));
}
function complete(e) {
  return e?.fitStatus === "fit" && e.feasible && e.complianceFeasible &&
    e.packedBoxes?.length === e.boxes && e.boxes > 0 &&
    Number.isFinite(e.volumeUtilization?.overallPercent) &&
    !e.balanceBlocked && !e.placementConstraintsBlocked &&
    Number.isFinite(severity(e)) && !["unknown","blocked"].includes(e.loadingStatus);
}
export function rankSmart(sorted, goal) {
  if (goal !== "smart") return;
  const top = sorted.find(complete);
  if (!top || top.boxes <= 1) return;
  const max = top.volumeUtilization.overallPercent;
  let best = top;
  for (const e of sorted) {
    if (e.boxes >= best.boxes || !complete(e) || severity(e) > severity(top)) continue;
    if (e.loadingStatus !== top.loadingStatus &&
        !(access[e.loadingStatus] <= access[top.loadingStatus])) continue;
    if (max - e.volumeUtilization.overallPercent <= SMART_MARGIN + 1e-9) best = e;
  }
  if (best !== top) {
    sorted.splice(sorted.indexOf(best),1);
    sorted.unshift(best);
    return { maximum: max, difference: max - best.volumeUtilization.overallPercent,
      saved: top.boxes - best.boxes, alternative: top.container.id };
  }
}
