import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planLoadingAccess as plan} from '../src/services/loadingAccess.js';
import {accessMessage} from '../src/i18n/loadingAccessText.js';

const dry = { id:'20gp', lengthCm:590, widthCm:235, heightCm:239, doorWidthCm:234, doorHeightCm:228, payloadKg:1800 };
const truck = { gapCm:1, truckWidthCm:75, truckHeightCm:180, truckLengthCm:230, capacityKg:2000,
  liftHeightCm:190, travelLiftCm:5, sideClearanceCm:2, forkLengthCm:100, shiftCm:14, approachCm:600 };
const item = { xCm:10, yCm:15, zCm:0, lengthCm:100, widthCm:100, heightCm:90, weightKg:900 };
function blocked(result,code) {
  assert.equal(result.status,'blocked');
  assert.equal(result.steps.length,0);
  const issue=result.issues.find(p=>p.code===code && p.severity==='blocked');
  assert.ok(issue,JSON.stringify(result.issues));
  assert.notEqual(accessMessage(issue,'zh-CN'),accessMessage({},'zh-CN'));
  assert.notEqual(accessMessage(issue,'en-US'),accessMessage({},'en-US'));
}

test('each type uses only its measured door, with shared vehicle settings and legacy fallback',()=>{
  const other={...dry,id:'40hq'};
  const tall={...item,yCm:67.5,heightCm:190};
  const settings={...truck,doorWidthCm:30,doorHeightCm:120,
    doorsByContainer:{'20gp':{doorWidthCm:104,doorHeightCm:194},'40hq':{doorWidthCm:124,doorHeightCm:218}}};
  const original=structuredClone(settings);
  blocked(plan(dry,[tall],settings),'doorHeight');
  const result=plan(other,[tall],settings);
  assert.equal(result.status,'pass');
  assert.equal(result.doorHeightCm,218);
  assert.equal(result.doorWidthCm,124);
  const fallback=plan({...dry,id:'45hq'},[tall],settings);
  assert.equal(fallback.doorWidthCm,dry.doorWidthCm);
  assert.equal(fallback.status,'pass');
  assert.deepEqual(settings,original);
  blocked(plan(other,[tall],{...settings,capacityKg:800}),'capacity');
  blocked(plan(dry,[tall],{...truck,doorContainerId:dry.id,doorWidthCm:95}),'doorWidth');
  assert.equal(plan(other,[tall],{...truck,doorContainerId:dry.id,doorWidthCm:95}).status,'pass');
});

test('custom special equipment cannot issue a dry container forklift schedule',()=>{
  for (const equipmentClass of ['FR','OT','TANK','GARMENT']) {
    const out=plan({...dry,id:'custom',equipmentClass},[item],truck);
    assert.equal(out.status,'review');
    assert.equal(out.steps.length,0);
    assert.ok(out.issues.some(i=>i.code==='special'));
  }
});

test('sum of piece weights cannot exceed the container payload even if each lift is below vehicle capacity',()=>{
  const pair=[item,{...item,xCm:180}];
  assert.equal(plan(dry,pair,truck).status,'pass');
  for(const equipmentClass of ['GP','FR']) blocked(plan({...dry,equipmentClass,payloadKg:1799},pair,truck),'payload');
  blocked(plan({...dry,payloadKg:-1},pair,truck),'invalidPayload');
});

test('tiny or explicitly insufficient bearing area cannot issue an order under review status',()=>{
  const stack=offset=>[item,{...item,zCm:item.heightCm,xCm:item.xCm+offset}];
  blocked(plan(dry,stack(99),truck),'supportLimit');
  blocked(plan(dry,stack(21),{...truck,supportRatioPercent:80}),'supportLimit');
  blocked(plan({...dry,supportSettings:{supportRatio:.95}},stack(6),truck),'supportLimit');
  const fragile=stack(2);fragile[1].nonStack=true;
  blocked(plan(dry,fragile,{...truck,nonStackSupportRatioPercent:98.5}),'supportLimit');
  assert.equal(plan(dry,stack(20),{...truck,supportRatioPercent:80}).steps.length,2);
  assert.equal(plan(dry,stack(25),{...truck,supportRatioPercent:75}).steps.length,2);
});

test('non-stack and orientation constraints also apply when recalculating a saved schedule',()=>{
  const base={...item,cargoIndex:0};
  blocked(plan(dry,[base,{...item,zCm:90}],{...truck,cargos:[{type:'nonstack'}]}),'noTop');
  blocked(plan(dry,[{...base,orientationKey:'WLH'}],{...truck,cargos:[{noRotate:true}]}),'orientation');
  blocked(plan(dry,[{...base,orientationKey:'WHL',keepUpright:true}],truck),'orientation');
  assert.equal(plan(dry,[{...base,orientationKey:'WLH',keepUpright:true}],truck).status,'pass');
});

test('missing records, invalid measurements and duplicate piece keys cannot issue a loading order',()=>{
  for (const bad of [[null],new Array(1),[{}],{length:1}]) blocked(plan(dry,bad,truck),'geometry');
  blocked(plan(dry,[item],{...truck,doorsByContainer:{'20gp':{doorHeightCm:'?'}}}),'invalidSettings');
  blocked(plan(dry,[{...item,unitKey:'u'},{...item,xCm:145,unitKey:'u'}],truck),'duplicate');
  const many=plan(dry,Array(3001).fill(null),truck);
  assert.equal(many.steps.length,0);
  assert.ok(many.issues.some(i=>i.code==='batch'));
});

test('side shift can use both directions about one straight vehicle lane',()=>{
  const narrow={...dry,doorWidthCm:210};
  // Entry at Y=63, final center at Y=53. A lane at Y=58 only needs ±5 cm.
  const r=plan(narrow,[{...item,yCm:3}],{...truck,shiftCm:5});
  assert.equal(r.status,'pass');
  assert.equal(r.steps[0].truckYCm,58);
  assert.equal(r.steps[0].sideShiftCm,-5);
  blocked(plan(narrow,[{...item,yCm:3}],{...truck,shiftCm:4.99}),'sideShift');
});
