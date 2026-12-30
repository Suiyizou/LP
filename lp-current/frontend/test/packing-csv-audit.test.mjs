import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { serializeCargoCsv } from "../src/services/excelImport.js";

const parse = csv => {
  const book = XLSX.read(csv, { type:"string", raw:true });
  return XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { raw:true });
};
const sample = {name:"Carton",lengthCm:50,widthCm:40,heightCm:30,quantity:3,weightKg:5};

test("cargo CSV keeps operator-prefixed external labels literal in all free text fields",()=>{
  const text={
    name:"=carton",model:"+series",sku:"-sample",color:"@blue",remark:" \t=label",
    packageNo:"\uFEFF＠package",marks:"\u200B＋marks",sourceSheet:"\r\n@sheet"
  };
  const csv=serializeCargoCsv([{...sample,...text}]);
  const [row]=parse(csv);
  for (const [key,value] of Object.entries(text)) {
    assert.ok(csv.includes("'"+value),key);
    // SheetJS canonicalizes CRLF in quoted cells to a single line break.
    assert.equal(row[key],"'"+value.replace(/\r\n/g,"\n"),key);
  }
  const book=XLSX.read(csv,{type:"string"});
  for (const cell of Object.values(book.Sheets[book.SheetNames[0]])) assert.equal(cell.f,undefined);
});

test("quoted text, embedded carriage returns and package metadata stay inside their cells",()=>{
  const cargo={...sample,name:'Carton, "A"',model:"Side\rpanel",remark:"A\nB",sku:"A-B",
    packageInfo:{marks:"@outer",packageNo:"+sku",innerCargo:{lines:[{name:"=label"}]}}};
  const rows=parse(serializeCargoCsv([cargo,sample]));
  assert.equal(rows.length,2);
  for (const key of ["name","model","remark","sku"]) assert.equal(rows[0][key],cargo[key]);
  assert.equal(rows[0].marks,"'@outer");
  assert.equal(rows[0].packageNo,"'+sku");
  assert.deepEqual(JSON.parse(rows[0].packageInfoJson),cargo.packageInfo);
  assert.equal(rows[1].name,"Carton");
});

test("CSV retains decimal precision and authoritative total weight, with a numeric fallback",()=>{
  const cargo={...sample,lengthCm:110.1234567890123,weightKg:1/3,totalWeightKg:1.000000000000001,nonStack:true};
  const [row,fallback]=parse(serializeCargoCsv([cargo,sample]));
  for(const key of ["lengthCm","quantity","weightKg","totalWeightKg"]) assert.equal(row[key],String(cargo[key]));
  assert.equal(row.nonStack,"TRUE");
  assert.equal(fallback.totalWeightKg,"15");
});
