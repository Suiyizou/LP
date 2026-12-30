import { test } from "node:test";
import assert from "node:assert/strict";
import { calculate } from "../src/workers/packingWorker.js";
import { cloneDefaultContainers } from "../src/services/localData.js";
import { buildPackingReportModel } from "../src/services/packingReportModel.js";

const c = cloneDefaultContainers().find(c => c.id === "20gp");
const cargo = { id:"order", lengthCm:100, widthCm:80, heightCm:60, quantity:2, weightKg:500, noRotate:true };
const req = { cargos:[cargo], containers:[c], globalGapCm:1, optimizationGoal:"overall", searchMode:"fast",
  accessSettings:{ doorEnd:"max" } };
const fixed = { mode:"fixed-capacity",containerId:c.id,containerCount:1 };

test("exact decimal mass at payload limit cannot add a nonexistent cabinet", () => {
  const result = calculate({...req,containers:[{...c,payloadKg:7}],cargos:[
    {...cargo,lengthCm:10,widthCm:10,heightCm:10,weightKg:.07,quantity:100}]});
  const e=result.evaluations[0];
  assert.equal(e.fitStatus,"fit");
  assert.equal(e.boxes,1);
  assert.equal(e.packedBoxes.length,e.boxes);
  assert.equal(e.packedBoxes[0].placed.length,100);
  assert.ok(Math.abs(e.totalWeightKg-7)<1e-9);
});

test("conflicting container identities and unknown or unsupported payload never enter a search",()=>{
  for (const containers of [[c,{...c,payloadKg:200}], [{...c,id:""}], [{...c,id:"mixed-plan"}],
    [{...c,packingEligible:false}], ...[null,undefined,0,-1,Infinity].map(payloadKg=>[{...c,payloadKg}])]) {
    for(const loadingGoal of [undefined,fixed])assert.throws(()=>calculate({...req,containers,loadingGoal}),/柜型|载重/);
  }
});

test("fractional quantities, bad dimensions and absent mass are rejected before expanding pieces",()=>{
  for(const parts of [{quantity:1.5},{quantity:Infinity},{quantity:-1},{widthCm:0},{heightCm:null},
    {lengthCm:NaN},{weightKg:0},{totalWeightKg:0}])
    assert.throws(()=>calculate({...req,cargos:[{...cargo,...parts}]}),/第 1 行/);
});

test("text dimensions use numeric container bounds",()=>{
  const result=calculate({...req,containers:[{...c,lengthCm:"55",widthCm:"90",payloadKg:"2500"}]});
  assert.equal(result.bestContainerId,null);
});

test("incomplete and altered layouts are discarded on resume in both modes",()=>{
  for(const loadingGoal of [undefined,fixed]){
    const request={...req,loadingGoal};
    const first=calculate(request).evaluations[0];
    assert.ok(first.layoutFingerprint);
    for (const change of [
      x=>x.packedBoxes[0].placed.pop(),
      x=>x.resumePackedBoxes[0].placed.pop(),
      x=>x.packedBoxes[0].placed[0].physicalXCm+=5000,
      x=>x.packedBoxes[0].placed[1].unitKey=x.packedBoxes[0].placed[0].unitKey,
      x=>x.totalWeightKg=0,
      x=>x.boxes=7,
    ]){
      const old=JSON.parse(JSON.stringify(first));
      change(old);
      const next=calculate({...request,resumeEvaluations:[old]}).evaluations[0];
      assert.equal(next.boxes,1);
      assert.equal(next.totalWeightKg,1000);
      assert.deepEqual(next.packedBoxes,first.packedBoxes);
      assert.deepEqual(next.resumePackedBoxes,first.resumePackedBoxes);
    }
  }
});

test("measured openings also block peak and fixed loads with no green stage",()=>{
  for(const options of [{optimizationGoal:"overall"},{optimizationGoal:"peak"},{loadingGoal:fixed}]){
    const stages=[];
    const r=calculate({...req,...options,accessSettings:{doorsByContainer:{[c.id]:{doorWidthCm:50}}}},
      {onStageResult:s=>stages.push(s)});
    for(const s of [...stages,r]) {
      assert.equal(s.bestContainerId,null);
      assert.ok(s.evaluations.every(e=>e.fitStatus!=="fit"&&!e.feasible));
    }
  }
});

test("dense mixed cartons are rebalanced at unchanged capacity, including a strict search",()=>{
  const rows = [
    {id:"a",type:"normal",lengthCm:117,widthCm:77,heightCm:119,quantity:12,weightKg:30,keepUpright:true},
    {id:"b",type:"normal",lengthCm:58,widthCm:77,heightCm:119,quantity:36,weightKg:30,keepUpright:true}
  ];
  for (const skipBelowWeightKg of [18000,0]) {
  const r=calculate({...req,cargos:rows,balanceSettings:{skipBelowWeightKg}});
  assert.equal(r.bestContainerId,"20gp");
  const e=r.evaluations[0], v=e.packedBoxes[0].balanceValidation;
  assert.equal(e.boxes,1);
  assert.equal(e.packedBoxes[0].placed.length,48);
  assert.equal(v.severity,"green");
  assert.ok(Math.abs(v.loads.frontPercent-50)<0.01 && Math.abs(v.loads.leftPercent-50)<0.01);
  assert.equal(e.volumeUtilization.overallPercent.toFixed(2),"96.28");
  assert.equal(e.packedBoxes[0].strategySummary.rebalanced.from,"red");
  const model=buildPackingReportModel({container:c,cargos:rows,evaluation:e,globalGapCm:1},e.packedBoxes);
  assert.equal(model.boxes[0].access.status,"review");
  assert.ok(!model.boxes[0].access.issues.some(item=>item.code==="balanceExemption"));
  }
});

test("each cabinet in PDF model is checked with its own measured aperture",()=>{
  const first=calculate(req).evaluations[0].packedBoxes[0];
  const opts={...req,container:c,accessSettings:{doorsByContainer:{"20gp":{doorWidthCm:50},"40gp":{doorWidthCm:221}}}};
  const model=buildPackingReportModel(opts,[{...first,container:c},{...first,index:2,container:{...c,id:"40gp"}}]);
  assert.equal(model.boxes[0].access.status,"blocked");
  assert.equal(model.boxes[0].access.steps.length,0);
  assert.equal(model.boxes[1].access.steps.length,2);
});
