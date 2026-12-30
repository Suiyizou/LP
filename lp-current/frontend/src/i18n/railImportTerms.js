import { handlingColumns, permissiveColumns } from './cargoHandlingTerms.js'

export const railPatterns = {
  packageName: /托盘|木箱|栈板|pallet|wooden|skid|crate/i,
  quantity: /(?:数量|件数|箱数|qty)\s*[:：=]?\s*(\d+)\s*(件|个|箱|托盘|托|pcs?)?(?=[\s,，、。]|$)/gi,
  parenthesized: /[（(]\s*(\d+\s*件)\s*[）)]/g,
  millimeters: /毫米/g,
  centimeters: /厘米/g,
  dimensionSeparator: /(mm|cm|米|m)\s*x\s*(?=\d)/gi,
  pieceCount: /([0-9])\s*(?:托盘|托|台|套|箱|个)(?=\s|[,，。]|$)/g,
  eachWeight: /(?:每个(?:毛重|重量|重)?|每托(?:盘)?(?:毛重|重量|重)?|每箱(?:毛重|重量|重)?|单件毛重|单件重量|单件重|单箱毛重|单箱重量|每件毛重|单件(?=\s*\d))/g,
  sumWeight: /合计(?:重量)?(?=\s*\d)/g,
  unitText: /\d\s*(?:mm|cm|米|m)(?![a-z])/gi,
  dimension: /(?<=\d)\s*(?:mm|cm|m|米)?\s*[Xx×＊*]\s*(?=\d)/gi,
  count: /\d\s*(?:件|箱|托|个|pcs)/gi,
  weight: /\d\s*(?:kg|千克|公斤|吨|克|g|t)/gi,
  ambiguousWeight: /(?:\d|[.,])[-~～至]\s*\d|[−+-]\s*\d+(?:\.\d+)?\s*(?:kg|g|t|克|吨|千克|公斤)/i,
  perPiece: /(?:kg|公斤|千克|吨|克|g|t)\s*(?:件|箱|pcs)/i,
  decimalComma: /\d\s*[,，]\s*\d{1,2}\s*(?:kg|克|公斤|千克|g|吨|t)/i,
  quantityHeader: /(?:^|[,\t])\s*(?:数量|件数|箱数|qty|quantity)\s*(?:$|[,\t])/i,
  description: /description|物料名称|产品名|货品/i,
  quantityColumn: /^件数|^件\s*数|^总件数|^托数|^托盘数量/i,
  weightColumn: /重|质量|weight|gross|(?:^|[^a-z])g\.?w\.?|^kg/i,
  handling: /承重|重压|重叠/,
  countSuffix: /\s*(?:件|托盘|托|箱|个|pcs?|ctns?|pallets?)$/i,
  total: /^(?:合计|小计|总计|subtotal|total)/i,
}
export const pieces = "$1件"
export const perPiece = "/件"
export const unitWeight = "单重"
export const totalWeight = "总重"

export const aliases = {
  name: ['名称', '货名', '品名', '货物', 'cargoName'],
  model: ['型号规格', '规格型号'],
  lengthCm: ['长度', '长', '长cm', '长厘米', '长度厘米', 'length'],
  widthCm: ['宽度', '宽', '宽cm', '宽厘米', '宽度厘米', 'width'],
  heightCm: ['高度', '高', '高cm', '高厘米', '高度厘米', 'height'],
  quantity: ['件数', '数量pcs', 'qty', 'pcs'],
  weightKg: ['单重', '单重kg', '单件重量', '单件毛重', '单件毛重kg', '单件重量千克', 'unitWeightKg'],
  type: ['类型', '包装类型'],
  remark: ['说明', '特殊要求', ...handlingColumns.remark],
  nonStack: ['不可重压', ...handlingColumns.nonStack, ...permissiveColumns.nonStack],
  keepUpright: [...handlingColumns.keepUpright, ...permissiveColumns.keepUpright],
  noRotate: [...handlingColumns.noRotate, ...permissiveColumns.noRotate],
};

export const sizeUnits = { '厘米':'cm', '毫米':'mm', '米':'m', cm:'cm', mm:'mm', m:'m' }
export const kgUnits = { '千克':'kg', '公斤':'kg', '吨':'t', '克':'g', kg:'kg', kgs:'kg', g:'g', t:'t', ton:'t', tons:'t' }
export const sizeUnit = /毫米|厘米|米|(?<![a-z])(?:mm|cm|m)(?![a-z])/gi
export const kgUnit = /千克|公斤|克|吨|(?<![a-z])(?:kgs?|g|t|tons?)(?![a-z])/gi
export const bareUnit = /净重|net\s*weight|磅|英寸|英尺|(?<![a-z])(?:lbs?|oz|inches?|inch|in|feet|ft)(?![a-z])/i
export const unitPattern = /单件|每件|每箱|每托|每个|单重|单箱|单元|单个|单托|单包|\/\s*(?:件|托|箱|pc)|unit|per\s*(?:piece|unit|pc|box|pallet)/i
export const totalPattern = /总(?:毛)?重|合计|总计|total|合重|总质量/i
