import { readFileSync,writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { validatePackingResult } from './check-packing-acceptance-matrix.mjs';
import { planLoadingAccess } from '../src/services/loadingAccess.js';
import { buildBox,placementAt } from '../src/features/twin/packingModel.js';

import { createHash } from 'node:crypto';

// Baseline mode validates today's synthetic inputs against the release's frozen
// request hashes. The directory-to-directory comparison stays available.
const [before,after,option]=process.argv.slice(2);
const baseline=option==='--baseline' ? JSON.parse(readFileSync(before,'utf8')) : null;
const readCase=(dir,id)=>JSON.parse(readFileSync(resolve(dir,id+'.json'),'utf8'));

const report=[];
let snapshots=0;
for(let index=0;index<25;index++){
 const id=index<7?'U'+(index+1):'R'+String(index-6).padStart(2,'0');
 const current=readCase(after,id);
 const old=baseline ? baseline.cases[id] : readCase(before,id);
 const {request,result,summary}=current;
 if (baseline) {
   assert.equal(createHash('sha256').update(JSON.stringify(request)).digest('hex'),old.requestSHA256,id+' changed input');
   assert.equal(summary.qty,old.summary.qty,id+' quantity');
 } else assert.deepEqual(request,old.request,id);
 validatePackingResult(result,request,{id,expect:{boxes:old.summary.boxes}});
 assert.ok(summary.floor>=old.summary.floor && summary.peak<=old.summary.peak+1e-7,id+' floor/height regression');
 const e=result.evaluations[0];
 assert.ok(e.complianceFeasible && e.feasible && ['review','ready'].includes(e.loadingStatus),id);
 assert.ok(old.summary.status!=='ready'||e.loadingStatus==='ready');
 assert.ok(summary.balance==='green'||summary.balance===old.summary.balance,id+' balance');
 for(const box of e.packedBoxes){
   const c=box.container||e.container;
   for(const doorEnd of ['min','max']){
    const access=planLoadingAccess(c,box.placed,{...request.accessSettings,doorEnd,cargos:request.cargos,gapCm:request.globalGapCm,
      supportRatioPercent:request.supportRatioPercent,nonStackSupportRatioPercent:request.nonStackSupportRatioPercent});
    const m=buildBox(box,c,access,e.packedBoxes);
    assert.ok(m?.playable,id+' '+doorEnd+' path');
    for(const [i,unit] of m.items.entries()){
      const row=request.cargos[box.placed[unit.index].cargoIndex];
      if(row.noRotate)assert.ok(Math.abs(unit.w*100-row.lengthCm)<1e-6 && Math.abs(unit.d*100-row.widthCm)<1e-6);
      for(let frame=0;frame<=20;frame++){
        const p=placementAt(m,unit,frame/20);snapshots++;
        assert.ok(p.y>=-1e-6 && p.y+unit.h<=m.H+1e-6 && p.z>=-m.W/2-1e-6 && p.z+unit.d<=m.W/2+1e-6,id+' side/roof');
        for(let j=0;j<i;j++){
          const done=m.items[j];
          if(p.x+unit.w<=done.x+1e-7||p.x>=done.x+done.w-1e-7||
            p.y+unit.h<=done.y+1e-7||p.y>=done.y+done.h-1e-7||
            p.z+unit.d<=done.z+1e-7||p.z>=done.z+done.d-1e-7)continue;
          throw Error(id+' '+doorEnd+' collision at step '+i+' against '+j+' frame '+frame);
        }
      }
    }
   }
 }
 report.push({before:old.summary,after:summary});
}
writeFileSync(resolve(after,'audit.json'),JSON.stringify({report,snapshots},null,2));
console.log('Verified '+report.length+' paired manifests in both directions, '+snapshots+' motion samples.');

