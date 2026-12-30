import test from "node:test";
import assert from "node:assert/strict";
import {
  workflowAction, allocationInput, groupTickets, editInput, allocationProblem,
  reusableTickets, suggestedEach
} from "../src/features/businessAssistant/workflowInput.js";
import { workflowCopy } from "../src/i18n/copilotWorkflow.js";

const newNames=["青禾演示","蓝海演示","辰光演示","东港演示"];
const clients=newNames.map((displayName,i)=>({id:"client"+i,displayName,username:"demo"+i}));
const tickets=Array.from({length:8},(_,i)=>({shipmentId:"ticket"+i,referenceNo:"LPCP21000"+(i+1)}));
const clear="帮我新建四个客户，分别是"+newNames.join("、")+"，把这八票按照每人两票分配给他们，让他们登录后只能看到自己的货。";

test("verified 4 × 2 command retains exact scope and its order, never a wider or narrower context",()=>{
  const d=allocationInput(clear,clients);
  assert.equal(d.total,8);
  assert.equal(d.customers,4);
  assert.equal(d.issue,"");
  assert.equal(d.publish,true);
  assert.equal(workflowAction(clear),"allocateClients");
  assert.deepEqual(reusableTickets(d,tickets),tickets);
  assert.deepEqual(reusableTickets(d,tickets.slice(1)),[]);
  assert.deepEqual(reusableTickets(d,[...tickets,tickets[0]]),[]);
  assert.deepEqual(reusableTickets(d,[tickets[1],...tickets.slice(1)]),[]);
  assert.equal(allocationProblem(d,d.rows,tickets,2),"");
  assert.equal(allocationProblem(d,d.rows,tickets.slice(1),2),"totalMismatch");
  assert.equal(allocationProblem(d,d.rows,tickets,3),"eachMismatch");
  assert.equal(allocationProblem(d,d.rows.slice(1),tickets,2),"problem");
  assert.equal(groupTickets(d.rows,tickets,2)[3].shipmentIds[1],"ticket7");
});

test("vague historical allocation does not carry over customers, selection, publication or group size",()=>{
  for (const command of ["按上次那样分","这几票照旧分","按上次的方式分配给他们，并发布","按之前那样分一下"]) {
    assert.equal(workflowAction(command),"allocateClients");
    const d=allocationInput(command,clients,clients);
    assert.equal(d.repeat,true);
    assert.equal(d.publish,false);
    assert.deepEqual(reusableTickets(d,tickets),[]);
    assert.ok(d.rows.every(x=>!x.id&&!x.displayName));
    assert.equal(suggestedEach(d,clients,tickets),"");
    assert.equal(allocationProblem(d,d.rows,[],""),"needCustomers");
    assert.equal(allocationProblem(d,clients,[],""),"noAuto");
    assert.equal(allocationProblem(d,clients,tickets,""),"needEach");
    assert.equal(allocationProblem(d,clients,tickets,2),"");
  }
});

test("do not assume an average or all rows when the request omits details",()=>{
  for (const command of ["把这八票分配给 A、B、C、D","这批票分给几个客户","把这几票分给他们","新建四个客户再分票"]) {
    assert.equal(workflowAction(command),"allocateClients",command);
    const d=allocationInput(command,clients,clients);
    assert.equal(suggestedEach(d,d.rows,tickets),"");
    assert.deepEqual(reusableTickets(d,tickets),[]);
  }
  const missingNames=allocationInput("给四个客户分票，每人两票",clients,clients);
  assert.ok(missingNames.rows.every(x=>!x.id&&!x.displayName));
  for (const each of [undefined,0,-1,0.5,"",NaN]) assert.equal(groupTickets(clients,tickets,each),null);
  const missingTotal=allocationInput(clear.replace("这八票","这几票"),clients);
  assert.deepEqual(reusableTickets(missingTotal,tickets),[]);
  assert.equal(suggestedEach(missingTotal,clients,tickets),2);
});

test("only explicit equal allocation derives a whole, exact per-customer quantity",()=>{
  const d=allocationInput("把这八票平均分给 A、B、C、D",clients,clients);
  assert.equal(d.equal,true);
  assert.deepEqual(reusableTickets(d,tickets),tickets);
  assert.equal(suggestedEach(d,d.rows,tickets),2);
  assert.equal(suggestedEach(d,d.rows,tickets.slice(1)),"");
  assert.equal(suggestedEach(d,d.rows.slice(1),tickets),"");
  const less=allocationInput("把这七票均分给 A、B、C、D",clients,clients);
  assert.equal(less.issue,"countConflict");
  const missing=allocationInput("这八票平均分给几个客户");
  assert.equal(suggestedEach(missing,missing.rows,tickets),"");
});

test("contradictory numbers, duplicates and unsupported quantities cannot be silently repaired",()=>{
  const cases=[
    [clear.replace("四个客户","三个客户"),"problem"],
    [clear.replace("两票","三票"),"countConflict"],
    [clear.replace("这八票","这10票"),"countConflict"],
    [clear.replace("每人两票","每人两票，每人一票"),"contradictory"],
    [clear.replace("这八票","这八票共六票"),"contradictory"],
    [clear.replace("蓝海演示","青禾演示"),"duplicate"],
    [clear.replace("四个","九个"),"customerLimit"],
    [clear.replace("这八票","这二十一票"),"tooMany"],
    [clear.replace("两票","0票"),"tooMany"],
    [clear.replace("两票","1.5票"),"tooMany"],
    [clear.replace("这八票","这八票中的前四票"),"contradictory"]
  ];
  for (const [q,expected] of cases) {
    const d=allocationInput(q,clients);
    assert.equal(d.issue,expected,q);
    assert.equal(d.inconsistent,true);
    assert.deepEqual(reusableTickets(d,tickets),[]);
    assert.equal(allocationProblem(d,clients,tickets,2),expected);
    assert.ok(workflowCopy.zh[expected]&&workflowCopy.en[expected]);
  }
});

test("reference, ordinal or customer must not be inferred from the new field value",()=>{
  const edit=command=>editInput({command,rows:tickets,action:"editShipment"});
  assert.equal(edit("把第二票业务编号改为 LPCP210001").targetId,"ticket1");
  assert.equal(edit("把第二票 LPCP210001 业务编号改为 JOB-2").targetId,"");
  assert.equal(edit("把这票 LPCP2100010 业务编号改为 JOB-2").targetId,"");
  assert.equal(edit("把上次的第二票业务编号改为 JOB-2").targetId,"");
  assert.equal(editInput({action:"editClient",command:"将当前客户备注改为蓝海演示",
    customer:clients[0]},clients).targetId,clients[0].id);
  for(const q of ["查看哪些客户每人分了两票","上次分给了谁","删除客户并按上次那样分"])
    assert.equal(workflowAction(q),"");
});
