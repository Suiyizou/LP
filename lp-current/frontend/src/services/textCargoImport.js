import {
  calculatePackingTotals, isVerifiedTextRecognitionTask, packingNumbers, packingReviewedRows,
  recognitionDataIssues, reviewCargoPreview, reviewPackingTask, taskReconciliation
} from "./packingReconciliation.js";

export function buildTextImportPayload(task, rows, confirmed) {
  const sourceReport = taskReconciliation(task);
  const review = reviewPackingTask(task, rows, { volumeConfirmed: confirmed === true });
  if (!confirmed || !isVerifiedTextRecognitionTask(task) || !sourceReport || !review.canImport)
    throw Error("Text source and AI provenance require review");
  const totals = calculatePackingTotals(rows);
  const expected = sourceReport.expected || {};
  const sourceTotalsKnown = expected.packageCount != null && expected.grossWeightKg != null;
  const warnings = [...(sourceReport.warnings || [])];
  for (const code of ["TEXT_SOURCE_CONFIRMATION_REQUIRED", ...(!sourceTotalsKnown ? ["TEXT_SOURCE_TOTALS_UNKNOWN"] : [])])
    if (!warnings.some((issue) => issue.code === code)) warnings.push({ code });
  const report = {
    basis: "text-reviewed", textProtocol: "cargo-text-v1", sourceTaskId: task.id,
    recognitionSource: "llm", promptVersion: task.promptVersion, promptSha256: task.promptSha256,
    status: "review-required", blockingIssues: [], warnings,
    expected: { ...expected }, actual: totals, reviewedTotals: totals,
    sourceTotalsStatus: sourceTotalsKnown ? "provided" : "unknown",
    sourceReport, sourceIssues: recognitionDataIssues(task), humanSourceConfirmed: true, complete: true
  };
  const cargos = rows.map((row) => ({ ...row, ...packingNumbers(row), packageInfo: {
    ...(row.packageInfo || {}), requiresSourceReview: false, sourceReconciliation: report
  } }));
  report.reviewedRows = packingReviewedRows(cargos);
  if (!reviewCargoPreview(null, cargos, { volumeConfirmed: true }).canImport)
    throw Error("Text source review is invalid");
  return { cargos, mode: "append", skippedRows: 0, importKind: "text", volumeConfirmed: true };
}
