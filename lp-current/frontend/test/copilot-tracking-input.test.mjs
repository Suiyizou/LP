import assert from "node:assert/strict";
import test from "node:test";
import * as xlsx from "xlsx";
import { parseTrackingInput } from "../src/features/businessAssistant/trackingInput.js";

const item = (sourceRow, number, carrier = "", type = "") => ({ carrier, type, number, sourceRow });
function file(name, bytes) {
  return { name, size: bytes.byteLength, arrayBuffer: async () => bytes };
}
function bookFile(sheets, bookType = "xlsx") {
  const wb = xlsx.utils.book_new();
  sheets.forEach((sheet, i) => xlsx.utils.book_append_sheet(wb, sheet, "Sheet" + (i + 1)));
  return file("tracking." + bookType, xlsx.write(wb, { bookType, type: "array" }));
}

test("unlabelled references preserve prefixes, leading zeros and original line numbers", async () => {
  assert.deepEqual(await parseTrackingInput("\uFEFFLPDEMO000001\r\n\r\nCOSU0012345678\n00123456\nlpdemo000001"), {
    items: [item(1, "LPDEMO000001"), item(3, "COSU0012345678"), item(4, "00123456")],
    errors: [], duplicates: 1
  });
});

test("two-column pasted inputs accept tabs, spaces, commas and explicit carrier aliases", async () => {
  const list = "COSCO\tLPDEMO000001\nCMA CGM  LPDEMO000002\nMSK,00123456\n赫伯罗特，LPDEMO000004";
  assert.deepEqual(await parseTrackingInput(list), {
    items: [
      item(1, "LPDEMO000001", "COSCO"), item(2, "LPDEMO000002", "CMA"),
      item(3, "00123456", "MAERSK"), item(4, "LPDEMO000004", "HAPAG_LLOYD")
    ],
    errors: [], duplicates: 0
  });
});

test("header metadata is explicit, preserves COSU and does not imply a generic query type", async () => {
  for (const [header, type] of [
    ["船司 提单号", "BILLOFLADING"], ["Carrier Booking No.", "BOOKING"],
    ["Carrier\tReference", ""], ["船司,单号", ""], ["Carrier Code Booking Reference", "BOOKING"]
  ]) {
    const r = await parseTrackingInput(header + "\nCOSCO\tCOSU0012345678");
    assert.deepEqual(r.items, [item(2, "COSU0012345678", "COSCO", type)]);
    assert.deepEqual(r.errors, []);
  }
  const r = await parseTrackingInput("单号,船司,单号类型\n0001234,CMA,订舱\nABCU1234567,MSC,箱号");
  assert.deepEqual(r.items, [item(2, "0001234", "CMA", "BOOKING"), item(3, "ABCU1234567", "MSC", "CONTAINER")]);
});

test("CSV and TXT uploads keep UTF-8 labels, BOM and quoted strings intact", async () => {
  const bytes = new TextEncoder().encode('\uFEFF"船司","订舱号"\r\n"马士基","0012345678"').buffer;
  for (const name of ["list.CSV", "list.txt"]) {
    const r = await parseTrackingInput(file(name, bytes));
    assert.deepEqual(r, { items: [item(2, "0012345678", "MAERSK", "BOOKING")], errors: [], duplicates: 0 });
  }
});

test("Excel and legacy Excel retain raw row numbers, padded identifiers and distinct carriers", async () => {
  const sheet = xlsx.utils.aoa_to_sheet([[], ["船司", "单号"], ["ONE", 1234], [], ["MSC", "00001234"]]);
  sheet.B3.z = "00000000";
  for (const format of ["xlsx", "xls"]) {
    const result = await parseTrackingInput(bookFile([sheet], format));
    assert.deepEqual(result, {
      items: [item(3, "00001234", "ONE"), item(5, "00001234", "MSC")], errors: [], duplicates: 0
    });
  }
});

test("workbench template ignores metadata dates and never includes customer fields in items", async () => {
  const sheet = xlsx.utils.aoa_to_sheet([
    ["船司", "提单号", "货代订单号", "发票号", "原ETD", "现ETD", "原ETA", "现ETA", "箱量", "船名航次"],
    ["ONE", "LPDEMO000001", "JOB-1000", "PO-1001", 45212, 45213]
  ]);
  sheet.E2.z = sheet.F2.z = "yyyy-mm-dd";
  assert.deepEqual(await parseTrackingInput(bookFile([sheet])), {
    items: [item(2, "LPDEMO000001", "ONE", "BILLOFLADING")], errors: [], duplicates: 0
  });
});

test("formulas, non-exact numeric cells and ambiguous workbooks require manual correction", async () => {
  const sheet = xlsx.utils.aoa_to_sheet([["单号"], ["LPDEMO000001"], [5001], [1000000000000000], [45212]]);
  sheet.A3.f = "5000+1";
  sheet.A5.z = "yyyy-mm-dd";
  const result = await parseTrackingInput(bookFile([sheet]));
  assert.deepEqual(result.items, [item(2, "LPDEMO000001")]);
  assert.deepEqual(result.errors.map(e => e.match(/\d+/)[0]), ["3", "4", "5"]);
  const many = await parseTrackingInput(bookFile([sheet, sheet]));
  assert.equal(many.items.length, 0);
  assert.match(many.errors[0], /工作表/);
});

test("all malformed rows are reported, with no guessed carriers or ambiguous headers", async () => {
  const result = await parseTrackingInput("船司,单号\n未知,LPDEMO000001\nMSC,\nMSC,00123,extra\nMSC,2.45E+20\nCOSCO,LPDEMO099999");
  assert.deepEqual(result.items, [item(6, "LPDEMO099999", "COSCO")]);
  assert.deepEqual(result.errors.map(e => e.match(/\d+/)[0]), ["2", "3", "4", "5"]);
  for (const q of ["船司,箱号\nMSC,LPDEMO000001", "提单号,订舱号\n123456,100001",
    "提单号,类型\nLPDEMO000001,订舱", "单号", "", "abc", "MSC,=1+1"]) {
    const parsed = await parseTrackingInput(q, "en");
    assert.equal(parsed.items.length, 0);
    assert.ok(parsed.errors.length);
  }
});

test("result is not silently cut to the carrier batch limit", async () => {
  const ids = Array.from({ length: 125 }, (_, i) => "LPDEMO" + String(i).padStart(6, "0"));
  const result = await parseTrackingInput(ids.join("\n"));
  assert.equal(result.items.length, ids.length);
  assert.equal(result.items.at(-1).number, ids.at(-1));
  assert.deepEqual(result.errors, []);
});
