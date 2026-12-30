import { cargoConstraintFlags } from "../utils/cargoConstraints.js";

const WORKBOOK_PROTOCOL = "workbook-evidence-v1";

export function supportsWorkbookRecognition(capabilities) {
  return (
    capabilities?.workbookTools === true && capabilities?.workbookToolProtocol === WORKBOOK_PROTOCOL
  );
}

export function supportsTextRecognition(capabilities) {
  return capabilities?.textTaskProtocol === "cargo-text-v1" &&
    capabilities?.textRequiresModel === true && capabilities?.textModelConfigured === true;
}

export function isVerifiedTextRecognitionTask(task) {
  return task?.taskType === "TEXT" && task?.inputContract === "cargo-text-v1" &&
    task?.recognitionSource === "llm" && typeof task?.promptVersion === "string" &&
    task.promptVersion.trim() !== "" && /^[a-f0-9]{64}$/i.test(String(task?.promptSha256 || ""));
}

export function supportsCreatedRecognitionTask(task, capabilities, workbook = false) {
  if (task?.taskType === "IMAGE" || task?.inputContract === "cargo-image-v1") return false;
  const version = String(task?.serverEngineVersion || "");
  if (workbook &&
    supportsWorkbookRecognition(capabilities) &&
    /^(?:excel-package-evidence-v([7-9]|[1-9]\d+)|packing-multimodal-evidence-v(9|[1-9]\d+))$/.test(version)
  )
    return true;
  if (workbook || !supportsTextRecognition(capabilities) || task?.taskType !== "TEXT" ||
    task?.inputContract !== "cargo-text-v1") return false;
  return task.status !== "SUCCEEDED" || isVerifiedTextRecognitionTask(task);
}

export function taskReconciliation(task) {
  return (
    task?.reconciliation ||
    task?.issues?.find((issue) => issue?.code === "PACKAGE_RECONCILIATION")?.reconciliation ||
    null
  );
}

export function recognitionDataIssues(task) {
  return (task?.issues || []).filter((issue) => issue?.code !== "PACKAGE_RECONCILIATION");
}

export function cargoProvenance(cargo = {}) {
  const info = cargo.packageInfo;
  return {
    ...(cargo.packageNo != null || info?.packageNo != null
      ? { packageNo: cargo.packageNo ?? info.packageNo }
      : {}),
    ...(cargo.marks != null || info?.marks != null ? { marks: cargo.marks ?? info.marks } : {}),
    ...(cargo.sourceSheet != null || info?.sourceSheet != null
      ? { sourceSheet: cargo.sourceSheet ?? info.sourceSheet }
      : {}),
    ...(cargo.sourceRows != null || info?.sourceRows != null
      ? { sourceRows: cargo.sourceRows ?? info.sourceRows }
      : {}),
    packageInfo: info || null
  };
}

export function packingNumbers(cargo = {}) {
  return Object.fromEntries(
    ["lengthCm", "widthCm", "heightCm", "quantity", "weightKg"].map((field) => [
      field,
      Number(cargo[field] ?? 0)
    ])
  );
}

export function validPackingNumber(field, value) {
  if (!["number", "string"].includes(typeof value) || String(value).trim() === "") return false;
  const number = Number(value);
  return (
    Number.isFinite(number) && number > 0 &&
    (field !== "quantity" || (Number.isSafeInteger(number) && number <= 2147483647))
  );
}

export function packageSourceLabel(cargo = {}) {
  const identity = cargoProvenance(cargo);
  const rows = Array.isArray(identity.sourceRows)
    ? identity.sourceRows.join(", ")
    : String(identity.sourceRows || "");
  return [identity.sourceSheet, rows].filter(Boolean).join(" · ") || "—";
}

export function packageIdentityLabel(cargo = {}) {
  const identity = cargoProvenance(cargo);
  return (
    [identity.packageNo, identity.marks]
      .filter((part) => part != null && part !== "")
      .join(" · ") || "—"
  );
}

export function packingIdentityKey(cargo = {}) {
  const identity = cargoProvenance(cargo);
  return JSON.stringify([
    identity.sourceSheet || "",
    identity.packageNo || "",
    identity.marks || "",
    identity.sourceRows || []
  ]);
}

export function invalidPackingIdentity(row, identities = new Set()) {
  const identity = cargoProvenance(row);
  const packageNo = String(identity.packageNo || "").trim();
  const marks = String(identity.marks || "").trim();
  if (!packageNo && !marks) return false;
  const key = JSON.stringify([identity.sourceSheet || "", packageNo || marks]);
  const ranged = /\d\s*(?:[-–—~～]|\.\.|\bto\b|\u81f3|\u5230)\s*#?\s*\d/i;
  const invalid =
    Number(row.quantity) !== 1 ||
    identities.has(key) ||
    ranged.test(packageNo) ||
    ranged.test(marks) ||
    (!packageNo && /^[0-9]+(?:[.,][0-9]+)?$/.test(marks));
  identities.add(key);
  return invalid;
}

function imageFieldValueValid(field, value) {
  if (["name", "sourceText"].includes(field)) return typeof value === "string" && !!value.trim();
  if (["lengthCm", "widthCm", "heightCm", "weightKg"].includes(field))
    return validPackingNumber(field, value);
  if (field === "quantity")
    return validPackingNumber(field, value);
  if (field === "type") return ["normal", "pallet"].includes(value);
  if (["nonStack", "keepUpright", "noRotate"].includes(field)) return typeof value === "boolean";
  return false;
}

export function isImageFieldIssueResolved(issue, rows, originalRows = []) {
  if (issue?.code !== "IMAGE_FIELD_MISSING" || !Array.isArray(issue.fields) || !issue.fields.length)
    return false;
  const index = Number(issue.sourceRowNumber) - 1;
  if (!Number.isInteger(index) || index < 0) return false;
  const original = issue.cargo || originalRows[index];
  const corrected = rows[index];
  if (!original || !corrected) return false;
  return issue.fields.every(
    (field) =>
      !imageFieldValueValid(field, original[field]) &&
      imageFieldValueValid(field, corrected[field]) &&
      corrected[field] !== original[field]
  );
}

function numeric(value) {
  return value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
}

function contentQuantity(cargo) {
  const inner = cargo.packageInfo?.innerCargo;
  const total = numeric(inner?.totalQuantity);
  if (total != null) return total;
  if (!Array.isArray(inner?.lines) || !inner.lines.length) return null;
  const quantities = inner.lines.map((line) => numeric(line.quantity));
  return quantities.every((quantity) => quantity != null)
    ? quantities.reduce((sum, quantity) => sum + quantity, 0)
    : null;
}

export function calculatePackingTotals(rows = []) {
  let hasInnerQuantity = rows.length > 0;
  const totals = { packageCount: 0, innerQuantity: 0, grossWeightKg: 0, calculatedVolumeM3: 0 };
  for (const row of rows) {
    const values = packingNumbers(row);
    totals.packageCount += values.quantity;
    totals.grossWeightKg += values.quantity * values.weightKg;
    totals.calculatedVolumeM3 +=
      (values.quantity * values.lengthCm * values.widthCm * values.heightCm) / 1e6;
    const inner = contentQuantity(row);
    if (inner == null) hasInnerQuantity = false;
    else totals.innerQuantity += inner;
  }
  if (!hasInnerQuantity) totals.innerQuantity = null;
  return totals;
}

function matches(actual, expected, tolerance = 1e-6) {
  return (
    Number.isFinite(actual) &&
    Math.abs(actual - expected) <= Math.max(tolerance, Math.abs(expected) * 1e-10)
  );
}

function snapshotValue(value) {
  if (Array.isArray(value)) return value.map(snapshotValue);
  if (value && typeof value === "object") return Object.fromEntries(
    Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => [key, snapshotValue(value[key])])
  );
  return value;
}

export function packingReviewedRows(rows = []) {
  return rows.map((row) => {
    const { sourceReconciliation, requiresSourceReview, ...info } = row.packageInfo || {};
    const identity = cargoProvenance(row);
    const flags = cargoConstraintFlags(row);
    return snapshotValue({ ...packingNumbers(row), name: row.name || "", model: row.model || "",
      type: row.type || "normal", nonStack: flags.nonStack, keepUpright: flags.keepUpright,
      // Keep old unlocked snapshots readable; changing the lock invalidates prior review.
      ...(flags.noRotate ? { noRotate: true } : {}),
      packageNo: identity.packageNo || "", marks: identity.marks || "",
      sourceSheet: identity.sourceSheet || "", sourceRows: identity.sourceRows || [],
      packageGroupId: row.packageGroupId || info.packageGroupId || "", packageInfo: info });
  });
}

function isReviewedImageReport(report) {
  return (
    report?.basis === "image-reviewed" &&
    report?.imageProtocol === "cargo-image-v1" &&
    report?.humanSourceConfirmed === true &&
    report?.complete === true &&
    Array.isArray(report?.reviewedRows) && report.reviewedRows.length > 0 &&
    ["unknown", "provided"].includes(report?.sourceTotalsStatus) &&
    numeric(report?.reviewedTotals?.packageCount) != null &&
    numeric(report?.reviewedTotals?.grossWeightKg) != null &&
    numeric(report?.reviewedTotals?.calculatedVolumeM3) != null
  );
}

function isReviewedTextReport(report) {
  return report?.basis === "text-reviewed" && report?.textProtocol === "cargo-text-v1" &&
    report?.humanSourceConfirmed === true && report?.complete === true &&
    Array.isArray(report?.reviewedRows) && report.reviewedRows.length > 0 &&
    ["unknown", "provided"].includes(report?.sourceTotalsStatus) &&
    report?.recognitionSource === "llm" && typeof report?.promptVersion === "string" &&
    report.promptVersion.trim() !== "" && /^[a-f0-9]{64}$/i.test(String(report?.promptSha256 || "")) &&
    ["packageCount", "grossWeightKg", "calculatedVolumeM3"].every(
      (field) => numeric(report?.reviewedTotals?.[field]) != null
    );
}

export function reviewPackingTask(
  task,
  rows = task?.cleanedRows || [],
  { volumeConfirmed = false } = {}
) {
  const reconciliation = taskReconciliation(task);
  const strict = Boolean(
    reconciliation || task?._workbookUpload || task?.workbookToolProtocol === WORKBOOK_PROTOCOL || task?.taskType === "TEXT"
  );
  const actual = calculatePackingTotals(rows);
  const expected = reconciliation?.expected || {};
  const blockingIssues = [...(reconciliation?.blockingIssues || [])];
  const warnings = [...(reconciliation?.warnings || [])];
  const addBlock = (code) => {
    if (!blockingIssues.some((issue) => issue?.code === code)) blockingIssues.push({ code });
  };
  const addWarning = (code) => {
    if (!warnings.some((issue) => issue?.code === code)) warnings.push({ code });
  };
  const textBlockingCodes = new Set([
    "TEXT_SOURCE_INCOMPLETE", "TEXT_FIELD_MISSING", "TEXT_WEIGHT_BASIS_UNPROVEN",
    "TEXT_UNIT_UNPROVEN", "TEXT_EVIDENCE_INVALID", "TEXT_TOTAL_MISMATCH",
    "TEXT_PACKAGE_SEMANTICS_CONFLICT", "INPUT_TRUNCATED", "AGENT_OUTPUT_LIMIT",
    "AGENT_ROW_COVERAGE", "AGENT_REQUEST_BUDGET"
  ]);
  for (const issue of recognitionDataIssues(task)) {
    if (textBlockingCodes.has(issue?.code)) addBlock(issue.code);
  }
  if (task?.taskType === "TEXT") {
    if (!isVerifiedTextRecognitionTask(task)) addBlock("TEXT_AI_PROVENANCE_INVALID");
    addWarning("TEXT_SOURCE_CONFIRMATION_REQUIRED");
  }
  if (task?.partial === true || (task?.status && task.status !== "SUCCEEDED"))
    addBlock("PACKAGE_PARTIAL_RESULT");
  if (
    ["packageCount", "grossWeightKg", "calculatedVolumeM3"].some(
      (field) => !Number.isFinite(actual[field])
    )
  ) addBlock("PACKAGE_INVALID_VALUES");
  const identities = new Set();
  for (const row of rows) {
    if (
      ["lengthCm", "widthCm", "heightCm", "weightKg", "quantity"].some(
        (field) => !validPackingNumber(field, row[field])
      )
    ) addBlock("PACKAGE_INVALID_VALUES");
    if (invalidPackingIdentity(row, identities)) addBlock("PACKAGE_IDENTITY_AMBIGUOUS");
  }
  if (strict) {
    if (!reconciliation) addBlock("PACKAGE_RECONCILIATION_MISSING");
    if (reconciliation?.basis === "text-reviewed" && !isReviewedTextReport(reconciliation))
      addBlock("TEXT_AI_PROVENANCE_INVALID");
    if (reconciliation?.basis === "image-reviewed" && !isReviewedImageReport(reconciliation))
      addBlock("IMAGE_SOURCE_INVALID");
    if (reconciliation?.status === "blocked" && !blockingIssues.length)
      addBlock("PACKAGE_SOURCE_INVALID");
    for (const field of ["packageCount", "innerQuantity", "grossWeightKg"]) {
      const source = numeric(expected[field]);
      if (source != null && !matches(actual[field], source))
        addBlock(`PACKAGE_EDIT_${field.toUpperCase()}`);
    }
    if (isReviewedImageReport(reconciliation)) {
      if (JSON.stringify(packingReviewedRows(rows)) !== JSON.stringify(reconciliation.reviewedRows))
        addBlock("IMAGE_REVIEWED_VALUES_CHANGED");
      for (const field of [
        "packageCount",
        "innerQuantity",
        "grossWeightKg",
        "calculatedVolumeM3"
      ]) {
        const reviewed = numeric(reconciliation.reviewedTotals[field]);
        if (reviewed != null && !matches(actual[field], reviewed))
          addBlock("IMAGE_REVIEWED_VALUES_CHANGED");
      }
      const original = reconciliation.sourceReport;
      if (
        !original ||
        (original.blockingIssues || []).some((issue) => !isImageFieldIssueResolved(issue, rows)) ||
        (original.status === "blocked" && !(original.blockingIssues || []).length)
      )
        addBlock("IMAGE_SOURCE_INVALID");
      if (reconciliation.sourceTotalsStatus === "unknown")
        addWarning("IMAGE_SOURCE_TOTALS_UNKNOWN");
    }
    if (isReviewedTextReport(reconciliation)) {
      if (JSON.stringify(packingReviewedRows(rows)) !== JSON.stringify(reconciliation.reviewedRows))
        addBlock("TEXT_REVIEWED_VALUES_CHANGED");
      for (const field of ["packageCount", "innerQuantity", "grossWeightKg", "calculatedVolumeM3"]) {
        const reviewed = numeric(reconciliation.reviewedTotals[field]);
        if (reviewed != null && !matches(actual[field], reviewed)) addBlock("TEXT_REVIEWED_VALUES_CHANGED");
      }
      const original = reconciliation.sourceReport;
      if (!original || original.recognitionSource !== "llm" || original.inputContract !== "cargo-text-v1" ||
        original.promptVersion !== reconciliation.promptVersion || original.promptSha256 !== reconciliation.promptSha256)
        addBlock("TEXT_AI_PROVENANCE_INVALID");
      if (!original || original.status === "blocked" || original.partial === true ||
        original.blockingIssues?.length || reconciliation.sourceIssues?.some((issue) => textBlockingCodes.has(issue?.code)))
        addBlock("TEXT_SOURCE_INCOMPLETE");
      addWarning("TEXT_SOURCE_CONFIRMATION_REQUIRED");
      if (reconciliation.sourceTotalsStatus === "unknown") addWarning("TEXT_SOURCE_TOTALS_UNKNOWN");
    }
    for (const row of rows) {
      const lines = row.packageInfo?.innerCargo?.lines;
      if (Array.isArray(lines) && lines.length) {
        const counts = lines.map((line) => numeric(line.quantity));
        if (
          lines.some((line) => line.quantity != null && line.quantity !== "") &&
          (counts.some((count) => count == null || !Number.isInteger(count) || count <= 0) ||
            !matches(
              counts.reduce((sum, count) => sum + count, 0),
              contentQuantity(row)
            ))
        )
          addBlock("PACKAGE_CONTENT_MISMATCH");
      }
    }
    const declaredVolume = numeric(
      expected.declaredVolumeM3 ?? reconciliation?.actual?.declaredVolumeM3
    );
    const originalVolume = numeric(expected.calculatedVolumeM3);
    if (declaredVolume != null && !matches(actual.calculatedVolumeM3, declaredVolume, 1e-9))
      addWarning("PACKAGE_SOURCE_VOLUME_MISMATCH");
    if (originalVolume != null && !matches(actual.calculatedVolumeM3, originalVolume, 1e-9))
      addWarning("PACKAGE_EDIT_VOLUME_MISMATCH");
    if (reconciliation?.status === "review-required" && !warnings.length)
      addWarning("PACKAGE_SOURCE_VOLUME_MISMATCH");
    if (reconciliation?.requiresSourceConfirmation === true)
      addWarning("PACKAGE_SOURCE_CONFIRMATION_REQUIRED");
  }
  const requiresVolumeConfirmation = strict && warnings.length > 0;
  return {
    strict,
    visible: strict || blockingIssues.length > 0,
    expected,
    declaredTotals: reconciliation?.declaredTotals ?? expected,
    actual,
    blockingIssues,
    warnings,
    declaredVolumeM3: numeric(
      expected.declaredVolumeM3 ?? reconciliation?.actual?.declaredVolumeM3
    ),
    requiresVolumeConfirmation,
    canImport:
      rows.length > 0 && !blockingIssues.length && (!requiresVolumeConfirmation || volumeConfirmed),
    status: blockingIssues.length
      ? "blocked"
      : requiresVolumeConfirmation
        ? "review-required"
        : "matched"
  };
}

function reportKey(report) {
  if (report?.sourceTaskId != null) return `task:${report.sourceTaskId}`;
  return JSON.stringify(report);
}

export function collectSourceReconciliations(cargos = []) {
  const reports = new Map();
  for (const cargo of cargos) {
    const report = cargo?.packageInfo?.sourceReconciliation;
    if (report != null) reports.set(JSON.stringify(report), report);
  }
  return [...reports.values()];
}

export function explicitPreviewReconciliation(summary) {
  if (summary?.basis !== "explicit-package") return null;
  return {
    basis: summary.basis,
    status: summary.blockedItems?.length ? "blocked" : "matched",
    blockingIssues: summary.blockedItems || [],
    warnings: [],
    expected: {
      packageCount: summary.declaredPackageCount ?? summary.packageCount,
      innerQuantity: summary.declaredInnerQuantity ?? summary.innerQuantity,
      grossWeightKg: summary.declaredGrossWeightKg ?? summary.grossWeightKg,
      calculatedVolumeM3: summary.calculatedVolumeM3,
      declaredVolumeM3: summary.declaredVolumeM3
    },
    actual: {
      packageCount: summary.packageCount,
      innerQuantity: summary.innerQuantity,
      grossWeightKg: summary.grossWeightKg,
      calculatedVolumeM3: summary.calculatedVolumeM3
    }
  };
}

export function reviewCargoPreview(preview, rows = preview?.aggregated || [], options = {}) {
  const sources = [
    ...(preview?.sourceReconciliations || []),
    ...collectSourceReconciliations(rows)
  ];
  const reports = new Map();
  const extraBlocks = [];
  if (
    (preview?.invalidRows || []).some((invalid) =>
      !rows.some((cargo) => cargo.sourceRowNumber === invalid.rowNumber)
    )
  ) extraBlocks.push({ code: "PACKAGE_PARTIAL_RESULT" });
  for (const report of sources) {
    if (
      !report ||
      typeof report !== "object" ||
      Array.isArray(report) ||
      !report.expected ||
      !["blocked", "matched", "review-required"].includes(report.status) ||
      (!isReviewedImageReport(report) && !isReviewedTextReport(report) &&
        (numeric(report.expected.packageCount) == null ||
          numeric(report.expected.grossWeightKg) == null))
    ) {
      extraBlocks.push({ code: "PACKAGE_RECONCILIATION_MISSING" });
      continue;
    }
    const key = reportKey(report);
    const previous = reports.get(key);
    if (previous && JSON.stringify(previous) !== JSON.stringify(report))
      extraBlocks.push({ code: "PACKAGE_SOURCE_INVALID" });
    reports.set(key, report);
  }
  if (!sources.length) {
    const review = reviewPackingTask(null, rows, options);
    if (!extraBlocks.length) return review;
    return {
      ...review, visible: true, status: "blocked", canImport: false,
      blockingIssues: [...review.blockingIssues, ...extraBlocks]
    };
  }
  const groups = [...reports.entries()].map(([key, report]) => {
    const sourceRows = rows.filter(
      (cargo) =>
        cargo.packageInfo?.sourceReconciliation &&
        reportKey(cargo.packageInfo.sourceReconciliation) === key
    );
    return reviewPackingTask(
      { reconciliation: report, partial: report.partial === true },
      sourceRows,
      options
    );
  });
  if (rows.some((cargo) => cargo.packageInfo?.sourceReconciliation == null))
    extraBlocks.push({ code: "PACKAGE_SOURCE_INVALID" });
  const sumMetric = (field, source) => {
    const values = groups.map((group) => numeric(group[source]?.[field]));
    return values.length && values.every((value) => value != null)
      ? values.reduce((sum, value) => sum + value, 0)
      : null;
  };
  const expected = Object.fromEntries(
    [
      "packageCount",
      "innerQuantity",
      "grossWeightKg",
      "calculatedVolumeM3",
      "declaredVolumeM3"
    ].map((field) => [field, sumMetric(field, "expected")])
  );
  const blockingIssues = [...extraBlocks, ...groups.flatMap((group) => group.blockingIssues)];
  const warnings = groups.flatMap((group) => group.warnings);
  const requiresVolumeConfirmation = warnings.length > 0;
  return {
    strict: true,
    visible: true,
    expected,
    actual: calculatePackingTotals(rows),
    declaredTotals: Object.fromEntries(
      Object.keys(expected).map((field) => [field, sumMetric(field, "declaredTotals")])
    ),
    declaredVolumeM3: expected.declaredVolumeM3,
    blockingIssues,
    warnings,
    requiresVolumeConfirmation,
    canImport:
      rows.length > 0 &&
      !blockingIssues.length &&
      (!requiresVolumeConfirmation || options.volumeConfirmed === true),
    status: blockingIssues.length
      ? "blocked"
      : requiresVolumeConfirmation
        ? "review-required"
        : "matched"
  };
}
