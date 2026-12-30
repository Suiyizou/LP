import test from "node:test";
import assert from "node:assert/strict";
import {buildBox,placementAt,progressAt} from "../src/features/twin/packingModel.js";
import {shipment,readPage} from "../src/features/twin/routes.js";
import {calculate} from "../src/workers/packingWorker.js";
import {cloneDefaultContainers} from "../src/services/localData.js";
import {planLoadingAccess} from "../src/services/loadingAccess.js";

const c=cloneDefaultContainers().find(c=>c.id==="20gp");
const cargos=[[110,45,82,8,180,"pallet"],[60,40,35,30,12,"normal"],[55,45,30,12,18,"nonstack"]].map(
 ([lengthCm,widthCm,heightCm,quantity,weightKg,type],i)=>({id:"g"+i,name:"Box"+i,lengthCm,widthCm,heightCm,quantity,weightKg,type}));
const request={containers:[c],cargos,globalGapCm:1,supportRatioPercent:80,nonStackSupportRatioPercent:98.5,accessSettings:{doorEnd:"max"},optimizationGoal:"overall",searchMode:"standard"};
const box=calculate(request).evaluations[0].packedBoxes[0];

for(const doorEnd of ["max","min"])test("twin matches every solver step, physical coordinate and door "+doorEnd,()=>{
 const access=planLoadingAccess(c,box.placed,{gapCm:1,cargos,doorEnd});
 const m=buildBox(box,c,access,[box]);
 assert.ok(m.playable);
 assert.deepEqual(m.items.map(i=>i.index),access.steps.map(s=>s.index));
 assert.equal(m.items.length,50);assert.equal(m.kg,2016);
 assert.equal(m.checks.loads.leftPercent,50);assert.equal(m.checks.loads.rightPercent,50);
 for(const [k,item] of m.items.entries()){
   const start=placementAt(m,item,0);
   assert.ok(doorEnd==="max"?start.x>=m.L:start.x+item.w<=0);
   const q=box.placed[item.index],last=placementAt(m,item,1);
   assert.ok(Math.abs(last.x*100-q.physicalXCm)<1e-6);
   assert.ok(Math.abs((last.z+m.W/2)*100-q.physicalYCm)<1e-6);
   assert.equal(last.y,q.physicalZCm/100);
   assert.equal(progressAt(m,k+.9999).count,k);
   assert.equal(progressAt(m,k+1).count,k+1);
   if(q.cargoIndex===2)assert.ok(item.nonStack);
   for(let f=0;f<=20;f++){
     const pos=placementAt(m,item,f/20);
     for(const done of m.items.slice(0,k)){
       const overlap=[["x","w"],["y","h"],["z","d"]].every(([a,b])=>
         Math.min(done[a]+done[b],pos[a]+item[b])>Math.max(pos[a],done[a])+1e-7);
       assert.equal(overlap,false);
     }
   }
 }
 assert.equal(progressAt(m,50).kg,2016);
});
test("missing, stale and blocked steps never animate or silently change boxes",()=>{
 const access=planLoadingAccess(c,box.placed,{gapCm:1,cargos});
 const other={...box,index:2,placed:box.placed.slice(0,2)};
 assert.equal(buildBox(box,c,access,[box,other]).total,52);
 assert.equal(buildBox(box,c,access,[box],true).playable,false);
 for(const mask of [{steps:[]},{status:"blocked"},{steps:access.steps.map(s=>({...s,index:0}))}]){
  assert.equal(buildBox(box,c,{...access,...mask},[box]).playable,false);
 }
 assert.equal(buildBox(other,c,access,[box]),null);
});
test("shipment projection preserves missing states, uses routing legs and never substitutes demonstration points",()=>{
 const base={shipmentId:"r",portOfLoading:"Shanghai, CN",portOfDischarge:"Long Beach, US"};
 const s=shipment(base);assert.equal(s.u,null);assert.equal(s.mapped,true);
 assert.equal(shipment({...base,portOfLoading:"Unknown Pier 89"}).mapped,false);
 assert.equal(shipment({shipmentId:"a"}).mapped,false);
 const times={actualDeparture:"2026-01-01T00:00Z",estimatedArrival:"2026-01-03T00:00Z"};
 const t=shipment({...base,...times,snapshot:{routingLegs:[{loadPort:"Shanghai",dischargePort:"Busan"},{loadPort:"Busan",dischargePort:"Long Beach"}]}},"en-US",Date.parse("2026-01-02T00:00Z"));
 assert.equal(t.nodes.length,3);assert.equal(t.u,.5);
 assert.equal(shipment({...base,...times},"en-US",Date.parse("2026-01-04T00:00Z")).u,null);
 assert.equal(shipment({...base,actualArrival:times.estimatedArrival}).u,1);
});
test("route list preserves scope across pages and fails closed on bad responses",async()=>{
 const page=await readPage(async q=>{assert.equal(q.page,2);assert.equal(q.customerId,"allowed");return {page:2,total:101,pageSize:100,items:[{shipmentId:"last"}]}},{customerId:"allowed"},2);
 assert.equal(page.pages,2);assert.equal(page.items[0].shipmentId,"last");
 const empty=await readPage(async()=>({page:1,pageSize:100,total:0,items:[]}),{},1);
 assert.equal(empty.items.length,0);
 await assert.rejects(()=>readPage(async()=>({items:[]}),{},1));
 await assert.rejects(()=>readPage(async()=>({page:1,pageSize:100,total:2,items:[{shipmentId:"1"},{shipmentId:"1"}]}),{},1));
});
