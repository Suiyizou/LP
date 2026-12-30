export const intent = {
  pending: /尚未|待更新|\bpending\b|no valid/i,
  stopWords: /(请|帮我|帮忙|查一下|查下|查询|查看|查|看看|看一下|最近|所有|全部|有哪些|有什么|的|票单|货物|单号|信息|情况|怎么样|在哪里|到哪了|客户列表|客户管理|客户|列表|一下|呢|吗|\b(?:show|recent|find|list|shipments?|customers?|please|me|all|the|any|pending|matches?|tracking|reference|status|for|of)\b|状态|追踪|找出)/gi,
  draft: /草稿|待发布|\bdrafts?\b/i,
  unassigned: /未分配票单|未归属|未绑定|\bunassigned\b/i,
  unmatched: /待匹配|未匹配|pending (?:client|customer|matches)/i,
  codeHelp: /^(?:什么是)?客户码[?？]?$|^client code[?]?$/i,
  create: /新建票单|新增票单|创建票单|怎么建票单|如何新建|\b(?:create|new|add) (?:a )?shipment\b/,
  demurrage: /滞箱|滞港|demurrage|detention/,
  billRelease: /电放|正本|seaway|提单放货/,
  clientCode: /客户码|client code/,
  customerSearch: /查.*客户|customer/,
  advice: /建议|待办|问题|异常|风险|优化|今天.*(工作|做什么)|advice|suggest/,
  customer: /客户|customer/,
  shipment: /票单|货物|追踪|单号|到哪|在哪|状态|shipment|tracking|reference/,
  greeting: /你好|您好|hi|hello/,
};

export const draft = /草稿|待发布|未发布|\b(?:drafts?|unpublished)\b/i;
export const published = /已发布|已公开|\bpublished\b/i;
export const free = /(?:还没|没有|尚未|未)分配(?:给客户)?|未归属(?:客户)?|未绑定(?:客户)?|无归属|\bunassigned\b/i;
export const shipment = /票单|票号|货物|单号|提单|订舱号|箱号|到哪|在哪|状态|追踪|\b(?:shipments?|tracking|reference)\b/i;
export const customer = /客户|账号|\b(?:customers?|clients?|client code|username)\b/i;

// Only simple reads may bypass the operations planner. Never treat their output as a selection.
export function isLookup(text) {
  return !/邮件|信件|短信|回复|新建|新增|创建|生成|导入|分给|分配给(?!客户的)|改派|撤回|取消|交接|修改|删除|保存|确认|匹配|导出|提醒|刷新|分析|异常|风险|建议|如何|怎么|预计|到港|发给|通知|转给|\b(?:email|mail|message|reply|assign|create|export|send|transfer|refresh|remove|delete|edit|withdraw)\b/i.test(text)
    && (draft.test(text) || free.test(text) || published.test(text) ||
       /^(?:请|帮我|帮忙|我想)*查(?:询|看|一下|下)?\s*(?:客户|票单|票号|单号|提单|箱号)|^(?:show|list|find)\s+(?:all\s+)?(?:shipments?|customers?)\b/i.test(text));
}

export function termsFor(text) {
  return text
    .replace(/[?，,。!、；;:「」“”"]/g, " ")
    .replace(draft, " ").replace(published, " ").replace(free, " ")
    .replace(/^(?:请|帮我|帮忙|找出|列出|查一下|查询|查下|查看|查|看一下|看看|显示|有哪些|哪些|最近|所有|全部|\s)+/, "")
    .replace(/分配给谁|分给谁|归属谁|客户列表|客户管理|客户代码|客户名称|客户名|客户码|登录账号|客户|账号|提单号?|订舱号|集装箱号|箱号|单号|票单|票号|货物|列表|追踪|到哪了|在哪里|状态|有哪些|有多少|多少张|情况|信息|最近|全部|所有/g, " ")
    .replace(/(?:^|\s)的|的(?=\s|$)|[吗呢]$/g, " ")
    .replace(/(?<![\w-])(?:show|recent|find|list|shipments?|customers?|clients?|code|username|please|me|all|the|any|tracking|reference|status|for|of)(?![\w-])/g, " ")
    .trim().split(/\s+/).filter(Boolean);
}

// Only unambiguous follow-ups may narrow a previous result set.
export function followUp(text) {
  const value = text.trim().replace(/[？?。]$/, "");
  if (/^(?:其中|这些(?:票单)?(?:里|中)?|只看)(?:有多少|有哪些)?未分配(?:的|票单)?$|^only unassigned$/i.test(value)) return "withinFree";
  if (/^(?:其中|这些(?:票单)?(?:里|中)?|只看)(?:含|有多少|有哪些)?草稿(?:的|票单)?$|^only drafts?$/i.test(value)) return "withinDraft";
  if (/^(?:其中|这些(?:票单)?(?:里|中)?|只看)(?:含|有多少|有哪些)?已发布(?:的|票单)?$|^only published$/i.test(value)) return "withinPublished";
  if (/^(?:其中|只看)未关联代理$|^only without agent$/i.test(value)) return "withinNoAgent";
}
