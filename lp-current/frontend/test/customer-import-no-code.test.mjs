import {test} from "node:test";
import assert from "node:assert/strict";
import * as xlsx from "xlsx";
import {buildCustomerImportTemplate,parseCustomerImportWorkbook} from "../src/services/customerExcelImport.js";

test("customer template works without a customer code, earlier workbooks keep their identifiers", () => {
  const workbook=buildCustomerImportTemplate(xlsx);
  assert.ok(!JSON.stringify(workbook.Sheets).includes("客户码"));
  const preview=parseCustomerImportWorkbook(workbook,xlsx);
  assert.equal(preview.rows[0].username,"acme-shipper");
  assert.equal(preview.rows[0].displayName,"ACME Shipper");
  assert.equal(preview.rows[0].partyRole,"SHIPPER");
  assert.equal(preview.rows[0].clientCode,"");
  assert.equal(preview.rows[0].warnings.some(w=>w.code==="CLIENT_CODE_WILL_GENERATE"),false);
  const old=xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(old,xlsx.utils.aoa_to_sheet([["用户名","客户码"],["customer-a","HIST01"]]),"客户导入");
  assert.equal(parseCustomerImportWorkbook(old,xlsx).rows[0].clientCode,"HIST01");
});
