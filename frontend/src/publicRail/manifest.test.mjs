import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { MAX_PIECES, MAX_ROWS, parseManifest } from './manifest.js';
import { taggedTemplate } from '../i18n/cargoHandlingTerms.js';
import { prepareRailPlan, railEquipment, railRow } from '../services/railPlan.js';

const first = ['电机托盘', 'A-01', 120, 100, 115, 4, 900, '托盘', '是', '是', '是', '固定朝向，顶部禁压'];
const second = ['备件托盘', 'B-02', ...first.slice(2)];
function workbook(lines, ext = 'xlsx', edit) {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([taggedTemplate.zh, ...lines]);
  XLSX.utils.book_append_sheet(book, sheet, '货物清单');
  edit?.(book, sheet);
  return new File([XLSX.write(book, { bookType: ext, type: 'buffer' })], '清单.' + ext);
}
function text(source, ext = 'csv') {
  return new File(['\ufeff' + source], '清单.' + ext);
}
async function rejected(file, message) {
  const { rows, errors } = await parseManifest(file);
  assert.deepEqual(rows, []);
  assert.match(errors.join(' '), message);
}

for (const ext of ['xlsx', 'xls']) {
  test(ext + ' template retains names, kg, cm and handling flags up to the rail solver', async () => {
    const { rows, errors } = await parseManifest(workbook([first, second], ext));
    assert.deepEqual(errors, []);
    const plan = prepareRailPlan(railEquipment('20gp'), rows.map(railRow));
    assert.deepEqual(plan.problems, []);
    assert.equal(plan.quantity, 8);
    assert.equal(plan.totalKg, 7200);
    assert.equal(plan.volumeM3, 11.04);
    assert.deepEqual(plan.payload.cargos.map((r) => r.name), ['电机托盘', '备件托盘']);
    for (const item of plan.payload.cargos) {
      assert.equal(item.type, 'pallet');
      assert.ok(item.nonStack && item.keepUpright && item.noRotate);
    }
  });
}

test('CSV and TSV preserve handling semantics, including permissive columns', async () => {
  const csv = '货物名称,数量,长,宽,高,单重kg,备注\n机柜,1,120,80,75,55.25,固定朝向，禁压';
  const tsv = 'name\tlengthCm\twidthCm\theightCm\tquantity\tweightKg\t可旋转\t可承重\n机柜\t120\t80\t75\t1\t55.25\t否\t否';
  for (const input of [text(csv), text(tsv, 'tsv')]) {
    const { rows: [row], errors } = await parseManifest(input);
    assert.deepEqual(errors, []);
    assert.equal(row.weightKg, 55.25);
    assert.ok(row.nonStack && row.keepUpright && row.noRotate);
  }
});

test('invalid lines reject the whole batch and preserve physical line numbers', async () => {
  await rejected(workbook([first, [], second.with(6, '')]), /第 4 行.*单件重量/);
  await rejected(workbook([first.with(5, 1.2)]), /第 2 行.*正整数/);
  await rejected(workbook([first.with(4, -1)]), /高度/);
  await rejected(workbook([first.with(8, '待定')]), /不可承重/);
  await rejected(workbook([first.with(6, '1吨')]), /单件重量/);
  await rejected(workbook([first.with(0, '  ')]), /货物名称/);
  await rejected(workbook([first], 'xlsx', (_, sheet) => { sheet.G2.f = '450+450'; }), /G2.*公式/);
});

test('incompatible or incomplete sheets produce actionable errors', async () => {
  await rejected(workbook([]), /填写货物/);
  await rejected(workbook([first], 'xlsx', (book) =>
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['第二张']]), '其他')), /工作表/);
  await rejected(text('货名,长,宽,高,数量\nA,1,2,3,4'), /单件重量/);
  await rejected(text('货名,长,长,高,数量,单重\nA,1,2,3,4,5'), /重复/);
  await rejected(text('品名,长mm,宽mm,高mm,数量,单重\nA,1,2,3,4,5'), /cm/);
  await rejected(new File([], '空.xlsx'), /非空/);
  await rejected(text('a', 'pdf'), /XLSX/);
  await rejected({ size: 5 * 1024 * 1024 + 1, name: 'large.xlsx' }, /5 MB/);
});

test('bounds are inclusive and never truncate excess rows or items', async () => {
  const full = Array(MAX_ROWS).fill(first.with(5, MAX_PIECES / MAX_ROWS));
  const result = await parseManifest(workbook(full));
  assert.equal(result.rows.length, MAX_ROWS);
  await rejected(workbook([...full, first]), /500 行/);
  await rejected(workbook([first.with(5, MAX_PIECES), second]), /2000 件/);
  await rejected(workbook([first], 'xlsx', (_, sheet) => { sheet['!ref'] = 'A1:AZ10'; }), /40 列/);
});
