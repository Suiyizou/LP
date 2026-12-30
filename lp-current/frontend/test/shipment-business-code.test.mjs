import assert from "node:assert/strict";
import test from "node:test";
import * as xlsx from "xlsx";
import { buildCustomerImportTemplate, parseCustomerImportWorkbook } from "../src/services/customerExcelImport.js";
import {
  createTaskEditor, readTaskWorkbook, recognizeTaskWorkbook, restoreTaskEditor,
  reviewTaskRows, taskDraftPayload
} from "../src/features/shipments/shipmentTaskDraft.js";

function parse(text) {
  const [sheet] = readTaskWorkbook(new TextEncoder().encode(text), xlsx, "Tracking.csv");
  return recognizeTaskWorkbook(sheet, sheet.suggestedColumnIndex, { autoReferenceColumns: true });
}

test("Tracking CODE first, per-row identifiers, blank and restored drafts", () => {
  const input = parse("CODE,船司,订舱号\n0007,COSCO,BK-874191\nA001,COSCO,BK-874192\n,COSCO,BK-874193");
  assert.equal(input.sourceMeta.codeColumns, 1);
  const editor = { ...createTaskEditor(), ...input, mode: "IMPORT", bindByCode: true };
  const payload = taskDraftPayload(editor, reviewTaskRows(editor, "LOCAL_QUEUE"));
  assert.equal(payload.bindByCode, true);
  assert.equal(payload.customerId, null);
  assert.equal(payload.noCustomer, false);
  assert.equal(payload.publishToCustomer, true);
  assert.equal(payload.codeRecipients, undefined);
  assert.deepEqual(payload.items.map(i => i.importedDetails.clientNameCode), ["0007", "A001", undefined]);
  assert.equal(restoreTaskEditor(payload).bindByCode, true);
  assert.equal(restoreTaskEditor({ ...payload, bindByCode: undefined }).bindByCode, false);
});

test("CODE is distinct from carrier codes, ambiguous and duplicate identifiers are detectable", () => {
  assert.equal(parse("Carrier,Booking No\nCOSCO,BK-874191").sourceMeta.codeColumns, 0);
  assert.equal(parse("业务 CODE,Carrier,Booking No\nA,COSCO,BK-874191").sourceMeta.codeColumns, 1);
  assert.equal(parse("CODE,客户码,Carrier,Booking No\nA,B,COSCO,BK-874191").sourceMeta.codeColumns, 2);
  const mixed = parse("CODE,Carrier,Booking No\nA,COSCO,BK-874191\nB,COSCO,BK-874191");
  const reviewed = reviewTaskRows({ ...mixed, mode: "IMPORT" }, "LOCAL_QUEUE");
  assert.ok(reviewed[1].errors.some(e => e.code === "DUPLICATE_REFERENCE"));
});

test("CRM import accepts short CODE and rejects another row with the same CODE", () => {
  const book = buildCustomerImportTemplate(xlsx);
  const sheet = book.Sheets["客户导入"];
  const headers = xlsx.utils.sheet_to_json(sheet, { header: 1 })[0];
  const col = headers.indexOf("CODE");
  assert.equal(col, 2);
  xlsx.utils.sheet_add_aoa(sheet, [["sample-one", "", "xy"], ["sample-two", "", "XY"]], { origin: "A2" });
  const preview = parseCustomerImportWorkbook(book, xlsx);
  assert.equal(preview.items[0].clientCode, "XY");
  assert.equal(preview.invalid, 1);
});

test("cached formulas and empty merged cells cannot silently grant a customer access", () => {
  const book = xlsx.utils.book_new();
  const sheet = xlsx.utils.aoa_to_sheet([
    ["CODE", "Carrier", "Booking No"], ["A001", "COSCO", "BK-874191"],
    ["", "COSCO", "BK-874192"], ["A001", "COSCO", "BK-874193"]
  ]);
  sheet["!merges"] = [xlsx.utils.decode_range("A2:A3")];
  sheet.A4.f = "A2";
  xlsx.utils.book_append_sheet(book, sheet, "Tracking");
  const [parsed] = readTaskWorkbook(xlsx.write(book, { type: "array", bookType: "xlsx" }), xlsx, "test.xlsx");
  const { rows } = recognizeTaskWorkbook(parsed, parsed.suggestedColumnIndex, { autoReferenceColumns: true });
  assert.deepEqual(rows.map(r => r.clientNameCode), ["A001", "", ""]);
});
