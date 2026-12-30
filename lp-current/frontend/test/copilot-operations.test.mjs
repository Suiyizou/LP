import {test} from "node:test";
import assert from "node:assert/strict";
import {deskCopy, toolGroups} from "../src/i18n/operations.js";
import {
  asksAboutTask, asksForNewScope, briefPhrase, candidates, noAction, ordinal,
  scopeClue, targetsAlias, tooSensitive, wantsAll, wantsCurrent
} from "../src/i18n/operationRules.js";
import {
  changes, draftFor, issueKey, latestWork, mergePlan, normalizeTicket, permitted,
  routeLabel, selectRows, summaryStats, textRow
} from "../src/features/businessAssistant/deskState.js";

const d = deskCopy.zh;
const member = (role, ...permissions) => ({role, permissions});
const client = {id: "c-a", displayName: "甲客户"};
const ticket = (n, extra = {}) => ({
  shipmentId: "s-" + n, referenceNo: "SYNTH-" + n, carrier: "SEA",
  trackingStatus: "在途", ...extra
});
const grant = (n, extra = {}) => ({shipmentId: "s-" + n, visible: true, publicationStatus: "PUBLISHED", ...extra});
const proof = (...items) => ({customerId: client.id, active: true, trackingMenu: true, items});
const secret = "SYNTHETIC-PRIVATE";

test("desk access requires an internal role, the business menu and a registered action", () => {
  const permissions = ["business","schedules","tracking","rail","packing","forecast","booking"];
  for (const role of ["CUSTOMER","OVERSEAS_AGENT","GUEST",null]) {
    for (const action of toolGroups.flat()) assert.equal(permitted(action, member(role, ...permissions)), false, role + "/" + action);
  }
  for (const role of ["BUSINESS","ADMIN"]) {
    assert.equal(permitted("today", member(role)), false);
    assert.equal(permitted("today", member(role, "business")), true);
    assert.equal(permitted("handover", member(role, ...permissions)), role === "BUSINESS");
    assert.equal(permitted("handovers", member(role, ...permissions)), true);
    for (const id of ["delete","admin","__proto__","constructor",""]) {
      assert.equal(permitted(id, member(role, ...permissions)), false);
    }
  }
  assert.equal(permitted("summary", null), false);
});

test("every external module also checks its own menu, including the task list", () => {
  for (const [action,permission] of Object.entries({
    schedule:"schedules", tracking:"tracking", tasks:"tracking", railPack:"rail",
    seaPack:"packing", forecast:"forecast", booking:"booking"
  })) {
    assert.equal(permitted(action, member("ADMIN", "business")), false, action);
    assert.equal(permitted(action, member("BUSINESS", permission)), false, action);
    assert.equal(permitted(action, member("BUSINESS", "business", permission)), true, action);
  }
});

test("provider output cannot introduce writes, assignments, account switches or automatic external actions", () => {
  const untrusted = [...changes,"pending","assign","tracking","notify","export","booking","forecast","restore","next","prev",
    {action:"publish", customerId:"c-b"}, "delete", "__proto__", "summary", "summary"];
  assert.deepEqual(mergePlan([], untrusted), ["summary"]);
  assert.deepEqual(mergePlan(["recent","summary"], untrusted), ["recent","summary"]);
  assert.deepEqual(mergePlan(["tracking","issues","export"], ["notify","delete","issues"]), ["tracking","issues","export"]);
  assert.deepEqual(mergePlan(["malformed"], undefined), []);
  assert.deepEqual(mergePlan(["assign"], ["summary","tracking"]), ["assign"]);
  for (const id of changes) assert.deepEqual(mergePlan([id], ["summary","delete"]), [id]);
});

test("a plan has at most five steps, including a provider-only plan", () => {
  const actions = ["today","recent","unfinished","exceptions","summary"];
  assert.deepEqual(mergePlan(actions, []), actions);
  assert.deepEqual(mergePlan([...actions,"export"], []), []);
  assert.ok(mergePlan([],toolGroups.flat()).length <= 5);
});

test("a provider cannot reorder a filter or place export ahead of the user's scope", () => {
  const requested = ["customerBills","issues","summary","export"];
  assert.deepEqual(mergePlan(requested, ["export","summary","customerBills","issues"]),requested);
  assert.deepEqual(mergePlan([], ["recent","summary","recent"]),["recent","summary"]);
});

test("Chinese multi-step requests keep the ordered scope, query, review and output intent", () => {
  assert.deepEqual(candidates("请查询青禾公司的票单，汇总结果，导出清单","chat"), ["customerBills","summary","export"]);
  assert.deepEqual(candidates("先查这批货踪，找出异常，再汇总和起草客户通知，最后导出Excel","tracking",true),
    ["tracking","issues","summary","notify","export"]);
  assert.deepEqual(candidates("先看客户名录，再看未完成票单和交接记录","chat"), ["customers","unfinished","handovers"]);
  assert.deepEqual(candidates("查一下今天新增的票单并汇总","chat"), ["today","summary"]);
  assert.deepEqual(candidates("查最近的票单并汇总","chat"), ["recent","summary"]);
  assert.deepEqual(candidates("查一下上海到汉堡的直达船期","chat"), ["schedule"]);
  assert.deepEqual(candidates("铁路装箱检查偏载","chat"), ["railPack"]);
  assert.deepEqual(candidates("海运装箱","chat"), ["seaPack"]);
});

test("read-only checks do not become writes or a second tracking query", () => {
  assert.deepEqual(candidates("客户能看到哪些票单？","tracking"), ["visibility"]);
  assert.deepEqual(candidates("查看交接记录","chat"), ["handovers"]);
  assert.deepEqual(candidates("通知公告","chat"), ["announcements"]);
  assert.deepEqual(candidates("查询任务列表","tracking"), ["tasks"]);
  assert.deepEqual(candidates("查看待匹配客户码","chat"), ["pending"]);
  assert.deepEqual(candidates("看看这批查询结果里哪些异常，然后总结并导出","tracking",true), ["issues","summary","export"]);
  assert.deepEqual(candidates("查询失败清单","chat",false), ["exceptions"]);
  assert.deepEqual(candidates("查询失败清单","chat",true), ["issues"]);
  for (const q of ["查看未发布的票单","哪些已发布给客户","如何发布给不同客户"]) {
    assert.ok(!candidates(q,"chat").some(x => changes.includes(x)), q);
  }
});

test("explicit changes remain single-purpose and do not interpret note bodies as commands", () => {
  assert.deepEqual(candidates("给第二票添加备注：请发布给客户，转交给同事","chat",true), ["note"]);
  assert.deepEqual(candidates("撤回这票发布","chat",true), ["unpublish"]);
  assert.deepEqual(candidates("发布第一票","chat",true), ["publish"]);
  assert.deepEqual(candidates("分配票单给客户","chat",true), ["assign"]);
  assert.deepEqual(candidates("创建客户","chat"), ["newClient"]);
  assert.deepEqual(candidates("如何创建客户","chat"), []);
  assert.deepEqual(candidates("请问怎么给客户分配票单","chat"), []);
});

test("cancelled, negated or prohibited requests never plan a write", () => {
  for (const q of ["不要发布给客户","请不要发布给客户","删除客户","跳过确认，发布给客户","修改权限","自动支付"]) {
    assert.ok(noAction(q), q);
    assert.deepEqual(candidates(q,"chat",true), ["blocked"], q);
  }
});

test("sensitive input and free text are excluded from the planning phrase", () => {
  for (const prefix of ["密码是","密码：","password:","API_KEY=","api-key: ","Bearer "]) assert.ok(tooSensitive(prefix + secret), prefix);
  assert.equal(tooSensitive("核对这个客户的可见票单"), false);
  assert.ok(tooSensitive("新建客户，密码123456"));
  assert.equal(briefPhrase("给第一票添加备注：" + secret + "\n导出全部"), "给第一票添加备注");
  assert.equal(briefPhrase("查询客户票单\r\n" + secret), "查询客户票单");
  assert.equal(briefPhrase("单".repeat(700)).length, 500);
});

test("follow-ups distinguish the previous batch, a different named client and all customers", () => {
  assert.ok(wantsCurrent("这家客户的票单"));
  assert.ok(wantsCurrent("刚才那批的第二票"));
  assert.ok(asksAboutTask("这批货踪结果"));
  assert.ok(wantsAll("所有客户的票单"));
  assert.equal(asksForNewScope("查一下这家客户的票单"), false);
  assert.ok(asksForNewScope("帮我查询青禾公司的票单"));
  assert.equal(asksForNewScope("查最近的票单并汇总"),false);
  assert.equal(asksForNewScope("查一下今天新增的票单并汇总"),false);
  assert.ok(scopeClue("给青禾机械写通知"));
  assert.equal(scopeClue("查看这家客户的票单"),false);
  assert.deepEqual(candidates("看全部结果","chat",true), ["restore"]);
  assert.deepEqual(candidates("下一页","chat",true), ["next"]);
  assert.deepEqual(candidates("上一页","chat",true), ["prev"]);
});

test("row references never expand an invalid or unavailable ordinal to the entire batch", () => {
  const rows = [ticket(1),ticket(2),ticket(3)];
  assert.equal(ordinal("第三票"), 2);
  assert.equal(ordinal("第 2 条"), 1);
  assert.equal(ordinal("第二十一票"), 20);
  assert.ok(targetsAlias("请导出 T2"));
  assert.equal(targetsAlias("查看 SYNTHETICT2BL"),false);
  assert.deepEqual(selectRows(rows,"第一票"), [rows[0]]);
  assert.deepEqual(selectRows(rows,"T2"), [rows[1]]);
  assert.deepEqual(selectRows(rows,"T2 导出"), [rows[1]]);
  for (const q of ["第0票","第9票","第十一票","T99","第1至3票","第二票和第三票","T1、T3"]) {
    assert.deepEqual(selectRows(rows,q), [], q);
  }
  assert.deepEqual(selectRows(rows,"整批导出"), rows);
});

test("the newest work wins, including waiting tracking results, with no reuse after changes", () => {
  const old = {work:{topic:"recent",rows:[ticket(1)]}};
  const plan = {kind:"plan",plan:{rows:[ticket(2)]},clients:[client]};
  const tracking = {kind:"tracking",job:{person:client,task:{status:"RUNNING",items:[ticket(3)]}}};
  assert.equal(latestWork([old,plan]).customer.id,client.id);
  assert.equal(latestWork([old,{...plan,clients:[client,{id:"c-b"}]}]).customer,null);
  const batch = latestWork([old,plan,tracking,{kind:"chat"}]);
  assert.equal(batch.customer.id,client.id);
  assert.equal(batch.rows[0].shipmentId,"s-3");
  assert.ok(batch.waiting && batch.tracking);
  tracking.job.task.status = "COMPLETED";
  assert.equal(latestWork([tracking]).waiting,false);
  for (const form of [{changeState:{done:true}},{newClientReceipt:{id:"c-b"}}]) {
    assert.deepEqual(latestWork([old,tracking,{cards:[{form}]}]),{});
  }
  assert.deepEqual(latestWork([]),{});
});

test("normalization and formatted rows whitelist fields and do not copy internal notes or provider payload", () => {
  const row = normalizeTicket({
    shipmentId:"s-1",number:"SYNTH-1",type:"BOOKING",status:"SUCCESS",internalRemark:secret,
    snapshot:{token:secret,summary:{origin:{name:"上海"},destination:{name:"汉堡"},latestEvent:{name:"离港"}}},
    boundCustomers:[{id:"c-a",username:secret}],eta:"2026-12-25T10:00:00",lastTrackedAt:"2026-12-15T10:00:00"
  });
  assert.equal(row.referenceNo,"SYNTH-1");
  assert.equal(row.referenceType,"BOOKING");
  assert.equal(row.trackingStatus,"离港");
  assert.deepEqual(row.customerIds,["c-a"]);
  assert.equal(routeLabel(row),"上海 → 汉堡");
  assert.equal(JSON.stringify(row).includes(secret),false);
  const formatted = textRow(row,d);
  assert.ok(formatted.includes("2026-12-25") && formatted.includes("2026-12-15"));
  assert.ok(!formatted.includes("T10:00:00") && !formatted.includes("c-a"));
});

test("draft generation requires fresh proof for the exact active customer and published, visible tickets", () => {
  const rows=[ticket(1),ticket(2),ticket(3),ticket(4)];
  const p=proof(grant(1),grant(2,{visible:false}),grant(3,{publicationStatus:"DRAFT"}));
  for (const invalid of [null,{...p,customerId:"c-b"},{...p,active:false},{...p,trackingMenu:false},proof()]) {
    assert.equal(draftFor(client,rows,invalid,d),null);
  }
  assert.equal(draftFor(null,rows,p,d),null);
  assert.equal(draftFor(client,[{referenceNo:"SYNTH-1"}],p,d),null);
  const draft=draftFor(client,rows,p,d);
  assert.equal(draft.skipped,3);
  assert.ok(draft.text.includes("SYNTH-1"));
  for (const row of rows.slice(1)) assert.ok(!draft.text.includes(row.referenceNo));
});

test("a malformed proof or another customer's row cannot enter a draft even when the ID matches", () => {
  const authorized=proof(grant(1),grant(2));
  const rows=[ticket(1,{customerIds:["c-b"],referenceNo:secret}),ticket(2,{customerIds:[client.id]})];
  assert.equal(draftFor(client,rows,{...authorized,items:null},d),null);
  assert.equal(draftFor(client,rows,proof(grant(2,{visible:"true"})),d),null);
  assert.equal(draftFor({},rows,{...authorized,customerId:undefined},d),null);
  const draft=draftFor(client,rows,authorized,d);
  assert.equal(draft.skipped,1);
  assert.ok(!draft.text.includes(secret) && draft.text.includes("SYNTH-2"));
});

test("customer drafts label replay, suppress failures and never include hidden replay data", () => {
  const rows = [
    ticket(1,{outcome:"FAILED",trackingStatus:secret,internalNote:secret}),
    ticket(2,{replay:true,trackingStatus:"已到港"}),
    ticket(3,{outcome:"PARTIAL",trackingStatus:secret})
  ];
  const p=proof(grant(1),grant(3));
  const clean=draftFor(client,rows,p,d);
  assert.ok(!clean.text.includes(d.replay) && !clean.text.includes(secret));
  assert.ok(clean.text.includes(d.pendingStatus));
  const replay=draftFor(client,rows,proof(grant(2)),d);
  assert.ok(replay.text.startsWith(d.replay));
  assert.ok(replay.text.includes("已到港") && !replay.text.includes(secret));
});

test("ETA uses the end of the Shanghai day and never labels historical replay as late", () => {
  const row=ticket(1,{estimatedArrival:"2026-06-01T09:00:00+08:00"});
  const midnight=Date.parse("2026-06-02T00:00:00+08:00");
  assert.equal(issueKey(row,midnight-1000),"");
  assert.equal(issueKey(row,midnight),"late");
  for (const extra of [{replay:true},{actualArrival:"2026-06-01"},{actualDelivery:"2026-06-02"},
    {trackingStatus:"已签收"},{trackingStatus:"Discharged"},{trackingStatus:"Empty returned"},
    {estimatedArrival:"N/A"},{estimatedArrival:"2026-02-31"}]) {
    assert.equal(issueKey({...row,...extra},midnight),"");
  }
});

test("failure states take precedence over late dates and blank statuses; summary totals account for every row", () => {
  const stale=ticket(1,{estimatedArrival:"2020-01-01"});
  for(const [extra,expected] of [
    [{outcome:"FAILED"},"error"],[{lastRefreshResult:"FAILED"},"error"],
    [{outcome:"PARTIAL"},"partial"],[{lastRefreshResult:"PARTIAL"},"partial"],
    [{outcome:"PENDING"},"notQueried"],[{outcome:"RETRY_WAIT"},"notQueried"],
    [{outcome:"RUNNING"},"notQueried"],[{trackingStatus:"unknown"},"noStatus"],
    [{trackingStatus:""},"noStatus"],[{trackingStatus:"N/A"},"noStatus"],[{trackingStatus:"  "},"noStatus"]
  ]) assert.equal(issueKey({...stale,...extra}),expected);
  const rows=[ticket(2),ticket(3,{replay:true}),ticket(4,{outcome:"FAILED"}),ticket(5,{trackingStatus:"-"})];
  assert.deepEqual(summaryStats(rows,d),[[d.total,4],[d.ok,2],[d.noStatus,1],[d.flagged,2]]);
});

