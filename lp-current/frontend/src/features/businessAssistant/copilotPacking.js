import { defaultContainers } from "../../services/localData.js";
import { railEquipment, railRow, prepareRailPlan, auditRailPlan } from "../../services/railPlan.js";
import { defaultAccessSettings, planLoadingAccess } from "../../services/loadingAccess.js";
import { RAIL_LIMITS } from "../../utils/railBalance.js";
import { cargoInstruction, customEquipment } from "../../i18n/copilotPacking.js";

export const boxIds = { rail: ["20gp", "40gp", "40hq"], sea: ["20gp", "20hq", "40gp", "40hq", "45hq"] };
export const makeRow = (row = {}, i = 0) => railRow(row, i);
export const sampleRows = name => [makeRow({
  name, lengthCm: 120, widthCm: 100, heightCm: 115, weightKg: 900, quantity: 8, type: "pallet", nonStack: true
})];

export function packingStart(mode, command, copy) {
  const raw = String(command || "").normalize("NFKC");
  const boxes = Array.from(raw.matchAll(/(?:20|40|45)\s*(?:gp|hq|hc|fr|ot|rf|wide)/gi),
    m => m[0].replace(/\s/g, "").toLowerCase().replace(/hc$/, "hq"));
  const id = boxes.length ? boxes[0] : "20gp";
  const text = cargoInstruction(raw);
  return {
    mode, id: !customEquipment.test(raw) && new Set(boxes).size <= 1 && boxIds[mode]?.includes(id) ? id : "",
    gapCm: 1, spanMm: 10700, text, source: text ? "own" : "sample",
    rows: text ? [] : sampleRows(copy.sampleName), result: null
  };
}

export async function readPackingRows(input, copy) {
  if (typeof input !== "string" && (!/\.(xlsx?|csv|tsv|txt)$/i.test(input?.name) || input.size > 5 * 1024 * 1024))
    throw new Error(copy.importError);
  const { parseText, parseSpreadsheet } = await import("../../publicRail/localImport.js");
  const text = typeof input === "string" ? input : /\.txt$/i.test(input.name) ? await input.text() : null;
  const parsed = text == null ? await parseSpreadsheet(input) : await parseText(text);
  if (parsed.errors?.length || !parsed.rows?.length)
    throw new Error(copy.id === "zh-CN" && parsed.errors?.length ? parsed.errors[0] : copy.importError);
  return parsed.rows.map(makeRow);
}

export function packingBox(mode, id) {
  if (!boxIds[mode]?.includes(id)) return null;
  return mode === "rail" ? railEquipment(id) : { ...defaultContainers.find(item => item.id === id) };
}

const dimensions = ["lengthCm", "widthCm", "heightCm", "weightKg", "quantity"];
export function packingPlan(state) {
  const { mode, id, rows } = state;
  const box = packingBox(mode, id);
  const gap = +state.gapCm;
  if (!box) return { error: "boxError" };
  if (!Number.isFinite(gap) || gap < 0.1) return { error: "zeroGap" };
  if (!rows.length) return { error: "empty" };
  const cargos = rows.map((row, index) => {
    const cargo = { ...makeRow(row, index), id: "sea-" + (index + 1), keepUpright: true, loadRequirement: "required" };
    for (const k of dimensions) cargo[k] = Number(cargo[k]);
    return cargo;
  });
  const bad = cargos.findIndex(c => !c.name.trim() || !Number.isSafeInteger(c.quantity) ||
    dimensions.some(k => !Number.isFinite(c[k]) || c[k] <= 0));
  if (bad >= 0) return { error: "invalid", line: bad + 1 };
  const quantity = cargos.reduce((n, c) => n + c.quantity, 0);
  if (quantity > 1500 || rows.length > 500) return { error: "tooMany" };
  if (mode === "rail") {
    const plan = prepareRailPlan({ ...box, gapCm: gap, spanMm: state.spanMm }, cargos);
    if (plan.error) return plan;
    if (plan.problems.length) return { error: plan.problems[0] };
    plan.payload.accessSettings = defaultAccessSettings();
    return { ...plan, mode };
  }
  const totalKg = cargos.reduce((n, c) => n + c.quantity * c.weightKg, 0);
  if (totalKg > box.payloadKg) return { error: "overweight" };
  const volume = cargos.reduce((n, c) => n + c.lengthCm * c.widthCm * c.heightCm * c.quantity, 0);
  if (volume > box.lengthCm * box.widthCm * box.heightCm) return { error: "volume" };
  return {
    mode, box, totalKg, quantity, volumeM3: volume / 1e6,
    payload: {
      containers: [box], cargos, globalGapCm: gap, utilizationPercent: 100,
      supportRatioPercent: 100, nonStackSupportRatioPercent: 100,
      searchMode: "standard", accessSettings: defaultAccessSettings(),
      loadingGoal: { mode: "fixed-capacity", containerCount: 1, containerId: id }
    }
  };
}

export function packingSummary(plan, evaluation) {
  const { box, payload, quantity } = plan;
  const rail = plan.mode === "rail";
  const audit = rail ? auditRailPlan(plan, evaluation) : null;
  const first = evaluation?.packedBoxes?.[0];
  const placed = audit?.units ?? first?.placed ?? [];
  const complete = evaluation?.fitStatus === "fit" && evaluation.feasible !== false &&
    evaluation.requiredFulfilled !== false && !evaluation.estimatedBoxes &&
    evaluation.packedBoxes?.length === 1 && placed.length === quantity;
  const balanced = audit ? audit.pass : first?.balanceValidation?.severity !== "red";
  const access = planLoadingAccess(box, placed, {
    ...payload.accessSettings, gapCm: payload.globalGapCm,
    cargos: payload.cargos, referenceDoor: true, balanceSeverity: first?.balanceValidation?.severity,
    baseBlocked: !complete || !balanced
  });
  const ok = complete && balanced && access.status !== "blocked" && access.steps.length === quantity;
  const order = new Map(access.steps.map(step => [step.index, step.order]));
  const units = access.units.map(u => ({ ...u, order: order.get(u.index) }));
  const floors = [...new Set(units.map(u => u.z))].sort((a, b) => a - b);
  const loaded = units.reduce((s, u) => s + u.weightKg, 0);
  const volume = units.reduce((s, u) => s + u.l * u.w * u.h, 0);
  const used = 100 * volume / (box.lengthCm * box.widthCm * box.heightCm);
  const b = audit?.balance;
  const metrics = b?.valid ? [
    ["lateral", b.lateralMm, RAIL_LIMITS.lateralMm, "mm", b.lateralOK],
    ["half", b.halfDiffKg, RAIL_LIMITS.differenceKg, "kg", b.halfOK],
    ["bogie", b.bogieDiffKg, RAIL_LIMITS.differenceKg, "kg", b.bogieOK]
  ] : [];
  const error = audit?.issues?.[0] || (!balanced || evaluation?.balanceBlocked ? "balance" :
    !complete ? (evaluation?.fatalOversize ? "oversize" : "incomplete") : "");
  return { plan, evaluation, units, ok, used, loaded, floors, metrics, issues: access.issues, error };
}

export function railSheet(summary, copy) {
  if (!summary.ok || summary.plan.mode !== "rail") throw new Error(copy.unavailable);
  const { box } = summary.plan;
  return [
    [copy.trial, box.name, copy.count, summary.units.length, copy.total, summary.loaded],
    [copy.boxInfo, [box.lengthCm, box.widthCm, box.heightCm].join(" × ") + " cm", copy.limit, box.payloadKg + " kg"],
    [copy.span, box.spanMm + " mm", copy.gap, box.gapCm + " cm"],
    ...summary.metrics.map(([key, value, limit, unit]) => [copy[key], Math.abs(value), unit, "≤ " + limit + " " + unit]),
    [copy.orderHint, "", "", copy.caution], [copy.notice], [copy.notCertified],
    [copy.step, copy.name, copy.mass, copy.coordinate, copy.dims, copy.top, copy.lock],
    ...summary.units.slice().sort((a, b) => a.order - b.order).map(u => [
      u.order, u.name, u.weightKg, [u.x, u.y, u.z].map(v => +v.toFixed(3)).join(" / "),
      [u.l, u.w, u.h].join(" × "), u.nonStack ? copy.yes : copy.no, u.noRotate ? copy.yes : copy.no
    ])
  ];
}
