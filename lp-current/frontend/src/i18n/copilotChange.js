// Treat only explicit note text as a draft. It always remains editable until review.
export function noteInput(command) {
  const replace = /(?:替换|覆盖|改为|改成|修改|replace|overwrite|change\s+(?:the\s+)?note)/i.test(command);
  const match = command.match(/(?:备注|note)\s*(?:内容)?\s*(?:改为|改成|为|是|写入|加上|追加|to\b)?\s*(?:[：:]\s*|[“"「])([\s\S]+)$/i)
    || command.match(/(?:备注|note)\s*(?:改为|改成|为|写入|追加|to\b)\s*([\s\S]+)$/i);
  return { replace, text: (match?.[1] || "").trim().replace(/[”"」]$/, "") };
}

export const changeCopy = {
  zh: {
    verified:"已读取并核验业务记录", cancelled:"已取消，未提交变更。", menuOff:"已发布，但客户当前没有业务菜单权限，无法查看。请联系管理员核实。",
    title: { note:"票单备注", publish:"发布票单", unpublish:"收回票单", handover:"业务交接" },
    final: { note:"确认保存备注", publish:"确认发布", unpublish:"确认收回", handover:"确认立即交接" },
    success: { note:"备注已保存", publish:"已向该客户发布", unpublish:"已从该客户收回", handover:"交接已完成，请重新打开对话以更新客户范围。" },
    impact: {
      note:"备注保存在整张票单上。请勿写入密码或敏感信息。",
      publish:"发布后，已开通业务菜单的该客户可查看这张票单及对其开放的附件。",
      unpublish:"该客户将看不到这张票单，绑定关系保留，可再次发布。",
      handover:"立即移交全部关联票单权限，无需审批。原负责人保留已有票单权限。"
    },
    customer:"客户", ticket:"票单", reason:"交接原因", previous:"当前备注", after:"保存后", noNote:"暂无备注",
    oldOwner:"原负责人", newOwner:"新负责人", affected:"关联票数", draft:"未发布", visible:"已发布", visibility:"客户可见性",
    edit:"编辑", confirmation:"确认变更", review:"复核变更", back:"返回修改", save:"正在提交…",
    append:"追加", replace:"替换", content:"备注内容", placeholder:"输入要保存的备注", noteRequired:"请输入备注内容。",
    reasonRequired:"请填写交接原因，最多 500 字。", pickAgent:"请选择接收业务员", pickCustomer:"请选择客户",
    pickTicket:"请选择一张票单", noTickets:"客户与所选票单不匹配，或没有已绑定票单。请重新选择业务资料。",
    none:"暂无可选客户。", noAgents:"暂无其他可接收的在职业务员。", stale:"业务资料已变化，请刷新并重新复核。",
    unchanged:"当前已经是目标状态，无需提交。", busy:"同一客户或票单正在处理，请稍后刷新。",
    pending:"尚有待处理的交接申请，或无法核对全部申请。请前往业务交接页面核实。",
    reload:"刷新资料", loading:"正在核对客户和票单…", failed:"未能读取最新资料，请刷新重试。", denied:"当前账号没有此操作权限。",
    confirm:"我已核对客户、票号和变更内容", confirmOwner:"我已核对客户、原负责人、新负责人和关联票数",
    unknown:"未能确认结果。为避免重复操作，本卡已锁定，请到原业务页面核实。", rejected:"系统未接受此次变更，请核实权限与票单状态。",
    openHandover:"打开业务交接", tooLong:"合并后的备注超过 2000 字，请缩短内容。", saved:"操作结果", locked:"待核实",
    changedScope:"客户、票单或登录信息已改变，请重新打开对话。", noPermission:"只有当前负责该客户的员工可以办理交接。"
  },
  en: {
    verified:"Verified against the saved record", cancelled:"Cancelled before submission.", menuOff:"Published but not visible. Check the customer’s business menu access with an administrator.",
    title: { note:"Shipment note", publish:"Publish shipment", unpublish:"Withdraw shipment", handover:"Customer handover" },
    final: { note:"Confirm note", publish:"Confirm publication", unpublish:"Confirm withdrawal", handover:"Transfer now" },
    success: { note:"Note saved", publish:"Published to this customer", unpublish:"Withdrawn from this customer", handover:"Handover complete. Reopen the conversation to refresh your customer list." },
    impact: {
      note:"This note applies to the entire shipment. Do not include credentials or sensitive information.",
      publish:"This customer will see the shipment and any attachments shared with them.",
      unpublish:"The shipment will be hidden from this customer. The link remains available for future publication.",
      handover:"All linked shipment permissions transfer immediately without approval. The previous owner retains existing shipment access."
    },
    customer:"Customer", ticket:"Shipment", reason:"Reason", previous:"Current note", after:"Updated note", noNote:"No note",
    oldOwner:"Current owner", newOwner:"New owner", affected:"Linked shipments", draft:"Unpublished", visible:"Published", visibility:"Visibility",
    edit:"Edit", confirmation:"Confirm changes", review:"Review changes", back:"Back to edit", save:"Submitting…",
    append:"Append", replace:"Replace", content:"Note", placeholder:"Enter a note", noteRequired:"Enter a note.",
    reasonRequired:"Enter a reason of up to 500 characters.", pickAgent:"Choose a recipient", pickCustomer:"Choose a customer",
    pickTicket:"Select one shipment", noTickets:"No linked shipment matches this selection. Check your chosen records.",
    none:"No customers available.", noAgents:"No other active employees are available.", stale:"The records changed. Reload and review the details.",
    unchanged:"Already up to date. No change needed.", busy:"This customer or shipment is being updated. Reload shortly.",
    pending:"A handover is pending or the request list is incomplete. Check the handover page.",
    reload:"Reload", loading:"Checking customer and shipment records…", failed:"Could not load current records. Please try again.", denied:"You do not have permission for this action.",
    confirm:"I checked the customer, shipment and proposed change", confirmOwner:"I checked the customer, both owners and linked shipment count",
    unknown:"The result could not be verified. This card is locked to avoid duplicate actions. Check the original page.", rejected:"The change was rejected. Check your permissions and shipment status.",
    openHandover:"Open handovers", tooLong:"The combined note exceeds 2,000 characters. Shorten it before saving.", saved:"Result", locked:"Check required",
    changedScope:"Your session or selection changed. Reopen the conversation.", noPermission:"Only the employee responsible for this customer can transfer ownership."
  }
};

