// Preserve the distinction between “不可承重” (no top load) and “不可称重” (unknown weight).
const prohibitions = {
  nonStack: /(?:(?:不可|不能|禁止|严禁|不得|不许|不允许|勿|请勿|禁止再|不可再)(?:重压|受压|承压|承重|叠放|叠加|堆叠|堆码|码放|压货|压)|禁压|禁叠|不堆叠|易碎|顶层摆放|仅限顶层|不可码垛)|\b(?:fragile|non[\s-]?stack(?:able)?|not\s+stackable|no[\s-]+stack(?:ing)?|do\s+not\s+stack|top\s+load\s+only)\b/i,
  keepUpright: /(?:保持)?(?:朝上|向上|直立|竖直|竖放|正立)|禁倒|(?:不可|不能|禁止|严禁|不得|勿|请勿|不允许)(?:倒放|倒置|翻倒|翻转|侧放|侧翻|横放|倾斜)|\b(?:upright|this\s+side\s+up|(?:do\s+not|no)\s+(?:tip|tilt|flip|invert)(?:ping|ting|ing)?)\b/i,
  noRotate: /(?:不得|禁止|严禁|不能|不可|不允许|勿|不|禁)(?:横竖|水平|平面|横向|纵向|任意|横|竖)?(?:旋转|转向|调头|转动|平转|换向|横转)|(?:固定|锁定)(?:方向|朝向)|(?:方向|朝向)固定|禁转|禁止长宽互换|\b(?:no[\s-]?rotat(?:e|ion|ing)|do\s+not\s+rotate|non[\s-]?rotatable|fixed\s+orientation)\b/i
};

// Remove explicit negations before matching each independent note. Do not strip
// permissive statements globally (e.g. 不可堆叠 contains 可堆叠).
const negated = /(?:无需|无须|不需要|不要求|不必|非|不是)(?:设置|标记|考虑)?[\s“”"']*$|\b(?:not|without|no)\s+(?:keep\s+)?$/i;
const negativeValue = /^\s*(?:[:：=]\s*(?:否|无|false\b|no\b|0\b)|(?:not\s+required|restriction|requirement)\b)/i;

function noteMatches(text, pattern) {
  if (!text || !pattern.test(text)) return false;
  const matches = text.matchAll(new RegExp(pattern, "gi"));
  for (const { index, 0: value } of matches) {
    const before = text.slice(0, index);
    if (negated.test(before)) continue;
    const after = text.slice(index + value.length);
    if (!negativeValue.test(after)) return true;
  }
  return false;
}

export function handlingNotes(value) {
  const text = String(value ?? "");
  return {
    nonStack: noteMatches(text, prohibitions.nonStack),
    keepUpright: noteMatches(text, prohibitions.keepUpright),
    noRotate: noteMatches(text, prohibitions.noRotate)
  };
}

export const handlingColumns = {
  noRotate: ["noRotate", "fixedOrientation", "禁止旋转", "禁止水平旋转", "禁止横竖旋转", "禁止转向", "不可旋转", "不能旋转", "旋转限制", "固定朝向", "固定方向", "禁转", "锁定朝向", "doNotRotate"],
  nonStack: ["不可承重", "不能承重", "不可受压", "不可承压", "不可堆叠", "不可叠放", "禁止堆码", "禁止堆叠", "禁止叠放", "不可码垛", "禁压", "禁叠", "noStacking", "doNotStack"],
  keepUpright: ["禁止倒置", "禁止翻转", "不可翻转", "禁止侧翻", "禁止横放", "禁止侧放", "保持直立", "禁止倒放", "禁倒", "thisSideUp"],
  remark: ["标签", "货物标签", "操作标签", "装载要求", "运输要求", "装箱要求", "操作要求", "handlingRequirements", "handlingTags", "labels", "tags"]
};

export const permissiveColumns = {
  noRotate: ["rotatable", "canRotate", "允许旋转", "是否可旋转", "可旋转", "允许水平旋转", "可水平旋转"],
  nonStack: ["stackable", "canStack", "允许堆叠", "可堆叠", "可承重", "可承压", "是否可堆叠"],
  keepUpright: ["canTip", "canFlip", "允许倒置", "可倒置", "允许翻转", "可翻转"]
};

export const taggedTemplate = {
  zh: ["货物名称", "型号", "长度 cm", "宽度 cm", "高度 cm", "数量", "单件重量 kg", "货物类型", "不可承重", "保持朝上", "固定朝向", "备注"],
  en: ["name", "model", "lengthCm", "widthCm", "heightCm", "quantity", "weightKg", "type", "nonStack", "keepUpright", "noRotate", "remark"]
};
