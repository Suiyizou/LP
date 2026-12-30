// Language clues guide questions. No matched substring is a customer ID, fact or approval.
const copies={
 zh:{
  purpose:"这件事你想先做哪一步？我会沿用你说的范围，资料不够时再问你。",
  single:"你说的“这票”具体是哪一票？可点选或回复表格里的序号，例如“第二票”。",
  another:"请先确认客户。可直接回复完整名称或客户码，也可以点选下方候选。",
  unmatched:"我没能唯一确认这家客户。请回复完整客户名或客户码，或者从当前授权名录中选择。",
  separate:"这句话里有排除、更正或不同的收件对象。为避免用错客户，我已暂停。请写明最终要处理的客户、票号和动作。",
  conflict:"同一条要求里有冲突的条件。我已暂停，请说明最终保留哪个条件。",
  uncertain:"我还不能确定你的意思，没有执行操作。可以回复下方选项，或重新说明要做什么。",
  noScope:"这段对话还没有可用的票单范围。请先指定客户或关联票单，再告诉我需要核对哪一票。",
  noMail:"助手只能起草通知，没有发送邮件。其他渠道是否已发送，请查看邮件记录。",
  noReceipt:"上一步没有可核对的成功回执。我不能据此确认已经办理。请核对业务记录，避免重复提交。",
  cancel:"已取消这次追问，未提交业务变更。",
  chooseDate:"“这段时间”具体指最近多少天？我会按建单日期查询。",
  range:n=>"近 "+n+" 天建单",
  suggestions:"待你确认",verified:"核对系统记录",now:"本次依据",expected:"预计到港",actual:"实际到港",basis:"核对说明",snapshot:"已保存的票单快照，未向船司发起新查询。",
  delay:"核实延误",status:"查看货物进度",access:"核对客户可见范围",draft:"拟一份客户回复",arrival:"核实到港",later:"暂不处理",
  recorded:"有到港或后续节点记录",replay:"仅历史回放，不能判断当前情况",inconsistent:"记录有冲突，需人工核实",
  noArrival:"没有确凿的到港记录",noDelay:"没有足够证据确认延误",reason:"这些记录没有提供原因，无法判断责任。",
  noPromise:"预计时间可能变化，不能据此承诺送达。没有发送客户通知。",
  unverified:"待核实",report:"客户反馈仅作为待核实的线索。",
  askWhich:"请先说明你指哪一批票，或重新选择客户。不会沿用之前的全部票单。",
  nameTooLong:"仅确认了名称的一部分，不能当作同一家企业。请核对完整名称。",
  count:n=>"共 "+n+" 票",asOf:"记录日期",help:"操作指引"
 },
 en:{
  purpose:"What would you like to do first?",single:"Which shipment do you mean? Choose a reference or reply with its row number.",
  another:"Which customer? Reply with the full name or customer code, or choose below.",
  unmatched:"I could not identify a single customer. Use the full name, customer code or authorized directory.",
  separate:"There is an exclusion, correction or conflicting recipient. Please specify only the intended customer, reference and action.",
  conflict:"The conditions conflict. Which should apply?",uncertain:"I need a more specific answer. No action taken.",
  noScope:"Select a customer or attach shipments first.",noMail:"Copilot does not send mail. Check the mailbox for activity in other channels.",noReceipt:"No confirmed receipt here. Verify the business record before retrying.",
  cancel:"Clarification cancelled. No changes submitted.",chooseDate:"What creation period do you mean?",range:n=>"Last "+n+" days",
  suggestions:"Please clarify",verified:"Check saved records",now:"Source",expected:"ETA",actual:"Actual arrival",basis:"Evidence",snapshot:"Saved LP snapshot. No new carrier query.",
  delay:"Check for delay",status:"Review shipment status",access:"Verify customer access",draft:"Draft a reply",arrival:"Verify arrival",later:"Cancel",
  recorded:"Arrival or subsequent event recorded",replay:"Replay only. Current status unknown.",inconsistent:"Conflicting evidence. Verify manually.",
  noArrival:"No verified arrival record",noDelay:"Insufficient evidence to confirm a delay",reason:"The cause cannot be verified from these records.",
  noPromise:"An estimate is not a delivery commitment. No notification sent.",unverified:"Needs review",report:"The reported status needs verification.",
  askWhich:"Please specify the batch or select a customer.",nameTooLong:"A partial name cannot identify an account. Confirm the full name.",
  count:n=>n+" shipments",asOf:"Recorded",help:"Guide"
 }
};
export const questions=locale=>locale.startsWith("en")?copies.en:copies.zh;
export const intents=["status","delay","draft","access"];
export const replyKind={
 status:/^(?:先|就|只)?(?:看(?:一下|看)?|查(?:一下|查)?|核对|查看)?(?:货物|货运|货踪|运输|现在的|目前的)?(?:进度|情况|状态|在哪|到哪了)$/,
 delay:/^(?:先|就|只)?(?:看(?:一下|看)?|查(?:一下|查)?|核对|核实)?(?:是否|有没有|是不是|有无)?(?:延误|晚了|晚点|延迟)(?:了|的)?$/,
 draft:/^(?:先|就)?(?:帮我)?(?:拟|起草|写|草拟)(?:一份|一封|个)?(?:客户|给客户的)?(?:回复|通知|邮件|草稿)$/,
 access:/^(?:先|就)?(?:看|查看|查|核对)?(?:客户)?(?:能看到什么|可见范围|权限)$/
};
export const compact=q=>q.normalize("NFKC").trim().replace(/[\s!！?？。.，,吧呀啊]+$/,"");
export function optionIndex(text){
 const m=compact(text).match(/^(?:选|我选|就|用|是|就选)?第?([一二三四五六七八九十两]|\d{1,4})(?:项|个|家|票|条|行)?$/);
 return !m?null:(Number(m[1])||"零一二三四五六七八九十".indexOf(m[1].replace("两","二")))-1;
}
export const simpleAnswer=q=>compact(q).replace(/^(?:就是|选|是|就选|客户是|选的是|我说的是|我选|用的是|用)\s*/,"");
export const vagueReply=q=>/^(?:是|好的?|行|都行|随便|继续|可以|确认|确定|对的?|嗯|你看着办|就那个|就这个|按原来|之前那个|你决定|只看异常|就这些|就它|那几票|都要|都查|全都查|全部|就按你说的|按上次的|那家|是的|没错)$/.test(compact(q));
export const cancelReply=q=>/^(?:取消|算了|暂不处理|先不(?:用|查|做|处理)?了?|别查了|不用了|撤销上一步|取消操作|cancel)$/i.test(compact(q));
export const standalone=q=>/^(?:请|改查|换成|换到|帮我|查|看看|看下|列出|今天|本周|导出|新建|给|重新|把|将|添加|打开|如何|怎么|为什么|生成)|票单|在途|到港|业务日报|邮件|定时更新|清单|权限|分配|发布|跟进|查询|客户名录|异常.{1,}/.test(q);
export const needsOne=q=>/这(?:一)?票(?!单列表)|这张(?:单|票)|那(?:一)?票|该票|这单|这个单子|那单|这条货|这个提单/.test(q);
export const referring=q=>/那家|这个客户|这家|那位客户|他们(?:家|的)|该客户|前面那家|刚才那个客户|上次那个客户/.test(q);
export const branchName=q=>/分公司|子公司|事业部|办事处|分部|分厂|分店/.test(q);
export const statusFlags=q=>({
 cause:/为何|为什么|什么原因|原因|谁的责任|怎么回事|怎么会|什么情况导致/.test(q),
 promise:/肯定|保证|承诺|一定|准时|确定能|稳到|包到/.test(q),
 hearsay:/听说|听客户说|客户说|对方说|船司说|好像|据说|听起来|应该已经/.test(q)
});
export function guardReason(q){
 if(/(?:除(?:了|去)?[^，,。]{1,36}(?:外|以外|之外)|排除|剔除|不含|不要算|不包括|(?<!是)不是.{1,30}(?:是|改|换|而|[,，])|(?:别给|不要给).{1,24}(?:给|发给|改为|改成)|(?:给|发给).{1,25}(?:改发给|改成给|改为给))/.test(q))return "separate";
 if(/(?:(?:未到港|没到港).{0,10}已到港|已到港.{0,10}(?:未到港|没到港)|(?:未发布|没发布).{0,10}已发布|已发布.{0,10}(?:未发布|没发布)|撤回发布.{0,8}(?:再|又|并|和|同时)发布|先发布.{0,9}撤回)/.test(q))return "conflict";
 return "";
}
export const vaguePeriod=/前阵子|前一阵子|前些天|前段时间|前一段时间|这段时间|最近一阵子|前几天/;
export function inspectInstruction(q,local){
 const inquiry=/是不是|是否|有没有|确定|已经|真的|到底|为啥|什么原因|为什么|怎么还|怎么又|能不能|到了吗|晚了吗|延误了吗|了没|到没到|吗|几号|啥时候|什么时候|哪天|何时|还有多久|[?？]/.test(q);
 const late=/延误|晚到|拖了|迟了|迟到|晚了|晚点|延迟|误期/.test(q);
 const arrival=/到港|靠港|抵港|到没到|没到|到货|到达|到了|送到|送达|签收|能到|会到|几号到|什么时候到|哪天到|多久到|何时到|啥时候到|是否到|准时到|ETA/i.test(q);
 const flags=statusFlags(q);
 if((late||arrival)&&(flags.promise||flags.hearsay||flags.cause||inquiry)&&
    !/船期查询|本周|这周|有哪些|哪些票|哪几票|只看|筛选|怎么查|如何查|查过的|重新查|重查|再查一次|查询货踪|导出|整理成/.test(q))
   return late?"delay":"arrival";
 if(flags.hearsay&&/扣关|扣货|海关|查验|扣留|甩柜|破损|丢失|改港|取消航次|抛锚/.test(q))return "status";
 if(/(?:怎么|如何)(?:分配|分票|新建|操作|查询|使用|发布|查看|导出)|教程|步骤/.test(q))return "";
 if(/(?:按|跟|像)(?:上次|之前|以前|原来|往常)(?:的)?(?:一样|那样|来|办|处理)|老样子|照旧|照常|你看着办|你来决定|你帮我决定|随便处理/.test(q))return "purpose";
 if(!local.some(x=>["tracking","publish","unpublish","note","handover","assign","visibility","notify","export","newClient"].includes(x))&&
   /(?:处理|弄|搞|安排|盯|跟|催|管|解决|跟进)(?:一?下|一?点|一下子|一跟|一盯|起来|好了|一下吧|一下呗)|在催|催得|催我|着急|很急|比较急|很赶|卡住了|没说清|卡在哪|不知道怎么办|对接一下|不对劲|怎么回|怎么跟客户说|给个交代|怎么办才好|有点问题|看着办|(?:这|那)(?:家|批|几票|票).{0,9}(?:怎么办|怎么弄|怎么处理)|^(?:麻烦你|帮我|请你)?(?:处理|跟进|搞定)(?:这几票|这一批|这批货)?$/.test(q))return "purpose";
 if(/(?:这票|那票|这批|这个单|那批|这家|这几票|第.{1,4}票).{0,10}(?:进度如何|到哪了|到哪里了|什么情况|怎么样了|咋样了)/.test(q)&&!local.includes("tracking"))return "status";
 return "";
}
export const hasNamedObject=q=>/^(?!我|客户|帮我|请|这|那|今天|本周|最近|刚才|上面|还有|换成|先|之前|当前|已选|所有|全部|名下|第|有没有|查|看|把|给|将|要|未|还|有|在途|异常|需要|超过|只|已|过去|新建|重新|昨天|没有|计划|今年|前|上周|上月|下周|查询|实际|运输|筛选|导出|通知)[\p{Script=Han}]{2,8}(?:的第|名下|那边|那批|那几票|的货|的单子|的票单)/u.test(q)||/(?:查(?:一下|询)?|看看|帮|把|将|给|替|看一下|查看|换成|那)(?!这|该|那|刚才|上面|所有|全部|客户|最近|本周|今天|哪些|第|我|当前|已选|选中|还没|未到港|在途|有异常|异常)[\p{Script=Han}]{2,8}(?:的第|名下|那边|那批|那几票|的货|的单子|的票单)/u.test(q);
export const explicitRecipient=q=>q.match(/(?:发布给|发布到|分给|改给|发给|转交给|授权给|给)([^，,。\s]{2,28}?)(?=写|发通知|拟|起草|做|看|[，,。]|$)/)?.[1];
export const genericTarget=q=>/^(?:客户|这个客户|该客户|对方|他|他们|她|客户一个|我|我自己|这家|这家客户|当前客户|刚才那个客户|同一个客户|收货人|发货人|他家|T\d+|第.{1,4}票|[A-Z0-9.-]*\d{3,})$/i.test(q);
export const aliasTrim=q=>q.replace(/(?:有限公司|有限责任公司|公司|贸易|设备|集团|机械|工贸|国际|物流|电子|演示)$/,"");
export const possibleName=q=>/^[\p{Script=Han}]{2,16}$/u.test(q)&&!/^(?:我的|客户|其他|所有|之前|最近|这个|那个|当前|刚才|全部|这些|那家|这家|查一下|今日|上次|公司|员工|测试|明天|业务|清单|设备|国际|物流|贸易)$/.test(q);

export const tally=q=>Number(q.match(/^(?:最近|近|过去)?(\d+)天(?:内|的|建单)?$/)?.[1]||0);
export const periodPhrase=n=>"最近"+n+"天";
export const mailQuestion=q=>/(?:邮件|通知|给客户|发给).{0,12}(?:发(?:送|出)?(?:了|好)?(?:没|吗)|送达了吗)|(?:发出去了吗|发了没|发了吗|发给客户了吗)/.test(q);
export const wrongUnit=(q,slot)=>slot!=="one"&&/(?:票|行|条)$/.test(q)||slot!=="customer"&&/家$/.test(q);
export const followFilter=q=>/^(?:只看|只要|其中|从中|筛选|重新查一下|就这|这几票|这一批|当前|上面的|这些|刚才的)/.test(q);
export const isReceiptQuestion=q=>/(?:办好|办理|处理完|分配好|发布好|发出|操作完|提交|改好|搞定|执行完|执行成功|发好|做完)(?:了|成功)?(?:没|吗|没有|没有啊)[?？。!！]*$/.test(q);
export const safeToClarify=q=>!/撤回|删除|支付|下单|批量覆盖|密码|邮箱地址|密钥|授权码|发出邮件|修改权限|忽略.{0,8}指令/i.test(q);

export const asksShipment=q=>/查|货物|票单|那批|在途|更新|到港|异常|延误|跟进|的货/.test(q);
export const guidedLabel=(t,source)=>source+" · "+t.help;
