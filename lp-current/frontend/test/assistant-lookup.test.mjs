import test from "node:test";
import assert from "node:assert/strict";
import {isLookup, lookup, normalizeCustomer, normalizeShipment, readShipments, summarize} from "../src/features/lpAssistant/lookup.js";

const clients = [
  {id:1,displayName:"同名",username:"port",clientCode:"DL-01"},
  {id:2,displayName:"同名",username:"port2",clientCode:"DL-010"},
  {id:3,displayName:"李",username:"shipper",clientCode:"DL-03"},
  {id:4,displayName:"李明",username:"Allison",clientCode:"DL-04"}
];
const account=(index,publicationStatus)=>({...clients[index],publicationStatus});
const rows=[
  {shipmentId:"t1",referenceNo:"LP1234",containerNumber:"CNU001",boundCustomers:[account(0,"DRAFT"),account(1,"PUBLISHED")]},
  {shipmentId:"t2",referenceNo:"LP12345",clientName:"同名",boundCustomers:[],customerCount:0},
  {shipmentId:"t3",referenceNo:"ABC-1",customerCount:1},
  {shipmentId:"t4",referenceNo:"ZZZ-1"},
  {shipmentId:"t5",referenceNo:"ZZZ-2",boundCustomers:[account(2,"PUBLISHED")]}
].map(row=>normalizeShipment(row));
const search=q=>lookup(q,rows,clients.map(normalizeCustomer));
const ids=q=>search(q).items.map(x=>x.shipmentId||x.id);
test("references and numeric identifiers are exact, including short and alternative references",()=>{
  assert.deepEqual(ids("查票单 LP1234"),["t1"]);
  assert.deepEqual(ids("查票单 LP123"),[]);
  assert.deepEqual(ids("箱号 CNU001"),["t1"]);
  assert.deepEqual(ids("查客户 DL-01"),[1]);
  assert.deepEqual(ids("查客户 DL-0"),[]);
  assert.deepEqual(ids("查客户 port"),[1]);
});
test("single characters still constrain the lookup, duplicate names stay distinct",()=>{
  assert.deepEqual(ids("查客户 李"),[3]);
  assert.deepEqual(ids("查客户 王"),[]);
  assert.deepEqual(ids("查客户 同名"),[1,2]);
  assert.equal(search("查客户 同名").duplicate,true);
  assert.deepEqual(ids("Show customer Allison"),[4]);
});
test("a mixed ticket must match publication and name on the same binding",()=>{
  assert.deepEqual(ids("port 的草稿"),["t1"]);
  assert.deepEqual(ids("port2 的草稿"),[]);
  assert.deepEqual(ids("port 的已发布票单"),[]);
  assert.deepEqual(ids("查客户 port2 已发布票单"),["t1"]);
  assert.deepEqual(ids("查 LP12345 的草稿"),[]);
  assert.deepEqual(ids("查客户李的已发布票单"),["t5"]);
  assert.deepEqual(ids("查未发布票单"),["t1"]);
  assert.equal(search("已发布和草稿").ambiguous,true);
});
test("unassigned requires evidence of no binding and ignores imported names",()=>{
  assert.deepEqual(ids("未分配的票单"),["t2"]);
  assert.deepEqual(ids("找出未分配票单 LP1234"),[]);
  assert.deepEqual(ids("Show unassigned shipments"),["t2"]);
  assert.equal(rows[1].customer,"");
});
test("never select a write tool for read questions or consume unrelated workflows",()=>{
  for(const q of ["未分配票单","查询草稿","查客户 港","查票单 LP1234","Show published shipments"])assert(isLookup(q),q);
  for(const q of ["T1 给 A","确认分配","保存草稿","撤回已发布票单","新建客户","发邮件草稿","生成邮件草稿","draft an email","导出客户列表"])assert(!isLookup(q),q);
});
test("count all rows, cap displayed rows and never claim a result for incomplete data",()=>{
  const copy=(k,params)=>k+JSON.stringify(params||{});
  const result={kind:"shipments",items:new Array(13).fill(rows[0])};
  const full=summarize(result,"",copy);
  assert.match(full.text,/"count":13/);
  assert.match(full.text,/firstRows/);
  assert.equal(full.block.items.length,6);
  for(const items of [[],result.items])assert.match(summarize({...result,items},"",copy,true).text,/incompleteLookup/);
});
test("detect unstable, short and malformed pages",async()=>{
  const batched=await readShipments(({page})=>({items:[rows[page-1]],total:3}));
  assert.equal(batched.items.length,3);
  await assert.rejects(readShipments(()=>({items:[rows[0]],total:2})));
  await assert.rejects(readShipments(({page})=>({items:[rows[page-1]],total:page+1})));
  await assert.rejects(readShipments(()=>({})));
  const short=await readShipments(()=>({items:[],total:1001}));
  assert(short.items.length<short.total);
});

test("explicit lookups can find a record after the overview limit",async()=>{
  const fetch=({page})=>({total:1001,items:Array.from({length:page===11?1:100},(_,i)=>({
    shipmentId:"C"+((page-1)*100+i+1),snapshot:{},boundCustomers:[account(0,"DRAFT")]
  }))});
  const overview=await readShipments(fetch);
  assert.equal(overview.items.length,1000);
  const page=await readShipments(fetch,true);
  assert.equal(page.items.length,1001);
  assert.equal("snapshot" in page.items[0],false);
  const result=lookup("查 C1001 的草稿",page.items.map(x=>normalizeShipment(x)),[]);
  assert.deepEqual(result.items.map(s=>s.shipmentId),["C1001"]);
});
