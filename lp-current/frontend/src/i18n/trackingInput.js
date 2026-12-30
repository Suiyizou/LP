export const trackingInput = {
  zh: {
    empty: "没有找到单号。请粘贴清单或上传 Excel、CSV、TXT 文件。",
    file: "仅支持 .xls、.xlsx、.csv 和 .txt 文件。",
    size: "清单超过 10 MB，请拆分后导入。",
    read: "无法读取清单，请检查文件是否完整。文本请保存为 UTF-8。",
    sheets: "文件含多个非空工作表，请将要核对的清单单独保存后上传。",
    header: "请保留一个单号列和至多一个船司列，检查表头是否明确。",
    columns: "请每行填写一个单号，或按“船司 单号”分两列。",
    unsafe: "单元格含公式、日期或不可靠数字，请改用原始单号文本。",
    carrier: "无法确认船司，请核对船司名称或代码。",
    number: "单号为空或格式不正确，请粘贴完整原始单号。",
    container: "箱号格式不正确，请检查箱号或单号类型。",
    type: "单号类型不明确或与表头冲突，请核对。",
    row: (n, reason) => "第 " + n + " 行 · " + reason
  },
  en: {
    empty: "No references found. Paste a list or upload an Excel, CSV or TXT file.",
    file: "Choose an .xls, .xlsx, .csv or .txt file.",
    size: "Split the file into parts smaller than 10 MB.",
    read: "Cannot read this file. Check its contents and use UTF-8 for text.",
    sheets: "Save the desired worksheet separately. More than one sheet contains data.",
    header: "Use one clear reference header and at most one carrier column.",
    columns: "Enter one reference per line, optionally preceded by the carrier.",
    unsafe: "Formula, date or imprecise number. Enter the original reference as text.",
    carrier: "Check the carrier name or code.",
    number: "Enter the full original reference.",
    container: "Check the container number or the reference type.",
    type: "Unrecognized reference type or conflict with column header.",
    row: (n, reason) => "Row " + n + " · " + reason
  }
};

export const carrierHeaders = ["承运船司", "承运人", "船公司", "船司", "船司代码", "船东简称", "CARRIER", "CARRIERCODE", "SHIPPINGLINE"];
export const typeHeaders = ["类型", "单号类型", "号码类型", "票号类型", "运输单号类型", "TYPE", "REFERENCETYPE", "DOCUMENTTYPE"];
export const referenceLabels = {
  提单: "BILLOFLADING", 主提单: "BILLOFLADING", 订舱: "BOOKING", 箱: "CONTAINER", 柜: "CONTAINER",
  BK: "BOOKING", CNTR: "CONTAINER", NUMBER: "GENERIC", REF: "GENERIC", REFNO: "GENERIC",
  货踪单号: "GENERIC", 运单编号: "GENERIC", 单据编号: "GENERIC"
};
export const carrierLabels = {
  HPL: "HAPAG_LLOYD", MSK: "MAERSK", MATSN: "MATSON", EMC: "EVERGREEN", WHL: "WAN_HAI",
  中远: "COSCO", 中远海运: "COSCO", 达飞: "CMA", 马士基: "MAERSK", 赫伯罗特: "HAPAG_LLOYD",
  地中海: "MSC", 东方海外: "OOCL", 海洋网联: "ONE", 韩新海运: "HMM", 长荣: "EVERGREEN",
  美森: "MATSON", 阳明: "YML", 万海: "WAN_HAI", 以星: "ZIM"
};
