const PACKING_RESUME_FINGERPRINT_VERSION = 17;

// Individual evaluations may be resumed only in their original search mode.
export function packingResumeFingerprint(container = {}, request = {}) {
  return fingerprint({
    ...constraints(request),
    container,
    searchMode: request.searchMode === "fast" ? "fast" : "standard"
  });
}

// An all-container recommendation may survive a standard/fast switch only
// for the same manifest, equipment (including quotes), and handling rules.
// Progress, trace callbacks, and saved partial results are not business input.
export function packingContextFingerprint(request = {}) {
  return fingerprint({
    ...constraints(request),
    containers: request.containers || [],
    rackOptions: request.rackOptions || [],
    specialOptions: request.specialOptions || []
  });
}

// This is a consistency check for in-memory/serialized results, not a
// substitute for revalidating geometry, handling or permissions.
export function packingLayoutFingerprint(evaluation = {}) {
  const physicalContainer = c => c && ({
    id: c.id, name: c.name, equipmentClass: c.equipmentClass, visualKind: c.visualKind,
    lengthCm: c.lengthCm, widthCm: c.widthCm, heightCm: c.heightCm, payloadKg: c.payloadKg,
    heightLimitCm: c.heightLimitCm, ignoreHeightLimit: c.ignoreHeightLimit,
    doorWidthCm: c.doorWidthCm, doorHeightCm: c.doorHeightCm,
    balanceSettings: c.balanceSettings, supportSettings: c.supportSettings
  });
  const physicalBoxes = boxes => !Array.isArray(boxes) ? boxes : boxes.map(box => box && ({
    index: box.index, container: physicalContainer(box.container),
    strategyId: box.strategyId, strategySummary: box.strategySummary,
    balanceValidation: box.balanceValidation, placed: box.placed, unplacedUnitKeys: box.unplacedUnitKeys
  }));
  const e = evaluation;
  return fingerprint({
    version: PACKING_RESUME_FINGERPRINT_VERSION,
    container: physicalContainer(e.container),
    packedBoxes: physicalBoxes(e.packedBoxes), resumePackedBoxes: physicalBoxes(e.resumePackedBoxes),
    boxes: e.boxes, totalUnits: e.totalUnits, totalWeightKg: e.totalWeightKg,
    totalRawVolumeM3: e.totalRawVolumeM3, volumeUtilization: e.volumeUtilization,
    firstBoxFillPercent: e.firstBoxFillPercent, averageFillPercent: e.averageFillPercent,
    fitStatus: e.fitStatus, loadingStatus: e.loadingStatus, boxAccess: e.boxAccess,
    loadingGoal: e.loadingGoal, optimizationGoal: e.optimizationGoal, goalStatus: e.goalStatus,
    requiredFulfilled: e.requiredFulfilled, loadedByCargo: e.loadedByCargo, unloadedByCargo: e.unloadedByCargo,
    optionalLoadedQuantity: e.optionalLoadedQuantity, optionalLoadedVolumeM3: e.optionalLoadedVolumeM3,
    loadedTotals: e.loadedTotals, estimatedBoxes: e.estimatedBoxes, detailedBoxes: e.detailedBoxes,
    feasible: e.feasible, geometryFeasible: e.geometryFeasible, complianceFeasible: e.complianceFeasible,
    placementConstraintsBlocked: e.placementConstraintsBlocked, balanceBlocked: e.balanceBlocked,
    fatalOversize: e.fatalOversize, missingBoxDimensions: e.missingBoxDimensions
  });
}

function constraints(request) {
  return {
    version: PACKING_RESUME_FINGERPRINT_VERSION,
    cargos: request.cargos || [],
    optimizationGoal: request.optimizationGoal,
    loadingGoal: request.loadingGoal || { mode: "all-cargo" },
    utilizationPercent: request.utilizationPercent,
    globalGapCm: request.globalGapCm,
    balanceSettings: request.balanceSettings,
    accessSettings: request.accessSettings,
    supportSettings: request.supportSettings,
    supportRatio: request.supportRatio,
    supportRatioPercent: request.supportRatioPercent,
    supportPercent: request.supportPercent,
    nonStackSupportRatio: request.nonStackSupportRatio,
    nonStackSupportRatioPercent: request.nonStackSupportRatioPercent,
    nonStackSupportPercent: request.nonStackSupportPercent
  };
}

function fingerprint(input) {
  const canonical = stableFingerprintValue(input);
  let hashA = 0x811c9dc5;
  let hashB = 0x9e3779b9;
  for (let index = 0; index < canonical.length; index += 1) {
    const code = canonical.charCodeAt(index);
    hashA = Math.imul(hashA ^ code, 0x01000193) >>> 0;
    hashB = Math.imul(hashB ^ code, 0x85ebca6b) >>> 0;
    hashB = ((hashB << 13) | (hashB >>> 19)) >>> 0;
  }
  return `packing-v${PACKING_RESUME_FINGERPRINT_VERSION}-${hashA.toString(16).padStart(8, "0")}${hashB.toString(16).padStart(8, "0")}`;
}

function stableFingerprintValue(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) {
    return `[${value.map((entry) => entry === undefined || typeof entry === "function"
      ? "null"
      : stableFingerprintValue(entry)).join(",")}]`;
  }
  const valueType = typeof value;
  if (valueType === "number") return Number.isFinite(value) ? String(value) : "null";
  if (valueType === "string" || valueType === "boolean") return JSON.stringify(value);
  if (valueType !== "object") return "null";
  const entries = Object.keys(value)
    .filter((key) => value[key] !== undefined && typeof value[key] !== "function")
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableFingerprintValue(value[key])}`);
  return `{${entries.join(",")}}`;
}
