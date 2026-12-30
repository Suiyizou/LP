import { trackingIntent } from "./customerTracking.js";
export const copilot = {
 zh:{
  newChat:"新对话",history:"历史对话",close:"关闭",title:"业务助手",today:"本次登录",clear:"删除对话",
  empty:"还没有历史对话",welcome:"你好，",ask:"今天想处理什么业务？",sub:"可以一次交代多步任务。修改票单或授权前，我会请你核对。",
  prompt:"例如，查这家客户的货踪，筛出异常，再拟一份通知…",follow:"继续提问，或补充业务要求…",send:"发送",stop:"停止生成",copy:"复制回答",copied:"已复制",retry:"重新提问",
  helper:"Enter 发送 · Shift + Enter 换行",privacy:"仅供内部使用，请勿输入密码、联系方式等敏感信息。",boot:"已关联票单，按下方顺序选择接收客户后，即可描述分配要求。",
  tickets:"关联票单",customers:"选择客户",selected:"已选",choose:"选择业务资料",open:"带入对话",apply:"添加到对话",reset:"清空",cancel:"取消",save:"保存",
  need:"先选要分配的票单，再按顺序选客户。每个字母代表一家客户，T1 起按参考号升序排列。",
  quick:[["批量分票","把多票货物分给不同客户"],["追踪进度","查看最近的票单与运输状态"],["客户权限","为什么客户看不到自己的货？"]],
  tools:["帮我把票单分给多家客户","查看最近的票单和货踪","怎么让不同客户只看到自己的货？"],
  noRow:"找不到这一票，请核对列表序号，或先关联票单。",detail:"这票货的跟踪记录",listTitle:"最近的票单",attachTitle:"本轮分票资料",show:"查看票单",list:"打开票单管理",attach:"选择分配范围",
  ready:"资料已更新。请核对票号和客户字母，再告诉我怎么分。",sample:"填入分票示例",change:"修改选择",notReady:"请先选择票单和客户。原指令保留在输入框，核对后重新发送。",
  updating:"正在查询业务资料",thinking:"正在整理回答",parsing:"正在核对分配关系",again:"生成已停止。",failed:"请求未完成，可稍后重试。",noRecords:"当前没有可显示的记录。",reload:"重试",latest:"只显示当前账号有权查看的票单记录。",viewOnly:"以下是系统保存的跟踪记录。点击单号查看详情，也可以追问「第四票到哪了？」",
  searchBills:"搜索当前页的单号、船司或港口",searchClients:"搜索名称、账号或客户码",max:"每次最多 20 票、8 家客户。",bad:"每家至少分到一票。请调整勾选范围。",untagged:"暂无跟踪状态",loading:"正在读取…",
  local:"本地助手",data:"LP 票单",rules:"本地校验",draft:"待核对",draftMessage:"已生成分配建议，尚未写入。可以继续说「把第二票改给 B」，或核对后预览。",
  swapped:"已按要求调整这一票，其他票保持不变。",invalidChange:"请核对票序与客户字母，每家至少保留一票。",incomplete:"请明确每票分给谁，不要重复或遗漏。",
  invalid:"没有可调整的分配建议。请先描述完整分配要求。",status:"跟踪状态",number:"票单 / 船司",target:"接收客户",recipient:"登录账号",progress:"进度",newScope:"重新选择后，原方案与预览会失效。",
  review:"核对分配",reviewHint:"逐票核对客户登录名和关联代理。预览 5 分钟内有效，聊天消息不能代替确认。",confirm:"确认分配",saveDraft:"确认保存草稿",
  publish:"同时发布", publishNote:"确认分配后，已开通追踪权限的客户及其关联代理立即可见。",draftNote:"客户和代理均看不到草稿。已发布或重复保存的票将使整批停止。",
  done:"已处理",units:"票",orgs:"家客户",released:"已发布",doneDraft:"已存为草稿",preview:"预览分配",readOnly:"只读记录",old:"历史方案已失效，请重新核对。",scopeChanged:"所选资料已变化，请重新选择。",noAction:"请在预览中点击确认按钮，聊天不会直接提交。",use:"使用这条指令",saved:"本次登录可切换对话。刷新后仅保留本标签页的票单范围，打开时重新鉴权。",track:"查看货踪",link:"打开资料",replace:"已调整",fresh:"清空选择",msg:"对话消息",question:"我",page:"页",prev:"上一页",next:"下一页",assistant:"业务助手",
 },
 en:{
  newChat:"New chat",history:"Conversations",close:"Close",title:"Business assistant",today:"This session",clear:"Delete conversation",empty:"No conversations yet",welcome:"Hello, ",ask:"What can I help with?",sub:"Give me several steps at once. Review changes to shipments and customer access before saving.",
  prompt:"Ask a question or describe a task…",follow:"Continue the conversation…",send:"Send",stop:"Stop",copy:"Copy reply",copied:"Copied",retry:"Ask again",helper:"Enter to send · Shift + Enter for a new line",privacy:"Internal use only. Keep passwords and contact details out of the chat.",boot:"Shipments attached. Choose customers in order, then tell me how to assign them.",
  tickets:"Shipments",customers:"Customers",selected:"Selected",choose:"Choose records",open:"Open in chat",apply:"Add to chat",reset:"Clear",cancel:"Cancel",save:"Save",need:"Choose shipments and customers. T1 starts in reference order. Letters follow the order you select customers.",
  quick:[["Assign shipments","Group shipments by customer"],["Track shipments","Review saved tracking updates"],["Customer access","Resolve missing shipments"]], tools:["Assign shipments","Show recent shipments","How can customers see only their own shipments?"],
  noRow:"Check the row number or attach shipments first.",detail:"Tracking record",listTitle:"Recent shipments",attachTitle:"Current selection",show:"View shipments",list:"Shipment list",attach:"Choose records",ready:"Check references and aliases before sending allocation instructions.",sample:"Use sample allocation",change:"Edit selection",notReady:"Select shipments and customers before sending this instruction again.",
  updating:"Loading records",thinking:"Preparing an answer",parsing:"Checking assignments",again:"Generation stopped.",failed:"Request failed. Please try again.",noRecords:"No records to display.",reload:"Retry",latest:"Only records within your access scope are shown.",viewOnly:"These are saved tracking snapshots. Open any reference for details.",
  searchBills:"Search this page by reference, carrier or port",searchClients:"Name, login or customer code",max:"Up to 20 shipments and 8 customers.",bad:"Choose at least one shipment per customer.",untagged:"No tracking update",loading:"Loading…",
  local:"Local assistant",data:"LP records",rules:"Local checks",draft:"Review required",draftMessage:"Nothing has been saved. Ask to change a recipient or review the plan before confirming.",
  swapped:"One shipment changed. The others remain as before.",invalidChange:"Check the row and recipient. Keep one shipment per customer.",incomplete:"Name one recipient per shipment with no duplicates.",
  invalid:"Create a complete allocation first.",status:"Tracking status",number:"Reference / carrier",target:"Recipient",recipient:"Login",progress:"Progress",newScope:"New selections invalidate prior previews.",
  review:"Review assignments",reviewHint:"Check the customer login and linked agent for every row. Previews expire in five minutes. A message cannot submit the plan.",confirm:"Confirm assignment",saveDraft:"Confirm draft",
  publish:"Publish now",publishNote:"Customers and linked agents with tracking access can see published shipments.",draftNote:"Drafts stay hidden from customers and agents. A repeat save or an existing publication stops the batch.",done:"Processed",units:"shipments",orgs:"customers",released:"Published",doneDraft:"Saved as draft",preview:"Preview",readOnly:"Previous plan",old:"Preview expired. Review again.",scopeChanged:"Records changed. Reselect records.",noAction:"Use the confirmation button on the review screen. Chat cannot submit changes.",use:"Reuse instruction",saved:"Reloading restores shipment selections only, after access checks.",track:"Track shipments",link:"Open records",replace:"Revised",fresh:"Clear selection",msg:"Conversation",question:"You",page:"page",prev:"Previous",next:"Next",assistant:"Business assistant"
 }
};
export const letter = i => String.fromCharCode(65 + i);
export const bill = row => row.referenceNo || row.originalBillOfLading || row.forwarderJobNumber || row.shipmentId;
export function allocationExample(tickets, clients, locale = "zh") {
 const english = locale.startsWith("en");
 if (!clients.length || tickets.length < clients.length) return "";
 return clients.map((_,i) => {
   const a=Math.floor(i*tickets.length/clients.length)+1;
   const b=Math.floor((i+1)*tickets.length/clients.length);
   return "T"+a + (a===b ? "" : (b===a+1?"、T":"-T")+b) + (english ? " → " : " 给 ") + letter(i);
 }).join(english ? ", " : "，");
}
export function classify(input) {
 const s=input.normalize("NFKC").trim().replace(/[。.!！]$/,"");
 const adjustment=s.match(/^(?:请|帮我)?(?:把|将)?\s*(?:T|第)?([1-9]|1[0-9]|20|[一二三四五六七八九十])\s*(?:票单?|条|件)?\s*(?:改分给|改回|改为|调整为|换给|改给|转给|改成|换成|改到|换到)\s*(?:客户)?\s*([A-H])$/i);
 if(adjustment)return {kind:"adjust",index:(Number(adjustment[1])||"零一二三四五六七八九十".indexOf(adjustment[1]))-1,owner:adjustment[2].toUpperCase().charCodeAt(0)-65};
 const one=s.match(/^(?:请|帮我|再|想)?(?:查看|看下|看看|查一下|查查|查询|追踪|跟踪|查|看)?\s*(T|第)\s*(20|1\d|[1-9]|[一二三四五六七八九十])\s*(?:票单?|条|这票|的)?(?:货物|货)?(?:的)?(?:跟踪状态|货踪|进度|运输进度|状态|详情|到哪了|到哪里了|怎么样了)?[?？]?$/i);
 if(one)return {kind:"detail",row:(Number(one[2])||"零一二三四五六七八九十".indexOf(one[2]))-1,alias:one[1].toUpperCase()==="T"};
 if(/^(请|帮我)?(确认|执行|发布|提交|保存|同意|继续执行|直接发布|确认分配|确认分配并发布|确认发布)(吧|方案)?$/i.test(s)) return {kind:"confirm"};
 if(/^(查看|查询|显示|列出|看看|查一下|帮我查|帮我看|跟踪|追踪)?(最近的?|最新的?|我(的)?|全部)?(货物追踪|票单|货踪|运输|物流|单子)(和货踪|情况|记录|列表|进度|状态)?$|^show recent shipments$/i.test(s))return {kind:"list"};
 if(trackingIntent(s))return {kind:"tracking"};
 if(/^(批量分票|分配票单|帮我把票单分给多家客户|assign shipments)$/i.test(s)) return {kind:"select"};
 if(/(?:T\s*\d|第.{1,5}票|前.{1,3}票|最后.{1,3}票|后.{1,3}票)/i.test(s) && /[A-H](?![a-z0-9])/i.test(s) && /给|分配|改|归|绑定|:|->|→|=/i.test(s))return {kind:"allocation"};
 return {kind:"chat"};
}
export function maskInput(s,rows,clients) {
 const pairs=[];
 rows.forEach((v,i)=>[v.referenceNo,v.originalBillOfLading,v.forwarderJobNumber,v.shipmentId,v.containerNumber].forEach(x=>pairs.push([x,"T"+(i+1)])));
 clients.forEach((v,i)=>[v.displayName,v.username,v.clientCode,v.id].forEach(x=>pairs.push([x,letter(i)])));
 for(const [token,alias] of pairs.filter(p=>typeof p[0]==="string"&&p[0].length>1).sort((a,b)=>b[0].length-a[0].length))s=s.replaceAll(token,alias);
 return s;
}
