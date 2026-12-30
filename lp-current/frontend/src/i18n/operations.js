// Only the fixed IDs in this catalog can appear on the action surface.
const labels={
 insights:["货物跟进分析","Shipment analysis"],stale:["超过三天未更新","Stale shipments"],arrivals:["本周预计到港","Arrivals this week"],
 etaChanges:["船期变化","ETA changes"],drafts:["未发布票单","Unpublished"],dailyReport:["今日异常日报","Daily issues"],
 allocateClients:["批量建客分票","Allocate to customers"],createShipment:["新建票单","New shipment"],editShipment:["修改票单","Edit shipment"],editClient:["维护客户","Edit client"],
 refreshJobs:["定时更新","Auto-refresh"],quoteAudit:["订舱询价记录","Booking audit"],
 today:["今日简报","Today"],customers:["客户名录","Customers"],customerBills:["客户票单","Customer shipments"],visibility:["客户能看到什么","Customer visibility"],
 recent:["最近票单","Recent shipments"],exceptions:["排查异常","Shipment issues"],unfinished:["未完成票单","Open shipments"],pending:["待匹配客户码","Unmatched client codes"],
 handovers:["交接记录","Handovers"],tracking:["清单货踪","Track a list"],summary:["汇总当前结果","Summarize"],issues:["只看异常","Filter issues"],
 notify:["拟客户通知","Draft an update"],export:["导出 Excel","Export Excel"],note:["添加备注","Add a note"],publish:["发布给客户","Publish"],
 unpublish:["收回发布","Withdraw"],assign:["分配票单","Assign shipments"],handover:["业务交接","Transfer a customer"],
 schedule:["查询船期","Sailing schedules"],seaPack:["海运装箱","Ocean packing"],railPack:["铁路装箱","Rail packing"],capabilities:["全部操作","All tools"],
 catalog:["服务目录","Service catalog"],tasks:["追踪任务","Tracking tasks"],announcements:["系统公告","Announcements"],newClient:["新建客户","New customer"],
 booking:["订舱平台 ↗","Booking ↗"],forecast:["航运预测 ↗","Market outlook ↗"],restore:["查看整批","Full list"],next:["下一页","Next page"],prev:["上一页","Previous page"]
};
export const toolGroups=[
 ["today","customers","customerBills","visibility","recent","exceptions","unfinished","tasks","insights","stale","arrivals","etaChanges","drafts","dailyReport"],
 ["tracking","assign","note","publish","unpublish","pending","handover","newClient","allocateClients","createShipment","editShipment","editClient"],
 ["summary","issues","notify","export","handovers","schedule","seaPack","railPack"],
 ["catalog","announcements","refreshJobs","quoteAudit","booking","forecast"]
];
// Keep clauses and negations aligned with AssistantInsightsController's server-side filters.
export const eventTerms={
  uncertain:/未|没|并非|不是|无|不再|尚待|预计|预报|计划|可能|风险|疑似|待确认|待核实|待定|是否|取消|解除|已恢复|[?？]|\b(not|no|never|without|pending|unconfirmed|unknown|planned|expected|estimated|possible|possibly|may|might|risk|resolved|released|cancelled|canceled)\b|n['’]t\b/i,
  arrived:/已到港|已抵港|已签收|已提货|还空箱|空箱已归还|\b(empty returned|discharged|delivered|arrived at destination)\b/i,
  empty:/还空箱|空箱已归还|\bempty returned\b/i,
  notArrived:/(未|没|没有)(到港|到达|抵港|到$)|\bnot (?:yet )?arrived\b/i,
  onTime:/未延误|没有延误|无延误|\b(not (?:yet )?delayed|no delay|on time)\b/i,
  incident:/查验|扣留|甩柜|运输异常|滞留|破损|\b(customs hold|damaged|exception|rolled over)\b/i,
  unknown:/^(unknown|n\/?a|null|none|—|-|暂无状态|暂无数据|无数据|未知|状态未知|未知状态|待确认|待核实|不详)$/i,
  pending:/^(pending update|not queried|待更新|未查询|尚未查询)$/i,
  clause:/[，,；;。\n]|\bbut\b/i
};
const chinese={
   inconsistent:"到港或延误证据不一致，需人工核对",
   noTimestamp:"缺少有效的记录时间，无法确认当前情况。",
   pastEta:"预计到港日已过，尚需核对实际到港记录。",
   archivedStatus:s=>"历史回放显示「"+s+"」，当前状态待核实",
   recordedStatus:(s,t)=>t+" 记录显示「"+s+"」",
   arrivalDate:t=>"记录的实际到港日为 "+t,
 restored:"已按当前权限重新读取历史票单，显示最新入库数据。",limit:"范围过大，请限定客户或日期，每次最多分析 2000 票。",confirmedLate:"确认延误",incident:"运输异常",staleReason:"超过更新期限",downloadPdf:"下载 PDF",toolTrace:"执行记录",rules:"本地规则",model:"模型建议",resolved:"实际步骤",files:"上传清单",drop:"松开以添加一份 Excel、图片或文本清单",single:"请一次添加一个清单文件。",undo:"已回到上一步的查询范围。已提交的业务变更保持不变。",noUndo:"没有可恢复的查询，已提交的变更需要人工处理。",cancelled:"已取消待确认的操作。",jumpOnly:"仅能打开原平台，未执行外部查询。",bookFail:"订舱平台当前未返回询价记录，请检查本机桥接配置或稍后重试。",snapshotTitle:"运输节点",
   trend:"近 7 日新增票单",
   snapshot:(ref,status,time)=>ref+" 最近一次记录"+(time?"在 "+time:"")+"，显示「"+status+"」。",
   emptyBack:"这条记录表示空箱已归还。收货人是否签收，还要看签收单。",
   historic:"这是历史回放，不能据此判断货物现在的位置。",
   missingNode:"还没有可核实的运输节点，建议先核对单号和船司，再重新查货踪。",
   lane:"运输路线", checkDate:"仅凭预计日期已过，无法确认实际延误。请核对到港记录和最新船期。",checkFail:"请先核对单号和船司，再重查失败的票。",checkMissing:"缺少节点的票可先补查货踪，暂不能判断为延误。",
   scopeInfo:(n,flagged,notes)=>"已核对 "+n+" 票，"+flagged+" 票需跟进。"+notes,
   groupsText:(key,count)=>key+" "+count+" 票",completeMsg:n=>"已检查 "+n+" 票，现有记录中未发现明确异常。",
   noNew:"没有找到可核实的运输节点。", visibilityAdvice:(n,total)=>"这个客户在货踪列表里能看到 "+n+" / "+total+" 票。",
   named:"指定客户", switchHint:"请选择要继续处理的客户。",
 title:"业务操作",choose:"选择客户",select:"选择",find:"搜索客户名称、登录名或客户码",change:"换一家",pick:"选择本次操作的客户。",missing:"没有找到唯一匹配的客户，请指定一家。",empty:"当前范围内没有记录。",noClients:"没有可选客户",selectFirst:"先选择一家客户或查询一批票单。",scope:"仅在当前账号权限内执行",read:"读取业务数据",running:"正在按你的要求处理",planning:"正在拆解业务步骤",using:"业务操作",stale:"客户或票单已变化，请重新查询。",denied:"当前账号没有这项操作权限。",blocked:"我没有执行这项操作。可从「全部操作」选择支持的业务。",failed:"本次操作未完成，请检查当前权限或稍后重试。",groups:["业务查询","客户与票单","分析与工具","更多服务"],ask:"可以直接说",demo:["帮我看看今天新增了多少票，有哪些异常需要跟进","看看这个客户有哪些票单，再检查客户能看到哪些","把这批货里有问题的筛出来，再拟一份客户通知","铁路装箱 20GP：标准托盘 120×100×115cm 8件 单重900kg 禁压"],
 plan:"处理步骤",all:"当前业务范围",readOnly:"本次仅查询",rows:n=>"共 "+n+" 条",slice:(a,b,t)=>"第 "+a+"–"+b+" 条，共 "+t+" 条",subset:"下方统计和导出仅覆盖当前页。",tracking:"本批货踪",follow:"可继续问这批货，也可以直接操作。",future:"查完后继续",waiting:"请先完成上方清单查询。",noRows:"这批没有可处理的记录。",clear:"清空范围",stopped:"本批未全部执行，未查的票不计为成功。",run:"继续处理",customer:"客户",user:"登录名",clientCode:"客户码",rep:"负责人",count:"关联票数",account:"账号",active:"启用",off:"停用",visible:"客户可见",hidden:"暂不可见",shipment:"票单",carrier:"船司",route:"起运港 → 目的港",status:"状态",reason:"待办原因",access:"客户列表",eta:"预计到港",date:"数据日期",published:"已发布",draft:"未发布",na:"暂无状态",unknown:"待核对",closedMenu:"货踪菜单未开通",notBound:"未分配",visibleOnly:"仅核对客户列表可见性，附件和跟踪详情需另行核实。",shipmentCount:"票单总数",newCount:"今日新增",updateCount:"今日更新",fileCount:"跟进文件",loginCount:"客户登录",messageCount:"消息",activeCount:"活跃客户",incomplete:"未完成",error:"查询失败",noStatus:"缺少运输状态",late:"已过预计到港日，未见到港记录",partial:"部分更新失败",notQueried:"未查询",ok:"有运输状态",unassigned:"未关联客户",noIssue:"已检查当前范围，没有发现失败、缺状态或到港日期异常。",detail:n=>"已核对 "+n+" 票。",warn:"缺数据不代表运输延误。",flagged:"需跟进",loading:"读取中",total:"本批票单",issued:"已识别",end:"操作已结束",details:"明细",unlinked:"待匹配",to:"接收人",from:"移交人",time:"时间",service:"服务",code:"编码",desc:"说明",task:"任务",messages:"公告",nothing:"暂无",draftOnly:"通知草稿 · 未发送",ready:"复制前请核对内容与接收人。",private:"请先选择同一家客户的已发布票单。未发布或未关联的记录不会写入客户通知。",skipped:n=>"已排除 "+n+" 票未发布或未授权的记录。",replay:"历史回放 · 非实时",copy:"复制草稿",copied:"已复制",copyFailed:"请手动选择并复制。",download:"下载 Excel",sheet:"业务清单",exportHint:"将当前结果导出到本机。",done:"已生成文件",only:"仅保留上方清单内的数据",unsupported:"未执行。请将不同业务拆开发送，再逐项核对。",multi:"先处理一家客户，避免混用票单。",confirm:"复核后再执行",newClientInfo:"在专用表单填写账号信息，密码不会进入聊天记录。",save:"确认新建",cancel:"取消",review:"请核对新客户资料",formFault:"资料不完整或账号重复，请检查后再提交。",created:"客户已新建",store:"保存为草稿",checkMatch:"请选择正确客户，核对后建立草稿关联。",already:"此票单已有客户关联，请前往票单管理核对。",cross:"未将不同客户的数据合并，请重新指定客户。",port:"起运港",dest:"目的港",depart:"离港",arrival:"到港",vessel:"船名 / 航次",search:"查船期",direct:"仅直达",noSailing:"所选区间暂无船期。",sailingFail:"船期数据暂不可用，未返回可核实的航次。",range:"请选择不同的港口和有效起止日期。",retry:"重新查询",preview:"只生成草稿，内容可编辑。",billMissing:"当前范围内没有找到这票。请核对客户或票号。",chooseOps:"直接选择操作，或把要求写在一起。",askMore:"我会继续用这批票单处理。",reviewed:"已核对",draftLabel:"草稿",disabled:"已停用",notifyIntro:"主题：货物跟进情况\n\n您好，以下是本次货物跟进情况。",notifyEnd:"如有新的运输节点，我们会继续跟进。",pendingStatus:"暂未获得可核实的新节点，待进一步确认",recorded:"记录日期",result:"查询结果",sheetPage:"本页",same:"沿用本批",noCustomer:"请先选择一个客户。",unresolved:"已停止，避免处理其他票单。",busy:"任务进行中",askClient:"继续使用这家客户",readAccess:"货踪菜单",deferred:"下面的操作需要你核对后继续。",copilot:"业务助手",view:"查看",updated:"更新",todayAdded:"今天新增的票单",
};
const english={
   inconsistent:"Conflicting evidence about arrival or delay. Manual review required.",
   noTimestamp:"No valid observation date is available. Current status is unverified.",
   pastEta:"The expected arrival date has passed. Actual arrival requires verification.",
   archivedStatus:s=>"Historical replay showed “"+s+"”. Current status is unverified.",
   recordedStatus:(s,t)=>"Recorded on "+t+" as “"+s+"”",
   arrivalDate:t=>"Recorded actual arrival on "+t,
 restored:"Restored the selection with current permissions and fresh LP data.",limit:"Narrow the query to at most 2,000 shipments.",confirmedLate:"Confirmed delay",incident:"Transport exception",staleReason:"Stale",downloadPdf:"Download PDF",toolTrace:"Execution log",rules:"Local rules",model:"Suggested",resolved:"Steps",files:"Upload list",drop:"Drop one spreadsheet, image or text list",single:"Attach one list at a time.",undo:"Previous selection restored. Saved changes remain.",noUndo:"No previous selection. Saved changes require manual handling.",cancelled:"Pending operation cancelled.",jumpOnly:"Opens the external platform. No query was run.",bookFail:"No response from the booking bridge. Check configuration or retry.",snapshotTitle:"Timeline",
   trend:"New shipments · 7 days",
   snapshot:(ref,status,time)=>ref+" · Last recorded"+(time?" on "+time:"")+": "+status+".",
   emptyBack:"The empty container was returned. Check the proof of delivery to confirm receipt.",
   historic:"This is a historical record, not a live location.", missingNode:"No verified event. Check the carrier and reference, then retry.",
   lane:"Route",checkDate:"A past ETA alone cannot confirm a delay. Verify actual arrival and sailing dates.",checkFail:"Check the references and carriers before retrying failed items.",checkMissing:"Missing events do not prove a delay. Track these shipments again.",
   scopeInfo:(n,f,notes)=>f+" of "+n+" shipments need attention. "+notes,
   groupsText:(key,n)=>key+" × "+n,completeMsg:n=>"No clear exception found in the "+n+" available records.",
   noNew:"No verified events.",visibilityAdvice:(n,t)=>"The customer can see "+n+" of "+t+" shipments.",
   named:"Customer", switchHint:"Choose a customer to continue.",
 title:"Business tools",choose:"Choose customer",select:"Select",find:"Name, login or client code",change:"Switch",pick:"Select the customer for this operation.",missing:"Select one customer to continue.",empty:"No matching records.",noClients:"No customers",selectFirst:"Select a customer or load shipments first.",scope:"Your current permissions apply",read:"Loading records",running:"Working on your request",planning:"Planning steps",using:"LP tools",stale:"Records changed. Refresh this list.",denied:"You lack permission for this operation.",blocked:"Nothing was executed. Choose an available tool.",failed:"Operation incomplete. Check your access or try again later.",groups:["Overview","Customers and shipments","Analysis and tools","More services"],ask:"Try asking",demo:["Show today's activity","Check customer visibility","Draft a customer update","Rail packing 20GP"],
 plan:"Steps",all:"Current scope",readOnly:"Read only",rows:n=>n+" records",slice:(a,b,t)=>a+"–"+b+" of "+t,subset:"Statistics and export cover this page only.",tracking:"Tracking batch",follow:"Ask about these results or choose an action.",future:"After tracking",waiting:"Complete the tracking request above first.",noRows:"No applicable records in this batch.",clear:"Clear scope",stopped:"Some items were not queried.",run:"Continue",customer:"Customer",user:"Login",clientCode:"Client code",rep:"Owner",count:"Shipments",account:"Account",active:"Active",off:"Disabled",visible:"Visible",hidden:"Hidden",shipment:"Reference",carrier:"Carrier",route:"Origin → destination",status:"Status",reason:"Needs attention",access:"Customer list",eta:"ETA",date:"As of",published:"Published",draft:"Unpublished",na:"No status",unknown:"Check",closedMenu:"Tracking access disabled",notBound:"Unassigned",visibleOnly:"Checks list visibility only, not attachments or shipment details.",shipmentCount:"Total shipments",newCount:"New today",updateCount:"Updated today",fileCount:"Follow-up files",loginCount:"Customer logins",messageCount:"Messages",activeCount:"Active customers",incomplete:"Open",error:"Query failed",noStatus:"Missing status",late:"ETA passed without recorded arrival",partial:"Partial refresh",notQueried:"Not queried",ok:"Status available",unassigned:"Unassigned",noIssue:"No failures, missing updates or ETA issues found.",detail:n=>"Checked "+n+" shipments.",warn:"Missing updates do not prove delays.",flagged:"Follow up",loading:"Loading",total:"Shipments",issued:"Recognized",end:"Finished",details:"Details",unlinked:"Pending",to:"To",from:"From",time:"Time",service:"Service",code:"Code",desc:"Description",task:"Task",messages:"Announcements",nothing:"None",draftOnly:"Draft · not sent",ready:"Check recipient and content before copying.",private:"Select published shipments for one customer. Hidden or unassigned items are excluded.",skipped:n=>n+" records excluded for visibility.",replay:"Historical replay · not live",copy:"Copy draft",copied:"Copied",copyFailed:"Select and copy manually.",download:"Download Excel",sheet:"Business list",exportHint:"Export the current results locally.",done:"File generated",only:"This list only",unsupported:"Split the request into individual operations.",multi:"Select one customer to avoid mixing records.",confirm:"Review before executing",newClientInfo:"Enter credentials only in the separate form.",save:"Confirm creation",cancel:"Cancel",review:"Review new customer",formFault:"Check required information and possible duplicate login.",created:"Customer created",store:"Save draft",checkMatch:"Choose the correct customer before linking a draft.",already:"This record has an assignment. Review in shipment management.",cross:"Select a single customer again.",port:"Origin",dest:"Destination",depart:"ETD",arrival:"ETA",vessel:"Vessel / voyage",search:"Search schedules",direct:"Direct only",noSailing:"No schedules for these dates.",sailingFail:"Schedule data not available.",range:"Choose different ports and valid dates.",retry:"Search again",preview:"Editable draft only.",billMissing:"No such shipment in this scope.",chooseOps:"Choose an action or describe several steps.",askMore:"Using this shipment selection.",reviewed:"Checked",draftLabel:"Draft",disabled:"Disabled",notifyIntro:"Subject: Shipment status update\n\nDear Customer,\n\nPlease find the latest available information below.",notifyEnd:"\nWe will let you know as soon as we receive a confirmed update.\n\nBest regards,\nLogistics Team",pendingStatus:"No confirmed update yet. Follow-up required.",recorded:"As of",result:"Result",sheetPage:"This page",same:"Current batch",noCustomer:"Choose one customer.",unresolved:"Stopped to avoid using unrelated records.",busy:"Running",askClient:"Use this customer",readAccess:"Tracking access",deferred:"Review the following actions to continue.",copilot:"Business assistant",view:"View",updated:"Updated",todayAdded:"New shipments today"
};
const names=i=>Object.fromEntries(Object.entries(labels).map(([key,v])=>[key,v[i]]));
export const deskCopy={zh:{...chinese,tools:names(0)},en:{...english,tools:names(1)}};

