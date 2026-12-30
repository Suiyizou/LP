export const intent = {
  pending: /尚未|待更新|pending update|no valid/i,
  stopWords: /(请|帮我|帮忙|查一下|查下|查询|查看|查|看看|看一下|最近|所有|全部|有哪些|有什么|的|票单|货物|单号|信息|情况|怎么样|在哪里|到哪了|客户列表|客户管理|客户|列表|一下|呢|吗|show|recent|find|list|shipments?|customers?|please|me|all|the|any|pending|matches?)/gi,
  unmatched: /待匹配|未匹配|客户码.*(没|未)|pending/,
  create: /新建票单|新增票单|创建票单|怎么建票单|如何新建/,
  demurrage: /滞箱|滞港|demurrage|detention/,
  billRelease: /电放|正本|seaway|提单放货/,
  clientCode: /客户码|client code/,
  customerSearch: /查.*客户|customer/,
  advice: /建议|待办|问题|异常|风险|优化|今天.*(工作|做什么)|advice|suggest/,
  customer: /客户|customer/,
  shipment: /票单|货物|追踪|单号|到哪|在哪|状态|shipment|tracking|reference/,
  greeting: /你好|您好|hi|hello/,
};
