import {test} from "node:test";
import assert from "node:assert/strict";
import {classify} from "../src/i18n/copilot.js";
import {trackingCopy} from "../src/i18n/customerTracking.js";
import {customerRows,checkList,matchCustomer,summarizeTask,finished,taskText,inlineNumbers} from "../src/features/businessAssistant/trackingRows.js";

const clients=[{id:"a",displayName:"A 客户 · 安禾设备",username:"client.a",clientCode:"810101"},
 {id:"b",displayName:"B 客户 · 博远贸易",username:"client.b",clientCode:"810102"}];
const a=customerRows([{shipmentId:"id1",referenceNo:"TEST00001",carrier:"MSC",referenceType:"BILL_OF_LADING"},
 {shipmentId:"id2",referenceNo:"TEST00002",carrier:"COSCO",referenceType:"BOOKING_NUMBER"}]);
const wrap=items=>({items,errors:[],duplicates:0});

test("operations are handled locally without shadowing snapshot and allocation commands",()=>{
 for(const s of ["指定一个客户进行一个清单的货踪查询tracking","给安禾设备查货踪","查这批货的进度","tracking","按客户清单查询货踪","查看已选客户的货踪\nTEST00001","Track a customer's list"])
  assert.equal(classify(s).kind,"tracking",s);
 assert.equal(classify("查看最近的票单和货踪").kind,"list");
 assert.equal(classify("第四票到哪了？").kind,"detail");
 assert.equal(classify("把第二票改给 B").kind,"adjust");
});
test("only unique clients, no login suffix or ambiguous account",()=>{
 for (const q of ["查安禾设备的货踪","客户 810101 的 tracking","查 client.a 的清单"])assert.equal(matchCustomer(q,clients)?.id,"a");
 for (const q of ["客户A","查 8101010","client.aa","查安禾设备和博远贸易","810102 client.a"])assert.equal(matchCustomer(q,clients),null);
 assert.equal(matchCustomer("安禾设备",clients.concat({...clients[1],displayName:"安禾设备"})),null);
});
test("keeps old reference types, collapses duplicates and rejects conflicting labels",()=>{
 assert.deepEqual(a.map(x=>x.type),["BILLOFLADING","BOOKING"]);
 const data=wrap([{number:"test00001"},{number:"TEST00001",carrier:"MSC"},{number:"TEST00002",type:"BILLOFLADING"},{number:"TEST00001",carrier:"CMA"}]);
 const result=checkList(data,a,trackingCopy.en);
 assert.equal(result.rows.length,1);assert.equal(result.rows[0].shipmentId,"id1");assert.equal(result.duplicates,1);
 assert.equal(result.errors.length,2);
});
test("a new reference needs an explicit type and carrier and never inherits a shipment",()=>{
 const r=checkList(wrap([{number:"NO1234"},{number:"NO1235",type:"BOOKING"},{number:"NO1236",carrier:"ONE",type:"BOOKING"}]),a,trackingCopy.en);
 assert.equal(r.errors.length,2);assert.equal(r.rows.length,1);assert.equal(r.rows[0].shipmentId,null);
});
const reply=()=>({taskId:"abc",status:"COMPLETED",mode:"QUERY_ONLY",processed:1,succeeded:1,items:[
 {id:"row-1",number:"TEST00001",type:"BILLOFLADING",carrier:"MSC",status:"SUCCEEDED",source:"LIVE",
 payload:{replay:true,asOf:"2026-11-11",snapshot:{summary:{origin:{name:"Shanghai"}},tracking:{status:"returned"}}}}
]});
test("historical results override legacy LIVE; do not invent missing data or retain raw payloads",()=>{
 const r=summarizeTask(reply(),a.slice(0,1));
 assert.equal(finished(r),true);assert.equal(r.items[0].replay,true);assert.equal(r.items[0].event,"returned");
 assert.equal(r.items[0].eta,undefined);assert.equal(r.items[0].payload,undefined);
 assert.equal(finished({status:"RUNNING"}),false);
});
test("customer identifiers are excluded and explicit numbers narrow selection",()=>{
 assert.equal(inlineNumbers("查 810101 的货踪 TEST00001，TEST00002",clients[0]),"TEST00001\nTEST00002");
 assert.equal(inlineNumbers("查 client.a 的货踪",clients[0]),"");
 assert.equal(inlineNumbers("查安禾设备 TEST00003",clients[0]),"TEST00003");
});
test("follow-ups reflect this query only and do not guess missing events",()=>{
 const task=summarizeTask(reply(),a.slice(0,1)), copy=trackingCopy.zh;
 assert.match(taskText({task},copy,0),/returned/);
 assert.equal(taskText({task},copy,1),"");
 task.items[0].event="";
 assert.match(taskText({task},copy),/1 票缺少运输状态/);
 assert.equal(taskText({},copy),copy.noTask);
});
test("foreign task, wrong mode and reordered rows cannot overwrite results",()=>{
 const rows=a.slice(0,1), x=reply();
 assert.equal(summarizeTask(x,rows,"another"),null);
 assert.equal(summarizeTask({...x,mode:"IMPORT"},rows),null);
 assert.equal(summarizeTask(x,a),null);
 x.items[0].number="other";assert.equal(summarizeTask(x,rows),null);
});
