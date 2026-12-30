import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { compileScript, parse } from "@vue/compiler-sfc";
import ts from "typescript";
import * as vue from "vue";
import { renderToString } from "vue/server-renderer";
import * as copy from "../src/i18n/utilizationAdvice.js";

const source = readFileSync(new URL("../src/components/UtilizationAdvice.vue", import.meta.url), "utf8");
const { descriptor } = parse(source);
const compiled = compileScript(descriptor, { id: "utilization-advice", inlineTemplate: true });
const code = ts.transpileModule(compiled.content, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const exports = {};
const modules = { vue, "../i18n/utilizationAdvice.js": copy };
new Function("exports", "require", code)(exports, key => modules[key]);

const box = {
  id: "40gp", qty: 128, volumeM3: 30.78, capacityM3: 67, weightKg: 16430,
  payloadKg: 26000, percent: 30.78 / 67 * 100, status: "review",
};
const sample = {
  overall: box.percent, target: 90, capacityM3: 67, cargoM3: 30.78, gapM3: 29.52,
  maxPercent: box.percent, payloadLimited: false, searched: 0, compared: ["40gp"],
  boxes: [box], alternatives: [], improved: false, originalPercent: null, originalCount: null,
};
function render(changes = {}, locale = "zh-CN") {
  const advice = { ...sample, ...changes };
  return renderToString(vue.createSSRApp(exports.default, { advice, locale }));
}

test("states the full-volume denominator and limits what the target gap means", async () => {
  const html = await render();
  for (const text of ["整票容积利用率", "45.94%", "30.78 / 67 m³", "90% 还差 29.52 m³",
    "差额不代表还能装下的体积", "最小总柜容", "进箱路径", "有余载", "试排 0 次", "40GP",
    "16,430 / 26,000", "进箱待复核"]) assert.ok(html.includes(text), text);
  assert.match(html, /<details><summary>/);
  assert.doesNotMatch(html, /总重限制|优化前|备选组合|NaN|undefined/);
});

test("payload limits override advice to consolidate even if unused volume remains", async () => {
  const html = await render({ payloadLimited: true, boxes: [{ ...box, payloadKg: box.weightKg }] });
  assert.match(html, /总重限制/);
  assert.match(html, /载荷已用尽/);
  assert.doesNotMatch(html, /试配|换小柜|最小总柜容/);
  for (const [payloadKg, message] of [[0, "核实逐柜"], [null, "核实逐柜"], [15000, "有柜超载"]]) {
    const result = await render({ boxes: [{ ...box, payloadKg }] });
    assert.ok(result.includes(message));
    assert.doesNotMatch(result, /试配|换小柜/);
  }
});

test("a decimal rounding difference on a full load cannot imply spare capacity or overload", async () => {
  for (const weightKg of [0.07 * 100, Array(100).fill(.07).reduce((a,b)=>a+b,0)]) {
    const result = await render({ boxes: [{ ...box, weightKg, payloadKg: 7 }] });
    assert.match(result, /载荷已用尽/);
    assert.doesNotMatch(result, /试配|超载/);
  }
});

test("an unknown or inconsistent bound never implies a hard ceiling", async () => {
  for (const maxPercent of [null, 0, 34, 101, Number.NaN]) {
    const html = await render({ maxPercent, payloadLimited: true });
    assert.doesNotMatch(html, /理论上限|总重限制|无法达标|试配|NaN/);
    assert.match(html, /试算更小/);
  }
});

test("spare volume and spare payload in different containers cannot be combined", async () => {
  const html = await render({
    overall: 72, maxPercent: 72, cargoM3: 48.24, gapM3: 12.06, payloadLimited: true,
    boxes: [
      { ...box, capacityM3: 33.5, volumeM3: 33.5, percent: 100 },
      { ...box, capacityM3: 33.5, volumeM3: 14.74, percent: 44, weightKg: box.payloadKg },
    ],
  });
  assert.match(html, /逐柜核实可用空间与剩余载荷/);
  assert.doesNotMatch(html, /试配轻货/);
});

test("English comparison preserves each status, search count and previous result", async () => {
  const html = await render({
    compared: ["20gp", "40gp", "40fr"], searched: 11, maxPercent: 95,
    improved: true, originalPercent: 23.5, originalCount: 3,
    boxes: [
      { ...box, id: "20gp", qty: 64, volumeM3: 12, capacityM3: 33.5, weightKg: 8000, percent: 35.82 },
      { ...box, id: "20gp", qty: 64, volumeM3: 18.78, capacityM3: 33.5, weightKg: 8430, percent: 56.06, status: "ready" },
    ],
    alternatives: [{ ids: ["40fr", "40fr"], percent: 40, status: "special" }],
  }, "en");
  for (const text of ["45.94%", "35.82%", "56.06%", "Check entry", "Geometry checked", "Layouts tried · 11",
    "2 × 40FR", "Handling not simulated", "Before optimization", "3 containers", "23.5%", "fewer or smaller",
    "20GP + 40GP + 40FR"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /[\u3400-\u9fff]|cannot reach|meets the|NaN|undefined/);
});

test("never treats blocked, special or unknown handling as cleared", async () => {
  for (const [status, label] of [["blocked", "进箱受阻"], ["special", "未模拟装卸"], ["unknown", "进箱条件未核实"]]) {
    const html = await render({ boxes: [{ ...box, status }] });
    assert.ok(html.includes(label));
    assert.doesNotMatch(html, /几何预检通过|试配/);
  }
});

test("near misses never round up to target and meeting it does not clear site checks", async () => {
  const near = await render({ overall: 89.999, maxPercent: 89.999, gapM3: 0.00067, cargoM3: 60.29933 });
  assert.match(near, /&lt;90%/);
  assert.match(near, /&lt;0\.01 m³/);
  assert.doesNotMatch(near, /整票已达到/);
  const met = await render({
    overall: 90, maxPercent: 90, gapM3: 0, cargoM3: 60.3,
    boxes: [{ ...box, status: "ready", percent: 90, volumeM3: 60.3 }],
  }, "en-US");
  assert.match(met, /meets the 90%/);
  assert.match(met, /Confirm handling and securing on site/);
  assert.doesNotMatch(met, /more cargo|Test a smaller|cannot reach|Try light/);
});
