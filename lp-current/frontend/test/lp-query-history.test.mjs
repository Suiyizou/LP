import test from "node:test";
import assert from "node:assert/strict";
import { bookmarkScope,indexVisible,readHistory,saveHistory,scopeFor,breakdown,makeScope,resolveScope } from "../src/features/lpAssistant/queryHistory.js";
import { followUp } from "../src/i18n/assistantPatterns.js";
const view={subject:"sales",role:"STAFF",kind:"internal",version:"one",permissions:["business","packing"]};
test("read history is scoped, bounded and serializes neither prompts nor results",async()=>{
 const db=new Map();
 const store={getItem:key=>db.get(key),setItem:(key,data)=>db.set(key,data),removeItem:key=>db.delete(key)};
 const saved=await bookmarkScope(view,{kind:"shipments",ids:["TRAIN-78"]});
 const index=await indexVisible(view,"shipments",[{shipmentId:"TRAIN-78"},{shipmentId:"id_22"}]);
 assert.equal(index.get(saved.hashes[0]),"TRAIN-78");
 const limited=await indexVisible(view,"shipments",[{shipmentId:"id_22"}]);
 assert.equal(limited.has(saved.hashes[0]),false);
 const other=await indexVisible({...view,subject:"other"},"shipments",[{shipmentId:"TRAIN-78"}]);
 assert.equal(other.has(saved.hashes[0]),false);
 const rows=Array.from({length:25},(_,i)=>({id:"chat-"+i,at:1400,turns:[
   {key:"draftSearch",raw:"private",text:"private"},
   {...saved,confirmation:"private",block:{reference:"private"}},
   {key:"confirmPublish",raw:"private"},{key:"savedCustomers",ids:["bad id private"]}]}));
 assert.equal(saveHistory(view,rows,store,1500),true);
 assert.doesNotMatch([...db.values()][0],/"private"|confirmPublish|TRAIN-78/);
 assert.deepEqual(readHistory(view,store,1600)[0].turns,[
   {key:"draftSearch"},saved,{key:"privateQuestion"},{key:"privateQuestion"}
 ]);
 assert.equal(readHistory(view,store,1600).length,20);
 assert.equal(readHistory(view,store,31*86400000).length,0);
 for(const other of [{...view,subject:"second"},{...view,role:"AGENT"},{...view,permissions:[]},null])
   assert.deepEqual(readHistory(other,store,1700),[]);
 assert.notEqual(scopeFor(view),scopeFor({...view,version:"two"}));
 assert.equal(saveHistory(view,[],store),true);assert.equal(db.size,0);
});
test("followups use all hits, recheck permissions, and never expand an empty scope",()=>{
 const rows=Array.from({length:10},(_,i)=>({shipmentId:"id"+i,knownOwnership:i!==9,bound:i<6,bindings:i<6?[{publicationStatus:"PUBLISHED"}]:[]}));
 rows[1].bindings.push({publicationStatus:"DRAFT"});
 assert.deepEqual(breakdown("shipments",rows).map(x=>x.count),[3,1,6]);
 const scope=makeScope("shipments",rows.slice(0,8));
 assert.deepEqual(resolveScope(scope,rows.slice(7),[],"withinFree").items,[rows[7]]);
 assert.equal(resolveScope(scope,[],[],"withinFree").items.length,0);
 assert.equal(resolveScope(null,rows,[],"withinFree"),null);
 assert.equal(resolveScope(scope,rows,[],"withinNoAgent"),null);
 assert.equal(followUp("其中未分配的？"),"withinFree");
 assert.equal(followUp("only published"),"withinPublished");
 assert.equal(followUp("only published for B"),undefined);
 const customers=[{id:"1",name:"Agent",hasAgent:false,partyRole:"AGENT"},{id:"2",name:"Buyer",hasAgent:false,partyRole:"CONSIGNEE"}];
 assert.deepEqual(resolveScope(makeScope("customers",customers),[],customers,"withinNoAgent").items,[customers[1]]);
});
