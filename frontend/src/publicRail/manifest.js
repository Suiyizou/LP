import { handlingColumns, permissiveColumns, taggedTemplate } from '../i18n/cargoHandlingTerms.js';
import { handlingFromRow } from '../services/importHandling.js';
import { constraintBoolean } from '../utils/cargoConstraints.js';

export const MAX_ROWS = 500;
export const MAX_PIECES = 2000;
const MAX_BYTES = 5 * 1024 * 1024;
const labels = Object.fromEntries(taggedTemplate.en.map((key, index) => [key, taggedTemplate.zh[index]]));
const required = ['name', 'lengthCm', 'widthCm', 'heightCm', 'quantity', 'weightKg'];
const flags = ['nonStack', 'keepUpright', 'noRotate'];
const aliases = {
  name: ['名称', '货名', '品名', '货物', 'cargoName'],
  model: ['型号规格', '规格型号'],
  lengthCm: ['长度', '长', '长cm', '长厘米', '长度厘米', 'length'],
  widthCm: ['宽度', '宽', '宽cm', '宽厘米', '宽度厘米', 'width'],
  heightCm: ['高度', '高', '高cm', '高厘米', '高度厘米', 'height'],
  quantity: ['件数', '数量pcs', 'qty', 'pcs'],
  weightKg: ['单重', '单重kg', '单件重量', '单件毛重', '单件毛重kg', '单件重量千克', 'unitWeightKg'],
  type: ['类型', '包装类型'],
  remark: ['说明', '特殊要求', ...handlingColumns.remark],
  nonStack: ['不可重压', ...handlingColumns.nonStack, ...permissiveColumns.nonStack],
  keepUpright: [...handlingColumns.keepUpright, ...permissiveColumns.keepUpright],
  noRotate: [...handlingColumns.noRotate, ...permissiveColumns.noRotate],
};
const clean = (value) => String(value ?? '').trim();
const normalize = (header) => clean(header).replace(/[\s_()（）-]/g, '').toLowerCase();
const keys = new Map();
for (const [key, label] of Object.entries(labels)) {
  for (const alias of [key, label, ...aliases[key]]) keys.set(normalize(alias), key);
}
const fail = (...errors) => ({ rows: [], errors });

export async function downloadTemplate() {
  const XLSX = await import('xlsx');
  const worksheet = XLSX.utils.aoa_to_sheet([taggedTemplate.zh]);
  worksheet['!cols'] = [24, 16, 13, 13, 13, 11, 18, 16, 15, 16, 16, 34].map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, worksheet, '货物清单');
  XLSX.writeFile(book, '铁路装箱模板.xlsx');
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
      if (!Number.isSafeInteger(number) || number <= 0) issues.push('数量须为正整数');
    } else if (!Number.isFinite(number) || number <= 0) {
      issues.push(labels[key] + ' 须为正数');
    }
    values[key] = number;
  }
  const name = clean(field('name'));
  if (!name) issues.push('缺少货物名称');
  for (const key of flags) {
    const value = field(key);
    if (clean(value) && constraintBoolean(value) === null) issues.push(mapping[key] + ' 请填“是”或“否”');
  }
  const cargo = {
    name, model: clean(field('model')), ...values,
    type: /托盘|木箱|栈板|pallet|wooden|skid|crate/i.test(clean(field('type'))) ? 'pallet' : 'normal',
    remark: clean(field('remark')),
    ...handlingFromRow(raw, mapping),
  };
  return { cargo, issues };
}

function parseTable(XLSX, sheet) {
  if (!sheet?.['!ref']) return fail('清单为空，请按模板填写后再导入。');
  // Bound the declared range before iterating cells, including sparse workbooks.
  const { s, e } = XLSX.utils.decode_range(sheet['!fullref'] || sheet['!ref']);
  if (e.r > MAX_ROWS || e.c > 39) return fail('请使用模板，单表最多 500 行货物、40 列。');
  if (sheet['!merges']?.length) return fail('请取消合并单元格，每行填写一类货物。');
  const mapping = {};
  const rows = [];
  const errors = [];
  let count = 0;
  for (let r = s.r; r <= e.r; r++) {
    const cells = [];
    for (let c = s.c; c <= e.c; c++) {
      const address = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[address];
      if (cell?.f || cell?.F || cell?.t === 'e') return fail(address + ' 含公式或错误值，请粘贴为已核实的值。');
      cells.push(cell?.v);
    }
    if (r === s.r) {
      for (const value of cells) {
        const key = keys.get(normalize(value));
        if (!key) return fail('请保留模板表头，尺寸用 cm，单件重量用 kg。');
        if (mapping[key]) return fail('表头重复，请只保留一列“' + labels[key] + '”。');
        mapping[key] = clean(value);
      }
      const missing = required.filter((key) => !mapping[key]);
      if (missing.length) return fail('清单缺少列：' + missing.map((key) => labels[key]).join('、'));
      continue;
    }
    if (cells.every((value) => !clean(value))) continue;
    const raw = Object.fromEntries(Object.values(mapping).map((header, i) => [header, cells[i]]));
    const { cargo, issues } = readCargo(raw, mapping);
    if (issues.length) {
      errors.push('第 ' + (r + 1) + ' 行：' + issues.join('，'));
      if (errors.length >= 8) break;
      continue;
    }
    count += cargo.quantity;
    if (count > MAX_PIECES) return fail('第 ' + (r + 1) + ' 行累计超过 ' + MAX_PIECES + ' 件，请拆分清单。');
    rows.push(cargo);
  }
  if (errors.length) return fail(...errors);
  return rows.length ? { rows, errors } : fail('请在表头下方填写货物后再导入。');
}

export async function parseManifest(file) {
  if (!file?.size) return fail('请选择非空的货物清单。');
  if (file.size > MAX_BYTES) return fail('文件超过 5 MB，请拆分清单。');
  if (!/\.(?:xlsx?|csv|tsv)$/i.test(file.name)) return fail('请选择 XLSX、XLS、CSV 或 TSV 清单。');
  try {
    const XLSX = await import('xlsx');
    const bytes = await file.arrayBuffer();
    const text = /\.(?:csv|tsv)$/i.test(file.name);
    const book = XLSX.read(text ? new TextDecoder('utf-8', { fatal: true }).decode(bytes) : bytes, {
      type: text ? 'string' : 'array', raw: true, cellText: false, cellHTML: false,
      cellDates: true, cellFormula: true, sheets: 0, sheetRows: MAX_ROWS + 2,
    });
    if (book.SheetNames.length !== 1) return fail('请将要装箱的货物放在一个工作表中，移除其他工作表。');
    return parseTable(XLSX, book.Sheets[book.SheetNames[0]]);
  } catch {
    return fail('无法读取清单，请另存为未加密的 Excel 文件或 UTF-8 文本再试。');
  }
}
