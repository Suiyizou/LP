import assert from "node:assert/strict";
import test from "node:test";
import { capacityBound, createFleetSearch } from "../src/workers/fleetSearch.js";
import { mixedStackSearch, rebalanceRows, uniformGrids } from "../src/workers/mixedStackSearch.js";

const box = {id:"one", lengthCm:590, widthCm:235, heightCm:240, payloadKg:18000};
function unit(i,l,w,h,kg,gap=1,nonStack=false,upright=true) {
  const poses = [["LWH",l,w,h],["WLH",w,l,h]];
  if (!upright) poses.push(["WHL",w,h,l],["HLW",h,l,w]);
  return {unitKey:String(i),cargoIndex:i,baseLengthCm:l,baseWidthCm:w,baseHeightCm:h,
    weightKg:kg,nonStack,keepUpright:upright,gapCm:gap,rotatable:true,volumeM3:l*w*h/1e6,
    orientations:poses.map(([orientationKey,x,y,z])=>({
      orientationKey,lengthCm:x+gap,widthCm:y+gap,heightCm:z,
      physicalLengthCm:x,physicalWidthCm:y,physicalHeightCm:z
    }))};
}
const place = (u,p) => ({...u,...p});
const opts = {orientations:u=>u.orientations,place,rounds:8};
const api = {place,balance:()=>({score:0,severity:"green"}),allowed:(c,a)=>a.every(p=>p.widthCm<=c.doorWidthCm || c.doorWidthCm==null)};

test("reusing a container ID cannot bypass a new payload, size or door constraint",()=>{
  const unitList=[unit(0,110,100,90,500)];
  const search=createFleetSearch([box],unitList,true,api);
  assert.equal(search.single(box).length,1);
  assert.equal(search.single({...box,payloadKg:200}),null);
  assert.equal(search.single({...box,lengthCm:55}),null);
  assert.equal(search.single({...box,doorWidthCm:90}),null);
});

test("unknown or reference-only equipment cannot supply a load or a misleading capacity bound",()=>{
  for (const change of [{packingEligible:false},{payloadKg:0},{payloadKg:Infinity},
      {payloadKg:null},{payloadKg:NaN},{heightCm:Infinity},{lengthCm:-10,widthCm:-10}]) {
    const c={...box,...change};
    assert.equal(createFleetSearch([c],[unit(0,10,10,10,5)],true,api).single(c),null);
    assert.deepEqual(capacityBound([c],1,50,33),{});
  }
  assert.deepEqual(capacityBound([box],1,NaN,33),{});
  assert.deepEqual(capacityBound([box],1,50,33,Infinity),{});
});

test("equal dimensions with distinct allowed faces cannot share an unlawful pose",()=>{
  const items=[unit(0,120,80,60,30),unit(1,120,80,60,30)];
  items[0].orientations.pop();
  items[1].orientations.shift();
  items[1].cargoIndex=0;
  assert.equal([...uniformGrids(box,items,place)].length,0);
  const trials=[...mixedStackSearch(box,items,opts)];
  assert.ok(trials.length>0);
  for (const placed of trials) {
    assert.equal(placed.length,2);
    for (const p of placed) assert.equal(p.orientationKey,items[Number(p.unitKey)].orientations[0].orientationKey);
  }
});

test("uniform grids respect numeric dimensions, top limits and mixed unit weights",()=>{
  const items=Array.from({length:4},(_,i)=>({...unit(i,100,100,100,500),cargoIndex:0}));
  const c={...box,lengthCm:"202",widthCm:"101",heightLimitCm:200};
  const [grid]=uniformGrids(c,items,place);
  assert.equal(grid.length,2);
  assert.ok(grid.every(p=>p.z===0));
  items[3].weightKg=900;
  assert.equal([...uniformGrids(c,items,place)].length,0);
  assert.equal([...mixedStackSearch(box,[unit(1,5,5,5,-5)],opts)].length,0);
});

// Check the emitted geometry without calling the worker's own validators.
function verify(c,items,load) {
  const eps=1e-6;
  assert.equal(new Set(load.map(p=>p.unitKey)).size,load.length);
  assert.ok(load.reduce((s,p)=>s+p.weightKg,0)<=c.payloadKg+eps);
  for(const p of load){
    const source=items.find(u=>u.unitKey===p.unitKey);
    assert.ok(source.orientations.some(o=>Object.keys(o).every(k=>o[k]===p[k])));
    assert.ok(p.x>=-eps&&p.y>=-eps&&p.z>=-eps);
    assert.ok(p.x+p.lengthCm<=c.lengthCm+eps&&p.y+p.widthCm<=c.widthCm+eps&&p.z+p.heightCm<=c.heightCm+eps);
    let supported=p.z<eps;
    for(const q of load){
      if(p===q)continue;
      if(p.x+p.lengthCm<=q.x+eps||q.x+q.lengthCm<=p.x+eps||
        p.y+p.widthCm<=q.y+eps||q.y+q.widthCm<=p.y+eps)continue;
      assert.ok(p.z+p.heightCm<=q.z+eps||q.z+q.heightCm<=p.z+eps);
      if(q.z<p.z)assert.equal(q.nonStack,false);
      if(Math.abs(q.z+q.heightCm-p.z)>eps)continue;
      const margin=(q.gapCm-p.gapCm)/2;
      supported ||= p.x>=q.x+margin-eps&&p.y>=q.y+margin-eps&&
        p.x+p.lengthCm<=q.x+q.lengthCm-margin+eps&&p.y+p.widthCm<=q.y+q.widthCm-margin+eps;
    }
    assert.ok(supported);
  }
}

test("mixed poses, no-top, different clearances and heavy row rearrangements pass an independent audit",()=>{
  let seed=7789;
  const draw=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n);
  let n=0;
  for(let run=0;run<64;run++){
    const c={...box,payloadKg:3000+draw(16000),balanceSettings:{skipBelowWeightKg:run%2?1000:40000}};
    const items=Array.from({length:16},(_,i)=>unit(i,40+draw(120),35+draw(90),25+draw(90),
      100+draw(1000),draw(5)/2,draw(4)===0,draw(3)===0));
    for(const placed of mixedStackSearch(c,items,opts)){
      verify(c,items,placed);
      const shifted=rebalanceRows(c,placed,(b,p)=>({score:p===placed?9:1,severity:"green"}));
      verify(c,items,shifted);
      n++;
    }
  }
  assert.equal(n,512);
});
