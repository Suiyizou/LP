import {test} from "node:test";
import assert from "node:assert/strict";
import {calculate} from "../src/workers/packingWorker.js";
import {cloneDefaultContainers} from "../src/services/localData.js";
import {rebalanceSea} from "../src/workers/seaRebalance.js";

const c=cloneDefaultContainers().find(c=>c.id==="20gp");
const req={containers:[c],globalGapCm:1,searchMode:"fast",optimizationGoal:"overall",
  accessSettings:{doorEnd:"max"},balanceSettings:{skipBelowWeightKg:30000}};
const fixed={mode:"fixed-capacity",containerId:c.id,containerCount:1};
const crate={lengthCm:290,widthCm:225,heightCm:210,weightKg:5200,quantity:1,noRotate:true,nonStack:true};
const unequal=[{...crate,id:"heavy"},{...crate,id:"light",weightKg:800}];

test("saturated fixed cabinet cannot publish an unbalanced light load, even at a partial stage",()=>{
  const stages=[];
  const r=calculate({...req,loadingGoal:fixed,cargos:unequal},{onStageResult:s=>stages.push(s)});
  for(const s of [...stages,r]){
    assert.equal(s.bestContainerId,null);
    assert.equal(s.evaluations[0].feasible,false);
    assert.equal(s.evaluations[0].complianceFeasible,false);
  }
});

test("no unbalanced recommendation survives peak, overall or optional modes",()=>{
  for(const options of [{optimizationGoal:"peak"},{optimizationGoal:"overall"},{loadingGoal:fixed,cargos:[unequal[0],{...unequal[1],loadRequirement:"optional"}]}]){
    const r=calculate({...req,cargos:unequal,...options});
    for(const e of r.evaluations) if(e.feasible){
      assert.ok(e.packedBoxes.every(b=>["green","yellow"].includes(b.balanceValidation.severity)));
      assert.ok(e.packedBoxes.every(b=>b.placed.length===1));
    }
  }
});

test("rebalancing cannot override a blocked access path or detach a stacked piece",()=>{
  const placed=[{x:0,y:30,z:0,lengthCm:100,widthCm:100,heightCm:20,weightKg:270},
    {x:10,y:40,z:20,lengthCm:80,widthCm:80,heightCm:20,weightKg:120}];
  const snapshot=structuredClone(placed);
  const before={valid:true,severity:"red",score:100,limits:{redPercent:5}};
  const api={physical:p=>[p],assess:p=>({
    severity:"green",score:0,loads:{frontPercent:50,rearPercent:50,leftPercent:50,rightPercent:50},
    offset:{longitudinalPercent:0,lateralPercent:0,lateralCm:0},limits:{lateralOffsetLimitCm:8}
  }),allowed:()=>false};
  assert.equal(rebalanceSea(c,placed,before,api),null);
  const {placed:p}=rebalanceSea(c,placed,before,{...api,allowed:()=>true});
  assert.ok(p[0].x>200);
  assert.deepEqual([p[1].x-p[0].x,p[1].y-p[0].y,p[1].z],[10,10,20]);
  assert.deepEqual(placed,snapshot);
});

test("no physical mass is assigned to the clearance between unequal packages",()=>{
  const cargos=[{...crate,id:"first",lengthCm:240,weightKg:2700},{...crate,id:"second",lengthCm:315,weightKg:3400}];
  const r=calculate({...req,cargos,globalGapCm:4});
  const e=r.evaluations.find(e=>e.feasible);
  assert.ok(e);
  const b=e.packedBoxes[0];
  const split=b.placed.reduce((s,u)=>s+u.weightKg*Math.max(0,Math.min(1,
    (c.lengthCm/2-u.physicalXCm)/u.physicalLengthCm)),0);
  assert.ok(Math.abs(split-b.balanceValidation.loads.frontKg)<1e-6);
});
