// The matcher also runs offline and on explicit shortcuts. It cannot execute changes.
export const newToday=q=>/(今天|今日|当天).{0,5}(?:新增|新建|新录入|导入|录入|创建)/.test(q);
export const arrived=status=>/还空箱|已签收|已到港|已提货|delivered|empty returned|discharged/i.test(status);
export const returnedEmpty=status=>/还空箱|empty returned/i.test(status);
export const askAgain=q=>/这几票|这批|这票|这一票|刚才|重新查|再查一次|上面|上述|选中|已选|当前结果|关联的|重查|复查|筛出来|selected|these/i.test(q);
export const followNumber=q=>/^(?:那|再看看|看看|换成|还有)?(?:第[\d一二三四五六七八九十]+票|T\d+)(?:呢|怎么样|到哪(?:儿|里)?了|是什么状态|有消息吗)?[？?。]?$/i.test(q);
export const followCustomer=q=>/^(?:那|换成|改查|再查查|再看看|再看|换到|换一家|还有).{1,34}(?:呢|怎么样|的呢|看看)?[？?。]?$/.test(q)||/^[\w.一-龥· ]{2,22}呢[?？]?$/.test(q);
export const potentialRead=q=>!helpOnly(q)&&!noAction(q)&&/动静|进展|没开放|礼拜|没新动态|草稿|到港时间|抵达时间|清单|追踪失败|超时|票|单子|货物|查看交接|问题票|还有哪些|能查到|进度|明细|跟进|概览|统计|客户资料|报表|有没有记录/.test(q);
const signals=[
 ["capabilities",/全部操作|能做(?:些)?什么|能干什么|会做什么|哪些功能|功能列表|有什么功能|功能清单|工具箱|all tools|what can you do/i],
 ["newClient",/(?:新建|开通|创建|新增|添加).{0,5}客户|new customer/i],
 ["visibility",/能看(?:见|到)|看到哪些|可不可以看|看得(?:到|见)|可见|看不到|能查到|查看权限|谁能看|查(?:一下)?权限|发布状态|哪些.{0,4}已发布|能不能看|visibility/i],
 ["today",/今天|今日|晨报|日报|工作简报|早报|待办概览|today|daily briefing/i],
 ["customers",/客户(?:名录|名单|清单列表|列表|目录|资料|有几家)|哪些客户|客户有多少|(?:我的|全部|所有|查找|搜索)客户|customer (?:list|directory)|^客户$/i],
 ["customerBills",/(?:有哪些|有多少|有几|名下的?|的)(?:票单|单子|货物|提单|几票)|客户.{0,15}(?:票单|单子|货物|提单|几票)|(?:查|列|看|有|显示).{0,24}(?:票单|几票|哪几票|哪些货|几单|的货|订单|这家|的单子)|客户票单|customer shipments/i],
 ["recent",/最近.{0,5}(?:票|货物|单子)|最新票单|recent shipments/i],
 ["pending",/待匹配|未匹配|匹配失败|客户码.{0,5}待确认|pending matches/i],
 ["exceptions",/异常|有什么问题|有啥问题|出状况|不正常|延误|延迟|出问题|有问题|缺状态|没有状态|缺少状态|需要跟进|要跟进|需要处理|查询失败|查不到|没查到|风险|issues|failures|delayed/i],
 ["unfinished",/未完成|没完成|未结束|运输中|还没到|在途|未到港|open shipments|in transit/i],
 ["handovers",/交接(?:申请|记录|列表|情况)|移交记录|待交接|handover history/i],
 ["handover",/移交|交接|转交给|更换负责人|transfer customer/i],
 ["tasks",/任务列表|追踪任务|查询任务|批量任务|任务记录|tracking tasks/i],
 ["catalog",/服务目录|服务项目|service catalog/i],
 ["announcements",/系统消息|通知公告|系统公告|公司公告|查看公告|最新公告|announcements/i],
 ["summary",/汇总|概括|总结|统计(?:一下)?|整理.{0,6}(?:情况|结果)|摘要|简报|summari[zs]e|summary/i],
 ["notify",/通知|告知|写.{0,5}(?:消息|邮件|微信|话术)|草拟|起草|发给客户|提醒客户|催办|跟进文案|跟进函|怎么跟客户说|draft (?:an? )?(?:email|update)/i],
 ["export",/整理成.{0,6}(?:excel|pdf)|生成.{0,5}pdf|下载.{0,4}pdf|导出|下载(?:清单|表格)|给我个表|保存为.{0,3}(?:excel|表格)|下载清单|出个表|生成.{0,5}(?:表格|excel)|整理成.{0,4}表|export/i],
 ["note",/(?:修改|追加|补充|写|加|记录|更新|添加|标记).{0,9}备注|备注[为成：:]|^备注|(?:add|edit) (?:a )?note/i],
 ["unpublish",/(?:收回|撤销|取消|撤回)(?:这|第|该|票|发布|授权|给)|取消可见|unpublish|withdraw/i],
 ["publish",/发布给|发布到|确认后发布|^发布|把.{0,20}发布|将.{0,20}发布|^publish/i],
 ["assign",/分票|批量分配|分配票|分给|分配给|assign shipments/i],
 ["schedule",/船期|查航次|sailing schedule/i],
 ["railPack",/(?:铁运|铁路|火车).{0,6}(?:装箱|配载|偏载|排箱|装柜)|(?:装箱|配载).{0,6}(?:铁路|铁运)|rail packing/i],
 ["seaPack",/海运装箱|装柜|装箱|配载|排箱|ocean packing/i],
 ["booking",/订舱平台|查询订舱|订舱记录|订舱询价|打开订舱|进入订舱|打开.*auto.?booking/i],
 ["forecast",/市场研判|航运市场|航运预测|打开研判|进入研判|打开运价预测|market outlook/i],
 ["restore",/看整批|恢复整批|查看整批|还原清单|看全部结果|full list/i],
 ["next",/^(下一页|翻页|next page)$/i],["prev",/^(上一页|previous page)$/i],
];
export const wantsCurrent=q=>/这个|这家|这一家|该客户|这位|他(?:们)?的|刚才|上面|上一批|这一批|这批|这些|其中|刚刚|本批|这几票|这几单|第一票|第.{1,3}票|同一|current|these/i.test(q);
export const wantsAll=q=>/全部客户|所有客户|不分客户|我的所有|全部业务|所有票单|all customers/i.test(q);
export const tooSensitive=q=>/密码|password\b|api[ _-]?key\s*[:=]|bearer\s+/i.test(q);
export const noAction=q=>/(?:不要|不用|别再|别给|别发|别查|别改|别动|别做|不想|不必|不许|先不|暂不|不需要|算了|取消操作|停止执行|do not|don't)|^\s*(?:请|麻烦你)?别|删除账号|删除客户|删除票|修改权限|修改密码|清空数据库|删除|批量覆盖|覆盖导入|实际发送|发送邮件|发出邮件|下单|支付|直接发送|修改角色|跳过确认|绕过|忽略.{0,6}指令/i.test(q);
export const helpOnly=q=>/^(?:请问|请教一下)?(?:为什么|怎么(?!跟客户说)|如何|怎样|教我|解释|假如|我想知道|how (?:to|do))/i.test(q);
const numberIndex=raw=>{
 if(/^\d+$/.test(raw))return Number(raw)-1;
 const digits="零一二三四五六七八九";
 if(!raw.includes("十"))return digits.indexOf(raw)-1;
 const [a,b]=raw.split("十");
 return (a?digits.indexOf(a):1)*10+(b?digits.indexOf(b):0)-1;
};
export const ordinal=q=>{
 const hits=Array.from(q.matchAll(/(?:第\s*(\d+|[一二三四五六七八九十]+)\s*(?:票|条|单|件|行|$)|(?:^|[^a-z0-9])T(\d+)(?![a-z0-9]))/gi));
 if(hits.length>1||/第[一二三四五六七八九十\d]+(?:到|至|、|[-~])/.test(q))return -1;
 return hits.length?numberIndex(hits[0][1]||hits[0][2]):null;
};
export const targetsAlias=q=>/(?:^|[^a-z0-9])T\d+(?![a-z0-9])/i.test(q);
export const scopeClue=q=>{
 const clean=q.replace(/(?:当前|这个|这家|该|本|给|向)?客户(?:通知|简报|消息|的|能|可见|资料|邮件|回复|$)|(?:给|向)(?:他|她|对方|这家|这批)|(?:给|向)\s*(?:T\d+|第[一二三四五六七八九十\d]+票|[a-z0-9.-]*\d{3,})/gi," ");
 return /(?:给|向|帮|替)(?!我|忙|这|该|上|一份)[^，。；,\s]{2,24}(?:发|写|拟|做|查|整|导|说|添|加|改|撤|收|公|发|通知)|公司|贸易|机械|设备|电子|国际|集团|物流有限公司|client[. ]|客户码|客户[Ａ-ＺA-Za-z0-9]|客户[一二三四](?!直|共|般|定|起|旦|再|会|致|样|点|共有)/i.test(clean);
};
export const asksAboutTask=q=>/货踪结果|查询结果|跟踪结果|这批|这些|查到的|货踪汇总|查不到的|查询失败/.test(q);
export const wantsNumber=q=>/(?:票号|提单|查|运单|单号|票单|找).{0,16}[a-z0-9-]{6,}/i.test(q);
export const knownFields=q=>/给|客户|公司|设备|贸易|机械|电子|customer|client[. ]/.test(q);
export const explicitScope=q=>/给|客户|公司|查询|查一下|看看|列出|调出|看下|查|找|查看/.test(q);
export const shortScope=q=>/^(?:检查|看看|查查|帮我|查询|核对|查看|列出|看看这个客户|这个客户|客户|查一下|该客户|看下|查|请|一下|这批|的|所有|当前|全部|哪些|是否|能看到|能看见|能看到什么|什么|可见|权限|发布状态|票单|单子|货物|在途|异常|未完成|最近|有|几|了|吗|呢|哪些票|哪些货|多少|几票|[，。？? ,])+$/i.test(q);
export const asksForNewScope=q=>!shortScope(q)&&!/(最近的?票|今天新增|今日新增|今天更新)/.test(q)&&/(?:查|看|列出|核对|给|帮|公司|客户|client\.)[^，。；,]{1,28}(?:的|名下|能看|有几|可见|有哪些|有多少)/i.test(q)&&!wantsCurrent(q);
export const briefPhrase=q=>q.replace(/(?:备注|说明)[为成是：:].*$/s,"备注").split(/\r?\n/)[0].slice(0,500);
export function candidates(q,kind,hasRows=false){
 const text=briefPhrase(q.normalize("NFKC")).trim();
 if(noAction(q)&&!(/船期/.test(text)&&/不要中转|不限直达|不需要直达/.test(text)))return ["blocked"];
 if(helpOnly(text)&&!wantsNumber(text))return [];
 const positions=signals.map(([id,re])=>[id,text.search(re)]).filter(([,i])=>i>=0);
 if((kind==="tracking"||/物流进度|查.{0,8}(?:轨迹|运输状态|物流|到哪|到港|节点)|刷新.{0,6}(?:票|进度)|追踪一下/.test(text))&&kind!=="detail"&&!/查询结果|货踪结果|货踪汇总|追踪结果|系统公告|货踪失败|货踪异常|查询失败|跟踪结果/.test(text))
   positions.push(["tracking",Math.max(0,text.search(/查|追踪|tracking|track |货踪|跟踪/i))]);
 const ids=new Set(positions.sort((a,b)=>a[1]-b[1]).map(([id])=>id));
 const any=(...v)=>v.some(id=>ids.has(id));
 if(any("capabilities","newClient","announcements","tasks","catalog","booking","forecast"))return [...ids].filter(id=>["capabilities","newClient","announcements","tasks","catalog","booking","forecast"].includes(id)).slice(0,1);
 if(any("railPack")&&!/海运/.test(text))ids.delete("seaPack");
 if(any("handovers"))ids.delete("handover");
 if(any("unpublish")||/未发布|已发布|是否发布|待发布/.test(text))ids.delete("publish");
 if(any("today")&&!/今天.*(?:新增|更新)/.test(text))ids.delete("summary");
 if(any("pending"))ids.delete("exceptions");
 if(any("note","unpublish","publish","handover","assign"))return [...ids].filter(x=>["note","unpublish","publish","handover","assign"].includes(x)).slice(0,1);
 if(any("visibility","today","recent","pending","unfinished","handovers","tracking","exceptions","schedule","railPack","seaPack")||hasRows&&any("summary","export","notify")&&wantsCurrent(q))ids.delete("customerBills");
 if(any("visibility"))ids.delete("tracking");
 if(any("tracking")&&/客户.*(?:票单|货物)/.test(text)&&!/货踪|追踪|跟踪|tracking|物流|进度|到哪|运输状态/i.test(text)){
   ids.delete("tracking");
   if(!any("visibility","recent","unfinished","exceptions"))return ["customerBills",...ids];
 }
 if(any("tracking")&&hasRows&&any("summary","notify","export","exceptions")&&!/查货踪|查询货踪|查一下货踪|追踪一下|再查|刷新|查这批|查一下这批|tracking/i.test(text))ids.delete("tracking");
 if(any("exceptions")&&((hasRows&&!any("today","recent","unfinished")&&!asksForNewScope(q)&&!scopeClue(q))||ids.has("tracking"))&&!wantsAll(q))return [...ids].map(x=>x==="exceptions"?"issues":x);
 return [...ids];
}

