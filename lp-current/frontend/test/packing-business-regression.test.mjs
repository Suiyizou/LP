import {test} from "node:test";
import assert from "node:assert/strict";
import {calculate,ALL_CONTAINERS,auditEvaluation} from "../scripts/packing-history-audit.mjs";
import {planningAlternatives} from "../src/utils/packingAlternatives.js";
import {replaySteps,loadingPose} from "../src/visualization/loadingMotion.js";
import {planLoadingAccess} from "../src/services/loadingAccess.js";
const dry=ALL_CONTAINERS.filter(c=>["20gp","20hq","40gp","40hq","45hq"].includes(c.id));
const specials=ALL_CONTAINERS.filter(c=>["FR","OT"].includes(c.equipmentClass));
const base={containers:dry,specialOptions:specials,rackOptions:specials.filter(c=>c.equipmentClass==="FR"),
  optimizationGoal:"smart",searchMode:"standard",globalGapCm:1,accessSettings:{doorEnd:"max"},
  supportRatioPercent:80,nonStackSupportRatioPercent:98.5,utilizationPercent:90,
  loadingGoal:{mode:"all-cargo",containerId:"40hq",containerCount:1,optionalObjective:"volume"}};
const cargo=(lengthCm,widthCm,heightCm,quantity,weightKg,extra={})=>({
  name:"cargo",lengthCm,widthCm,heightCm,quantity,weightKg,totalWeightKg:quantity*weightKg,
  type:"normal",keepUpright:true,nonStack:false,noRotate:false,...extra
});
const packed = (cargos,options={})=>{
  const req={...base,cargos,...options};
  const result=calculate(req);
  const selected=result.evaluations.find(e=>e.container.id===result.bestContainerId);
  if(selected){
    const audit=auditEvaluation(selected,cargos,req.containers.map(c=>c.id),{gap:req.globalGapCm,requireAll:true,requireFull:true});
    assert.deepEqual(audit.errors,[]);
    assert.equal(audit.loadedQty,cargos.reduce((n,c)=>n+c.quantity,0));
  }
  return {result,selected};
};
test("a rack's vertical cargo limit is independent of the horizontal gap, with no extra tolerance",()=>{
  for(const gap of [1,2])for(const h of [299,299.9,300,300.1]){
    const cargos=[cargo(200,200,h,1,600,{noRotate:true})];
    const normal=packed(cargos,{globalGapCm:gap});
    const explicit=packed(cargos,{globalGapCm:gap,containers:base.rackOptions});
    assert.ok(!normal.selected);
    assert.equal(!!normal.result.specialSuggestion,h<=300);
    assert.equal(normal.result.specialSuggestion?.ids[0],explicit.selected?.container.id);
    if(explicit.selected)assert.equal(explicit.selected.loadingStatus,"special");
  }
});
test("do not promote special equipment for a denominator-only gain or duplicate a one-dry-box option",()=>{
  const small=packed([cargo(60,40,40,70,12)]);
  assert.equal(small.result.specialSuggestion,undefined);
  const {result,selected}=packed([cargo(100,100,130,24,451,{type:"pallet"})]);
  const [saving]=planningAlternatives(selected,result.evaluations);
  assert.equal(result.specialSuggestion,undefined);
  assert.equal(selected.boxes,2);
  assert.equal(saving.evaluation.boxes,1);
  assert.equal(saving.saved,1603);
  assert.equal(saving.evaluation.container.id,"40hq");
});
test("freight comparisons exclude unknown rates, mixed currencies and degraded access or balance",()=>{
  const mk=(id,n,price,unit="USD",severity="green",loadingStatus="review")=>({
    container:{id},boxes:n,feasible:true,complianceFeasible:true,fitStatus:"fit",loadingStatus,
    packedBoxes:Array.from({length:n},()=>({balanceValidation:{severity}})),
    recommendation:{priceComparisonEligible:true,priceAvailable:!!price,estimatedFreight:price,referenceCurrency:unit},
    volumeUtilization:{overallPercent:50}
  });
  const b=mk("top",2,100);
  for(const e of [mk("a",1,1,"EUR"),mk("b",1,null)]){
    assert.equal(planningAlternatives(b,[b,e])[0].saved,null);
  }
  for(const e of [mk("x",1,20,"USD","yellow"),mk("y",1,20,"USD","green","blocked")]){
    assert.deepEqual(planningAlternatives(b,[b,e]),[]);
  }
});
test("repartitioning on the same equipment preserves all pieces and clears uneven weight",()=>{
  const {selected}=packed([cargo(160,100,140,20,620,{type:"pallet",nonStack:true})]);
  assert.equal(selected.boxes,2);
  assert.deepEqual(selected.packedBoxes.map(b=>b.balanceValidation.severity),["green","green"]);
});
test("loading preview uses physical positions, actual sequence, both doors, and refuses blocked or duplicate steps",()=>{
  const c=dry.find(c=>c.id==="20gp");
  const rows=[0,1].map(i=>({xCm:22+i*180,yCm:50,zCm:0,lengthCm:90,widthCm:80,heightCm:55,weightKg:42}));
  for(const doorEnd of ["min","max"]){
    const plan=planLoadingAccess(c,rows,{doorEnd,gapCm:1});
    const steps=replaySteps(plan);
    assert.equal(steps.length,2);
    assert.equal(steps[0].u.index,doorEnd==="min"?1:0);
    for(const step of steps){
      const {u}=step;
      const start=loadingPose(step,0);
      assert.ok(doorEnd==="min"?start.x+u.l<0:start.x>plan.lengthCm);
      assert.deepEqual(loadingPose(step,1),{x:u.x,y:u.y,z:u.z});
    }
    assert.deepEqual(replaySteps({...plan,status:"blocked"}),[]);
    assert.deepEqual(replaySteps({...plan,steps:[plan.steps[0],{...plan.steps[0],order:2}]}),[]);
    assert.equal(replaySteps({...plan,doorHeightCm:50})[0].locateOnly,true);
  }
});
