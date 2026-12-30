export const trackingCopy = {
 zh: {
  noTask:"请先在上方核对清单并开始查询，再查看逐票结果。", batchSummary:(n,s,f,m)=>"共 "+n+" 票，已返回 "+s+" 票，失败 "+f+" 票，待处理 "+(n-s-f)+" 票。"+(m?"其中 "+m+" 票缺少运输状态。":""),
  tool:"清单货踪", title:"客户货踪查询", start:"按客户清单查询货踪", intro:"核对客户和单号后，我会逐票查询。结果只在内部展示，不会改动客户授权。", denied:"此操作需要货物追踪和业务协同权限。", source:"货物追踪",
  pick:"搜索客户名称、账号或客户码", customer:"指定客户", match:"已匹配", current:"客户票单", import:"上传或粘贴", file:"选择文件", format:"Excel / CSV / TXT · 10 MB 以内", placeholder:"每行一个单号，或从 Excel 粘贴船司和单号两列", hint:"已有票单可只填单号。新单需提供船司及明确的「提单号」「订舱号」或「箱号」表头。", parse:"核对清单", edit:"重新导入", row:n=>"第 "+n+" 行", repeat:n=>"已合并 "+n+" 条重复记录",
  empty:"该客户没有已关联票单，可上传或粘贴清单。", none:"当前账号下没有可用客户。", missing:"没有唯一匹配的客户，请在下方选择。", partial:"清单与所选客户不匹配，请核对船司、单号和类型。", noCarrier:"未匹配到该客户票单。请核对客户，新单需明确船司和单号类型。", unbound:"未关联", consent:"这些新单由我核对，仅查询，不建立客户关联", newHint:"新单需核对归属，系统会拦截已登记的其他票单。", duplicate:"号码不唯一，请补充船司和单号类型。", max:"每批最多 60 票，请分批选择。",
  label:"单号", carrier:"船司", path:"起运港 → 目的港", status:"查询结果", event:"运输状态", ref:"单号类型", amount:"票", all:"全选", selected:"已选", lookup:"开始查询", pending:"等待查询", querying:"正在查询", processing:"查询中", updated:"已返回", retry:"重试", refresh:"获取进度", loaded:"有结果", failed:"失败", cancelled:"已停止", stopping:"正在停止", complete:"查询完成", cancel:"停止查询", copy:"复制汇总", copied:"已复制", copyFail:"复制失败，请手动选择结果。", again:"再查一份", history:"历史回放 · 非实时", asOf:"数据日期", eta:"预计到港", noStatus:"暂无状态", noResult:"未返回详情", err:"查询未完成，请稍后重试。", taskBusy:"当前账号已有查询任务在运行，请等它完成后再提交。", disconnect:"进度连接中断，可重新获取进度，无需再次提交。", invalid:"请检查船司、号码类型和单号。", sourceFail:"查询通道未返回有效结果。", check:"请先核对清单。", stopped:"未查询", count:"箱", noDate:"—", snapshot:"查看最近的票单记录",
  noType:"缺少有效单号类型", bookingOnly:"请提供订舱号", draft:"草稿", other:"当前通道不支持这种单号", unsupported:"本批有无法查询的单号，已标明原因。", found:"核对通过", bkg:"订舱号", bl:"提单号", box:"箱号", loading:"正在读取客户票单…", readOnly:"仅查询 · 不入库、不发布", repeatRun:"请勿重复提交，可在本次对话查看查询进度。", unknown:"提交状态未知，请先核对任务状态，避免重复提交。", taskError:"无法核对任务身份，请重新进入对话。", invalidScope:"客户或票单信息有变，请重新核对。", refs:"已关联票单", report:"货踪汇总",
 },
 en: {
  noTask:"Check the list and start tracking first.", batchSummary:(n,s,f,m)=>n+" items · "+s+" returned · "+f+" failed · "+(n-s-f)+" remaining · "+m+" missing status",
  tool:"Track a list", title:"Customer tracking", start:"Track a customer's list",intro:"Check the customer and references, then run the query. Results are internal and do not change access.", denied:"Tracking and business access are both required.",source:"Tracking",
  pick:"Name, login or customer code",customer:"Customer",match:"Matched",current:"Customer records",import:"Upload or paste",file:"Choose file",format:"Excel / CSV / TXT · up to 10 MB",placeholder:"One reference per line, or paste carrier and reference columns",hint:"For new numbers, supply carrier and a Bill of Lading, Booking No or Container No column.",parse:"Check list",edit:"Replace list",row:n=>"Row "+n,repeat:n=>n+" duplicates merged",
  empty:"No linked shipments. Upload or paste a list.",none:"No active customers in your scope.",missing:"Choose one customer below.",partial:"Check the customer, carrier, reference and type.",noCarrier:"No match. Check the customer or supply the carrier and type for new numbers.",unbound:"Unlinked",consent:"I checked these new references. Query without linking them.",newHint:"Check ownership. Existing references outside this selection will be rejected.",duplicate:"Ambiguous reference. Add carrier and type.",max:"Choose up to 60 records per batch.",
  label:"Reference",carrier:"Carrier",path:"Origin → destination",status:"Query result",event:"Movement",ref:"Type",amount:"items",all:"All",selected:"Selected",lookup:"Start tracking",pending:"Waiting",querying:"Tracking",processing:"In progress",updated:"Returned",retry:"Retry",refresh:"Get status",loaded:"returned",failed:"failed",cancelled:"Stopped",stopping:"Stopping",complete:"Completed",cancel:"Stop tracking",copy:"Copy summary",copied:"Copied",copyFail:"Copy failed. Select the results manually.",again:"Track another list",history:"Historical replay · not live",asOf:"As of",eta:"ETA",noStatus:"No status",noResult:"No details",err:"Request failed. Try again later.",taskBusy:"A tracking task is already running. Wait for it to finish first.",disconnect:"Progress unavailable. Refresh status without resubmitting.",invalid:"Check the carrier, type and reference.",sourceFail:"No valid response from the tracking provider.",check:"Review the list first.",stopped:"Skipped",count:"containers",noDate:"—",snapshot:"Recent records",
  noType:"Missing reference type",bookingOnly:"Booking no. required",draft:"Draft",other:"Unsupported by this channel",unsupported:"Some references cannot be tracked. See the reasons below.",found:"Checked",bkg:"Booking no.",bl:"Bill of lading",box:"Container no.",loading:"Loading customer shipments…",readOnly:"Query only · no import or publishing",repeatRun:"Track progress in this chat. Do not submit twice.",unknown:"Submission unconfirmed. Check task status before retrying.",taskError:"Cannot verify tracking task.",invalidScope:"Customer or records changed. Check them again.",refs:"Attached records",report:"Tracking summary",
 }
};

export function trackingIntent(text) {
 const q=text.normalize("NFKC").trim();
 if(/^(?:为什么|为何|怎么让|如何让|why )/i.test(q)&&!/[0-9]{4}/.test(q))return false;
 return /tracking|track (?:a |the )?(?:list|customer|shipment)|货踪|货物追踪|物流跟踪|跟踪|追踪|查运踪|查在途|查物流/i.test(q)
    || (/(查|查一下|看看|跟进|到哪)/.test(q) && /清单|这批货|这批单|在途货物|客户.*(?:票单|货物|物流|进度)/.test(q));
}
export const wantsAttached = q => /已选|所选|选中的|关联的|attached|selected/i.test(q);
export const wantsImport = q => /上传|粘贴|导入|这份清单|这张清单|excel|csv|xlsx|文件|upload|paste/i.test(q);
export const wantsSelectedClient = q => /所选客户|选中的客户|已选客户|selected customer/i.test(q);
export const wantsSummary = q => /^(?:请|帮我)?(?:汇总(?:一下)?|总结(?:一下)?|整理(?:一下)?|概括(?:一下)?)(?:这批|上次|刚才的|本次)?(?:货踪|查询)?(?:结果|情况|进度)?[。！!]?$/i.test(q.trim()) || /^(?:summarize|summarise)(?: the)?(?: results)?$/i.test(q.trim());

