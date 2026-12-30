export const matchCopy = {
  zh: {
    title: "待匹配客户码", scope: "仅核对，不更改授权", refresh: "刷新", load: "正在读取待匹配票单…",
    denied: "当前账号无法处理客户匹配。", failed: "无法获取待匹配清单，请刷新重试。",
    empty: "当前业务范围内没有待匹配的客户码。", none: "没有符合条件的记录。", search: "搜索票号、船司或客户码",
    limit: "仅列出最近更新的 200 条待匹配记录。", count: n => n + " 条", noReference: "缺少单号",
    pick: "选择票单", pending: "待人工核对", NO_MATCH: "未找到客户", AMBIGUOUS: "匹配到多个客户",
    ROLE_CONFLICT: "客户角色冲突", ticket: "票单", code: "导入客户码", reason: "原因", missing: "未提供",
    review: "正在复核这票的现有授权…", unavailable: "无法核实此票的授权，请刷新后重试。",
    stale: "票单或待匹配记录已变化，请刷新后重选。", conflict: "此票已有客户关联或角色冲突。请在票单详情核对原授权，不要重复绑定。",
    noActive: "未查到可选的启用客户，请先核对客户资料与负责范围。", candidate: "对照客户",
    choose: "按客户名、账号或客户码搜索", SHIPPER: "发货人", CONSIGNEE: "收货人", current: "客户资料中的客户码",
    match: "两个客户码一致。请同时核对票号、客户名称和收发货身份。",
    mismatch: "两个客户码不一致或不完整，请先与业务资料核实，暂勿绑定。",
    path: "打开票单详情 → 客户访问权限，核对已绑定客户。本次未绑定、未发布，待匹配记录仍保留。",
    open: "查看票单详情", list: "票单管理", retry: "重新核对"
  },
  en: {
    title: "Unmatched client codes", scope: "Review only · No access changes", refresh: "Refresh", load: "Loading pending matches…",
    denied: "You don’t have permission to review client matches.", failed: "Unable to read the queue. Please refresh.",
    empty: "No pending client codes in your scope.", none: "No matching records.", search: "Search reference, carrier or client code",
    limit: "Only the 200 most recently updated records are shown.", count: n => n + " records", noReference: "Missing reference",
    pick: "Choose a shipment", pending: "Manual review", NO_MATCH: "No customer found", AMBIGUOUS: "Multiple customers",
    ROLE_CONFLICT: "Conflicting role", ticket: "Shipment", code: "Imported code", reason: "Reason", missing: "Not provided",
    review: "Checking existing access…", unavailable: "Unable to verify access for this shipment. Please refresh.",
    stale: "The shipment or queue entry has changed. Refresh and select again.", conflict: "Existing access or conflicting role. Review the original access in shipment details. Do not link again.",
    noActive: "No eligible active customers. Check customer records and ownership.", candidate: "Compare with customer",
    choose: "Search name, login or client code", SHIPPER: "Shipper", CONSIGNEE: "Consignee", current: "Customer profile code",
    match: "The codes match. Also verify the reference, customer name and party role.",
    mismatch: "Codes differ or one is missing. Check the source documents before linking.",
    path: "Open shipment details → Customer access to check existing links. Nothing was linked or published. The queue entry remains pending.",
    open: "View shipment details", list: "Shipment management", retry: "Check again"
  }
};
