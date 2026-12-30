import { cargoHandlingUnitType, cargoConstraintFlags } from "../utils/cargoConstraints.js";

const AXIS_EPSILON = 1e-9;

export const BULK_PREPACK_THRESHOLD = 100;

export const DEFAULT_BULK_PREPACK_SETTINGS = Object.freeze({
  threshold: BULK_PREPACK_THRESHOLD,
  maxOuterLengthCm: 220,
  maxOuterWidthCm: 110,
  maxOuterHeightCm: 110,
  shellAllowanceCm: 6,
  itemGapCm: 0,
  maxGrossWeightKg: 1500,
  tareWeightKg: 0,
  allowCrateStacking: true,
  keepCratesUpright: true
});

const DEFAULT_LABELS = Object.freeze({
  fullSuffix: "Full wooden crate",
  remainderSuffix: "Remainder wooden crate",
  modelPieces: "pcs/crate",
  remarkPrefix: "Pre-packed into wooden crates",
  reviewReminder: "Confirm crate dimensions, bracing, and tare before loading"
});

// Physical carton positions inside one crate; leave unused tail slots empty.
export function crateCartonPlacements(crate, itemGapCm = 0) {
  const [nx, ny, nz] = crate.grid;
  const [lengthCm, widthCm, heightCm] = crate.orientationCm;
  const pieces = Number(crate.pieces);
  if (![nx, ny, nz, pieces].every(Number.isInteger) || pieces < 1 || pieces > nx * ny * nz) {
    throw new Error('Invalid crate grid or carton count');
  }
  const gap = Math.max(0, Number(itemGapCm) || 0);
  return Array.from({ length: pieces }, (_, index) => ({
    unitKey: `carton-${index + 1}`, groupQuantity: 1,
    xCm: (index % nx) * (lengthCm + gap),
    yCm: (Math.floor(index / nx) % ny) * (widthCm + gap),
    zCm: Math.floor(index / (nx * ny)) * (heightCm + gap),
    lengthCm, widthCm, heightCm,
  }));
}

export function cargoPrepackFingerprint(cargos = []) {
  return JSON.stringify((Array.isArray(cargos) ? cargos : []).map((cargo, index) => ({
    index,
    id: String(cargo?.id || ""),
    name: String(cargo?.name || ""),
    model: String(cargo?.model || ""),
    lengthCm: finiteNumber(cargo?.lengthCm),
    widthCm: finiteNumber(cargo?.widthCm),
    heightCm: finiteNumber(cargo?.heightCm),
    quantity: integerQuantity(cargo?.quantity),
    weightKg: finiteNumber(cargo?.weightKg),
    totalWeightKg: nullableFiniteNumber(cargo?.totalWeightKg),
    loadRequirement: cargo?.loadRequirement === "optional" ? "optional" : "required",
    batchId: String(cargo?.batchId || ""),
    type: String(cargo?.type || ""),
    ...cargoConstraintFlags(cargo)
  })));
}

export function bulkCargoCandidates(cargos = [], threshold = BULK_PREPACK_THRESHOLD) {
  const normalizedThreshold = Math.max(1, Math.floor(finiteNumber(threshold) || BULK_PREPACK_THRESHOLD));
  return (Array.isArray(cargos) ? cargos : [])
    .map((cargo, index) => ({
      index,
      key: `${String(cargo?.id || "cargo")}::${index}`,
      cargo,
      quantity: integerQuantity(cargo?.quantity)
    }))
    .filter((item) => item.quantity > normalizedThreshold && !isExistingHandlingUnit(item.cargo));
}

export function needsBulkCargoPrepack(cargos = [], threshold = BULK_PREPACK_THRESHOLD) {
  return bulkCargoCandidates(cargos, threshold).length > 0;
}

export function buildCargoPrepackPlan(cargos = [], rawSettings = {}, options = {}) {
  const sourceCargos = Array.isArray(cargos) ? cargos : [];
  const settings = normalizeSettings(rawSettings);
  const labels = { ...DEFAULT_LABELS, ...(options.labels || {}) };
  const candidates = bulkCargoCandidates(sourceCargos, settings.threshold);
  const selectedIndexSet = normalizeSelectedIndexes(options.selectedIndexes, candidates);
  const generatedByIndex = new Map();
  const rows = [];
  const errors = [];
  const warnings = [];

  for (const candidate of candidates) {
    if (!selectedIndexSet.has(candidate.index)) continue;
    const outcome = planCargo(candidate.cargo, candidate.index, settings, labels);
    rows.push(outcome.row);
    if (outcome.error) {
      errors.push(outcome.error);
      continue;
    }
    generatedByIndex.set(candidate.index, outcome.cargos);
    warnings.push(...outcome.warnings);
  }

  const plannedCargos = sourceCargos.flatMap((cargo, index) => {
    const generated = generatedByIndex.get(index);
    return generated?.length ? generated : [{ ...cargo }];
  });
  const selectedSourceCargos = sourceCargos.filter((_, index) => selectedIndexSet.has(index));
  const selectedSourceUnitCount = totalQuantity(selectedSourceCargos);
  const selectedGeneratedCargos = [...generatedByIndex.values()].flat();
  const generatedHandlingUnitCount = totalQuantity(selectedGeneratedCargos);
  const selectedSourceWeightKg = totalWeight(selectedSourceCargos);
  const selectedGeneratedWeightKg = selectedSourceWeightKg
    + settings.tareWeightKg * generatedHandlingUnitCount;
  const selectedSourceVolumeM3 = totalVolume(selectedSourceCargos);
  const selectedGeneratedVolumeM3 = totalVolume(selectedGeneratedCargos);

  if (settings.tareWeightKg <= 0 && selectedIndexSet.size) warnings.push({ code: "TARE_NOT_INCLUDED" });
  if (selectedSourceCargos.some((cargo) => effectiveUnitWeightKg(cargo) <= 0)) warnings.push({ code: "SOURCE_WEIGHT_MISSING" });

  return {
    version: 1,
    sourceFingerprint: cargoPrepackFingerprint(sourceCargos),
    settings,
    candidates,
    selectedIndexes: [...selectedIndexSet],
    cargos: plannedCargos,
    rows,
    errors,
    warnings: uniqueByCode(warnings),
    canApply: candidates.length > 0
      && selectedIndexSet.size === candidates.length
      && generatedByIndex.size === candidates.length
      && errors.length === 0,
    metrics: {
      selectedCargoTypes: selectedIndexSet.size,
      sourceUnitCount: selectedSourceUnitCount,
      generatedHandlingUnitCount,
      reductionPercent: selectedSourceUnitCount > 0
        ? round((1 - generatedHandlingUnitCount / selectedSourceUnitCount) * 100, 1)
        : 0,
      sourceWeightKg: round(selectedSourceWeightKg, 3),
      generatedWeightKg: round(selectedGeneratedWeightKg, 3),
      addedTareWeightKg: round(selectedGeneratedWeightKg - selectedSourceWeightKg, 3),
      sourceVolumeM3: round(selectedSourceVolumeM3, 4),
      generatedVolumeM3: round(selectedGeneratedVolumeM3, 4),
      volumeChangePercent: selectedSourceVolumeM3 > 0
        ? round((selectedGeneratedVolumeM3 / selectedSourceVolumeM3 - 1) * 100, 1)
        : 0
    }
  };
}

function planCargo(cargo, index, settings, labels) {
  const quantity = integerQuantity(cargo?.quantity);
  const dimensions = [cargo?.lengthCm, cargo?.widthCm, cargo?.heightCm].map(finiteNumber);
  const unitWeightKg = effectiveUnitWeightKg(cargo);
  const sourceName = String(cargo?.name || `Cargo ${index + 1}`).trim();
  const baseRow = {
    index,
    sourceId: String(cargo?.id || ""),
    sourceName,
    sourceQuantity: quantity,
    sourceDimensionsCm: dimensions,
    sourceUnitWeightKg: unitWeightKg,
    fullCrates: 0,
    remainderPieces: 0,
    handlingUnitCount: quantity,
    piecesPerFullCrate: 1,
    fullCrate: null,
    remainderCrate: null
  };

  if (dimensions.some((value) => !(value > 0))) {
    return failure(baseRow, "INVALID_DIMENSIONS");
  }
  if (settings.maxGrossWeightKg <= settings.tareWeightKg) {
    return failure(baseRow, "INVALID_WEIGHT_LIMIT");
  }

  const maxSpatialCount = maximumSpatialCount(cargo, settings);
  if (maxSpatialCount < 1) return failure(baseRow, "ITEM_EXCEEDS_CRATE");
  const maxWeightCount = unitWeightKg > 0
    ? Math.floor((settings.maxGrossWeightKg - settings.tareWeightKg) / unitWeightKg)
    : Number.POSITIVE_INFINITY;
  const piecesPerFullCrate = Math.min(quantity, maxSpatialCount, maxWeightCount);
  if (piecesPerFullCrate < 2) return failure(baseRow, "NO_COMPRESSION");

  const fullLayout = bestLayoutForPieces(cargo, piecesPerFullCrate, settings);
  if (!fullLayout) return failure(baseRow, "ITEM_EXCEEDS_CRATE");

  const fullCrates = Math.floor(quantity / piecesPerFullCrate);
  const remainderPieces = quantity % piecesPerFullCrate;
  const remainderLayout = remainderPieces > 0
    ? bestLayoutForPieces(cargo, remainderPieces, settings)
    : null;
  if (remainderPieces > 0 && !remainderLayout) return failure(baseRow, "REMAINDER_LAYOUT_FAILED");

  const generated = [];
  if (fullCrates > 0) {
    generated.push(makeCrateCargo({
      cargo,
      index,
      variant: "full",
      crateQuantity: fullCrates,
      piecesPerCrate: piecesPerFullCrate,
      layout: fullLayout,
      settings,
      labels
    }));
  }
  if (remainderPieces > 0) {
    generated.push(makeCrateCargo({
      cargo,
      index,
      variant: "remainder",
      crateQuantity: 1,
      piecesPerCrate: remainderPieces,
      layout: remainderLayout,
      settings,
      labels
    }));
  }

  const handlingUnitCount = fullCrates + (remainderPieces > 0 ? 1 : 0);
  return {
    cargos: generated,
    row: {
      ...baseRow,
      fullCrates,
      remainderPieces,
      handlingUnitCount,
      piecesPerFullCrate,
      fullCrate: cratePreview(fullLayout, piecesPerFullCrate, unitWeightKg, settings),
      remainderCrate: remainderLayout
        ? cratePreview(remainderLayout, remainderPieces, unitWeightKg, settings)
        : null,
      reductionPercent: round((1 - handlingUnitCount / quantity) * 100, 1),
      status: "ready"
    },
    warnings: unitWeightKg > 0 ? [] : [{ code: "SOURCE_WEIGHT_MISSING", cargoIndex: index }]
  };
}

function failure(row, code) {
  return {
    cargos: [],
    row: { ...row, status: "error", errorCode: code },
    error: { code, cargoIndex: row.index, cargoName: row.sourceName },
    warnings: []
  };
}

function maximumSpatialCount(cargo, settings) {
  let maximum = 0;
  for (const orientation of cargoOrientations(cargo)) {
    const counts = maximumAxisCounts(orientation, settings, cargoConstraintFlags(cargo).nonStack);
    maximum = Math.max(maximum, counts[0] * counts[1] * counts[2]);
  }
  return maximum;
}

function bestLayoutForPieces(cargo, pieces, settings) {
  if (!(pieces > 0)) return null;
  let best = null;
  const { nonStack } = cargoConstraintFlags(cargo);
  for (const orientation of cargoOrientations(cargo)) {
    const maxima = maximumAxisCounts(orientation, settings, nonStack);
    if (maxima.some((value) => value < 1) || maxima[0] * maxima[1] * maxima[2] < pieces) continue;
    const xLimit = Math.min(maxima[0], pieces);
    for (let x = 1; x <= xLimit; x += 1) {
      const yLimit = Math.min(maxima[1], Math.ceil(pieces / x));
      for (let y = 1; y <= yLimit; y += 1) {
        const z = Math.ceil(pieces / (x * y));
        if (z < 1 || z > maxima[2]) continue;
        const grid = [x, y, z];
        const outerDimensionsCm = grid.map((count, axis) => round(
          orientation[axis] * count + settings.itemGapCm * Math.max(0, count - 1) + settings.shellAllowanceCm,
          3
        ));
        const innerDimensionsCm = grid.map((count, axis) => round(
          orientation[axis] * count + settings.itemGapCm * Math.max(0, count - 1),
          3
        ));
        const slots = x * y * z;
        const volumeCm3 = outerDimensionsCm.reduce((product, value) => product * value, 1);
        const candidate = {
          orientationCm: orientation.map((value) => round(value, 3)),
          grid,
          slots,
          emptySlots: slots - pieces,
          innerDimensionsCm,
          outerDimensionsCm,
          volumeCm3,
          longestSideCm: Math.max(...outerDimensionsCm),
          footprintCm2: outerDimensionsCm[0] * outerDimensionsCm[1]
        };
        if (!best || compareLayouts(candidate, best) < 0) best = candidate;
      }
    }
  }
  return best;
}

function compareLayouts(left, right) {
  return compareNumber(left.volumeCm3, right.volumeCm3)
    || compareNumber(left.emptySlots, right.emptySlots)
    || compareNumber(left.longestSideCm, right.longestSideCm)
    || compareNumber(left.footprintCm2, right.footprintCm2)
    || String(left.grid).localeCompare(String(right.grid));
}

function maximumAxisCounts(orientation, settings, nonStack) {
  const innerLimits = [
    settings.maxOuterLengthCm - settings.shellAllowanceCm,
    settings.maxOuterWidthCm - settings.shellAllowanceCm,
    settings.maxOuterHeightCm - settings.shellAllowanceCm
  ];
  return innerLimits.map((limit, axis) => {
    if (axis === 2 && nonStack) return orientation[axis] <= limit + AXIS_EPSILON ? 1 : 0;
    const pitch = orientation[axis] + settings.itemGapCm;
    return pitch > 0 ? Math.max(0, Math.floor((limit + settings.itemGapCm + AXIS_EPSILON) / pitch)) : 0;
  });
}

function cargoOrientations(cargo) {
  const length = finiteNumber(cargo?.lengthCm);
  const width = finiteNumber(cargo?.widthCm);
  const height = finiteNumber(cargo?.heightCm);
  const { keepUpright, noRotate } = cargoConstraintFlags(cargo);
  if (noRotate) return [[length, width, height]];
  const raw = keepUpright
    ? [[length, width, height], [width, length, height]]
    : [
        [length, width, height],
        [width, length, height],
        [length, height, width],
        [height, length, width],
        [width, height, length],
        [height, width, length]
      ];
  const seen = new Set();
  return raw.filter((orientation) => {
    const key = orientation.join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function makeCrateCargo({ cargo, index, variant, crateQuantity, piecesPerCrate, layout, settings, labels }) {
  const sourceId = String(cargo?.id || `cargo-${index}`);
  const suffix = variant === "full" ? labels.fullSuffix : labels.remainderSuffix;
  const unitWeightKg = effectiveUnitWeightKg(cargo);
  const grossWeightKg = round(unitWeightKg * piecesPerCrate + settings.tareWeightKg, 6);
  const [lengthCm, widthCm, heightCm] = layout.outerDimensionsCm;
  const sourceRemark = String(cargo?.remark || "").trim();
  const flags = cargoConstraintFlags(cargo);
  const auditRemark = `${labels.remarkPrefix}: ${piecesPerCrate} ${labels.modelPieces}; ${labels.reviewReminder}`;
  return {
    ...cargo,
    id: `${sourceId}--crate-${variant}`,
    name: `${String(cargo?.name || `Cargo ${index + 1}`).trim()} · ${suffix}`,
    model: [String(cargo?.model || "").trim(), `${piecesPerCrate} ${labels.modelPieces}`].filter(Boolean).join(" / "),
    lengthCm,
    widthCm,
    heightCm,
    quantity: crateQuantity,
    weightKg: grossWeightKg,
    totalWeightKg: round(grossWeightKg * crateQuantity, 6),
    type: "pallet",
    // Preserve source restrictions; crate settings may only add restrictions.
    nonStack: flags.nonStack || !settings.allowCrateStacking,
    keepUpright: flags.keepUpright || settings.keepCratesUpright,
    noRotate: Boolean(flags.noRotate),
    remark: [sourceRemark, auditRemark].filter(Boolean).join("; "),
    packageInfo: {
      ...(cargo?.packageInfo && typeof cargo.packageInfo === "object" ? cargo.packageInfo : {}),
      algorithmBasis: "derived-crate-plan",
      packageUnit: "crate",
      handlingUnitType: "crate",
      handlingUnitDimensionsExplicit: true,
      packageQuantity: crateQuantity,
      packageDimensionsCm: { lengthCm, widthCm, heightCm },
      packageGrossWeightKg: grossWeightKg,
      packageTotalGrossWeightKg: round(grossWeightKg * crateQuantity, 6),
      innerCargo: {
        totalQuantity: piecesPerCrate * crateQuantity,
        piecesPerPackage: piecesPerCrate,
        quantityUnit: "pcs",
        sourceCargoId: sourceId,
        sourceName: String(cargo?.name || ""),
        sourceDimensionsCm: {
          lengthCm: finiteNumber(cargo?.lengthCm),
          widthCm: finiteNumber(cargo?.widthCm),
          heightCm: finiteNumber(cargo?.heightCm)
        },
        sourceUnitWeightKg: unitWeightKg
      },
      prepacking: {
        version: 1,
        variant,
        grid: layout.grid,
        orientationCm: layout.orientationCm,
        innerDimensionsCm: layout.innerDimensionsCm,
        shellAllowanceCm: settings.shellAllowanceCm,
        itemGapCm: settings.itemGapCm,
        tareWeightKg: settings.tareWeightKg,
        maxGrossWeightKg: settings.maxGrossWeightKg,
        sourceNonStack: cargoConstraintFlags(cargo).nonStack,
        stackingStrengthConfirmed: false,
        requiresManualConfirmation: true
      }
    }
  };
}

function cratePreview(layout, pieces, unitWeightKg, settings) {
  return {
    pieces,
    grid: layout.grid,
    orientationCm: layout.orientationCm,
    innerDimensionsCm: layout.innerDimensionsCm,
    outerDimensionsCm: layout.outerDimensionsCm,
    grossWeightKg: round(unitWeightKg * pieces + settings.tareWeightKg, 6),
    volumeM3: round(layout.volumeCm3 / 1_000_000, 4),
    emptySlots: layout.emptySlots
  };
}

function normalizeSettings(settings = {}) {
  const next = { ...DEFAULT_BULK_PREPACK_SETTINGS, ...(settings || {}) };
  return {
    threshold: Math.max(1, Math.floor(positiveNumber(next.threshold, BULK_PREPACK_THRESHOLD))),
    maxOuterLengthCm: positiveNumber(next.maxOuterLengthCm, DEFAULT_BULK_PREPACK_SETTINGS.maxOuterLengthCm),
    maxOuterWidthCm: positiveNumber(next.maxOuterWidthCm, DEFAULT_BULK_PREPACK_SETTINGS.maxOuterWidthCm),
    maxOuterHeightCm: positiveNumber(next.maxOuterHeightCm, DEFAULT_BULK_PREPACK_SETTINGS.maxOuterHeightCm),
    shellAllowanceCm: Math.max(0, finiteNumber(next.shellAllowanceCm)),
    itemGapCm: Math.max(0, finiteNumber(next.itemGapCm)),
    maxGrossWeightKg: positiveNumber(next.maxGrossWeightKg, DEFAULT_BULK_PREPACK_SETTINGS.maxGrossWeightKg),
    tareWeightKg: Math.max(0, finiteNumber(next.tareWeightKg)),
    allowCrateStacking: next.allowCrateStacking !== false,
    keepCratesUpright: next.keepCratesUpright !== false
  };
}

function normalizeSelectedIndexes(selectedIndexes, candidates) {
  if (!Array.isArray(selectedIndexes)) return new Set(candidates.map((item) => item.index));
  const candidateIndexes = new Set(candidates.map((item) => item.index));
  return new Set(selectedIndexes
    .map((value) => Number(value))
    .filter((value) => Number.isInteger(value) && candidateIndexes.has(value)));
}

function totalQuantity(cargos) {
  return cargos.reduce((sum, cargo) => sum + integerQuantity(cargo?.quantity), 0);
}

function totalWeight(cargos) {
  return cargos.reduce((sum, cargo) => sum + effectiveTotalWeightKg(cargo), 0);
}

function totalVolume(cargos) {
  return cargos.reduce((sum, cargo) => sum
    + Math.max(0, finiteNumber(cargo?.lengthCm))
    * Math.max(0, finiteNumber(cargo?.widthCm))
    * Math.max(0, finiteNumber(cargo?.heightCm))
    * integerQuantity(cargo?.quantity)
    / 1_000_000, 0);
}

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function isExistingHandlingUnit(cargo) {
  return cargo?.packageInfo?.algorithmBasis === "derived-crate-plan"
    || cargoHandlingUnitType(cargo) === "pallet";
}

function effectiveUnitWeightKg(cargo) {
  const quantity = integerQuantity(cargo?.quantity);
  const totalWeightKg = nullableFiniteNumber(cargo?.totalWeightKg);
  if (totalWeightKg != null && totalWeightKg >= 0 && quantity > 0) return totalWeightKg / quantity;
  return Math.max(0, finiteNumber(cargo?.weightKg));
}

function effectiveTotalWeightKg(cargo) {
  const totalWeightKg = nullableFiniteNumber(cargo?.totalWeightKg);
  if (totalWeightKg != null && totalWeightKg >= 0) return totalWeightKg;
  return effectiveUnitWeightKg(cargo) * integerQuantity(cargo?.quantity);
}

function nullableFiniteNumber(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function positiveNumber(value, fallback) {
  const number = finiteNumber(value);
  return number > 0 ? number : fallback;
}

function integerQuantity(value) {
  return Math.max(0, Math.floor(finiteNumber(value)));
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

function compareNumber(left, right) {
  if (Math.abs(left - right) <= AXIS_EPSILON) return 0;
  return left < right ? -1 : 1;
}

function uniqueByCode(items) {
  const seen = new Set();
  return items.filter((item) => {
    const key = `${item?.code || "UNKNOWN"}:${item?.cargoIndex ?? "all"}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
