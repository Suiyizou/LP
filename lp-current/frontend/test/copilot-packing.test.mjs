import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import { calculate } from "../src/workers/packingWorker.js";
import { packingCopy } from "../src/i18n/copilotPacking.js";
import {
  boxIds, packingStart, packingPlan, packingSummary, readPackingRows, railSheet, makeRow
} from "../src/features/businessAssistant/copilotPacking.js";

const zh = packingCopy("zh-CN"), en = packingCopy("en");
const start = (mode, command = "") => packingStart(mode, command, zh);
function solve(state) {
  const plan = packingPlan(state);
  assert.equal(plan.error, undefined);
  return packingSummary(plan, calculate(plan.payload).evaluations[0]);
}

test("sea and rail solve the same pallet manifest against their own equipment and loading rules", () => {
  for (const mode of ["rail", "sea"]) {
    for (const id of boxIds[mode]) {
      const state = start(mode, id);
      assert.equal(state.id, id);
      const result = solve(state);
      assert.equal(result.ok, true);
      assert.equal(result.units.length, 8);
      assert.equal(result.loaded, 7200);
      assert.deepEqual(result.units.map(u => u.order).sort(), [1, 2, 3, 4, 5, 6, 7, 8]);
      assert.ok(result.issues.some(i => i.code === "equipment"));
      assert.equal(result.metrics.length, mode === "rail" ? 3 : 0);
      if (mode === "rail") assert.ok(result.metrics.every(m => m[4] && Math.abs(m[1]) < 1e-6));
      if (id === "20gp") assert.equal(result.plan.box.lengthCm, mode === "rail" ? 589.8 : 590);
    }
  }
});

test("model selection handles high cube, conflicting requests and unavailable equipment", () => {
  assert.equal(start("sea", "40 HC").id, "40hq");
  for (const name of ["20gp or 40GP", "20wide", "45hq", "20hq", "铁路装箱宽体箱"]) {
    assert.equal(packingPlan(start("rail", name)).error, "boxError");
  }
});

test("Chinese and English free text requests can be edited and recalculated", async () => {
  const state = start("rail", "铁路装箱 20GP：标准托盘 120×100×115cm 8件 单重900kg 禁压");
  assert.equal(state.rows.length, 0);
  state.rows = await readPackingRows(state.text, zh);
  assert.equal(state.rows[0].name, "标准托盘");
  assert.equal(state.rows[0].nonStack, true);
  assert.equal(solve(state).loaded, 7200);
  state.rows[0].weightKg = 800;
  assert.equal(solve(state).loaded, 6400);
  const list = await readPackingRows(en.prompt, en);
  assert.equal(list[0].weightKg, 900);
  assert.equal(list[0].quantity, 8);
  await assert.rejects(readPackingRows("托盘 120×100×115cm 8件 900kg", zh));
});

test("uses local workbook import with handling flags and per-piece weight", async () => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ["货物名称", "长", "宽", "高", "单重", "数量", "禁止旋转", "不可重压"],
    ["测试托盘", 120, 100, 115, 900, 8, "是", "是"]
  ]), "Cargo");
  const bytes = XLSX.write(book, { type:"array", bookType:"xlsx" });
  const data = await readPackingRows({ name:"list.xlsx", size:bytes.byteLength, arrayBuffer:async () => bytes }, zh);
  assert.equal(data[0].nonStack, true);
  assert.equal(data[0].noRotate, true);
  assert.equal(data[0].weightKg, 900);
  await assert.rejects(readPackingRows({ name:"list.png" }, en));
});

test("bad numbers, overload and missing operating clearance stop the calculation", () => {
  for (const mode of ["sea","rail"]) {
    const state = start(mode);
    state.gapCm = 0;
    assert.equal(packingPlan(state).error, "zeroGap");
    state.gapCm = 1;
    state.rows[0].quantity = 2.5;
    assert.equal(packingPlan(state).error, "invalid");
    state.rows[0].quantity = 1800;
    assert.equal(packingPlan(state).error, "tooMany");
    state.rows[0].quantity = 8;
    state.rows[0].weightKg = 2400;
    assert.equal(packingPlan(state).error, "overweight");
  }
});

test("locked orientation, low door and excessive rail load differences are not exportable", () => {
  const state = start("rail");
  const row = state.rows[0];
  Object.assign(row, { quantity: 1, widthCm: 260, noRotate: true });
  assert.equal(packingPlan(state).error,"locked");
  Object.assign(row, { widthCm: 100, heightCm: 230 });
  assert.equal(packingPlan(state).error,"doorBlocked");
  state.rows = [7500, 1200].map((weightKg, i) => makeRow({
    name:"Box " + i, lengthCm:280, widthCm:110, heightCm:145, weightKg, quantity:1, nonStack:true
  },i));
  const result = solve(state);
  assert.equal(result.ok,false);
  assert.throws(() => railSheet(result,zh));
});

test("precheck spreadsheet includes loading sequence and blocks incomplete solutions", () => {
  const result = solve(start("rail"));
  const worksheet = railSheet(result, en);
  assert.deepEqual(worksheet.slice(-8).map(r => r[0]), [1,2,3,4,5,6,7,8]);
  assert.equal(worksheet[0][5],7200);
  result.evaluation.packedBoxes[0].placed.pop();
  const stale = packingSummary(result.plan, result.evaluation);
  assert.ok(!stale.ok);
  assert.throws(() => railSheet(stale, en));
  assert.throws(() => railSheet(solve(start("sea")), en));
});

test("layers preserve vertical positions for stackable cargo", () => {
  const state = start("rail");
  Object.assign(state.rows[0], { quantity:16, weightKg:500, nonStack:false, heightCm:100 });
  const result = solve(state);
  assert.equal(result.ok, true);
  assert.deepEqual(result.floors, [0,100]);
  assert.equal(result.loaded, 8000);
});
