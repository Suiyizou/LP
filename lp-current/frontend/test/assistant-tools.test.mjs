import test from "node:test";
import assert from "node:assert/strict";
import { allocationTools,readTools } from "../src/features/lpAssistant/tools.js";

const row = {shipmentId:"T_1",customerId:"C_1"};
function toolFixture(overrides={}) {
  const calls=[];
  const tools=allocationTools({
    interpret:async()=>({source:"rules",assignments:[{ticket:1,customer:1}]}),
    preview:async request=>{
      calls.push("preview");
      return {proof:"example-key",expiresAt:Date.now()+20000,publish:request.publish,
        operation:request.publish?"PUBLISH":"SAVE_DRAFT",
        rows:request.items.map(x=>({...x,username:"sample",referenceNo:"LP1234",previous:"NEW"}))};
    },
    cancel:async()=>calls.push("cancel"),
    confirm:async request=>{
      calls.push(request);
      return {atomic:true,total:1,customerCount:1,assigned:1,publish:request.publish,visibleCount:request.publish?1:0,
        receipts:[{...row,publicationStatus:request.publish?"PUBLISHED":"DRAFT"}]};
    },...overrides
  });
  return {tools,calls};
}
test("only explicit structured lookup and allocation commands are available",async()=>{
  assert.deepEqual(Object.keys(readTools).sort(),["customers","query","shipments"]);
  const {tools}=toolFixture();
  assert.deepEqual(Object.keys(tools).sort(),["cancel","interpret","preview","publish","saveDraft"]);
  assert.throws(()=>readTools.query({tool:"publish"},[],[]));
  await assert.rejects(readTools.customers(async()=>({items:[{id:"1"},{id:"1"}]})));
  await assert.rejects(readTools.customers(async()=>({items:[],total:1})));
});
test("bad inputs never reach the preview endpoint",async()=>{
  const {tools,calls}=toolFixture();
  for(const test of [{items:[row],publish:"false"},{items:[row],publish:null},{items:[row],publish:false,approved:true},
    {items:[row,{...row,shipmentId:"t_1"}],publish:true},{items:[{...row,role:"admin"}],publish:false},
    {items:[{...row,customerId:1}],publish:false},{items:[],publish:true},
    {items:Array.from({length:21},(_,i)=>({...row,shipmentId:"T"+i})),publish:true},
    {items:Array.from({length:9},(_,i)=>({shipmentId:"T"+i,customerId:"C"+i})),publish:true}]){
    await assert.rejects(tools.preview(test));
  }
  assert.deepEqual(calls,[]);
});
test("reject model mappings, conflicting ordinals and unchecked recipients",async()=>{
  for(const proposal of [{source:"deepseek",assignments:[{ticket:1,customer:1}]},
    {source:"rules",assignments:[{ticket:2,customer:1}]},{source:"rules",assignments:[{ticket:1,customer:2}]}]){
    const {tools}=toolFixture({interpret:async()=>proposal});
    await assert.rejects(tools.interpret("T1给C1",1,1));
  }
});
for(const publish of [false,true])test("explicit approval and bound operation "+publish,async()=>{
  const {tools,calls}=toolFixture();
  const items=[{...row}];
  const preview=await tools.preview({items,publish});
  items[0].customerId="C_2";
  const commit=publish?tools.publish:tools.saveDraft;
  const wrong=publish?tools.saveDraft:tools.publish;
  for(const invalid of [false,undefined,"true",1,"确认"])await assert.rejects(commit(preview,invalid));
  await assert.rejects(commit({...preview},true));
  await assert.rejects(wrong(preview,true));
  assert.deepEqual(calls,["preview"]);
  const concurrent=await Promise.allSettled([commit(preview,true),commit(preview,true)]);
  assert.deepEqual(concurrent.map(x=>x.status),["fulfilled","rejected"]);
  assert.deepEqual(calls[1],{items:[row],publish,proof:"example-key",approved:true,operation:publish?"PUBLISH":"SAVE_DRAFT"});
  assert.equal(calls.length,2);
});
test("cancel or unknown transport response never permits a blind retry",async()=>{
  const {tools,calls}=toolFixture();
  const p=await tools.preview({items:[row],publish:false});
  await tools.cancel(p);
  await assert.rejects(tools.saveDraft(p,true));
  assert.deepEqual(calls,["preview","cancel"]);
  let attempts=0;
  const x=toolFixture({confirm:async()=>{attempts++;throw Error("connection lost")}}).tools;
  const current=await x.preview({items:[row],publish:false});
  await assert.rejects(x.saveDraft(current,true));
  await assert.rejects(x.saveDraft(current,true));
  assert.equal(attempts,1);
});
test("a mismatched receipt can never be displayed as a success",async()=>{
  const {tools}=toolFixture({confirm:async()=>({atomic:true,total:1,customerCount:1,assigned:1,publish:false,visibleCount:0,
    receipts:[{...row,customerId:"C_2",publicationStatus:"DRAFT"}]})});
  const p=await tools.preview({items:[row],publish:false});
  await assert.rejects(tools.saveDraft(p,true));
});
test("reject changed rows and expired previews",async()=>{
  for(const bad of [{expiresAt:0},{rows:[{...row,shipmentId:"T_2",previous:"NEW",referenceNo:"NEW",username:"test"}]}]){
    const {tools}=toolFixture({preview:async()=>({proof:"sample",expiresAt:Date.now()+1000,publish:false,
      operation:"SAVE_DRAFT",rows:[{...row,previous:"NEW",username:"test",referenceNo:"ABCD"}],...bad})});
    await assert.rejects(tools.preview({items:[row],publish:false}));
  }
});
