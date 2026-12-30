import test from "node:test";
import assert from "node:assert/strict";
import {calculate} from "../src/workers/packingWorker.js";
import {lowRows} from "../src/workers/lowRows.js";
import {cloneDefaultContainers} from "../src/services/localData.js";

test("partial dry box uses the floor before building tall stacks and preserves package constraints",()=>{
 const cargos=[[110,45,82,8,180,"pallet"],[60,40,35,30,12,"normal"],[55,45,30,12,18,"nonstack"]]
 .map(([lengthCm,widthCm,heightCm,quantity,weightKg,type],i)=>({id:"cargo-"+i,name:"A"+i,lengthCm,widthCm,heightCm,quantity,weightKg,type}));
 const containers=cloneDefaultContainers().filter(c=>c.id==="20gp");
 const [e]=calculate({cargos,containers,globalGapCm:1,utilizationPercent:90,supportRatioPercent:80,nonStackSupportRatioPercent:98.5,accessSettings:{doorEnd:"max"},optimizationGoal:"overall",searchMode:"standard"}).evaluations;
 assert.equal(e.complianceFeasible,true);
 assert.ok(["ready","review"].includes(e.loadingStatus));
 const [b]=e.packedBoxes,p=b.placed;
 assert.equal(b.strategyId,"low-rows");
 assert.equal(b.balanceValidation.severity,"green");
 assert.equal(new Set(p.map(i=>i.unitKey)).size,50);
 assert.ok(p.filter(i=>i.physicalZCm===0).length>=40);
 assert.ok(Math.min(...p.map(i=>i.physicalXCm))<12);
 assert.ok(Math.max(...p.map(i=>i.physicalXCm+i.physicalLengthCm))>containers[0].lengthCm-12);
 for(const i of p) {
   assert.equal(i.physicalHeightCm,cargos[i.cargoIndex].heightCm);
   assert.ok(i.physicalZCm+i.physicalHeightCm<=82);
   if(i.cargoIndex!==1) assert.equal(i.physicalZCm,0);
   if(i.physicalZCm) assert.ok(p.some(j=>j.cargoIndex===1 && j.physicalZCm===0 && j.physicalXCm===i.physicalXCm && j.physicalYCm===i.physicalYCm));
 }
});
test("low rows do not split units or invent an upright orientation",()=>{
 const c={lengthCm:590,widthCm:235,heightCm:239};
 const units=[1,1,2,2].map(cargoIndex=>({cargoIndex,orientations:[{orientationKey:"HLW",lengthCm:150,widthCm:55,heightCm:50}]}));
 assert.equal(lowRows(c,units,()=>{}),null);
 units[0].groupQuantity=2;
 assert.equal(lowRows(c,units,()=>{}),null);
});
