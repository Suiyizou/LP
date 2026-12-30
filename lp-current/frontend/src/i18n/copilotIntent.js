import { ordinal, noAction, helpOnly, wantsCurrent, scopeClue } from "./operationRules.js";

const digits="零一二三四五六七八九";
function count(raw){
 if(!raw)return 0;
 if(/^\d+$/.test(raw))return Number(raw);
 const [a,b]=raw.replace("两","二").split("十");
 return b===undefined?digits.indexOf(a):(a?digits.indexOf(a):1)*10+(b?digits.indexOf(b):0);
}
export function indexes(text){
 const first=ordinal(text);
 if(first!==-1)return first===null?null:[first];
 if(/(?:^|[^a-z0-9])T\d+|第.{1,5}(?:到|至|~|-)/i.test(text))return [];
 const list=[...text.matchAll(/第\s*([\d一二三四五六七八九十]+)\s*(?:票|条|单|行)/g)];
 if(list.length<2||list.length!==(text.match(/第/g)||[]).length)return [];
 const ix=list.map(x=>count(x[1])-1);
 return new Set(ix).size===ix.length?ix:[];
}
export const compareYesterday=q=>/昨天|昨日/.test(q)&&/查过|查询过|查的|查了|查到|查完|追踪过/.test(q);
export const switchClient=q=>/换(?:成|到|为)?(?:另|下一个|一家)|改查其他客户/.test(q);
export const explicitTracking=q=>/重新查|再查一次|重查|复查|刷新|查货踪|查一下货踪|做.{0,4}tracking|进行.{0,4}tracking|跟踪一下|追踪一下|批量查货踪/i.test(q);
export const insightTools=["insights","stale","arrivals","etaChanges","drafts","dailyReport"];
export function criteria(q,shortcut=""){
 const filters=[];
 const add=(key,match)=>{if(match)filters.push(key)};
 const period=q.match(/(?:最近|近|这|过去)\s*([一二两三四五六七八九十\d]+)(?:个)?(月|天|周)/);
 const days=period?count(period[1])*({月:30,周:7,天:1}[period[2]]):/最近|近来/.test(q)&&/到港|未更新|货物|的货|在途/.test(q)?30:0;
 const age=q.match(/([一二两三四五六七八九十\d]+)\s*天.{0,4}(?:没|未|没有|不).{0,3}更新/);
 add("OPEN",/未到港|没(?:有)?到港|未抵港|未靠港|没有靠岸|没靠岸|尚未到港|未见到港/.test(q));
 add("TRANSIT",/在途|运输中/.test(q));
 add("STALE",shortcut==="stale"||!!age||/未更新|没有更新|没更新/.test(q));
 add("WEEK",shortcut==="arrivals"||/(?:本周|这周|这个星期|本星期).{0,9}(?:到港|抵港|抵达|靠港)/.test(q));
 add("CHANGE",shortcut==="etaChanges"||/(?:船期|ETA|预计到港).{0,7}(变化|调整|变更|改变|改动|推迟)/i.test(q));
 add("DRAFT",shortcut==="drafts"||/未发布|还没(?:有)?发布|没有发布|尚未发布/.test(q));
 add("DELAY",/延误|实际晚到/.test(q));
 add("FOLLOW",shortcut==="insights"||/需要.{0,4}跟进|要跟进|待跟进|跟进哪些/.test(q));
 add("TODAY",shortcut==="dailyReport"||/今天|今日/.test(q)&&/异常|日报/.test(q)&&!/新增/.test(q));
 if(!explicitTracking(q)){
   add("FAILED",/查询失败|查失败/.test(q));
   add("MISSING",/缺少?状态|未查询/.test(q));
 }
 return {filters,days:filters.includes("CHANGE")&&!period?0:days,staleDays:age?count(age[1]):3};
}
export function interpret(q,local,work,hasFile=false){
 if(noAction(q)||local.includes("blocked")||helpOnly(q))return local;
 if(/定时(?:更新|任务|刷新)|自动(?:刷新|更新)任务/.test(q))return ["refreshJobs"];
 if(/订舱.{0,6}(?:询价|报价).{0,4}(?:记录|历史|审计)/.test(q))return ["quoteAudit"];
 if(switchClient(q)||/^刚才(?:的|那个)?客户[呢？?。]*$/.test(q))return ["customerBills"];
 if(work.rows&&/^(?:请|帮我)?(?:撤回|取消|收回)发布/.test(q))return ["unpublish"];
 if(local.some(id=>["note","unpublish","publish","handover","assign","newClient","railPack","seaPack"].includes(id))&&!/未发布|没(?:有)?发布/.test(q))return local;
 if(compareYesterday(q))return ["tracking"];
 const {filters,days}=criteria(q);
 const track=hasFile||explicitTracking(q)||local.includes("tracking")&&!filters.length;
 const after=local.filter(id=>["summary","notify","export"].includes(id));
 if(filters.length||days||track){
   const ids=filters.length||days?["insights"]:[];
   if(track)ids.push("tracking");
   if(/异常|有问题/.test(q)&&!filters.includes("TODAY"))ids.push("issues");
   if(filters.includes("TODAY")&&/日报/.test(q)&&!after.includes("export"))after.push("export");
   return [...new Set([...ids,...after])];
 }
 if(work.rows&&/^(只看|看看|查一下)?(这几票|这些|这批|刚才那几票)[呢？?。]*$/.test(q))return ["summary"];
 if(!local.length&&/查|看|列出/.test(q)&&(/的货|名下|的单/.test(q)||wantsCurrent(q)||scopeClue(q)))return ["customerBills"];
 return local;
}

export function insightDescription(filters,days,age,d){
 const en=d.customer==="Customer";
 const labels=en?{OPEN:"No recorded arrival",TRANSIT:"In transit",STALE:"Over "+age+" days",WEEK:"ETA this week",CHANGE:"ETA change · 30 days",DRAFT:"Unpublished",FOLLOW:"Follow-up",TODAY:"Issues recorded today",DELAY:"Confirmed delay",MISSING:"Missing",FAILED:"Failed"}:
 {OPEN:"未见到港记录",TRANSIT:"已确认在途",STALE:"超过 "+age+" 天未更新",WEEK:"本周预计到港",CHANGE:"近 30 天 ETA 变化",DRAFT:"未发布",FOLLOW:"今日待跟进",TODAY:"今日异常日报",DELAY:"确认延误",MISSING:"信息不全",FAILED:"查询失败"};
 return [days?(en?"Created in last "+days+" days":"近 "+days+" 天建单"):"",...filters.map(x=>labels[x])].filter(Boolean).join(" · ");
}

export const lex={
 namedContext:/(?:这个|这家|这一家|这个企业的|这位|当前|该|刚才那个|刚才的|刚才那家)客户|(?:这家|该)公司/,
 general:/哪些客户|哪些票|哪些货|有哪些|货物|本周|这周|船期|日报|未发布|待跟进/,
 newScope:/(?:查|看|列出).{2,20}(?:的货|的票|名下)/,
 only:/^只看/,
 filter:/^只看|筛选|其中|从中/,
 time:/今天|今日|最近|本周/,
 subset:/^只看|筛选|从中|其中|这几票|当前/,
 subsetOnly:/只看|这几票|这批|当前|其中|从中|筛选|以上|刚才的结果/,
 onlyWord:/只/,
 previous:"上次预计到港",
 unverified:"到港信息待核实，不能据此认定在途 · ",
 noEta:"缺少可比 ETA · ",
 max:"请缩小范围，每次最多查询 60 票。",
 all:/全部|所有/,
 english:/英文|英语|english/i,
 undo:/^(?:请|帮我)?(?:撤销上一步|返回上一步|退回上一步|取消操作|取消上一步|算了)[。！! ]*$/,
 hide:/@|客户码|口令|授权码/,
 secret:/口令|授权码/,
 pendingStatus:/^(pending update|not queried|待更新|未查询)$/i,
 delayed:/已延误|确认延误|\bdelayed\b/i,
 onTime:/not delayed|未延误/i,
 incident:/查验|扣留|甩柜|运输异常|滞留|破损|customs hold|damaged|exception|rolled over/i,
 jobs: ["每日定时更新","创建或恢复","暂停更新","预览变更","确认执行","取消","当前环境未启用调度器，保存计划后不会自动发起货踪。","未核实变更，请重查票单及任务状态。","已回读核实","当前状态","下次计划","尚无任务","运行中","已暂停"],
 pause:/暂停|停止/,
};
