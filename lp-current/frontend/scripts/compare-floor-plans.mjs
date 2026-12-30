// Reproduce a benchmark against any checkout by passing its frontend directory.
// node scripts/compare-floor-plans.mjs <frontend> <results-dir> [workers]
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, workerData } from 'node:worker_threads';
const root=resolve(process.argv[2]||'.'), dir=resolve(process.argv[3]||'../output/deck');
const load=name=>import(pathToFileURL(resolve(root,'src',name)));
const {cloneDefaultContainers}=await load('services/localData.js');
const original=[[8,30,12],[7,31,12],[8,29,13],[9,29,12],[7,30,13],[8,31,11],[9,30,11]];
const make=(i,l,w,h,n,kg,t,freeze=false)=>({id:'cargo-'+i,name:['木箱','纸箱','玻璃件','机架','备件','面板','周转箱','工具箱','配件'][i],type:t,lengthCm:l,widthCm:w,heightCm:h,quantity:n,weightKg:kg,keepUpright:true,noRotate:freeze});
function scenario(index){
 const classic=index<7; const r=index-7;
 const seed=20261230+Math.max(r,0)*997;
 let state=seed;
 const pick=(lo,hi)=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return lo+Math.floor((hi-lo+1)*state/4294967296)};
 const long=!classic && r%3===2;
 const container=cloneDefaultContainers().find(c=>c.id===(long?'40gp':'20gp'));
 let cargos;const gap=classic?1:[1,1.5,2,0.5][r%4];
 if(classic){
   cargos=[[110,45,82,180,'pallet'],[60,40,35,12,'normal'],[55,45,30,18,'nonstack']].map(([l,w,h,m,t],i)=>{
     const car=make(i,l,w,h,original[index][i],m,t);delete car.keepUpright;delete car.noRotate;
     car.name=['蝶阀木箱 A','纸箱 B','易碎品 C'][i];return car;
   });
 }else{
   cargos=Array.from({length:pick(5,9)},(_,i)=>{
     const l=i===0?pick(84,123):pick(42,85),w=pick(32,62),h=pick(24,66);
     return make(i,l,w,h,pick(3,9),i===0?pick(86,222):pick(9,62),i===0?'pallet':i%4===2?'nonstack':'normal',i%4===3);
   });
   const area=cargos.reduce((s,c)=>s+(c.lengthCm+gap)*(c.widthCm+gap)*c.quantity,0);
   const scale=container.lengthCm*container.widthCm*(.74+(r*7%13)*.048)/area;
   for(const c of cargos)c.quantity=Math.max(1,Math.round(c.quantity*scale));
 }
 return {id:classic?'U'+(index+1):'R'+String(r+1).padStart(2,'0'),seed:classic?null:seed,request:{cargos,containers:[container],globalGapCm:gap,utilizationPercent:90,supportRatioPercent:80,nonStackSupportRatioPercent:98.5,accessSettings:{doorEnd:classic||r%2===0?'max':'min'},optimizationGoal:'overall',searchMode:'standard'}};
}
if(!isMainThread){
 const {calculate}=await load('workers/packingWorker.js');
 const {id,seed,request}=scenario(workerData);
 const begin=performance.now();
 const result=calculate(request);
 const elapsed=Math.round(performance.now()-begin);
 const e=result.evaluations[0],b=e.packedBoxes;
 const p=b.flatMap(v=>v.placed);
 const summary={id,seed,elapsed,boxes:e.boxes,fit:e.fitStatus,status:e.loadingStatus,qty:p.length,floor:p.filter(v=>v.physicalZCm<1e-7).length,peak:Math.max(...p.map(v=>v.physicalZCm+v.physicalHeightCm)),balance:b.map(v=>v.balanceValidation.severity).join(','),strategy:b[0]?.strategyId};
 writeFileSync(resolve(dir,id+'.json'),JSON.stringify({summary,request,result}));console.log(JSON.stringify(summary));
}else{
 mkdirSync(dir,{recursive:true});
 let i=0;
 await Promise.all(Array.from({length:Number(process.argv[4])||4},async()=>{
   while(i<25)await new Promise((ok,fail)=>{
     const w=new Worker(new URL(import.meta.url),{workerData:i++,argv:[root,dir]});
     w.on('error',fail);w.on('exit',v=>v?fail(Error('worker failed '+v)):ok());
   });
 }));
}
