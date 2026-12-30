import { constraintBoolean, cargoConstraintFlags } from "../utils/cargoConstraints.js";
import { handlingColumns, permissiveColumns } from "../i18n/cargoHandlingTerms.js";

const key = (value) => String(value ?? "").replace(/[\s_-]/g, "").toLowerCase();
const permissive = Object.fromEntries(Object.entries(permissiveColumns).map(
  ([field, aliases]) => [field, new Set(aliases.map(key))]
));
const extraNotes = new Set([...handlingColumns.remark, "remark", "remarks", "note", "notes", "\u5907\u6ce8"].map(key));

export function completeHandlingMapping(headers, mapping) {
  for (const field of Object.keys(permissive)) {
    if (!mapping[field]) mapping[field] = headers.find((header) => permissive[field].has(key(header))) || "";
  }
  return mapping;
}

export function handlingFromRow(raw, mapping) {
  const parsed = {};
  const notes = [raw[mapping.type], raw[mapping.remark]];
  for (const [header, value] of Object.entries(raw)) {
    if (extraNotes.has(key(header))) notes.push(value);
  }
  for (const field of Object.keys(permissive)) {
    const header = mapping[field];
    if (!header) continue;
    const value = raw[header];
    const bool = constraintBoolean(value);
    if (bool == null) notes.push(value);
    else parsed[field] = permissive[field].has(key(header)) ? !bool : bool;
  }
  return cargoConstraintFlags({ ...parsed, constraintText: notes.filter(Boolean).join(" ") });
}

// Recover handling labels from only the exact rows attached to a recognized package.
// Do not match heterogeneous packages by position, model or name.
export function applySourceHandling(cargo, sheet, rows) {
  const sourceRows = rows ?? cargo.sourceRows ?? cargo.packageInfo?.sourceRows;
  const flags = cargoConstraintFlags(cargo);
  if (!sheet?.headers?.length || !Array.isArray(sourceRows)) return { ...cargo, ...flags };
  for (const row of sourceRows) {
    const number = Number(row);
    if (!Number.isInteger(number) || number <= Number(sheet.headerRowIndex ?? 0) + 1) continue;
    const values = sheet.rawRows?.[number - 1] ?? sheet.rows?.[number - Number(sheet.headerRowIndex ?? 0) - 2];
    if (!Array.isArray(values)) continue;
    const cells = Object.fromEntries(sheet.headers.map((header, i) => [header, values[i]]));
    const source = handlingFromRow(cells, sheet.mapping || {});
    for (const field of Object.keys(permissive)) flags[field] ||= source[field];
  }
  return { ...cargo, ...flags };
}

export function recognizedHandling(cargo, workbook) {
  const name = cargo.sourceSheet || cargo.packageInfo?.sourceSheet;
  const sheets = workbook?.sheets || [];
  const sheet = name ? sheets.find((candidate) => candidate.name === name) : sheets.length === 1 ? sheets[0] : null;
  const inferred = cargoConstraintFlags({ remark: cargo.remark, constraintText: cargo.sourceText });
  const normalized = applySourceHandling(cargo, sheet);
  for (const field of Object.keys(permissive)) normalized[field] ||= inferred[field];
  return normalized;
}
