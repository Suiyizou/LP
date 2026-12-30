import { railMessages } from "./railMessages.js";

const messages = {
  zh: {
    seaTitle: "海运装箱", railTitle: "铁路装箱", one: "单箱试算", sample: "示例数据", file: "文件导入",
    own: "当前清单", fromText: "文本导入", useSample: "使用示例", sampleName: "标准托盘",
    name: "货物名称", length: "长", width: "宽", height: "高", mass: "单重 kg", count: "件数",
    top: "禁压", lock: "定向", remove: "删除", add: "添加货物", pick: "导入清单", paste: "粘贴文本",
    prompt: "标准托盘 120×100×115cm 8件 单重900kg 禁压", apply: "识别并替换", close: "取消",
    note: "尺寸 cm · 单件毛重 kg · 全部直立。禁压表示上方不放货，定向表示禁止水平转向。",
    boxInfo: "箱内尺寸", limit: "限重", go: "试算装箱", stop: "停止", busy: "计算中…", working: "处理中…",
    layer: "层底高度", head: "箱头", end: "箱门", map: "分层俯视图", used: "已装件数", total: "已装重量", space: "体积利用率",
    order: "入箱顺序", orderHint: "图中数字为建议入箱顺序，右端进箱。", unavailable: "顺序待核实，暂不可导出。",
    check: "试算完成 · 现场待复核", blocked: "未通过预检", exportSea: "导出海运 PDF", exportRail: "导出预检表 XLSX",
    balance: "配载偏重预警，请调整后重新试算。", missing: "未开通该装箱工具或会话已变化。",
    notice: "门洞和载重取参考值，未录入叉车参数。实际装箱前请核实箱体铭牌、作业空间与加固要求。",
    importError: "请核对名称、带单位的长宽高、件数和单重。支持单表 Excel、CSV、TSV、TXT，文件不超过 5 MB。",
    tooMany: "卡片最多处理 500 行、1,500 件。请分批试算。", exportFailed: "导出失败，请重试。",
    boxError: "请选择可用的单个箱型。宽体铁路箱需在铁路工作台输入实测尺寸。",
    coordinate: "坐标 cm（自箱头、左侧和箱底起）", dims: "长 × 宽 × 高 cm", cargoSummary: "装载明细", step: "步",
    replace: "导入成功将替换本卡清单，文件仅在本机处理。", clear: "清空", undo: "撤回替换", rowError: "请检查第 {n} 行。",
    trial: "铁路装箱预检单", yes: "是", no: "否", caution: "转向架承重差为估算值。"
  },
  en: {
    seaTitle: "Sea loading", railTitle: "Rail loading", one: "Single container", sample: "Sample", file: "Imported file",
    own: "Current list", fromText: "Pasted list", useSample: "Use sample", sampleName: "Pallet",
    name: "Cargo", length: "L", width: "W", height: "H", mass: "kg/pc", count: "Qty", top: "Top only", lock: "Fixed",
    remove: "Remove", add: "Add cargo", pick: "Import file", paste: "Paste text",
    prompt: "Pallet 120×100×115cm 8pcs 900kg/pc", apply: "Read and replace", close: "Cancel",
    note: "Use cm and gross kg per item. Cargo stays upright. Top only prevents stacking on top. Fixed locks horizontal rotation.",
    boxInfo: "Interior", limit: "Payload", go: "Calculate", stop: "Stop", busy: "Calculating…", working: "Working…",
    layer: "Base height", head: "Front", end: "Doors", map: "Layer plan", used: "Loaded", total: "Loaded mass", space: "Volume used",
    order: "Loading order", orderHint: "Numbers show the suggested sequence. Entry is from the right.", unavailable: "Sequence unavailable. Export disabled.",
    check: "Calculated · Site checks pending", blocked: "Precheck failed", exportSea: "Export sea PDF", exportRail: "Export rail XLSX",
    balance: "Load imbalance. Adjust the cargo and recalculate.", missing: "Access unavailable or the session changed.",
    notice: "Door and payload are reference values. Forklift data was not entered. Verify equipment, clearances and securing on site.",
    importError: "Check names, dimensions with units, quantities and gross weights. Use a single sheet in Excel, CSV, TSV or TXT up to 5 MB.",
    tooMany: "This card accepts up to 500 rows and 1,500 pieces. Split the list.", exportFailed: "Export failed. Please try again.",
    boxError: "Select a single supported container. Enter actual wide rail box dimensions in the full rail workspace.",
    coordinate: "Position in cm from front, left and floor", dims: "L × W × H cm", cargoSummary: "Load details", step: "Step",
    replace: "A successful import replaces this list. Files stay on this device.", clear: "Clear", undo: "Undo replacement", rowError: "Check row {n}.",
    trial: "Rail loading precheck", yes: "Yes", no: "No", caution: "Bogie load difference is an estimate."
  }
};

export function packingCopy(locale) {
  const en = locale.startsWith("en");
  const id = en ? "en-US" : "zh-CN";
  return { ...railMessages[id], ...messages[en ? "en" : "zh"], id };
}

export const customEquipment = /宽体|开顶箱|框架箱|冷藏箱|wide\s*(?:box|body|container)/i;

// Remove only the intent prefix, never an unparsed cargo row.
export function cargoInstruction(text) {
  const lines = String(text || "").trim().split(/\r?\n/);
  const hasMeasures = value => /\d\s*(?:cm|mm|kg|pcs?|m\b|[x×*]|件|单重|厘米|毫米|千克|公斤|托盘|吨|箱)/i.test(value);
  if (!hasMeasures(lines.join(" "))) return "";
  if (lines.length > 1 && !hasMeasures(lines[0]) && /装箱|配载|loading|packing/i.test(lines[0])) lines.shift();
  lines[0] = lines[0].replace(/^(?:(?:请|帮我|做|用|试算|一下|海运|铁运|铁路|装箱|配载|rail|sea|loading|packing|(?:20|40|45)\s*(?:gp|hq|hc))\s*)+[：:,，]?\s*/i, "");
  return lines.join("\n").trim();
}
