import {
  calculatePackingTotals,
  invalidPackingIdentity,
  isImageFieldIssueResolved,
  packingReviewedRows,
  taskReconciliation,
  validPackingNumber
} from "./packingReconciliation.js";

export const IMAGE_IMPORT_PROTOCOL = "cargo-image-v1";

export function imageRecognitionAvailability(capabilities) {
  const implemented = capabilities?.imageRecognition === true &&
    capabilities?.imageTaskProtocol === IMAGE_IMPORT_PROTOCOL;
  let status = capabilities?.imageProviderStatus;
  if (!["unconfigured", "unverified", "verified", "request-failed"].includes(status))
    status = capabilities?.imageProviderVerified === true ? "verified" : "unverified";
  if (status === "verified" && capabilities?.imageProviderVerified !== true) status = "unverified";
  if (!implemented) status = "unsupported";
  return {
    status,
    canRecognize: implemented && status !== "unconfigured",
    verified: status === "verified",
    model: typeof capabilities?.imageModel === "string" ? capabilities.imageModel : ""
  };
}

export function supportsImageRecognition(capabilities) {
  return imageRecognitionAvailability(capabilities).canRecognize;
}

export function imageRecognitionFailureKey(failure) {
  const code = String(failure?.errorCode || failure?.code || failure?.errorMessage || failure?.message || "")
    .split(":", 1)[0].trim();
  if (Number(failure?.status) === 401) return "sessionExpired";
  return {
    IMAGE_VISION_UNCONFIGURED: "providerUnconfigured",
    IMAGE_VISION_UNSUPPORTED: "providerUnsupported",
    IMAGE_VISION_REQUEST_FAILED: "providerRequestFailed",
    IMAGE_VISION_RESPONSE_INVALID: "providerResponseInvalid",
    IMAGE_SOURCE_INCOMPLETE: "incomplete",
    IMAGE_RECOGNITION_TIMEOUT: "timeout",
    IMAGE_RECOGNITION_UNSUPPORTED: "unsupported"
  }[code] || "failed";
}

function imageSourceReport(task) {
  const report = taskReconciliation(task);
  if (!report) return null;
  const blocks = [...(report.blockingIssues || [])];
  const warningCodes = new Set((report.warnings || []).map((issue) => issue?.code));
  const reviewCodes = new Set(["IMAGE_ROW_REVIEW", "IMAGE_SOURCE_REVIEW"]);
  const structuralCodes = new Set([
    "IMAGE_FIELD_MISSING", "IMAGE_TOTAL_INVALID", "IMAGE_SOURCE_INCOMPLETE",
    "IMAGE_SOURCE_TOTAL_MISMATCH", "IMAGE_PACKAGE_ID_CONFLICT", "IMAGE_NET_EXCEEDS_GROSS", "IMAGE_HANDLING_EVIDENCE_MISSING",
    "INPUT_TRUNCATED", "AGENT_OUTPUT_LIMIT", "AGENT_ROW_COVERAGE", "AGENT_REQUEST_BUDGET"
  ]);
  for (const issue of task?.issues || []) {
    if (issue?.code === "PACKAGE_RECONCILIATION") continue;
    const blocking = structuralCodes.has(issue?.code) || issue?.blocking === true ||
      ["ERROR", "BLOCKING"].includes(String(issue?.severity || "").toUpperCase()) ||
      (!warningCodes.has(issue?.code) && !reviewCodes.has(issue?.code) && Array.isArray(issue?.errors) && issue.errors.length > 0);
    if (blocking && !blocks.some((entry) => JSON.stringify(entry) === JSON.stringify(issue)))
      blocks.push(issue);
  }
  return blocks.length === (report.blockingIssues || []).length ? report : {
    ...report, blockingIssues: blocks
  };
}

export function reviewImageImport(task, rows, confirmed = false) {
  const report = imageSourceReport(task);
  const contract =
    task?.taskType === "IMAGE" &&
    task?.inputContract === IMAGE_IMPORT_PROTOCOL &&
    report?.imageProtocol === IMAGE_IMPORT_PROTOCOL;
  const complete = contract && report?.complete === true && task?.status === "SUCCEEDED" &&
    task?.partial !== true && report?.partial !== true;
  const identities = new Set();
  const invalidRows = (rows || []).flatMap((row, index) => {
    const missing = [];
    if (!String(row.name || "").trim()) missing.push("name");
    for (const key of ["lengthCm", "widthCm", "heightCm", "weightKg"]) {
      if (!validPackingNumber(key, row[key])) missing.push(key);
    }
    if (!validPackingNumber("quantity", row.quantity))
      missing.push("quantity");
    if (
      !["normal", "pallet"].includes(row.type) ||
      typeof row.nonStack !== "boolean" ||
      typeof row.keepUpright !== "boolean"
    )
      missing.push("handling");
    if (!String(row.sourceText || "").trim()) missing.push("sourceText");
    if (invalidPackingIdentity(row, identities)) missing.push("packageIdentity");
    return missing.length ? [{ index, fields: missing }] : [];
  });
  const sameRows = Array.isArray(task?.cleanedRows) && rows?.length === task.cleanedRows.length;
  const blockingIssues = (report?.blockingIssues || []).filter(
    (issue) => !isImageFieldIssueResolved(issue, rows || [], task?.cleanedRows)
  );
  if (report?.status === "blocked" && !(report?.blockingIssues || []).length)
    blockingIssues.push({ code: "IMAGE_SOURCE_INVALID" });
  const actual = calculatePackingTotals(rows);
  const expected = report?.expected || {};
  for (const field of ["packageCount", "innerQuantity", "grossWeightKg"]) {
    const source = expected[field];
    if (
      source != null &&
      (!Number.isFinite(Number(source)) ||
        actual[field] == null ||
        Math.abs(actual[field] - Number(source)) > 1e-6)
    )
      blockingIssues.push({ code: "IMAGE_SOURCE_TOTAL_MISMATCH", field });
  }
  return {
    complete,
    invalidRows,
    blockingIssues,
    actual,
    expected,
    sourceTotalsKnown: expected.packageCount != null && expected.grossWeightKg != null,
    canImport:
      complete &&
      sameRows &&
      rows.length > 0 &&
      !invalidRows.length &&
      !blockingIssues.length &&
      confirmed
  };
}

export function buildImageImportPayload(task, rows, confirmed) {
  const review = reviewImageImport(task, rows, confirmed);
  if (!review.canImport) throw new Error("Image source and cargo fields require review");
  const totals = calculatePackingTotals(rows);
  const sourceReport = imageSourceReport(task);
  const warnings = [...(sourceReport?.warnings || [])];
  if (
    !review.sourceTotalsKnown &&
    !warnings.some((issue) => issue.code === "IMAGE_SOURCE_TOTALS_UNKNOWN")
  )
    warnings.push({ code: "IMAGE_SOURCE_TOTALS_UNKNOWN" });
  const sourceVolume = sourceReport?.expected?.declaredVolumeM3;
  if (sourceVolume != null && Math.abs(totals.calculatedVolumeM3 - Number(sourceVolume)) > 1e-9)
    warnings.push({ code: "PACKAGE_SOURCE_VOLUME_MISMATCH" });
  const report = {
    basis: "image-reviewed",
    imageProtocol: IMAGE_IMPORT_PROTOCOL,
    sourceTaskId: task.id,
    status: "review-required",
    blockingIssues: [],
    warnings,
    expected: { ...(sourceReport?.expected || {}) },
    actual: totals,
    reviewedTotals: totals,
    sourceTotalsStatus: review.sourceTotalsKnown ? "provided" : "unknown",
    sourceTotalsEvidence: sourceReport?.sourceTotalsEvidence || "",
    sourceReport,
    humanSourceConfirmed: true,
    complete: true
  };
  const cargos = rows.map((row) => ({
    ...row,
    lengthCm: Number(row.lengthCm),
    widthCm: Number(row.widthCm),
    heightCm: Number(row.heightCm),
    weightKg: Number(row.weightKg),
    quantity: Number(row.quantity),
    packageInfo: {
      ...(row.packageInfo || {}),
      algorithmBasis: row.packageInfo?.algorithmBasis === "source-package-group" ? "source-package-group" : "image-reviewed",
      requiresSourceReview: false,
      sourceText: row.sourceText,
      sourceReconciliation: report
    }
  }));
  report.reviewedRows = packingReviewedRows(cargos);
  return { cargos, mode: "append", skippedRows: 0, importKind: "image", volumeConfirmed: true };
}
