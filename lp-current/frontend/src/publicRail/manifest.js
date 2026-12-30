import { railText, railLocale } from '../i18n/publicRailMessages.js'
import { aliases, railPatterns } from '../i18n/railImportTerms.js'
import { taggedTemplate } from '../i18n/cargoHandlingTerms.js';
import { handlingFromRow } from '../services/importHandling.js';
import { constraintBoolean } from '../utils/cargoConstraints.js';

export const MAX_ROWS = 500;
export const MAX_PIECES = 2000;
const MAX_BYTES = 5 * 1024 * 1024;
const labels = Object.fromEntries(taggedTemplate.en.map((key, index) => [key, taggedTemplate.zh[index]]));
const labelFor = key => railLocale() === 'en-US' ? key : labels[key];
const required = ['name', 'lengthCm', 'widthCm', 'heightCm', 'quantity', 'weightKg'];
const flags = ['nonStack', 'keepUpright', 'noRotate'];
const clean = (value) => String(value ?? '').trim();
const normalize = (header) => clean(header).replace(/[\s_()（）-]/g, '').toLowerCase();
const keys = new Map();
for (const [key, label] of Object.entries(labels)) {
  for (const alias of [key, label, ...aliases[key]]) keys.set(normalize(alias), key);
}
const fail = (...errors) => ({ rows: [], errors });

export async function downloadTemplate() {
  const XLSX = await import('xlsx');
  const worksheet = XLSX.utils.aoa_to_sheet([railLocale() === 'en-US' ? taggedTemplate.en : taggedTemplate.zh]);
  worksheet['!cols'] = [24, 16, 13, 13, 13, 11, 18, 16, 15, 16, 16, 34].map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, worksheet, railText('cargoList'));
  XLSX.writeFile(book, railText('railLoadingTemplateXlsx'));
}

// Public imports are final handling units only. Do not infer missing weights,
// flatten packing hierarchies or forward spreadsheet metadata to the planner.
function readCargo(raw, mapping) {
  const field = (key) => raw[mapping[key]];
  const issues = [];
  const values = {};
  for (const key of required.slice(1)) {
    const source = field(key);
    const text = clean(source);
    const number = typeof source === 'number' ? source :
      /^\+?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text) ? Number(text.replaceAll(',', '')) : NaN;
    if (key === 'quantity') {
      if (!Number.isSafeInteger(number) || number <= 0) issues.push(railText('quantityMustBeAPositive'));
    } else if (!Number.isFinite(number) || number <= 0) {
      issues.push(labelFor(key) + railText('mustBePositive'));
    }
    values[key] = number;
  }
  const name = clean(field('name'));
  if (!name) issues.push(railText('missingCargoName'));
  for (const key of flags) {
    const value = field(key);
    if (clean(value) && constraintBoolean(value) === null) issues.push(mapping[key] + railText('mustBeYesOrNo'));
  }
  const cargo = {
    name, model: clean(field('model')), ...values,
    type: railPatterns.packageName.test(clean(field('type'))) ? 'pallet' : 'normal',
    remark: clean(field('remark')),
    ...handlingFromRow(raw, mapping),
  };
  return { cargo, issues };
}

function parseTable(XLSX, sheet) {
  if (!sheet?.['!ref']) return fail(railText('theListIsEmptyEnter'));
  // Bound the declared range before iterating cells, including sparse workbooks.
  const { s, e } = XLSX.utils.decode_range(sheet['!fullref'] || sheet['!ref']);
  if (e.r > MAX_ROWS || e.c > 39) return fail(railText('useTheTemplateWithUp'));
  if (sheet['!merges']?.length) return fail(railText('unmergeCellsAndUseOne'));
  const mapping = {};
  const rows = [];
  const errors = [];
  let count = 0;
  for (let r = s.r; r <= e.r; r++) {
    const cells = [];
    for (let c = s.c; c <= e.c; c++) {
      const address = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[address];
      if (cell?.f || cell?.F || cell?.t === 'e') return fail(address + railText('containsAFormulaOrError'));
      cells.push(cell?.v);
    }
    if (r === s.r) {
      for (const value of cells) {
        const key = keys.get(normalize(value));
        if (!key) return fail(railText('keepTheTemplateHeadersUse'));
        if (mapping[key]) return fail(railText('duplicateHeaderKeepOnlyOne') + labelFor(key)  + (railLocale() === 'en-US' ? '”.' : '”。'));
        mapping[key] = clean(value);
      }
      const missing = required.filter((key) => !mapping[key]);
      if (missing.length) return fail(railText('missingColumns') + missing.map((key) => labelFor(key)).join(railLocale() === 'en-US' ? ', ' : '、'));
      continue;
    }
    if (cells.every((value) => !clean(value))) continue;
    const raw = Object.fromEntries(Object.values(mapping).map((header, i) => [header, cells[i]]));
    const { cargo, issues } = readCargo(raw, mapping);
    if (issues.length) {
      errors.push(railText('row') + (r + 1) + railText('rowMessage') + issues.join('，'));
      if (errors.length >= 8) break;
      continue;
    }
    count += cargo.quantity;
    if (count > MAX_PIECES) return fail(railText('row') + (r + 1) + railText('exceedsTheRunningLimitOf') + MAX_PIECES + railText('unitsSplitTheList'));
    rows.push(cargo);
  }
  if (errors.length) return fail(...errors);
  return rows.length ? { rows, errors } : fail(railText('enterCargoBelowTheHeaders'));
}

export async function parseManifest(file) {
  if (!file?.size) return fail(railText('selectANonEmptyList'));
  if (file.size > MAX_BYTES) return fail(railText('fileExceeds5MbSplit'));
  if (!/\.(?:xlsx?|csv|tsv)$/i.test(file.name)) return fail(railText('selectXlsxXlsCsvOr'));
  try {
    const XLSX = await import('xlsx');
    const bytes = await file.arrayBuffer();
    const text = /\.(?:csv|tsv)$/i.test(file.name);
    const book = XLSX.read(text ? new TextDecoder('utf-8', { fatal: true }).decode(bytes) : bytes, {
      type: text ? 'string' : 'array', raw: true, cellText: false, cellHTML: false,
      cellDates: true, cellFormula: true, sheets: 0, sheetRows: MAX_ROWS + 2,
    });
    if (book.SheetNames.length !== 1) return fail(railText('keepTheCargoOnA'));
    return parseTable(XLSX, book.Sheets[book.SheetNames[0]]);
  } catch {
    return fail(railText('saveAsAnUnencryptedExcel'));
  }
}
