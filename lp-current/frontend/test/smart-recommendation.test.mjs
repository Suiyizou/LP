import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate } from '../src/workers/packingWorker.js';
import { cloneDefaultContainers } from '../src/services/localData.js';
import { rankSmart } from '../src/utils/smartRecommendation.js';
import { retainPackingCandidates } from '../src/utils/packingCandidate.js';

const dry = cloneDefaultContainers().filter(c=>['20gp','20hq','40gp','40hq','45hq'].includes(c.id));
const req = {containers:dry,globalGapCm:1,accessSettings:{doorEnd:'max'},supportRatioPercent:80,
  nonStackSupportRatioPercent:98.5,utilizationPercent:90,searchMode:'fast',loadingGoal:{mode:'all-cargo'}};
const cargo=(id,lengthCm,widthCm,heightCm,quantity,weightKg,extra={})=>({id,type:'normal',lengthCm,widthCm,heightCm,quantity,weightKg,totalWeightKg:quantity*weightKg,...extra});
const mock=(p,boxes,level='green',status='review')=>({feasible:true,complianceFeasible:true,fitStatus:'fit',container:{id:String(p)},boxes,
  volumeUtilization:{overallPercent:p},packedBoxes:Array.from({length:boxes},()=>({balanceValidation:{severity:level}})),loadingStatus:status});

test('one inclusive margin from the maximum, independent of ties, grade or blocked competitors',()=>{
 const list=[mock(90,4),mock(89,3),mock(88,2),mock(87.99,1)];
 assert.equal(rankSmart(list,'smart').saved,2);
 assert.equal(list[0].boxes,2);
 for(const bad of [mock(89,1,'yellow'),mock(89,1,'red'),mock(89,1,'green','blocked'),mock(89,1,'green','unknown'),mock(89,1,'green','special')]){
   const choices=[mock(90,2),bad];rankSmart(choices,'smart');assert.equal(choices[0].boxes,2);
 }
});

test('smart, maximum and retention agree on clearly marked alternatives',()=>{
 const cargos=[cargo('upright',80,75,240,42,30,{keepUpright:true})];
 const max=calculate({...req,cargos,optimizationGoal:'overall'});
 assert.equal(max.bestContainerId,'20hq');
 let partial;
 const smart=calculate({...req,cargos},{onStageResult:s=>{partial=retainPackingCandidates(s,partial);}});
 assert.equal(smart.bestContainerId,'40hq');
 assert.equal(smart.smartChoice.saved,1);
 assert.equal(retainPackingCandidates(smart,partial).bestContainerId,'40hq');
 assert.equal(retainPackingCandidates(max,smart).bestContainerId,'20hq');
});
test('heavy mixed pallet split fits two cabinets with both physical checks green',()=>{
 const cargos=[cargo('a',117,117,96,11,1744),cargo('b',161,116,171,15,627.6,{type:'pallet'})];
 const best=calculate({...req,cargos,optimizationGoal:'smart'}).evaluations[0];
 assert.deepEqual(best.packedBoxes.map(b=>b.container.id).sort(),['20gp','40gp']);
 assert.ok(best.volumeUtilization.overallPercent>61.7);
 assert.equal(best.packedBoxes.flatMap(b=>b.placed).filter(p=>p.cargoIndex===1 && p.physicalHeightCm===171).length,15);
 assert.ok(best.packedBoxes.every(b=>b.balanceValidation.severity==='green'));
 assert.equal(new Set(best.packedBoxes.flatMap(b=>b.placed.map(p=>p.unitKey))).size,26);
});
test('fixed capacity repairs a failed prefix but never marks missing required goods fulfilled',()=>{
 for (const loadRequirement of ['required','optional']){
 const cargos=[cargo('a',117,77,119,12,30,{keepUpright:true}),cargo('b',58,77,119,36,30,{keepUpright:true}),cargo('c',58,77,119,6,30,{keepUpright:true,loadRequirement})];
 const result=calculate({...req,cargos,loadingGoal:{mode:'fixed-capacity',containerId:'20gp',containerCount:1}});
 const e=result.evaluations[0];
 assert.equal(e.loadedTotals.totalQuantity,48);assert.equal(e.unloadedByCargo.length,1);
 assert.equal(e.unloadedByCargo[0].quantity,6);assert.equal(e.unloadedByCargo[0].weightKg,180);
 assert.equal(e.requiredFulfilled,loadRequirement==='optional');
 assert.equal(result.bestContainerId,loadRequirement==='optional'?'20gp':null);
 if(loadRequirement==='required')assert.ok(e.validPartial);
 }
});
test('a fixed count survives a two-container request and never allocates a third',()=>{
 const cargos=[cargo('box',110,100,80,4,8000,{keepUpright:true})];
 const e=calculate({...req,cargos,loadingGoal:{mode:'fixed-capacity',containerId:'20gp',containerCount:2}}).evaluations[0];
 assert.equal(e.boxes,2);assert.equal(e.requiredFulfilled,true);
 assert.deepEqual(e.packedBoxes.map(b=>b.balanceValidation.totalWeightKg),[16000,16000]);
});
test('computed grouping never hides a full second cabinet or inflates the overflow',()=>{
 for(const n of [72,73]){
  const cargos=[cargo('a',117,77,119,24,30,{keepUpright:true}),cargo('b',58,77,119,n,30,{keepUpright:true})];
  const result=calculate({...req,cargos,loadingGoal:{mode:'fixed-capacity',containerId:'20gp',containerCount:2}});
  const e=result.evaluations[0];
  assert.equal(e.boxes,2);
  assert.equal(e.loadedTotals.totalQuantity,96);
  assert.equal(e.unloadedByCargo.reduce((s,r)=>s+r.quantity,0),n-72);
  assert.equal(e.requiredFulfilled,n===72);
  assert.equal(new Set(e.packedBoxes.flatMap(b=>b.placed.map(p=>p.unitKey))).size,96);
 }
});

test('at equal count and quantity a balanced arrangement replaces an earlier yellow one', () => {
  const cargos = [
    cargo('long', 111, 80, 150, 36, 31, {keepUpright: true, noRotate: true}),
    cargo('short', 55, 80, 150, 108, 23, {keepUpright: true, noRotate: true})
  ];
  const loadingGoal = {mode: 'fixed-capacity', containerId: '20fr', containerCount: 24};
  let retained;
  const result = calculate({...req, containers: cloneDefaultContainers(), cargos, searchMode: 'standard', loadingGoal}, {
    onStageResult: stage => { retained = retainPackingCandidates(stage, retained); }
  });
  for (const plan of [result, retainPackingCandidates(result, retained)]) {
    const [e] = plan.evaluations;
    assert.equal(plan.bestContainerId, '20fr');
    assert.equal(e.boxes, 3);
    assert.equal(e.loadedTotals.totalQuantity, 144);
    assert.ok(e.packedBoxes.every(b => b.balanceValidation.severity === 'green'));
  }
});

for (const searchMode of ['standard', 'fast']) {
  test(`fixed loading reserves lift clearance when a second layer reaches the roof (${searchMode})`, () => {
    const cargos = [
      cargo('long', 239, 77, 135, 12, 31, {keepUpright: true, noRotate: true}),
      cargo('short', 119, 77, 135, 36, 23, {keepUpright: true, noRotate: true})
    ];
    for (const containerCount of [1, 24]) {
      const loadingGoal = {mode: 'fixed-capacity', containerId: '40hq', containerCount};
      const result = calculate({...req, cargos, searchMode, loadingGoal});
      const [e] = result.evaluations;
      assert.ok(e.packedBoxes.every(b => b.placed.every(p => p.physicalZCm === 0)));
      assert.equal(e.boxes, containerCount === 1 ? 1 : 2);
      if (containerCount === 1) {
        assert.equal(result.bestContainerId, null);
        assert.equal(e.validPartial, true);
        assert.equal(e.requiredFulfilled, false);
        assert.equal(e.loadedTotals.totalQuantity, 30);
        assert.equal(e.unloadedByCargo.reduce((n, row) => n + row.quantity, 0), 18);
      } else {
        assert.equal(result.bestContainerId, '40hq');
        assert.equal(e.goalStatus, 'complete');
        assert.equal(e.loadedTotals.totalQuantity, 48);
        assert.notEqual(e.loadingStatus, 'blocked');
      }
    }
  });

  test(`raising a fixed ceiling does not split a complete dense manifest (${searchMode})`, () => {
    for (const [target, limits] of [[1, [2]], [2, [2, 3, 24]], [3, [24]]]) {
      const cargos = [
        cargo('long', 117, 77, 119, target * 12, 30, {keepUpright: true}),
        cargo('short', 58, 77, 119, target * 36, 25, {keepUpright: true})
      ];
      for (const containerCount of limits) {
        const loadingGoal = {mode: 'fixed-capacity', containerId: '20gp', containerCount, optionalObjective: 'volume'};
        let retained;
        const result = calculate({...req, cargos, searchMode, loadingGoal}, {
          onStageResult: stage => { retained = retainPackingCandidates(stage, retained); }
        });
        const [e] = result.evaluations;
        assert.equal(result.loadingGoal.containerCount, containerCount);
        assert.equal(result.bestContainerId, '20gp');
        assert.equal(e.boxes, target, `expected ${target} boxes under limit ${containerCount}`);
        assert.equal(retainPackingCandidates(result, retained).evaluations[0].boxes, target);
        assert.equal(e.goalStatus, 'complete');
        assert.deepEqual(e.unloadedByCargo, []);
        assert.deepEqual(e.loadedTotals.quantityByRow, [target * 12, target * 36]);
        assert.equal(e.volumeUtilization.overallPercent.toFixed(2), '96.28');
        assert.ok(e.packedBoxes.every(box => box.balanceValidation.severity === 'green'));
      }
    }
  });
}
