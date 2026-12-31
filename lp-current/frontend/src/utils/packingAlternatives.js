// Keep the existing smart utilisation policy separate from priced alternatives.
// Compare only fully enumerated loads with the same currency and no downgrade.
export function planningAlternatives(selected, candidates) {
  const access = { ready: 0, review: 1 };
  const valid = e => e?.fitStatus === "fit" && e.feasible && e.complianceFeasible &&
    !e.estimatedBoxes && !e.balanceBlocked && !e.placementConstraintsBlocked &&
    e.boxes > 0 && e.packedBoxes?.length === e.boxes && e.loadingStatus in access &&
    e.packedBoxes.every(b => ["green","yellow"].includes(b.balanceValidation?.severity));
  if (!valid(selected)) return [];
  const warnings = e => e.packedBoxes.filter(b => b.balanceValidation.severity === "yellow").length;
  const price = e => {
    const q = e.recommendation;
    return q?.priceComparisonEligible && q.priceAvailable && q.estimatedFreight > 0 &&
      Number.isFinite(q.estimatedFreight) && q.referenceCurrency &&
      q.referenceCurrency === selected.recommendation?.referenceCurrency ? q.estimatedFreight : null;
  };
  const current = price(selected);
  const rows = candidates.filter(e => e.container.id !== selected.container.id &&
    valid(e) && access[e.loadingStatus] <= access[selected.loadingStatus] &&
    warnings(e) <= warnings(selected) && e.boxes <= selected.boxes);
  const cheaper = current && rows.filter(e=>price(e) && price(e)<current)
    .sort((a,b)=>price(a)-price(b) || a.boxes-b.boxes)[0];
  const fewer = rows.filter(e=>e.boxes<selected.boxes)
    .sort((a,b)=>a.boxes-b.boxes || (price(a)??Infinity)-(price(b)??Infinity) ||
      b.volumeUtilization.overallPercent-a.volumeUtilization.overallPercent)[0];
  const green = warnings(selected) && rows.find(e=>!warnings(e));
  return [...new Set([cheaper,fewer,green].filter(Boolean))].map(e=>({
    evaluation:e, saved:current && price(e) ? current-price(e) : null,
    reason:e===cheaper?"saving":e===green?"balanced":"fewer"
  }));
}
