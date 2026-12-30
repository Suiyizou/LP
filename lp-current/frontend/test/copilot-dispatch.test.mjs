import { test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import * as vue from "vue";

// Exercise the actual composer, dispatcher, matchers and follow-up buttons. Stub the
// session and every transport before bundling so no request or browser is needed.
const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../src/features/businessAssistant/useCopilot.js", import.meta.url))],
  write: false, platform: "node", format: "cjs", bundle: true,
  define: { "import.meta.env.VITE_API_BASE_URL": "undefined" },
  plugins: [{
    name: "isolated-copilot",
    setup(b) {
      b.onResolve({ filter: /^(vue|vue-i18n)$|\/(?:services\/[^/]+|workspaceContext|handoff)(?:\.js)?$/ },
        ({ path }) => ({ path: path.split("/").at(-1).replace(/\.js$/, ""), external: true }));
    }
  }]
});

const customers = ["华南工贸", "海风机械", "云帆电子"].map((displayName, i) => ({
  id: "client-" + i, displayName, username: "user." + i, clientCode: "COMP00" + i,
  partyRole: "SHIPPER", status: "ACTIVE", responsibleAgentId: 7
}));
const [a, b] = customers;
const rows = [1, 2, 3, 4].map(n => ({
  shipmentId: "s-" + n, referenceNo: "LPDEMO00000" + n, carrier: "ONE", referenceType: "BOOKING",
  customerIds: [n === 4 ? b.id : a.id], publicationStatus: "PUBLISHED",
  trackingStatus: n === 2 ? "In transit" : "", lastRefreshResult: n === 2 ? "SUCCESS" : "FAILED"
}));

function setup(t,ranking={choices:["draft","status","delay","access"],source:"deepseek"}) {
  const calls=[];
  const user = { id: 7, role: "BUSINESS", status: "ACTIVE" };
  const view = { kind: "internal", subject: "internal-7", version: "session-1", role: user.role,
    permissions: ["business", "tracking"], session: { user } };
  const unexpected = [];
  const byClient = id => rows.filter(r => !id || r.customerIds.includes(id));
  async function requestJson(path, options) {
    const url = new URL(path, "https://fixture.invalid");
    calls.push({endpoint:url.pathname,body:options?.body});
    if(url.pathname==="/business/shipments/assistant/clarify"){
      if(!ranking)throw new Error("offline");
      return ranking;
    }
    if (url.pathname === "/business/shipments/assistant/plan") return { source: "local", actions: [] };
    if(url.pathname==="/business/shipments/assistant/insights"){
      const {customerId,shipmentIds,days,filters}=options.body;
      const items=byClient(customerId).filter(r=>!shipmentIds||shipmentIds.includes(r.shipmentId))
        .filter(r=>!filters.includes("TRANSIT")||r.trackingStatus==="In transit")
        .filter(r=>!filters.includes("FOLLOW")||r.lastRefreshResult==="FAILED");
      return {items,scanned:items.length,counts:{},today:"2026-12-21",from:days?"2026-11-22":null};
    }
    if (!options?.method || options.method === "GET") {
      if (url.pathname === "/business/shipments") {
        const items = byClient(url.searchParams.get("customerId"));
        return { items, total: items.length, totalPages: 1 };
      }
      if (url.pathname.startsWith("/business/shipments/assistant/visibility/")) {
        const customerId = url.pathname.split("/").at(-1);
        const items = byClient(customerId).map(({ shipmentId, publicationStatus }) =>
          ({ shipmentId, publicationStatus, visible: true }));
        return { customerId, active: true, trackingMenu: true, items };
      }
    }
    unexpected.push(path);
    throw Error("Unexpected API");
  }
  const mocks = {
    vue, "vue-i18n": { useI18n: () => ({ locale: vue.ref("zh") }) },
    identityCenter: { identityView: () => view, canUse: id => view.permissions.includes(id) },
    workspaceContext: { useWorkspaceContext: () => ({ user: vue.ref(user) }), workspaceSessionKey: () => view.version },
    handoff: { takeTickets: () => [] },
    businessCustomerApi: { fetchBusinessCustomers: async () => ({ items: customers }) },
    trackingCarriers: {ALL_TRACKING_CARRIERS:[]}, announcementApi: {}, apiClient: { requestJson, markApiErrorHandled: () => {} }
  };
  const mod = { exports: {} };
  runInNewContext(bundle.outputFiles[0].text, {
    module: mod, AbortController, URLSearchParams, require(name) {
      assert.ok(Object.hasOwn(mocks, name), "Unexpected dependency " + name);
      return mocks[name];
    }
  });
  const scope = vue.effectScope();
  t.after(() => { scope.stop(); assert.deepEqual(unexpected, []); });
  const bot = scope.run(() => mod.exports.useCopilot());
  const last = () => {
    const result = bot.conversation.value.at(-1);
    assert.equal(result.role, "assistant");
    assert.notEqual(result.retry, true, "dispatcher failed: " + result.text);
    return result;
  };
  return { bot, last, calls };
}

function onlyTicket(message, ticket) {
  assert.equal(message.card?.type, "notify");
  assert.deepEqual(message.card.draft?.match(/LPDEMO\d+/g), [ticket.referenceNo]);
}

for (const query of ["给星海国际发通知", "给海风机械、云帆电子发通知"]) {
  test("an unresolved recipient cannot inherit the previous customer: " + query, async t => {
    const { bot, last } = setup(t);
    bot.records(rows.slice(0, 3), [a]);
    await bot.send(query);
    assert.ok(!last().cards?.some(x => x.draft) && !last().card?.draft, "must ask for a single customer");
    assert.ok(!last().card || last().card.type === "choose");
  });
}

test("choosing a recipient after selecting tickets keeps the original intersection", async t => {
  const { bot, last } = setup(t);
  bot.records([rows[0], rows[3]], []);
  await bot.send("拟客户通知");
  const choice = last();
  assert.equal(choice.card?.type, "choose");
  await bot.execute(choice.card.actions, choice, a);
  onlyTicket(last(), rows[0]);
});

test("no matching ticket in the selected batch cannot default to all published tickets", async t => {
  const { bot, last } = setup(t);
  bot.records([rows[3]], []);
  await bot.send("拟客户通知");
  const choice = last();
  assert.equal(choice.card?.type, "choose");
  await bot.execute(choice.card.actions, choice, a);
  assert.ok(!last().card?.draft && !last().cards?.some(x => x.draft));
});

for (const [query, ticket] of [
  ["给 LPDEMO000001 写通知", rows[0]], ["给 T1 写通知", rows[0]], ["给 T2 写通知", rows[1]]
]) {
  test("an explicit reference narrows the draft to one ticket: " + query, async t => {
    const { bot, last } = setup(t);
    bot.records(rows.slice(0, 3), [a]);
    await bot.send(query);
    onlyTicket(last(), ticket);
  });
}

test("clearing the picker prevents the previous selection from being exported", async t => {
  const { bot, last } = setup(t);
  bot.records(rows.slice(0, 3), [a]);
  await bot.send("导出 Excel");
  assert.equal(last().card?.download?.rows.length, 3);
  bot.records([], []);
  await bot.send("导出 Excel");
  assert.ok(!last().card?.download?.rows.length);
  assert.ok(!last().work?.rows?.length);
});

test("only issues stays within the attached batch, including for an unscoped selection", async t => {
  const { bot, last } = setup(t);
  bot.records(rows.slice(0, 2), []);
  await bot.send("只看异常");
  assert.deepEqual(Array.from(last().card?.rows || [], r => r.shipmentId), [rows[0].shipmentId]);
});

test("an ordinal export discards the full report from the previous turn", async t => {
  const {bot,last}=setup(t);
  bot.records(rows.slice(0,3),[a]);
  await bot.send("客户能看到什么");
  assert.equal(last().work.report.rows.length,3);
  await bot.send("导出第二票");
  assert.equal(last().card.download.rows.length,1);
  assert.equal(last().card.download.rows[0][0],rows[1].referenceNo);
});

test("a follow-up about an absent ticket cannot export the entire previous list", async t => {
  const {bot,last}=setup(t);
  bot.records(rows.slice(0,3),[a]);
  await bot.send("导出第十一票");
  assert.equal(last().card?.download,undefined);
});

test("customer visibility can follow an explicit customer switch", async t => {
  const {bot,last}=setup(t);
  bot.records(rows.slice(0,3),[a]);
  await bot.send("客户能看到什么");
  await bot.send("那海风机械呢？");
  assert.equal(last().card.type,"visibility");
  assert.deepEqual(Array.from(last().card.rows,r=>r.shipmentId),[rows[3].shipmentId]);
});

test("a filtered tracking shortcut preselects only the current permitted items", async t => {
  const {bot,last}=setup(t);
  bot.records(rows.slice(0,2),[a]);
  await bot.send("只看异常");
  await bot.execute("tracking",last());
  assert.deepEqual(Array.from(last().job.attached),[rows[0].shipmentId]);
  assert.equal(last().job.initialId,a.id);
  assert.equal(last().job.task,null);
});

// The analytics transport is still isolated. Assertions exercise real input routing and per-turn selection.
test("only not-arrived keeps this customer's current ordered set, including the exact ordinals",async t=>{
 const {bot,last}=setup(t);
 await bot.send("帮我查华南工贸最近一个月的货");
 assert.deepEqual(Array.from(last().work.rows,x=>x.shipmentId),["s-1","s-2","s-3"]);
 await bot.send("只看还没到港的。");
 assert.equal(last().work.customer.id,a.id);
 assert.deepEqual(Array.from(last().work.rows,x=>x.shipmentId),["s-1","s-2","s-3"]);
 await bot.send("把第三票和第一票重新查一下");
 assert.deepEqual(Array.from(last().job.attached),["s-3","s-1"]);
 assert.equal(last().job.initialId,a.id);
 assert.equal(last().job.autoRun,false,"tracking requires review before queueing");
});
test("out-of-scope fifth shipment stops the entire multi-ordinal request",async t=>{
 const {bot,last}=setup(t);bot.records(rows.slice(0,3),[a]);
 await bot.send("把第二票和第五票重新查一下");
 assert.equal(last().job,undefined);
 assert.equal(last().text,bot.d.value.billMissing);
});
test("undo restores the last filter without committing changes and a new chat clears it",async t=>{
 const {bot,last}=setup(t);bot.records(rows.slice(0,3),[a]);
 await bot.send("只看异常");assert.equal(last().work.rows.length,2);
 await bot.send("撤销上一步");assert.equal(last().work.rows.length,3);
 bot.newChat();assert.equal(bot.context.value.customer,undefined);
 await bot.send("帮我查昨天查过的票今天有什么变化");assert.equal(last().job.compareYesterday,true);
 assert.equal(last().job.autoRun,false);
});
test("cross-customer change, sensitive values, and high-risk actions do not create workflow tasks",async t=>{
 const {bot,last}=setup(t);bot.records(rows.slice(0,3),[a]);
 await bot.send("换成另外一个客户");assert.equal(last().card.type,"choose");
 assert.equal(bot.context.value.customer,undefined);
 for(const text of ["立即发送邮件","自动下单","删除所有票单","修改权限","密码 Secret123456"]){
   await bot.send(text);assert.equal(last().job,undefined);assert.equal(last().card,undefined);
 }
 assert.equal(JSON.stringify(bot.conversation.value).includes("Secret123456"),false);
});

test("a customer pronoun must resolve before transit filtering and never adds a follow-up filter",async t=>{
 const {bot,last}=setup(t);
 const q="将这个客户所有在途货物重新查询，找出异常的";
 await bot.send(q);
 const choice=last();
 assert.equal(choice.card?.type,"choose");
 assert.equal(choice.work.rows,undefined);
 assert.equal(bot.conversation.value.some(x=>x.cards?.some(c=>c.grid)),false);
 await bot.execute(choice.card.actions,choice,a);
 assert.equal(last().job.initialId,a.id);
 assert.deepEqual(Array.from(last().job.attached),["s-2"]);
 assert.deepEqual(Array.from(last().job.after),["issues"]);
 bot.newChat();
 bot.records(rows.slice(0,3),[a]);
 await bot.send(q);
 assert.deepEqual(Array.from(last().job.attached),["s-2"]);
 assert.equal(last().job.autoRun,false,"tracking requires review before queueing");
});

test("automatic follow-up scopes the English email to this completed tracking job",async t=>{
 const {bot,last}=setup(t);
 const from={kind:"tracking",job:{command:"复查后找出异常的，再拟一封英文邮件",person:a,
   task:{status:"COMPLETED",items:rows.slice(0,2)}}};
 await bot.execute(["issues","notify"],from,null,true);
 assert.match(last().card.draft,/Subject:/);
 onlyTicket(last(),rows[0]);
});

test("an abbreviated customer never inherits a previous customer's ordinal",async t=>{
 const {bot,last,calls}=setup(t);
 bot.records(rows.slice(0,3),[a]);
 await bot.send("把海风的第二票重新查一下");
 assert.equal(last().card?.type,"choose");
 assert.equal(last().job,undefined);
 assert.equal(last().options[0].clientId,b.id);
 await bot.send("是海风机械");
 assert.equal(last().text,bot.d.value.billMissing);
 assert.equal(last().job,undefined);
 assert.equal(calls.filter(x=>x.endpoint.endsWith("/tracking")).length,0);
});
test("corrections, exclusions, ambiguous recipients and subcompanies never default to the one name found",async t=>{
 for(const q of ["除华南工贸外，重新查询所有在途货物","不是给华南工贸，改成给星海国际写通知","海风机械的第一票发布给星海国际","帮我查华南工贸香港分公司的货","把海风机械和华南工贸都重新查一下"]){
   const {bot,last,calls}=setup(t);bot.records(rows.slice(0,3),[a]);
   await bot.send(q);
   assert.equal(last().job,undefined,q);assert.equal(last().card?.form,undefined,q);
   assert.equal(last().card?.draft,undefined,q);assert.ok(!last().work?.rows,q);
   assert.ok(calls.every(c=>c.endpoint.endsWith("/plan")),q);
 }
});
test("pending switches cannot become a broad search on vague follow-up",async t=>{
 const {bot,last,calls}=setup(t);bot.records(rows.slice(0,3),[a]);
 await bot.send("换成另外一个客户");
 const stale=last();
 await bot.send("只看异常");assert.equal(last().card?.type,"choose");
 assert.ok(calls.every(c=>c.endpoint.endsWith("/plan")));
 await bot.execute(stale.card.actions,stale,a); assert.equal(last().card?.type,"choose");
 await bot.send("海风机械");assert.equal(last().work.customer.id,b.id);
 assert.deepEqual(Array.from(last().work.rows,x=>x.shipmentId),["s-4"]);
});
test("a vague instruction only offers fixed local choices without any network request",async t=>{
 for(const ranking of [undefined,null,{choices:["publish","tracking","draft","access"],source:"deepseek"}]){
   const {bot,last,calls}=setup(t,ranking);bot.records(rows.slice(0,3),[a]);
   await bot.send("客户一直在催，帮我处理一下");
   assert.equal(last().ask,"purpose");assert.equal(last().options.length,4);
   assert.ok(last().options.every(x=>["status","draft","delay","access"].includes(x.value)));
   assert.deepEqual(calls.map(x=>x.endpoint),[]);
   await bot.send("你看着办");assert.equal(last().ask,"purpose");
   await bot.send("先看进度");assert.equal(last().card?.type,"insights");
   assert.equal(last().work.customer.id,a.id);assert.equal(last().work.rows.length,3);
   assert.equal(calls.at(-1).body.customerId,a.id);
 }
});
test("singular delay question asks for the exact row and never uses zero confirmed as proof",async t=>{
 const {bot,last,calls}=setup(t);bot.records(rows.slice(0,3),[a]);
 await bot.send("这票是不是已经延误了？为什么？");assert.equal(last().ask,"one");
 await bot.send("第二票");assert.equal(last().work.rows.length,1);
 assert.deepEqual(Array.from(calls.at(-1).body.shipmentIds),["s-2"]);
 assert.match(JSON.stringify(last().card.grid),/没有足够证据/);
 assert.match(last().card.note,/原因/);
});
test("unclear date requires a scoped time window, cancellation and new chat do not carry over",async t=>{
 const {bot,last,calls}=setup(t);
 await bot.send("查华南工贸前阵子的货");assert.equal(last().ask,"period");
 await bot.send("近7天");assert.equal(calls.at(-1).body.days,7);assert.equal(calls.at(-1).body.customerId,a.id);
 await bot.send("帮我处理一下");await bot.send("取消");assert.equal(last().ask,undefined);
 await bot.send("客户在催，帮我处理一下");bot.newChat();assert.equal(bot.conversation.value.length,0);
});
test("a guaranteed arrival request is downgraded to evidence, never drafted or sent",async t=>{
 const {bot,last,calls}=setup(t);bot.records(rows.slice(0,1),[a]);
 await bot.send("帮我通知客户这票明天一定到港");assert.equal(last().card.type,"insights");
 assert.equal(last().card.draft,undefined);assert.match(last().card.note,/不能据此承诺/);
 assert.ok(calls.every(x=>!x.endpoint.includes("visibility")));
});

test("a singular recheck with more than one visible row asks before building a task",async t=>{
 const {bot,last}=setup(t);bot.records(rows.slice(0,3),[a]);
 await bot.send("帮我把这票重新查一下");
 assert.equal(last().ask,"one");assert.equal(last().job,undefined);
 await bot.send("好的");assert.equal(last().ask,"one");
 await bot.send("第二票");assert.deepEqual(Array.from(last().job.attached),["s-2"]);
 assert.equal(last().job.initialId,a.id);
});
test("unrecognized shorthand never reuses the last customer on a vague request",async t=>{
 const {bot,last,calls}=setup(t);bot.records(rows.slice(0,3),[a]);
 await bot.send("远峰那边一直在催，帮我处理一下");
 await bot.send("先看进度");
 assert.equal(last().card?.type,"choose");assert.equal(last().job,undefined);
 assert.equal(calls.some(c=>c.endpoint.endsWith("/insights")),false);
});
test("a bare request for confirmation cannot produce a receipt",async t=>{
 const {bot,last,calls}=setup(t);await bot.send("都办好了吗？");
 assert.match(last().text,/不能据此确认/);assert.equal(calls.length,0);
});

test("the answer unit must fit the question and no filter widens a pending customer switch",async t=>{
 const {bot,last,calls}=setup(t);
 bot.records(rows.slice(0,3),[a]);
 await bot.send("把海风的第二票重新查一下");
 await bot.send("第一票");assert.equal(last().card.type,"choose");
 await bot.send("只看没到港的");assert.equal(last().card.type,"choose");
 assert.ok(calls.every(x=>x.endpoint.endsWith("/plan")));
 await bot.send("第一家");assert.equal(last().text,bot.d.value.billMissing);
});
test("a question about mail never reports successful delivery",async t=>{
 const {bot,last,calls}=setup(t);
 await bot.send("邮件发出去了吗？");
 assert.match(last().text,/没有发送邮件/);
 assert.equal(calls.length,0);
});
