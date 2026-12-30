import {test} from 'node:test';
import assert from 'node:assert/strict';
import {toursFor, flows, followAction, targets} from '../src/features/guidedTours/tourModel.js';
import {zh,en} from '../src/features/guidedTours/guideText.js';

test('role and granted menus bound guide availability',()=>{
 const all=()=>true;
 assert.deepEqual(toursFor('OVERSEA_AGENT',all),['track','voyage']);
 assert.deepEqual(toursFor('CUSTOMER',all),['mine','journey']);
 assert.deepEqual(toursFor('BUSINESS',k=>k==='packing'),['pack']);
 assert.deepEqual(toursFor('ADMIN',k=>k==='business'),['agent']);
 assert.deepEqual(toursFor('ADMIN',all),['importList','assign','agent','track','voyage','pack']);
 assert.deepEqual(toursFor('CUSTOMER',()=>false),[]);
 assert.deepEqual(toursFor('UNKNOWN',all),[]);
});
test('no selection, lost selection, cancellation or stale alert gives a receipt',()=>{
 const closed={assignment:'closed',receipt:true};
 for(const s of ['tickets','open','customer','failure'])
   assert.equal(followAction('assign',s,closed),'tickets');
 assert.equal(followAction('assign','confirm',{assignment:'closed',selected:true}),'open');
 assert.equal(followAction('assign','publish',{assignment:'closed'}),'tickets');
 assert.equal(followAction('assign','confirm',{assignment:'error',receipt:true}),'failure');
});
test('guide follows selection, receipt and failed retry without issuing a command',()=>{
 const next=(step,assignment)=>followAction('assign',step,{assignment});
 assert.equal(next('open','choose'),'customer');
 assert.equal(next('customer','selected'),'publish');
 assert.equal(next('confirm','selected'),'confirm');
 assert.equal(next('confirm','choose'),'customer');
 assert.equal(next('failure','saving'),'confirm');
 assert.equal(followAction('assign','confirm',{assignment:'closed',receipt:true}),'receipt');
 assert.equal(followAction('agent','agent',{}),'link');
 assert.equal(followAction('agent','transfer',{submitting:true}),'review');
 assert.equal(followAction('pack','run',{results:true}),'summary');
});
test('each step has a selector, localized title and instructions',()=>{
 for(const f of Object.values(flows)){
  assert.match(f.path,/^\/[a-z-]+(?:\/[a-z-]+){1,2}$/);
  for (const k of f.steps) {
   assert.ok(targets[k]);
   for(const lang of [zh,en])assert.equal(lang[k==='agent'?'agentStep':k].length,2);
  }
 }
});

test('route tutorials follow opening and closing the detail without selecting a shipment',()=>{
 for(const key of ['voyage','journey']){
  assert.equal(followAction(key,flows[key].steps[0],{inDetail:true}),'ports');
  assert.equal(followAction(key,'boxes',{inDetail:true}),'boxes');
  assert.equal(followAction(key,'dates',{inDetail:false}),key==='journey'?'expandTicket':'viewRoute');
 }
});
test('task guide follows the live task without marking the preview as submitted',()=>{
 const step=(v)=>followAction('importList','recipient',v)
 assert.equal(step({}),'recipient')
 assert.equal(step({targetChosen:true}),'uploadList')
 assert.equal(step({targetChosen:true,readyToBind:true}),'bindList')
 assert.equal(step({readyToBind:true}),'recipient')
 assert.equal(step({boundResult:true}),'batchResult')
 assert.equal(step({previousBatch:true}),'freshBatch')
})
