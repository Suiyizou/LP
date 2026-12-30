import test from 'node:test';
import assert from 'node:assert/strict';
import {calculate} from '../src/workers/packingWorker.js';
import {cloneDefaultContainers} from '../src/services/localData.js';
import {inspectDeck,buildBox} from '../src/features/twin/packingModel.js';
import {planLoadingAccess} from '../src/services/loadingAccess.js';
const containers=cloneDefaultContainers().filter(c=>c.id==='20gp');
const solve=(cargos,options={})=>calculate({containers,cargos,optimizationGoal:'overall',
  accessSettings:{doorEnd:'max'},globalGapCm:1,searchMode:'standard',...options}).evaluations[0];
test('keep low decks when a transfer leaves multiple unmatched units',()=>{
  const dims=[[110,45,82,180,'pallet'],[60,40,35,12,'normal'],[55,45,30,18,'nonstack']];
  for(let a=0;a<3;a++)for(let b=0;b<3;b++){
    if(a===b)continue;
    const cargos=dims.map(([lengthCm,widthCm,heightCm,weightKg,type],i)=>({
      id:'m'+i,name:'row-'+i,lengthCm,widthCm,heightCm,weightKg,type,quantity:[8,30,12][i]+(a===i)-(b===i)
    }));
    const e=solve(cargos);
    assert.ok(e.complianceFeasible && e.boxes===1);
    const box=e.packedBoxes[0],access=planLoadingAccess(e.container,box.placed,{cargos,gapCm:1});
    const m=buildBox(box,e.container,access,e.packedBoxes);
    const deck=inspectDeck(m);
    assert.ok(m.playable&&deck.peak<=82.00001&&deck.floor>=35);
    assert.equal(box.balanceValidation.severity,'green');
    assert.equal(deck.levels[0],0);
    assert.equal(deck.floor,m.items.filter(p=>p.y===0).length);
    assert.ok(deck.coverage>60&&deck.coverage<=100);
  }
});
test('partial container with unequal quantities preserves dimensions, upright constraints and payload',()=>{
  const cargos=[3,5,7,9,3].map((quantity,i)=>({id:'x'+i,name:'x'+i,quantity,weightKg:15+i*7,
    lengthCm:56+i*3,widthCm:37+i,heightCm:37+i*3,noRotate:true,keepUpright:true,type:i%2?'nonstack':'normal'}));
  for(const searchMode of ['fast','standard']){
    const e=solve(cargos,{searchMode});
    assert.ok(e.feasible&&e.complianceFeasible&&e.boxes===1);
    const p=e.packedBoxes[0].placed;
    assert.equal(p.length,27);
    for(const item of p){
      const row=cargos[item.cargoIndex];
      assert.equal(item.physicalLengthCm,row.lengthCm);
      assert.equal(item.physicalHeightCm,row.heightCm);
      assert.equal(item.physicalZCm,0);
    }
  }
});
test('deck inspection counts handling units and actual footprint independently of load order',()=>{
 const info=inspectDeck({L:6,W:2,items:[{y:.5,w:1,d:1,h:.25,count:1,index:2},
   {y:0,w:1,d:1,h:.5,count:1,index:1},{y:0,w:2,d:1,h:1,count:3,index:0}]});
 assert.deepEqual(info.levels,[0,.5]);assert.equal(info.coverage,25);assert.equal(info.floor,4);
 assert.equal(info.peak,100);assert.equal(info.highest.index,0);
});
