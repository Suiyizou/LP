// Run locally with node scripts/check-import-handling.mjs
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import * as imports from "../src/services/excelImport.js";
import { recognizedHandling } from "../src/services/importHandling.js";
import { cargoConstraintFlags } from "../src/utils/cargoConstraints.js";

let checks = 0;
const check = (value, expected, name) => {
  assert.deepEqual(value, expected, name);
  checks++;
};
const flags = (cargo) => [cargo.nonStack, cargo.keepUpright, cargo.noRotate];
const none = [false, false, false], all = [true, true, true];
const base = ["A", "A001", 120, 100, 110, 2, 625.25, "pallet"];
for (const [remark, expected] of [
  ["禁止横竖旋转，严禁倒放，禁止堆叠", all],
  ["待称重，不可称重", none],
  ["不可承重", [true, false, false]],
  ["仅可水平转向，不可倒置", [false, true, false]],
  ["固定朝向，不可重压", all],
  ["禁倒，禁压，禁转", all],
  ["非易碎，可倒置，可堆叠，允许旋转", none],
  ["无需保持朝上 / 不可重压：否 / 固定朝向：否", none],
  ["fragile, fixed orientation", all],
  ["do not rotate, no stacking", all],
  ["keep upright: no, non-stackable: false, no rotation: no", none],
  ["no upright requirement, no rotation restriction, stackable", none],
  ["non-stackable, this side up", [true, true, false]],
  ["do not tip", [false, true, false]]
]) check(flags(cargoConstraintFlags({ remark })), expected, remark);
check(flags(cargoConstraintFlags({ rotatable: false, keepUpright: false })), [false,true,true], "legacy rotation lock");
check(flags(cargoConstraintFlags({ noRotate: true, keepUpright: false })), [false,true,true], "fixed implies upright");
check(flags(cargoConstraintFlags({ remark: "不可重压", nonStack: false })), none, "explicit override");

async function load(book) {
  const file = new File([XLSX.write(book, { bookType: "xlsx", type: "array" })], "handling.xlsx");
  const workbook = await imports.readWorkbook(file);
  const sheet = workbook.sheets[0];
  return { workbook, sheet, preview: imports.buildPreview(sheet, sheet.mapping) };
}
for (const lang of ["zh","en"]) {
  const { workbook, preview } = await load(imports.buildTaggedTemplate(lang, [
    [...base, "是", "否", "是", ""],
    [...base, "是", "是", "否", ""],
    [...base, "", "", "", "Fragile, upright only"],
    [...base, "否", "否", "否", ""]
  ]));
  check(preview.invalidRows.length, 0, lang+" template valid");
  check(preview.validRows.map((row) => flags(row.cargo)), [all,[true,true,false],[true,true,false],none], lang+" flags");
  check(preview.aggregated.length, 3, "never combine locked with rotatable");
  check(preview.importedQuantity, 8, "quantity retained");
  const evidence = {sourceRows:[2], sourceSheet:"cargo-template", nonStack:false, keepUpright:false};
  check(flags(recognizedHandling(evidence, workbook)), all, "restore explicit source row constraints");
  check(flags(recognizedHandling({...evidence, sourceSheet:"other"},workbook)), none, "no cross-sheet guess");
  check(flags(recognizedHandling({...evidence, sourceRows:undefined},workbook)), none,"no positional guess");
  if (imports.serializeCargoCsv) {
    const file = new File([imports.serializeCargoCsv(preview.aggregated)],"handling.csv");
    const [sheet] = (await imports.readWorkbook(file)).sheets;
    const back = imports.buildPreview(sheet,sheet.mapping);
    check(back.aggregated.map(flags), preview.aggregated.map(flags), "CSV order and flags");
  }
}
for (const [name, value] of [["blank",""],["unknown","待称重"],["zero",0],["negative",-40]]) {
  const line = [...base, "是", "是", "是", ""];
  line[6] = value;
  const { preview } = await load(imports.buildTaggedTemplate("zh", [line]));
  check(preview.invalidRows.length, 1, "must reject " + name);
  check(preview.aggregated.length, 0, "must not auto-fill " + name);
  check(flags(preview.invalidRows[0].suggestion.cargo), all, "preserve handling for correction " + name);
}

for (const extra of [["可旋转","可翻转","可承重"],["rotatable", "canFlip", "stackable"]]) {
  const headers=["name","lengthCm","widthCm","heightCm","quantity","weightKg",...extra];
  const mapping=imports.guessMapping(headers);
  const rows=[["A",120,100,80,1,130,"否","否","否"],["B",120,100,80,1,130,"yes","yes","yes"]];
  const preview=imports.buildPreview({headers,mapping,rows,headerRowIndex:0},mapping);
  check(preview.validRows.map((row) => flags(row.cargo)), [all,none], extra.join(","));
}
const text = imports.parseCargoText("机柜 120x100x80cm 2件 单重50kg 禁转 禁压");
check(flags(text.validRows[0].cargo), all, "free text");
check(imports.parseCargoText("机柜 120x100x80cm 2件 待称重").invalidRows.length, 1, "unknown weight in text");
if (imports.serializeCargoCsv) {
  const columns = ["Item","Marks","Product","Size","QTY","Single N.W.(kg)","N.W (kg)","G.W (kg)","Volume (m³)","noRotate","nonStack"];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([columns,[1,"PACK#1","VALVE","DN200",20,36,746,810,"1.1*1.1*1.15",true,true]]),"Packing");
  const { preview }=await load(book);
  check(flags(preview.aggregated[0]), all, "explicit final package");
}
console.log("Handling labels and real XLSX import:",checks,"checks passed.");
