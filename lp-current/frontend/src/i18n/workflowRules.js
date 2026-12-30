import { ordinal, helpOnly, tooSensitive, noAction } from "./operationRules.js";
import { ALL_TRACKING_CARRIERS } from "../services/trackingCarriers.js";

const clean = value => String(value || "").normalize("NFKC").trim();
const key = value => clean(value).toLowerCase();
const numberPattern = String.raw`(?:[+-]?\d+(?:\.\d+)?|[零〇一二两三四五六七八九十百]+)`;
const oldRule = /上次|上回|上一批|老样子|照旧|老规矩|之前那样|以前一样|同上|照原来|刚才一样|之前的方式/;
const perCustomer = String.raw`(?:每(?:家|人|位|户|个客户|家客户|位客户|一户|个|一人)|各)(?:分配|分到|分|得|给|拿|有)?\s*`;
function count(value) {
  if (/^\d+$/.test(value)) return Number(value);
  const v=value.replaceAll("两","二");
  if (!/^(?:[一二三四五六七八九]|[一二]?十[一二三四五六七八九]?)$/.test(v)) return NaN;
  const [a,b]=v.split("十"), digit=x=>"零一二三四五六七八九".indexOf(x);
  return b===undefined ? digit(a) : (a?digit(a):1)*10+(b?digit(b):0);
}
function counts(q) {
  const clients=[], each=[], total=[];
  const subject=q.replace(new RegExp(perCustomer+"("+numberPattern+")\\s*(?:张)?票","g"),
    (_,v)=>{each.push(count(v));return " ";});
  for (const hit of subject.matchAll(new RegExp("("+numberPattern+")\\s*(?:(?:家|个|位|户)?\\s*客户|家企业|[家人户](?=\\s*(?:[,:。]|分别|每|$)))","g")))
    clients.push(count(hit[1]));
  for (const hit of subject.matchAll(new RegExp("("+numberPattern+")\\s*(?:张)?票(?!号)","g")))
    total.push(count(hit[1]));
  const distinct=values=>new Set(values).size>1;
  const issue=clients.some(n=>!Number.isInteger(n)||n<1||n>8) ? "customerLimit" :
    [...total,...each].some(n=>!Number.isInteger(n)||n<1||n>20) ? "tooMany" :
    [total,each,clients].some(distinct) ? "contradictory" : "";
  return {n:clients[0]||0,each:each[0]||0,total:total[0]||0,issue};
}
export function workflowAction(input) {
  const q=clean(input);
  if (!q || helpOnly(q) || tooSensitive(q) || noAction(q) ||
    /密码|口令|客户码|授权码|支付|扣款|删除|下单|发邮件|发送|改权限|修改角色|重置|覆盖|取消|撤销|撤回/.test(q)) return "";
  if (/^(?:查|看|列出|哪些|有没有|多少|统计)|(?:怎么分的|分给了谁|分给哪些|分给谁了)/.test(q)) return "";
  if (oldRule.test(q) && /分配|分票|分给|那样分|一样分|样子分|规矩分|照旧分|分一下|分一分|方式分/.test(q) ||
    /(?:新建|创建|新增|开通|添加).{0,5}客户/.test(q) && /分票|分配|分给|每家|每人|平均|均分|各分/.test(q) ||
    /(?:票|货|客户|名单)/.test(q) && /均分|平均分|每人|每家|每个客户|每户|各分/.test(q) && /分|给/.test(q) ||
    /(?:分给|分配给)(?:他[们]?|她们|这些客户|这几家|几个人|这几位)/.test(q) ||
    /(?:票|货).{0,10}(?:分给|分配给)[^。\n]{1,50}、/.test(q) && !/(?:前|后|第|最后)\s*[\d一二两三四五六七八九十]+票/.test(q) ||
    /(?:分给|分配给)(?:几|若干|一些|这几|那几|[零一二两三四五六七八九十\d]+)(?:位|家|个|户)?客户/.test(q) ||
    /(?:每(?:家|人|个客户)|各(?:分|得)?)(?:分配|分|给)?\s*[\d一二两三四五六七八九十]+\s*票/.test(q) &&
    /均分|分配|分给|分票|各分|平均/.test(q) || /批量开户分票|客户建档与分票|create and allocate/i.test(q)) return "allocateClients";
  if (!/查询|哪些|几票|今天新增|今日新增|今天新建|今天创建/.test(q) &&
      /(?:新建|创建|新增|新录|录入|导入)(?:一张|一票|一个|批量|这批|一批|多张|多票|[0-9]+张)?\s*(?:票单|货单|提单|运单|订舱号|货物|[A-Za-z_]{2,12}\s*(?:提单|订舱号))|(?:create|import) shipment/i.test(q))
    return "createShipment";
  const edit=/修改|变更|更改|改为|改成|更新|维护|改一下|设置|填写|补充|edit|update/i.test(q);
  if (edit && /联系邮箱|客户.{0,15}(?:邮箱|资料|档案|备注)|客户信息|customer (?:profile|email)/i.test(q) &&
      !/票单|第.{1,3}票|这票/.test(q)) return "editClient";
  if (edit && /业务编号|业务号|工作号|客户\s*PO|\bPO\b|修改票单|编辑票单|edit shipment/i.test(q) && !/备注/.test(q)) return "editShipment";
  return "";
}

export function allocationInput(input,directory=[],selected=[]) {
  const q=clean(input).split(/\r?\n/)[0];
  const {n,each,total,issue:countIssue}=counts(q);
  const repeat=oldRule.test(q);
  const equal=/均分|平分|平均分|平均给/.test(q) && !/不均|不平|不要平均|不用平均/.test(q);
  const selectedOnly=!repeat && /(?:所选|选中|已选|选好的|当前选定的)(?:的)?(?:这些|这几家)?客户/.test(q);
  const namesCue=q.match(/(?:分别(?:是|为|叫)|客户(?:名单|名称)?(?:叫|为|是|:))\s*[:，,]?\s*(.+)/)?.[1] ??
    q.match(/(?:客户\s+|分配给|分给|(?:票|货|货物)给)\s*[:，,]?\s*(.+)/)?.[1] ?? "";
  const namesText=namesCue.split(/(?:\s*[,。;]\s*|\s+)(?=把|将|按|每|各|让|并|同时|均分|平分|平均|给他|分配|分票|共|总共|一共|发布|这)|[。;]|(?:每家|每人|每位|每个客户|每户|各分|均分|平分|平均分|并发布)/)[0].replace(/[, ]+$/,"");
  const generic=/^(?:他[们]?|她们|对方|这些客户|这几家|他们几个|所有客户|若干客户|几个|一些客户|[这那]?[几零一二两三四五六七八九十\d]+(?:个|位|家|户)?客户|客户|[这那]?[几零一二两三四五六七八九十\d]+(?:人|家|户))(?:吧|就好)?$/;
  const names=(generic.test(namesText)||selectedOnly||repeat ? "" : namesText)
    .split(/[、,;]|(?:以及|和)(?=[A-H]$)/i).map(clean).filter(Boolean);
  const slots=names.length || n || (selectedOnly?selected.length:0) || 1;
  const requested=names.length ? names : Array.from({length:Math.min(8,slots)},()=> "");
  const rows=requested.slice(0,8).map((displayName,i)=>{
    const alias=/^[A-H]$/i.test(displayName);
    const pick=alias ? selected[displayName.toUpperCase().charCodeAt(0)-65] : selectedOnly ? selected[i] : null;
    const matches=directory.filter(c=>pick ? c.id===pick.id :
      displayName && (key(c.displayName)===key(displayName) || key(c.username)===key(displayName) ||
        (alias && key(c.displayName).startsWith(key(displayName)+" 客户 · ")) ||
        (!alias && key(c.displayName?.split("·").at(-1))===key(displayName))));
    return {id:matches.length===1?matches[0].id:"", displayName, username:"",partyRole:"",clientCode:""};
  });
  const publish=!repeat && /发布|登录后.{0,8}(?:看|查)|可见|只能看/.test(q) && !/不发布|暂存|草稿|先不|无需发布|不可见/.test(q);
  const named=names.length || (selectedOnly ? selected.length : 0);
  const customers=n||named;
  const issue=countIssue || (slots>8 ? "customerLimit" :
    n && named && n!==named ? "problem" :
    names.length!==new Set(names.map(key)).size ? "duplicate" :
    customers && each && (customers*each>20 || total && customers*each!==total) ? "countConflict" :
    customers && total && equal && total%customers!==0 ? "countConflict" : "");
  const canReuse=!issue && !repeat && named>0 && total>0 && (each>0||equal) &&
    /(?:这|当前|刚才|选中|所选|上述|上面|已选|本批|刚建)/.test(q) &&
    !/(?:前|后|第|最后|其中|剩余|部分|随机|优先|除了|除外|指定|另选|另外|跳过|排除|异常|未到港|在途|未发布|待发布|按比例)/.test(q.replaceAll("登录后","登录"));
  return {rows,each:repeat?0:each,publish,inconsistent:!!issue,issue,total,customers,repeat,canReuse,
    equal:!repeat&&equal,needsRecipients:!named};
}

export function ticketInput(input) {
  const q=clean(input);
  const carrier=ALL_TRACKING_CARRIERS.find(x=>new RegExp("\\b"+x.code+"\\b","i").test(q))?.code || "";
  const type=/提单|BILL\s*OF\s*LADING/i.test(q)?"BILLOFLADING":/订舱号|BOOKING/i.test(q)?"BOOKING":"";
  const number=q.match(/(?:提单(?:号)?|订舱号|票号|单号|BOOKING|BILL\s*OF\s*LADING)\s*[:=]?\s*([A-Z0-9-]{4,35})(?![A-Z0-9-])/i)?.[1] ||
      q.match(/\b(?=[A-Z0-9-]*\d{3})[A-Z0-9-]{4,35}\b/i)?.[0] || "";
  const ports=q.match(/从([\p{L}]{2,16})(?:到|至)([\p{L}]{2,16})/u);
  return {carrier,type,number:number.toUpperCase(),origin:ports?.[1]||"",destination:ports?.[2]||""};
}

export function editInput(job,directory=[]) {
  const q=clean(job.command);
  const subject=q.split(/(?:改为|改成|设为|更新为|修改为|[:=])/)[0];
  const client=job.action==="editClient";
  const field=client ? (/邮箱|email/i.test(subject)?"contactEmail":/备注/.test(subject)?"remark":"") :
    (/客户\s*PO|\bPO\b/i.test(subject)?"po":/工作号|业务号|业务编号/.test(subject)?"job":"");
  const value=(q.match(/(?:改为|改成|设为|更新为|修改为|[:=])\s*([^。\n]+)[。]?$/)?.[1] || "").trim();
  const number=ordinal(subject);
  const matches=directory.filter(x=>[x.displayName,x.username,x.displayName?.split("·").at(-1)].some(k=>key(k) && key(subject).includes(key(k))));
  const current=client && matches.length===1 ? matches[0].id :
      !matches.length && /该客户|这个客户|当前客户|刚才那个客户/.test(subject) ? job.customer?.id : "";
  const tickets=job.rows||[];
  const refs=key(subject).match(/[a-z0-9_-]+/g)||[];
  const exact=tickets.filter(x=>x.referenceNo && refs.includes(key(x.referenceNo)));
  const unknown=refs.some(s=>/\d{3}/.test(s)&&!exact.some(x=>key(x.referenceNo)===s));
  const ticket=unknown || exact.length>1 ? null :
    number!==null ? (!exact.length || exact[0]===tickets[number]?tickets[number]:null) :
    exact.length===1?exact[0]:tickets.length===1 && /这票|当前票|该票|刚才这票/.test(subject) ? tickets[0] : null;
  return { field, value, targetId:oldRule.test(subject)?"":(client?current:ticket?.shipmentId) || "" };
}

