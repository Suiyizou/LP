const nonNegative = value => Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : 0;
const placementQuantity = item => Math.max(1, Math.floor(nonNegative(item.groupQuantity || item.quantity || 1)));

function cargoUnitWeight(cargo) {
  const quantity = nonNegative(cargo?.quantity);
  return cargo?.totalWeightKg != null && quantity > 0 && Number.isFinite(Number(cargo.totalWeightKg))
    ? nonNegative(cargo.totalWeightKg) / quantity
    : nonNegative(cargo?.weightKg);
}

function cargoUnitVolume(cargo) {
  return nonNegative(cargo?.lengthCm) * nonNegative(cargo?.widthCm) * nonNegative(cargo?.heightCm) / 1_000_000;
}

function rowIndex(item, cargos) {
  const index = item?.cargoIndex == null ? -1 : Number(item.cargoIndex);
  if (Number.isInteger(index) && index >= 0 && index < cargos.length) return index;
  return item?.cargoId == null ? -1 : cargos.findIndex(cargo => String(cargo.id) === String(item.cargoId));
}

export function packingReportSummary(options = {}) {
  const evaluation = options.evaluation || {};
  const boxes = (evaluation.packedBoxes || []).filter(b => b.placed?.length);
  if (!boxes.length && options.placements?.length) boxes.push({ container: options.container, placed: options.placements });
  const cargos = options.cargos || [];
  const loadingGoal = evaluation.loadingGoal || options.loadingGoal || {};
  const fixedCapacity = loadingGoal.mode === 'fixed-capacity';
  const rows = cargos.map((cargo, cargoIndex) => ({
    cargoId: cargo.id, cargoIndex, name: cargo.name || cargo.model || String(cargoIndex + 1),
    requirement: cargo.loadRequirement === 'optional' ? 'optional' : 'required',
    requested: nonNegative(cargo.quantity), loaded: 0, unloaded: 0, reason: '',
  }));
  let loadedUnits = 0;
  let loadedSourceUnits = 0;
  let weightKg = 0;
  let volumeM3 = 0;
  let loadedCrateCount = 0;
  let loadedTareKg = 0;
  let capacityM3 = 0;
  const groups = new Map();
  for (const box of boxes) {
    const container = box.container || options.container || {};
    capacityM3 += cargoUnitVolume(container);
    for (const item of box.placed) {
      const quantity = placementQuantity(item);
      const index = rowIndex(item, cargos);
      const cargo = cargos[index];
      if (index >= 0) rows[index].loaded += quantity;
      loadedUnits += quantity;
      const isDerivedCrate = cargo?.packageInfo?.algorithmBasis === 'derived-crate-plan';
      loadedSourceUnits += quantity * (isDerivedCrate ? Math.max(1, nonNegative(cargo.packageInfo.innerCargo?.piecesPerPackage)) : 1);
      loadedCrateCount += isDerivedCrate ? quantity : 0;
      loadedTareKg += isDerivedCrate ? quantity * nonNegative(cargo.packageInfo.prepacking?.tareWeightKg) : 0;
      // Placement DTO weights/volumes are totals for grouped units. Source data
      // avoids DTO rounding while counting only cartons actually placed.
      weightKg += cargo ? cargoUnitWeight(cargo) * quantity : nonNegative(item.weightKg);
      volumeM3 += cargo ? cargoUnitVolume(cargo) * quantity : nonNegative(item.volumeM3);
    }
    const rawPrice = container.referencePrice ?? container.price ?? container.freightPrice;
    const price = rawPrice != null && Number(rawPrice) > 0 && Number.isFinite(Number(rawPrice)) ? Number(rawPrice) : null;
    const currency = String(container.referenceCurrency || container.currency || '').toUpperCase();
    const key = JSON.stringify([container.id, container.name, price, currency, container.referencePriceSource]);
    if (!groups.has(key)) groups.set(key, { name: container.name, count: 0, price, currency, source: container.referencePriceSource || '', basis: container.referencePriceBasis || '', quoteId: container.routeQuoteId || '' });
    groups.get(key).count++;
  }
  const rates = [...groups.values()];
  const subtotals = {};
  for (const r of rates) if (r.price != null && r.currency) subtotals[r.currency] = (subtotals[r.currency] || 0) + r.price * r.count;
  const unloadedMetadata = new Map((evaluation.unloadedByCargo || []).map(row => [rowIndex(row, cargos), row]));
  for (const row of rows) {
    row.unloaded = Math.max(0, row.requested - row.loaded);
    row.reason = row.unloaded > 0
      ? unloadedMetadata.get(row.cargoIndex)?.reason || (row.requirement === 'required' ? 'required-not-packed' : 'capacity-or-constraints')
      : '';
  }
  const requiredFulfilled = evaluation.requiredFulfilled !== false && rows.every(row => row.requirement !== 'required' || row.unloaded === 0);
  const plannedUnits = cargos.reduce((n, c) => n + nonNegative(c.quantity), 0);
  const prepack = options.prepackingPlan?.metrics;
  return {
    rates, subtotals, quoted: rates.length > 0 && rates.every(r => r.price != null && r.currency),
    actualBoxes: boxes.length, plannedBoxes: Number(evaluation.boxes || boxes.length),
    plannedUnits, sourceUnits: plannedUnits + (prepack ? prepack.sourceUnitCount - prepack.generatedHandlingUnitCount : 0),
    loadedUnits, loadedSourceUnits, remainingUnits: rows.reduce((n, row) => n + row.unloaded, 0),
    weightKg, volumeM3, fillPercent: capacityM3 > 0 ? volumeM3 / capacityM3 * 100 : 0,
    crateCount: loadedCrateCount, tareKg: loadedTareKg,
    loadingGoal, fixedCapacity, requiredFulfilled, rows,
    goalStatus: !requiredFulfilled ? 'required-unfulfilled' : rows.some(row => row.unloaded > 0) ? 'partial' : 'complete',
    searchMode: evaluation.searchMode || evaluation.searchMeta?.mode || options.searchMode || 'balanced',
    userStopped: Boolean(evaluation.searchStopped || evaluation.userStopped || evaluation.searchMeta?.userStopped || options.searchStopped || options.userStopped),
    virtualGrouping: !options.prepackingPlan,
  };
}
