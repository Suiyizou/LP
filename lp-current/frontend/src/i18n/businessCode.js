const zh = {
  label: "业务 CODE", edit: "修改", save: "保存", cancel: "取消",
  placeholder: "选填，留空自动生成", usage: "用于 Tracking 自动分票，登录无需填写",
  rule: "请输入 1–64 位英文字母、数字、点、下划线或连字符。",
  hint: "Tracking 按 Excel 中的 CODE 自动分票。修改后，登录方式和已分配的票单保持不变。",
  saved: "业务 CODE 已保存", conflict: "该业务 CODE 已被使用，请换一个。",
  template: "CODE,船司,提单号,货代订单号,发票号,原ETD,现ETD,原ETA,现ETA,箱量,船名航次"
};
const en = {
  label: "Business CODE", edit: "Edit", save: "Save", cancel: "Cancel",
  placeholder: "Auto-generated if blank", usage: "For Tracking assignments only. Not needed at sign-in.",
  rule: "Use 1–64 letters, digits, dots, underscores or hyphens.",
  hint: "Use this unique CODE in the Tracking spreadsheet. Sign-in and existing assignments stay unchanged.",
  saved: "Business CODE saved", conflict: "This CODE is already in use.",
  template: "CODE,Carrier,Bill of Lading,Job Number,PO No,Original ETD,ETD,Original ETA,ETA,Volume,Vessel Voyage"
};
export const businessCodeText = (locale) => locale.startsWith("en") ? en : zh;

// Import aliases remain multilingual regardless of the current interface language.
export const codeAliases = ["业务CODE", "业务 CODE"];
export const codeSheetNote = "7. CODE 选填，留空自动生成。仅用于 Tracking 分票，登录不用填。 / Optional unique routing CODE, generated if blank. Not used for login.";
export const shipmentSheetNote = "8. 预览时选择客户，海外代理可选。 / Choose the customer in the preview. The overseas agent is optional.";
