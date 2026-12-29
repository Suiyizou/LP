import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { calculate } from "../src/workers/packingWorker.js";
import { cloneDefaultContainers } from "../src/services/localData.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");
const outputDir = path.join(repoRoot, "output", "packing-evaluation");

const makeContainer = (id, name, lengthCm, widthCm, heightCm, payloadKg, extra = {}) => ({
  id,
  name,
  lengthCm,
  widthCm,
  heightCm,
  heightLimitCm: heightCm,
  payloadKg,
  usagePriority: "common",
  visualKind: "dry",
  referencePrice: 1000,
  referenceCurrency: "USD",
  equipmentClass: "GP",
  ...extra
});

const cargo = (id, name, lengthCm, widthCm, heightCm, quantity, weightKg, extra = {}) => ({
  id,
  name,
  lengthCm,
  widthCm,
  heightCm,
  quantity,
  weightKg,
  type: "normal",
  color: "#2a9d8f",
  ...extra
});

const defaultContainers = cloneDefaultContainers();
const defaultById = new Map(defaultContainers.map((item) => [item.id, item]));

const cases = [
  {
    id: "TC01-single-layer-mix",
    name: "单层混合货物",
    purpose: "检查普通货物在同一底层内混排且不相交。",
    containers: [makeContainer("tc01", "TC01 test box", 200, 120, 100, 10000)],
    cargos: [
      cargo("tc01-a", "A", 90, 50, 50, 2, 100),
      cargo("tc01-b", "B", 100, 60, 50, 2, 100)
    ],
    globalGapCm: 2,
    expected: { fitStatus: "fit", boxes: 1, placedQuantity: 4, maxTopCm: 100 }
  },
  {
    id: "TC02-rotation-required",
    name: "必须平面旋转",
    purpose: "货物原始长宽方向不适配，只允许平面旋转后装入。",
    containers: [makeContainer("tc02", "TC02 rotation box", 100, 80, 100, 10000)],
    cargos: [cargo("tc02-rot", "Rotation-only", 80, 100, 40, 1, 100)],
    globalGapCm: 0,
    expected: { fitStatus: "fit", boxes: 1, placedQuantity: 1, orientationKey: "WLH" }
  },
  {
    id: "TC03-upright-blocked",
    name: "保持朝上导致超高",
    purpose: "验证保持朝上时禁止把高度轴放倒，不能误报可装。",
    containers: [makeContainer("tc03", "TC03 upright box", 100, 80, 70, 10000)],
    cargos: [cargo("tc03-upright", "Upright equipment", 50, 70, 100, 1, 100, { keepUpright: true })],
    globalGapCm: 0,
    expected: { fitStatus: "oversize", boxes: -1, placedQuantity: 0 }
  },
  {
    id: "TC04-nonstack-top",
    name: "不可重压置顶",
    purpose: "验证不可重压货物在可承重货物完成后置于顶部，且不得再承载上层货。",
    containers: [makeContainer("tc04", "TC04 non-stack box", 200, 100, 180, 10000)],
    cargos: [
      cargo("tc04-base", "Support base", 100, 100, 60, 1, 500),
      cargo("tc04-top", "Fragile top", 80, 80, 40, 1, 100, { nonStack: true })
    ],
    globalGapCm: 0,
    expected: { fitStatus: "fit", boxes: 1, placedQuantity: 2, nonStackMinZCm: 60 }
  },
  {
    id: "TC05-gap-clearance",
    name: "货物间隙",
    purpose: "验证全局间隙进入占位尺寸且相邻货物之间保留间隔。",
    containers: [makeContainer("tc05", "TC05 gap box", 210, 125, 100, 10000)],
    cargos: [cargo("tc05-gap", "Gap cargo", 100, 60, 50, 2, 100)],
    globalGapCm: 5,
    expected: { fitStatus: "fit", boxes: 1, placedQuantity: 2, minHorizontalGapCm: 5 }
  },
  {
    id: "TC06-payload-split",
    name: "载重拆箱",
    purpose: "几何上可同箱，但单箱载重只允许每箱放一件，验证不会把总重下限当成唯一结果。",
    containers: [makeContainer("tc06", "TC06 payload box", 200, 100, 100, 100)],
    cargos: [cargo("tc06-heavy", "Heavy machine", 100, 100, 50, 4, 60)],
    globalGapCm: 0,
    expected: { fitStatus: "fit", boxes: 4, placedQuantity: 4, maxPlacedWeightPerBoxKg: 100 }
  },
  {
    id: "TC07-oversize",
    name: "超尺寸货物",
    purpose: "验证长宽高任一方向和可旋转方向都不适配时明确判定不可装。",
    containers: [makeContainer("tc07", "TC07 small box", 200, 100, 100, 10000)],
    cargos: [cargo("tc07-over", "Oversize machine", 210, 90, 90, 1, 100)],
    globalGapCm: 0,
    expected: { fitStatus: "oversize", boxes: -1, placedQuantity: 0 }
  },
  {
    id: "TC08-grouped-120",
    name: "大批量分组压缩",
    purpose: "验证 120 件同规格货物触发四件分组搜索，同时最终 DTO 仍展开为 120 件。",
    containers: [makeContainer("tc08", "TC08 grouping box", 1000, 500, 100, 10000)],
    cargos: [cargo("tc08-group", "Grouped cargo", 50, 40, 40, 120, 5)],
    globalGapCm: 2,
    expected: { fitStatus: "fit", boxes: 1, placedQuantity: 120, groupedBlockCountMin: 1 }
  },
  {
    id: "TC09-flat-rack-deck",
    name: "平板柜甲板优先",
    purpose: "验证平板柜按甲板面积而不是封闭箱体体积计算，并优先铺甲板。",
    containers: [makeContainer("tc09", "TC09 flat rack", 250, 120, 300, 30000, {
      usagePriority: "special",
      visualKind: "flat-rack",
      equipmentClass: "FR",
      ignoreHeightLimit: true,
      heightLimitCm: 300
    })],
    cargos: [
      cargo("tc09-large", "Large OOG", 160, 100, 250, 1, 1000),
      cargo("tc09-small", "Small OOG", 80, 100, 250, 1, 500)
    ],
    globalGapCm: 0,
    expected: { fitStatus: "fit", boxes: 1, placedQuantity: 2, usageMode: "deck", minDeckAreaPercent: 70 }
  },
  {
    id: "TC10-mixed-container-plan",
    name: "多箱型比较",
    purpose: "验证多个箱型同时参与时按可行性、参考运价和箱数排序，且不把不可比候选混入最低运价结论。",
    containers: [defaultById.get("20gp"), defaultById.get("40gp")],
    cargos: [cargo("tc10-long", "Long machine", 100, 100, 200, 20, 100)],
    globalGapCm: 2,
    expected: { bestContainerIdOneOf: ["40gp", "mixed-plan"], minFitEvaluations: 1, placedQuantity: 20 }
  }
];

function quantityOfPlacements(boxes = []) {
  return boxes.reduce((sum, box) => sum + (box.placed || []).length, 0);
}

function weightOfBox(box) {
  return (box.placed || []).reduce((sum, placement) => sum + Number(placement.weightKg || 0), 0);
}

function minGapBetweenPlacements(placements) {
  let minGap = Number.POSITIVE_INFINITY;
  for (let i = 0; i < placements.length; i += 1) {
    for (let j = i + 1; j < placements.length; j += 1) {
      const a = placements[i];
      const b = placements[j];
      if (Math.abs(Number(a.zCm || 0) - Number(b.zCm || 0)) > 1e-6) continue;
      const aX = Number(a.physicalXCm ?? a.xCm ?? 0);
      const aY = Number(a.physicalYCm ?? a.yCm ?? 0);
      const aLength = Number(a.physicalLengthCm ?? a.lengthCm ?? 0);
      const aWidth = Number(a.physicalWidthCm ?? a.widthCm ?? 0);
      const bX = Number(b.physicalXCm ?? b.xCm ?? 0);
      const bY = Number(b.physicalYCm ?? b.yCm ?? 0);
      const bLength = Number(b.physicalLengthCm ?? b.lengthCm ?? 0);
      const bWidth = Number(b.physicalWidthCm ?? b.widthCm ?? 0);
      const xGap = Math.max(
        bX - (aX + aLength),
        aX - (bX + bLength),
        0
      );
      const yGap = Math.max(
        bY - (aY + aWidth),
        aY - (bY + bWidth),
        0
      );
      if (xGap > 0 || yGap > 0) minGap = Math.min(minGap, Math.max(xGap, yGap));
    }
  }
  return Number.isFinite(minGap) ? minGap : 0;
}

function selectEvaluation(result, testCase) {
  if (testCase.id === "TC10-mixed-container-plan") {
    return result.evaluations.find((item) => item.isMixedPlan) || result.evaluations[0];
  }
  return result.evaluations.find((item) => item.container?.id === testCase.containers[0]?.id) || result.evaluations[0];
}

function assertCase(testCase, result, evaluation) {
  const expected = testCase.expected;
  assert.ok(evaluation, `${testCase.id}: evaluation missing`);
  if (expected.fitStatus) assert.equal(evaluation.fitStatus, expected.fitStatus, testCase.id);
  if (expected.boxes != null) assert.equal(evaluation.boxes, expected.boxes, testCase.id);
  const placedQuantity = quantityOfPlacements(evaluation.packedBoxes);
  if (expected.placedQuantity != null) assert.equal(placedQuantity, expected.placedQuantity, testCase.id);
  if (expected.orientationKey) {
    assert.ok(
      evaluation.packedBoxes.flatMap((box) => box.placed || []).some((placement) => placement.orientationKey === expected.orientationKey),
      `${testCase.id}: expected ${expected.orientationKey} orientation`
    );
  }
  if (expected.maxTopCm != null && evaluation.packedBoxes.length) {
    const maxTop = Math.max(...evaluation.packedBoxes[0].placed.map((placement) => Number(placement.zCm || 0) + Number(placement.heightCm || 0)));
    assert.ok(maxTop <= expected.maxTopCm + 1e-6, `${testCase.id}: max top ${maxTop}`);
  }
  if (expected.nonStackMinZCm != null) {
    const nonStack = evaluation.packedBoxes.flatMap((box) => box.placed || []).filter((placement) => placement.nonStack);
    assert.ok(nonStack.length > 0, `${testCase.id}: non-stack placement missing`);
    assert.ok(nonStack.every((placement) => Number(placement.zCm || 0) >= expected.nonStackMinZCm - 1e-6), `${testCase.id}: non-stack placed below support`);
  }
  if (expected.minHorizontalGapCm != null) {
    const placements = evaluation.packedBoxes[0]?.placed || [];
    assert.ok(minGapBetweenPlacements(placements) >= expected.minHorizontalGapCm - 1e-6, `${testCase.id}: clearance too small`);
  }
  if (expected.maxPlacedWeightPerBoxKg != null) {
    assert.ok(evaluation.packedBoxes.every((box) => weightOfBox(box) <= expected.maxPlacedWeightPerBoxKg + 1e-6), `${testCase.id}: payload exceeded`);
  }
  if (expected.groupedBlockCountMin != null) {
    assert.ok(Number(evaluation.groupedBlockCount || 0) >= expected.groupedBlockCountMin, `${testCase.id}: no grouped solver blocks`);
  }
  if (expected.usageMode) assert.equal(evaluation.usageMode, expected.usageMode, testCase.id);
  if (expected.minDeckAreaPercent != null) assert.ok(evaluation.firstBoxDeckAreaPercent >= expected.minDeckAreaPercent, `${testCase.id}: deck area too low`);
  if (expected.bestContainerIdOneOf) assert.ok(expected.bestContainerIdOneOf.includes(result.bestContainerId) || evaluation.isMixedPlan, `${testCase.id}: unexpected best ${result.bestContainerId}`);
  if (expected.minFitEvaluations != null) {
    assert.ok(result.evaluations.filter((item) => item.fitStatus === "fit").length >= expected.minFitEvaluations, `${testCase.id}: no fit evaluation`);
  }
}

function summarize(testCase, result, evaluation, error = null) {
  const placements = evaluation?.packedBoxes?.flatMap((box) => box.placed || []) || [];
  const totalQuantity = testCase.cargos.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  return {
    id: testCase.id,
    name: testCase.name,
    purpose: testCase.purpose,
    containerIds: testCase.containers.map((container) => container?.id),
    cargoTypes: testCase.cargos.length,
    cargoQuantity: testCase.cargos.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    globalGapCm: testCase.globalGapCm,
    bestContainerId: result?.bestContainerId || null,
    selectedEvaluation: evaluation ? {
      containerId: evaluation.container?.id || null,
      fitStatus: evaluation.fitStatus,
      boxes: evaluation.boxes,
      placedQuantity: placements.length,
      unplacedQuantity: Math.max(0, totalQuantity - placements.length),
      firstBoxFillPercent: evaluation.firstBoxFillPercent,
      averageFillPercent: evaluation.averageFillPercent,
      usageMode: evaluation.usageMode,
      groupedBlockCount: evaluation.groupedBlockCount,
      balanceBlocked: evaluation.balanceBlocked,
      strategyNames: [...new Set((evaluation.packedBoxes || []).map((box) => box.strategyName).filter(Boolean))],
      packedBoxes: (evaluation.packedBoxes || []).map((box) => ({
        index: box.index,
        placedQuantity: (box.placed || []).length,
        weightKg: weightOfBox(box),
        strategyName: box.strategyName,
        balanceSeverity: box.balanceValidation?.severity || ""
      }))
    } : null,
    allEvaluations: (result?.evaluations || []).map((item) => ({
      containerId: item.container?.id || null,
      fitStatus: item.fitStatus,
      boxes: item.boxes,
      averageFillPercent: item.averageFillPercent,
      estimatedBoxes: item.estimatedBoxes,
      freight: item.recommendation?.estimatedFreight ?? null,
      usageMode: item.usageMode
    })),
    passed: !error,
    error: error ? String(error.message || error) : ""
  };
}

const summaries = [];
for (const testCase of cases) {
  let result = null;
  let evaluation = null;
  let error = null;
  try {
    result = calculate({
      cargos: testCase.cargos,
      containers: testCase.containers,
      utilizationPercent: 98,
      globalGapCm: testCase.globalGapCm,
      supportRatioPercent: 80,
      nonStackSupportRatioPercent: 98.5,
      balanceSettings: { skipBelowWeightKg: 18000 }
    });
    evaluation = selectEvaluation(result, testCase);
    assertCase(testCase, result, evaluation);
  } catch (err) {
    error = err;
  }
  summaries.push(summarize(testCase, result, evaluation, error));
}

await fs.mkdir(outputDir, { recursive: true });
await fs.writeFile(path.join(outputDir, "packing-test-results.json"), JSON.stringify({ generatedAt: new Date().toISOString(), cases: summaries }, null, 2), "utf8");

const failed = summaries.filter((item) => !item.passed);
console.log(JSON.stringify({ total: summaries.length, passed: summaries.length - failed.length, failed: failed.length, results: summaries }, null, 2));
if (failed.length) process.exitCode = 1;
