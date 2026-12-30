import test from "node:test";
import assert from "node:assert/strict";
import { calculate } from "../src/workers/packingWorker.js";
import { cloneDefaultContainers } from "../src/services/localData.js";
import { planLoadingAccess } from "../src/services/loadingAccess.js";
import { capacityBound } from "../src/workers/fleetSearch.js";
import { retainPackingCandidates } from "../src/utils/packingCandidate.js";

const cargo = (lengthCm, widthCm, heightCm, quantity, weightKg = 30) =>
  ({ id: "row", lengthCm, widthCm, heightCm, quantity, weightKg, keepUpright: true });
const types = (...ids) => cloneDefaultContainers().filter(c => ids.includes(c.id));
const run = (containers, cargos, changes={}) => calculate({
  optimizationGoal:"overall", containers, cargos, globalGapCm:1, accessSettings:{doorEnd:"max"},
  supportRatioPercent:80, searchMode:"fast", ...changes
});

test("regular cartons clear the door, preserve mass and go above 90% of true volume", () => {
  const rows = [cargo(58,77,79,90)];
  const result = run(types("20gp"), rows);
  const e = result.evaluations[0];
  assert.equal(e.boxes,1);
  const placed=e.packedBoxes[0].placed;
  assert.equal(placed.length,90);
  assert.equal(new Set(placed.map(p=>p.unitKey)).size,90);
  assert.ok(placed.every(p=>p.physicalHeightCm===79));
  assert.equal(planLoadingAccess(e.container,placed,{gapCm:1,cargos:rows}).steps.length,90);
  assert.equal(result.advice.gapM3,0);
  assert.ok(Math.abs(result.advice.overall-100*58*77*79*90/(590*235.2*239.5))<1e-6);
});

test("a remainder is reallocated into mixed types with a unique key per unit", () => {
  const result=run(types("20gp","20hq"), [cargo(94,92,125,1,475),cargo(130,100,120,21,585)], {globalGapCm:1.5});
  assert.equal(result.bestContainerId,"mixed-plan");
  const e=result.evaluations[0], all=e.packedBoxes.flatMap(b=>b.placed);
  assert.equal(all.length,22);
  assert.equal(new Set(all.map(p=>p.unitKey)).size,22);
  assert.equal(result.advice.boxes.length,2);
  assert.equal(result.advice.boxes.reduce((a,b)=>a+b.weightKg,0),12760);
  assert.equal(result.advice.boxes.every(b=>b.status==="review"||b.status==="ready"),true);
  assert.ok(result.advice.payloadLimited===false);
});

test("the grid alternative resolves a narrow doorway precedence cycle",()=>{
  const r=run(types("20hq"),[cargo(120,114,120,12,653)],{globalGapCm:.5});
  assert.equal(r.bestContainerId,"20hq");
  assert.equal(r.evaluations[0].boxes,1);
  assert.equal(r.evaluations[0].loadingStatus,"review");
});

test("a known forklift or entry failure cannot become the recommended shipment",()=>{
  const r=run(types("20gp"),[cargo(100,80,60,3,500)],{accessSettings:{capacityKg:490}});
  assert.equal(r.bestContainerId,null);
  assert.equal(r.evaluations[0].fitStatus,"loading-blocked");
  assert.equal(r.advice,undefined);
});

test("payload, gap and unknown dimensions cannot manufacture a 90 percent opportunity",()=>{
  const c=types("20gp","20hq","40gp","40hq","45hq");
  const b=capacityBound(c,93.528148,74575,137.006874144);
  assert.ok(b.payloadLimited && b.maxPercent<90);
  const d=capacityBound(c,74.94807,13625,86.022254976,78);
  assert.ok(Math.abs(d.maxPercent-87.12637)<.001);
  assert.deepEqual(capacityBound([{...c[0],widthCm:null}],1,1,34),{});
});

test("position locks and no-top cargo survive a second search, even on a flat rack",()=>{
  const r=run(types("20fr"),[{...cargo(200,100,80,4),nonStack:true,noRotate:true}]);
  assert.equal(r.advice.boxes[0].status,"special");
  assert.ok(r.evaluations[0].packedBoxes[0].placed.every(p=>p.physicalZCm===0&&p.physicalLengthCm===200));
});

test("a partial calculation cannot replace advice on the retained winner",()=>{
  const e=(id,pct)=>({container:{id},fitStatus:"fit",feasible:true,optimizationGoal:"overall",volumeUtilization:{overallPercent:pct},boxes:1});
  const before={bestContainerId:"a",evaluations:[e("a",80)],advice:{overall:80}};
  const after={bestContainerId:"b",evaluations:[e("b",50)],advice:{overall:50}};
  assert.equal(retainPackingCandidates(after,before).advice.overall,80);
});
