import {
  isShipmentContainerNumber, normalizeHeader, prepareSheet, validShipmentBatchReference
} from "../../services/shipmentBatchImport.js";
import { ALL_TRACKING_CARRIERS } from "../../services/trackingCarriers.js";
import {
  carrierHeaders, carrierLabels, referenceLabels, trackingInput, typeHeaders
} from "../../i18n/trackingInput.js";

const maxBytes = 10 * 1024 * 1024;
const carriers = new Map(Object.entries(carrierLabels));
for (const { name, code } of ALL_TRACKING_CARRIERS) {
  carriers.set(normalizeHeader(code), code);
  carriers.set(normalizeHeader(name), code);
}

// Use the workbench's label vocabulary, but never infer ownership, carrier or type
// from the reference itself. Exact customer matching must precede any live query.
function referenceKind(label) {
  if (!label || /\d/.test(label)) return "";
  return referenceLabels[normalizeHeader(label)] ||
    prepareSheet("input", [[label]])?.columns[0]?.referenceKind || "";
}

function textColumns(line) {
  // Preserve empty columns, quoted values and the original line number.
  if (/[,\t，]/.test(line)) {
    const delimiter = line.includes("\t") ? "\t" : /[,，]/;
    return line.split(delimiter).map(part => part.trim().replace(/^"([^"]*)"$/, "$1").trim());
  }
  const value = line.trim().replace(/^"([^"]*)"$/, "$1");
  if (!/\s/.test(value) || referenceKind(value)) return [value];
  const parts = value.split(/\s+/);
  for (let i = Math.min(2, parts.length - 1); i >= 1; --i) {
    const head = parts.slice(0, i).join(" ");
    if (carrierHeaders.includes(normalizeHeader(head))) return [head, parts.slice(i).join(" ")];
  }
  // Multi-word carrier names, e.g. CMA CGM and COSCO SHIPPING.
  return [parts.slice(0, -1).join(" "), parts.at(-1)];
}

function textRows(text) {
  return text.replace(/^\uFEFF/, "").split(/\r\n?|\n/).flatMap((line, index) =>
    line.trim() ? [{ sourceRow: index + 1, cells: textColumns(line) }] : []);
}

async function readRows(input, copy) {
  if (typeof input === "string") return { rows: textRows(input) };
  const ext = input?.name?.split(".").pop()?.toLowerCase();
  if (!["csv", "txt", "xls", "xlsx"].includes(ext)) return { error: copy.file };
  if (input.size > maxBytes) return { error: copy.size };
  const bytes = await input.arrayBuffer();
  if (bytes.byteLength > maxBytes) return { error: copy.size };
  if (ext === "csv" || ext === "txt")
    return { rows: textRows(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) };

  const module = await import("xlsx");
  const xlsx = module.default || module;
  const book = xlsx.read(bytes, { type: "array", cellNF: true, cellDates: false });
  let rows = [];
  for (const name of book.SheetNames) {
    // Iterate actual cells instead of expanding formatted but empty workbook ranges.
    const byLine = new Map();
    for (const [address, cell] of Object.entries(book.Sheets[name])) {
      if (address.startsWith("!") || (!cell.f && String(cell.v ?? "").trim() === "")) continue;
      const { r, c } = xlsx.utils.decode_cell(address);
      const line = byLine.get(r) || { sourceRow: r + 1, cells: [], unsafe: [] };
      const value = String(cell.w ?? cell.v ?? "").trim();
      if (cell.f || cell.t === "d" || cell.t === "e" ||
        (cell.t === "n" && (!Number.isSafeInteger(cell.v) || Math.abs(cell.v) >= 1e15 ||
            xlsx.SSF.is_date(cell.z || "") || !/^\d+$/.test(value) || Number(value) !== cell.v)))
        line.unsafe.push(c);
      line.cells[c] = value;
      byLine.set(r, line);
    }
    if (!byLine.size) continue;
    if (rows.length) return { error: copy.sheets };
    rows = Array.from(byLine.values()).sort((a, b) => a.sourceRow - b.sourceRow);
  }
  return { rows };
}

function mapping(cells) {
  const references = [], operators = [], types = [];
  cells.forEach((label, index) => {
    const key = normalizeHeader(label);
    if (carrierHeaders.includes(key)) operators.push(index);
    else if (typeHeaders.includes(key)) types.push(index);
    else if (referenceKind(label)) references.push(index);
  });
  if (!references.length && !operators.length && !types.length) return null;
  if (references.length !== 1 || operators.length > 1 || types.length > 1) return { invalid: true };
  return {
    number: references[0], carrier: operators[0], type: types[0],
    declared: referenceKind(cells[references[0]]), width: cells.length
  };
}

export const isTrackingImage = file => !!file && /\.(png|jpe?g)$/i.test(file.name || "");

// OCR suggestions are never applied by the parser. An operator must compare the source, apply
// the change and submit the edited transcript to the normal parser and customer scope checks.
export function suggestImageCorrections(text, current) {
  const key = value => value.toUpperCase().replace(/[O0]/g, "0").replace(/[1IL]/g, "1");
  const proposals = [];
  const revised = text.split(/\r?\n/).map((line, index) => {
    const cells = textColumns(line);
    const carrier = cells.length === 2 ? carriers.get(normalizeHeader(cells[0])) : "";
    const raw = cells.at(-1);
    if (cells.length > 2 || carrier === undefined || !/^[A-Z0-9-]{4,35}$/i.test(raw) || !/\d/.test(raw))
      return line;
    if (current.some(row => row.number === raw.toUpperCase())) return line;
    const found = current.filter(row => (!carrier || carrier === row.carrier) && key(row.number) === key(raw));
    if (found.length !== 1) return line;
    const number = found[0].number;
    proposals.push({ row:index + 1, raw, number });
    return [...cells.slice(0, -1),number].join("\t");
  }).join("\n");
  return { proposals, revised };
}

export async function parseTrackingInput(input, locale = "zh") {
  const copy = String(locale).startsWith("en") ? trackingInput.en : trackingInput.zh;
  const result = { items: [], errors: [], duplicates: 0 };
  const fail = reason => ({ items: [], errors: [reason], duplicates: 0 });
  let source;
  try {
    source = await readRows(input, copy);
  } catch {
    return fail(copy.read);
  }
  if (source.error) return fail(source.error);
  const rows = source.rows;
  if (!rows.length) return fail(copy.empty);
  const header = mapping(rows[0].cells);
  if (header?.invalid) return fail(copy.row(rows[0].sourceRow, copy.header));
  if (header && rows[0].unsafe?.length) return fail(copy.row(rows[0].sourceRow, copy.unsafe));
  const seen = new Set();
  for (const { cells, sourceRow, unsafe } of header ? rows.slice(1) : rows) {
    const problem = reason => result.errors.push(copy.row(sourceRow, reason));
    // LP templates often have dates under ETD/ETA. Check only the fields we use.
    if (unsafe?.some(index => !header || [header.carrier, header.type, header.number].includes(index))) {
      problem(copy.unsafe);
      continue;
    }
    if (cells.length > (header?.width ?? 2)) { problem(copy.columns); continue; }
    const carrierColumn = header ? header.carrier : cells.length === 2 ? 0 : undefined;
    const carrier = carrierColumn == null ? "" : carriers.get(normalizeHeader(cells[carrierColumn]));
    if (carrier === undefined) { problem(copy.carrier); continue; }
    const number = cells[header?.number ?? cells.length - 1] || "";
    if (!validShipmentBatchReference(number) || /^\d+(?:\.\d+)?e[+-]?\d+$/i.test(number) ||
        /^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(number)) {
      problem(copy.number);
      continue;
    }
    let type = header?.declared === "GENERIC" ? "" : (header?.declared || "");
    if (header?.type != null) {
      const specified = referenceKind(cells[header.type]);
      if (!specified || specified === "GENERIC" || (type && specified !== type)) {
        problem(copy.type);
        continue;
      }
      type = specified;
    }
    if (type === "CONTAINER" && !isShipmentContainerNumber(number)) {
      problem(copy.container);
      continue;
    }
    const key = [carrier, type, number.toUpperCase()].join("|");
    if (seen.has(key)) { result.duplicates++; continue; }
    seen.add(key);
    result.items.push({ carrier, type, number, sourceRow });
  }
  return result.items.length || result.errors.length ? result : fail(copy.empty);
}
