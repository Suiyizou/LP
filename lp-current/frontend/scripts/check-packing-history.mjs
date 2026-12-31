// Run from any working directory. Create a new local receipt on every run.
// Reads only the current checkout. No account, network or production writes.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../', import.meta.url));
const base=resolve(root,'../docs/packing/deck-v1.json');
const full=process.argv.includes('--full');
assert.ok(process.argv.slice(2).every(arg=>arg==='--full'), 'Usage: node scripts/check-packing-history.mjs [--full]');
const out=resolve(root,'../output/packing-history');
mkdirSync(out,{recursive:true});
const run=mkdtempSync(join(out,new Date().toISOString().replace(/[:.]/g,'-')+'-'));
const json=file=>JSON.parse(readFileSync(file,'utf8'));
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const files=['src/workers/packingWorker.js','src/workers/floorSearch.js','src/workers/lowRows.js',
 'src/workers/seaRebalance.js','src/workers/rowSplit.js','src/workers/mixedStackSearch.js',
 'src/utils/packingResumeFingerprint.js','src/utils/smartRecommendation.js','src/utils/packingAlternatives.js',
 'src/visualization/loadingMotion.js','src/visualization/loadingBay.js','src/components/BayPlayback.vue',
 'src/services/loadingAccess.js','src/features/twin/packingModel.js','scripts/compare-floor-plans.mjs',
 'scripts/audit-floor-plans.mjs','scripts/check-packing-history.mjs','../docs/packing/deck-v1.json'];
function hashes(){return Object.fromEntries(files.map(f=>[f,sha(resolve(root,f))]));}
const head=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',windowsHide:true});
const receipt={started:new Date().toISOString(),baseline:json(base).commit,head:head.stdout?.trim()||null,
 scope:full?'full':'quick',node:process.version,files:hashes(),steps:[],passed:false};
function step(name,args){
 const t=Date.now();
 const p=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',windowsHide:true,timeout:600000,maxBuffer:32*1024*1024});
 const log=[p.stdout,p.stderr,p.error?.message].filter(Boolean).join('\n');
 writeFileSync(join(run,name+'.log'),log);
 const ok=!p.error && p.status===0;
 receipt.steps.push({name,args:args.map(a=>a.replaceAll(run,'<output>')),ok,exit:p.status,ms:Date.now()-t});
 console.log(ok?'PASS':'FAIL',name);
 if(!ok) console.error(log.slice(-600));
 return ok;
}
console.log(run);
try {
 const tests=['smart-recommendation','sea-rebalance','long-panel-packing','packing-integrity',
  'packing-optimization-goal','floor-search','twin-integration','planner-workflow','packing-reconciliation',
  'explicit-package-import','unified-smart-import','image-cargo-import','packing-report-details',
  'packing-business-regression'];
 const testOk=step('history-tests',['--test',...tests.map(name=>'test/'+name+'.test.mjs')]);
 if(testOk) {
   const s=readFileSync(join(run,'history-tests.log'),'utf8');
   receipt.tests=Object.fromEntries(['tests','pass','fail','skipped','cancelled','todo'].map(key=>[key,Number(s.match(new RegExp('(?:#|ℹ) '+key+' (\\d+)'))?.[1])]));
   assert.ok(receipt.tests.pass>0 && receipt.tests.tests===receipt.tests.pass,'Check Node test results and skipped tests');
 }
 if(full){
   for(const check of ['packing-level-first','packing-single-layer-row-fill','packing-pallet-gap','packing-large-workload',
     'loading-access','loading-access-search','packing-quick-sheet','fixed-capacity','packing-client-lifecycle',
     'packing-candidate','cargo-prepacking','report-pagination-summary','fixed-goal-report','import-handling',
     'rail-balance','rail-handoff','rail-worker','rail-plan','packing-orientation','rail-clearance']){
     const ext=['packing-level-first','packing-single-layer-row-fill','packing-pallet-gap','packing-large-workload',
      'packing-client-lifecycle','packing-candidate','cargo-prepacking'].includes(check)?'js':'mjs';
     step(check,['scripts/check-'+check+'.'+ext]);
   }
   if(step('matrix',['scripts/check-packing-acceptance-matrix.mjs',join(run,'matrix')])){
     const m=json(join(run,'matrix/summary.json'));
     receipt.matrix={runs:m.totalRuns,passed:m.passedRuns,negative:m.oracleSelfTests.passed};
     assert.ok(m.passed && m.passedRuns===42 && m.oracleSelfTests.passed===12,'Check matrix result');
   }
   const folder=join(run,'deck');
   if(step('solve',['scripts/compare-floor-plans.mjs',root,folder,'3']) &&
      step('audit',['scripts/audit-floor-plans.mjs',base,folder,'--baseline'])){
     const d=json(join(folder,'audit.json'));
     receipt.deck={samples:d.snapshots,cases:d.report.length,
       changes:d.report.filter(({before:a,after:b})=>['balance','status','floor','peak','qty','boxes'].some(k=>a[k]!==b[k])).map(r=>r.after.id),
       review:d.report.filter(r=>r.after.status==='review').length,
       yellow:d.report.filter(r=>r.after.balance.includes('yellow')).map(r=>r.after.id)};
     assert.equal(d.snapshots,56448);
     assert.equal(d.report.length,25);
   }
 }
 assert.deepEqual(hashes(),receipt.files,'Source changed during the checks');
 receipt.passed=receipt.steps.every(s=>s.ok);
} catch(e){receipt.error=e.message;console.error(e.message);}
finally {
 receipt.finished=new Date().toISOString();
 writeFileSync(join(run,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
 console.log(JSON.stringify({passed:receipt.passed,tests:receipt.tests,matrix:receipt.matrix,deck:receipt.deck}));
 if(!receipt.passed)process.exitCode=1;
}
