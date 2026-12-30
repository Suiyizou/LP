export const assignmentAssistant = {
  zh: {
    open: "业务助手分票", title: "业务助手 · 按客户分票", preview: "核对分配结果", choose: "按顺序选择客户，最多 8 家",
    clients: "选择客户", task: "告诉助手怎么分", limit: "请先勾选 1–20 票", selected: "已选票单", summary: "本窗口按参考号升序排列，请按左表 T1、T2 分票。每票只给一家客户。",
    privacy: "用左侧的票号代号和客户字母描述分配。按固定规则逐票解析，无需填写姓名或真实单号。",
    example: "T1、T2 给 A，T3、T4 给 B", parse: "解析指令", retry: "重新解析", chooseFirst: "请按实际归属选择客户，字母由选择顺序决定。",
    draft: "仅保存草稿", publish: "绑定后，客户及其关联海外代理立即可见。", next: "预览分配", save: "确认保存草稿", release: "确认分配",
    noWrite: "尚未写入。请逐行核对票号、客户和登录名，5 分钟内确认。", pending: "默认存为草稿。已发布的票需先撤回，才能存为草稿。",
    back:"返回修改", cancel:"取消", invalid: "请明确每票的客户，并覆盖所有已选客户。", fail:"未能完成操作，请刷新票单后核对。",
    customer:"接收客户", login:"客户登录名", ticket:"提单号 / 参考号", status:"原状态", NEW:"未分配", DRAFT:"草稿", PUBLISHED:"已发布",
    parsed:"逐票校验通过", rules:"本地规则", updated:"已手动调整", assign:"待指定", success:"分配完成", units:"票", orgs:"家客户", visible:"已发布", expired:"列表发生变化，请重新选择。",
    incompatible:"仅限每家至少一票。请检查票数与客户数。", edit:"可逐行修改客户。修改指令或客户名单后，请重新解析。"
  },
  en: {
    open:"Assignment assistant", title:"Assistant · Assign shipments", preview:"Review assignments", choose:"Select up to 8 customers in order",
    clients:"Choose customers", task:"Describe the allocation in Chinese", limit:"Select 1–20 shipments", selected:"Selected shipments", summary:"Use T1, T2 in this window, sorted by reference. One customer per shipment.",
    privacy:"Use shipment aliases and customer letters. Fixed rules validate every row. Do not enter names or actual references.",
    example:"T1、T2 给 A，T3、T4 给 B", parse:"Parse instructions", retry:"Parse again", chooseFirst:"Letters follow your selection order.",
    draft:"Save as draft",publish:"Customers and their linked overseas agents can view shipments as soon as they are assigned.", next:"Preview",save:"Confirm drafts",release:"Confirm assignment",
    noWrite:"Nothing has been saved. Check each reference and account within five minutes.", pending:"Draft by default. Withdraw published shipments before saving drafts.",
    back:"Edit",cancel:"Cancel",invalid:"Assign every shipment and include all selected customers.",fail:"Could not complete. Refresh and check the list.",
    customer:"Customer",login:"Username",ticket:"Reference",status:"Previous state",NEW:"Unassigned",DRAFT:"Draft",PUBLISHED:"Published",
    parsed:"All allocations checked",rules:"Local rules",updated:"Manually adjusted",assign:"Unassigned",success:"Assigned",units:"shipments",orgs:"customers",visible:"published",expired:"List changed. Please reselect.",
    incompatible:"At least one shipment per customer is required.",edit:"Edit recipients by row. Parse again after changing the instruction or customer list."
  }
};

export function toCustomerCodes(text) {
  return text.normalize("NFKC").replace(/(?:客户\s*)?(?<![a-z0-9])([A-H])(?![a-z0-9])/gi,
    (_, letter) => "C" + (letter.toUpperCase().charCodeAt(0) - 64));
}
