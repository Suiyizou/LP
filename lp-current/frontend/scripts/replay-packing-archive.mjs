// Frozen, non-customer examples. Run outside the product, against this checkout.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {availableParallelism} from 'node:os';
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import assert from 'node:assert/strict';
import {ALL_CONTAINERS,calculate,auditEvaluation} from './packing-history-audit.mjs';

const data=new URL('../test/fixtures/packing-history-v1.jsonl',import.meta.url);
const read=()=>readFileSync(data,'utf8').replaceAll('\r\n','\n');
const hash=x=>createHash('sha256').update(x).digest('hex');
const input=read();
const cases=input.trim().split('\n').map(line=>JSON.parse(line));
function run(t) {
  const {group,id,searchMode,expected,cargos,containers,gap}=t;
  const result=calculate({cargos,containers:ALL_CONTAINERS.filter(c=>containers.includes(c.id)),
    globalGapCm:gap,searchMode,accessSettings:{doorEnd:'max'},optimizationGoal:'smart',
    utilizationPercent:90,supportRatioPercent:80,nonStackSupportRatioPercent:98.5});
  const choice=result.evaluations.find(e=>e.container.id===result.bestContainerId);
  if(expected.fitStatuses){
    assert.ok(!choice && !result.bestContainerId,'unexpected recommendation');
    const statuses=result.evaluations.map(e=>[e.container.id,e.fitStatus,e.loadingStatus||''].join(':'));
    assert.deepEqual(statuses,expected.fitStatuses,'expected rejection reason changed');
    return {group,id,searchMode,blocked:true};
  }
  assert.ok(choice?.feasible && choice.complianceFeasible,'lost feasible plan');
  const a=auditEvaluation(choice,cargos,containers,{gap,requireAll:true,requireFull:true});
  assert.deepEqual(a.errors,[]);
  assert.ok(a.balance.every(v=>['green','yellow'].includes(v)),'invalid balance');
  assert.ok(a.access.every(v=>['ready','review'].includes(v)),'invalid loading access');
  const max=Math.max(...result.evaluations.filter(e=>e.fitStatus==='fit' && e.volumeUtilization)
    .map(e=>e.volumeUtilization.overallPercent));
  assert.ok(Number.isFinite(max)&&Number.isFinite(a.pct)&&max-a.pct<=2.000001,'smart margin');
  const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
  const changes=[];
  if(choice.container.id!==expected.bestId || !same(a.ids,expected.boxIds))changes.push('container');
  if(Math.abs(a.pct-expected.pct)>1e-6)changes.push('utilization');
  if(!same(a.balance,expected.balance))changes.push('balance');
  if(!same(a.access,expected.access))changes.push('access');
  return {group,id,searchMode,boxes:a.ids,pct:a.pct,pieces:a.loadedQty,balance:a.balance,access:a.access,changes};
}
if (!isMainThread){
  // Distribute the long standard cases across the workers.
  for(let i=workerData.index;i<cases.length;i+=workerData.count){
    const t=cases[i];
    try{parentPort.postMessage({i,...run(t)});}
    catch(error){parentPort.postMessage({i,group:t.group,id:t.id,error:error.message});}
  }
} else {
  const expectedHash='c3d0ea2cee80419f46877ab882fac7a863995961a4d82642646610d93bae6043';
  assert.equal(hash(input),expectedHash,'historical input changed');
  const base=fileURLToPath(new URL('../../output/packing-history/',import.meta.url));
  mkdirSync(base,{recursive:true});
  const dir=mkdtempSync(join(base,'archive-'+Date.now()+'-'));
  const count=Math.max(1,Math.min(6,availableParallelism()-1));
  const rows=[];
  const started=new Date().toISOString();
  console.log(dir);
  await Promise.all(Array.from({length:count},(_,index)=>new Promise((ok,fail)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{index,count}});
    w.on('message',r=>{rows.push(r);if(rows.length%50===0) console.log(rows.length,'/',cases.length);});
    w.on('error',fail);
    w.on('exit',code=>code?fail(Error('worker exit '+code)):ok());
  })));
  rows.sort((a,b)=>a.i-b.i);
  assert.equal(rows.length,492);
  assert.ok(rows.every((r,i)=>r.i===i));
  const errors=rows.filter(r=>r.error);
  const changes=rows.filter(r=>r.changes?.length);
  const groups={};
  for(const group of ['330','81-fast','81-standard']){
    const g=rows.filter(r=>r.group===group);
    groups[group]={cases:g.length,blocked:g.filter(r=>r.blocked).length,
      boxes:g.reduce((s,r)=>s+(r.boxes?.length||0),0),yellow:g.filter(r=>r.balance?.includes('yellow')).map(r=>r.id)};
  }
  const summary={started,finished:new Date().toISOString(),node:process.version,baseline:'df412bc',
    input:expectedHash,worker:hash(readFileSync(new URL('../src/workers/packingWorker.js',import.meta.url))),
    groups,errors:errors.length,reviewChanges:changes.length};
  writeFileSync(join(dir,'archive.json'),JSON.stringify({summary,rows},null,2)+'\n');
  console.log(JSON.stringify(summary));
  if(errors.length || changes.length)process.exitCode=errors.length?1:2;
}
