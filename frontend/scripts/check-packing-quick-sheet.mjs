import assert from "node:assert/strict";
import { buildPackingReportModel } from "../src/services/packingReportModel.js";
import {
  renderQuickSheet,
  renderBoxQuickSheet,
  renderBoxReportSheets,
  physicalProjection,
} from "../src/services/packingQuickSheet.js";
import { paginateReport } from "../src/utils/reportPagination.js";

// A text/geometry recorder makes label, marker and overflow regressions testable without PDF dependencies.
globalThis.document = {
  createElement(tag) {
    assert.equal(tag, "canvas");
    const canvas = { labels: [], fills: [], dots: [] };
    const ctx = {
      fillRect(...bounds) {
        canvas.fills.push({ color: this.fillStyle, bounds });
      },
      fillText(value, x, y) {
        assert.ok(x >= 0 && x <= canvas.width && y >= 0 && y <= canvas.height, value);
        canvas.labels.push(value);
      },
      measureText(value) {
        const size = Number(this.font.match(/(\d+)px/)[1]);
        return {
          width: Array.from(value).reduce((n, c) => n + (/[\u4e00-\u9fff]/.test(c) ? size : size * 0.53), 0),
        };
      },
      arc(x, y) {
        canvas.dots.push([x, y]);
      },
      save() {},
      restore() {},
      beginPath() {},
      stroke() {},
      strokeRect() {},
      rect() {},
      moveTo() {},
      lineTo() {},
      setLineDash() {},
      clip() {},
      fill() {},
    };
    ctx.canvas = canvas;
    canvas.getContext = () => ctx;
    return canvas;
  },
};
const container = { name: "20GP", lengthCm: 590, widthCm: 235.2, heightCm: 239.5, payloadKg: 18000 };
const cargos = [
  {
    id: "c1",
    name: "Machine",
    quantity: 2,
    lengthCm: 100,
    widthCm: 100,
    heightCm: 120,
    nonStack: true,
    noRotate: true,
    color: "#136893",
  },
  {
    id: "c2",
    name: "Instruments",
    quantity: 1,
    lengthCm: 80,
    widthCm: 50,
    heightCm: 100,
    keepUpright: true,
    color: "#e89234",
  },
];
const placements = [
  {
    cargoIndex: 0,
    xCm: 0,
    yCm: 0,
    zCm: 0,
    lengthCm: 202,
    widthCm: 102,
    heightCm: 120,
    physicalLengthCm: 200,
    physicalWidthCm: 100,
    physicalHeightCm: 120,
    weightKg: 1800,
    groupQuantity: 2,
  },
  {
    cargoIndex: 1,
    xCm: 230,
    yCm: 10,
    zCm: 0,
    lengthCm: 52,
    widthCm: 82,
    heightCm: 100,
    physicalLengthCm: 50,
    physicalWidthCm: 80,
    physicalHeightCm: 100,
    physicalXCm: 231,
    physicalYCm: 11,
    physicalZCm: 0,
    weightKg: 400,
    loadingOrder: 3,
  },
];
const options = { container, cargos, placements, globalGapCm: 2, boxIndex: 2 };
const copy = structuredClone(options);
const box = buildPackingReportModel(options, [{ index: 2, placements }]).boxes[0];
assert.equal(box.quantity, 3);
assert.equal(box.weightKg, 2200);
assert.equal(box.rows[0].loadingOrder, null);
assert.equal(box.rows[1].loadingOrder, 3);
assert.equal(box.inventory[0].noRotate, true);
assert.equal(box.inventory[0].nonStack, true);
assert.equal(box.inventory[1].keepUpright, true);
assert.deepEqual(physicalProjection(box.rows[0]), {
  x: 1,
  y: 1,
  z: 0,
  l: 200,
  w: 100,
  h: 120,
  real: true,
  color: "#136893",
  ref: "#1",
});
assert.equal(physicalProjection(box.rows[1]).w, 80);
const sheet = renderQuickSheet(options, box, 0);
assert.deepEqual([sheet.width, sheet.height], [1800, 2480]);
assert.deepEqual(paginateReport(sheet.height, 2501, sheet.__reportPageBreaks), [
  { y: 0, height: 2480, scale: 1 },
]);
for (const expected of [
  "禁止旋转",
  "禁止上压",
  "保持直立",
  "2 cm",
  "2,200 kg",
  "俯视",
  "侧视",
  "#1",
  "#2",
  "货物重心",
])
  assert.ok(sheet.labels.includes(expected), expected);
assert.equal(sheet.dots.length, 3);
const areas = sheet.fills.filter((x) => x.color === "#136893");
assert.equal(areas.length, 3);
assert.equal(areas[0].bounds[2] / areas[0].bounds[3], 2);
assert.equal(areas[0].bounds[2], areas[1].bounds[2]);
const en = renderBoxQuickSheet({ ...options, locale: "en-US", globalGapCm: 0 });
assert.equal(en.__reportLocale, "en-US");
for (const expected of ["No rotation", "No top load", "Keep upright", "No allowance. Verify clearance."])
  assert.ok(en.labels.includes(expected), expected);
const partial = renderBoxQuickSheet({ ...options, placements: [{ ...placements[1], weightKg: 0 }] });
assert.ok(partial.labels.includes("重量待核实"));
assert.equal(partial.dots.length, 0);
const missingPosition = renderBoxQuickSheet({ ...options, placements: [{ ...placements[0], xCm: null }] });
assert.ok(missingPosition.labels.some((text) => text.includes("缺少完整尺寸")));
const many = renderBoxQuickSheet({
  ...options,
  cargos: Array.from({ length: 12 }, (_, i) => ({ ...cargos[0], name: "cargo-" + i, id: "k" + i })),
  placements: Array.from({ length: 12 }, (_, i) => ({ ...placements[0], cargoIndex: i })),
});
assert.ok(many.labels.some((v) => v.includes("仅列前 7")));
const rear = { ...placements[1], physicalYCm: 145, yCm: 144 };
const separated = renderBoxQuickSheet({
  ...options,
  placements: [placements[0], rear, { ...rear, zCm: 100, physicalZCm: 100 }],
});
assert.ok(separated.labels.includes("侧视 A") && separated.labels.includes("侧视 B"));
assert.equal(separated.dots.length, 2); // legend + plan, never imply a shared center in a single slice
const sideDraws = separated.fills.filter(
  (x) => ["#136893", "#e89234"].includes(x.color) && x.bounds[1] > 1030 && x.bounds[1] < 1500
);
assert.equal(sideDraws.length, 3);
assert.ok(sideDraws[0].bounds[0] < 900 && sideDraws.slice(1).every((x) => x.bounds[0] > 900));
const flagged = renderQuickSheet(options, { ...box, balanceValidation: { severity: "yellow" } }, 0);
assert.ok(flagged.labels.includes("配载预警 · 待复核"));
assert.deepEqual(copy, options);

// The same placements have opposite feasible orders depending on the door.
// Check the exported sheets, not just the route planner.
const accessSettings = {
  doorEnd: "min",
  doorWidthCm: 233,
  doorHeightCm: 226,
  truckWidthCm: 90,
  truckHeightCm: 195,
  truckLengthCm: 220,
  capacityKg: 1800,
  liftHeightCm: 153,
  travelLiftCm: 7,
  sideClearanceCm: 2,
  forkLengthCm: 100,
  shiftCm: 11,
  approachCm: 600,
};
const route = {
  ...options,
  accessSettings,
  boxIndex: 1,
  container: { ...container, id: "20gp" },
  placements: [0, 1, 2].map((i) => ({
    cargoIndex: 1,
    weightKg: 100,
    xCm: 10 + i * 125,
    yCm: 67,
    zCm: 0,
    lengthCm: 100,
    widthCm: 100,
    heightCm: 110,
    groupQuantity: 1,
  })),
};
const model = (opts) => buildPackingReportModel(opts, [{ index: 1, placements: opts.placements }]).boxes[0];
const original = structuredClone(route);
assert.equal(model(route).access.status, "pass");
assert.deepEqual(
  model(route).rows.map((row) => row.accessOrder),
  [3, 2, 1]
);
assert.deepEqual(
  model(route).rows.map((row) => row.loadingOrder),
  [null, null, null]
);
const [left, order] = renderBoxReportSheets(route);
assert.ok(left.labels.some((value) => value.includes("箱门") && value.includes("→")));
assert.ok(order.labels.some((value) => value.includes("门外直线 600")));
assert.ok(order.labels.includes("直进几何预检通过"));
const refs = (page) => page.labels.filter((value) => /^P\d+$/.test(value));
assert.deepEqual(refs(order), ["P003", "P002", "P001"]);
const right = { ...route, locale: "en-US", accessSettings: { ...accessSettings, doorEnd: "max" } };
const [, reversed] = renderBoxReportSheets(right);
assert.ok(reversed.labels.some((value) => value.includes("Door") && value.includes("←")));
assert.deepEqual(refs(reversed), ["P001", "P002", "P003"]);
const blocked = { ...route, accessSettings: { ...accessSettings, capacityKg: 80 } };
assert.equal(model(blocked).access.status, "blocked");
assert.deepEqual(
  model(blocked).rows.map((row) => row.accessOrder),
  [null, null, null]
);
const [alert, issues] = renderBoxReportSheets(blocked);
for (const page of [alert, issues]) {
  assert.ok(page.labels.some((value) => value.includes("不可执行")));
  assert.ok(!page.labels.includes("步骤"));
}
assert.ok(issues.labels.some((value) => value.includes("P001") && value.length > 4));
assert.equal(model({ ...route, accessSettings: {} }).access.status, "review");
assert.equal(model({ ...route, evaluation: { estimatedBoxes: true } }).access.status, "review");
for (const [severity, status] of [
  ["yellow", "review"],
  ["red", "blocked"],
]) {
  const evaluation = { packedBoxes: [{ index: 1, balanceValidation: { severity } }] };
  assert.equal(model({ ...route, evaluation }).access.status, status);
}
const stacked = {
  ...route,
  placements: [
    { ...route.placements[0], zCm: 110 },
    { ...route.placements[0], loadingOrder: 7 },
  ],
};
assert.equal(model(stacked).access.status, "review");
assert.deepEqual(
  model(stacked).rows.map((row) => row.accessOrder),
  [2, 1]
);
assert.deepEqual(
  model(stacked).rows.map((row) => row.loadingOrder),
  [null, 7]
);
const [, stepSheet] = renderBoxReportSheets(stacked);
assert.deepEqual(refs(stepSheet), ["P002", "P001", "P002"]);
assert.ok(stepSheet.labels.includes("原单 7"));
assert.deepEqual(route, original);
const longPlan = {
  ...route,
  accessSettings: { ...accessSettings, forkLengthCm: 26 },
  placements: Array.from({ length: 17 }, (_, i) => ({
    ...route.placements[0],
    lengthCm: 26,
    xCm: 10 + 30 * i,
  })),
};
const pages = renderBoxReportSheets(longPlan);
assert.equal(pages.length, 3);
assert.deepEqual(refs(pages[1]).slice(0, 2), ["P017", "P016"]);
assert.deepEqual(refs(pages[2]), ["P001"]);

console.log(
  "Sea quick sheet: actual placement projections, quantity/mass, labels, constraints, missing inputs, languages and A4 pagination passed."
);
