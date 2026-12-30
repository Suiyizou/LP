// Convert a complete worker result using the same model as PackingTwin.vue.
import {readFileSync,writeFileSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const root=resolve(import.meta.dirname,"../..");
const src=process.env.LP_SRC || resolve(root,"lp-current/frontend");
const load=name=>import(pathToFileURL(resolve(src,"src",name)));
const {planLoadingAccess}=await load("services/loadingAccess.js");
const {buildBox,placementAt}=await load("features/twin/packingModel.js");
const input=JSON.parse(readFileSync('realdata/pack-result.json','utf8'));
const {request}=JSON.parse(readFileSync('realdata/pack-case.json','utf8'));
if(!request)throw Error('Re-run pack-real.mjs to include cargo and door constraints');
const id=process.argv[2]||process.env.PICK||input.bestContainerId;
const ev=input.evaluations.find(e=>e.container.id===id);
if(!ev?.feasible||!ev.packedBoxes?.length||ev.estimatedBoxes || ev.boxes!==ev.packedBoxes.length)
 throw Error('Requested evaluation is missing or incomplete');
const plans=ev.packedBoxes.map((b,k)=>{
 const c=b.container||ev.container;
 const access=planLoadingAccess(c,b.placed,{...request.accessSettings,cargos:request.cargos,gapCm:request.globalGapCm,
   supportRatioPercent:request.supportRatioPercent,nonStackSupportRatioPercent:request.nonStackSupportRatioPercent,
   baseBlocked:!ev.validPartial&&ev.fitStatus!=="fit",balanceSeverity:b.balanceValidation?.severity,
   exemptOutsideLimits:b.balanceValidation?.exemptOutsideLimits});
 const model=buildBox(b,c,access,ev.packedBoxes);
 if(!model?.playable)throw Error("Missing approved order for box "+(k+1));
 const items=model.items.map(p=>({order:p.order,cargoId:p.cid,name:p.name,unitKey:p.key,
   type:b.placed[p.index].type,wt:p.wt,x:p.x,y:p.z+model.W/2,z:p.y,w:p.w,h:p.d,d:p.h,
   keepUpright:p.keepUpright,nonStack:p.nonStack,noRotate:p.noRotate,
   path:Array.from({length:21},(_,i)=>{const point=placementAt(model,p,i/20);return [point.x,point.y,point.z]})}));
 return {container:{id:c.id,name:c.name,L:model.L,W:model.W,H:model.H,payloadKg:c.payloadKg},
   cargos:model.groups.map(g=>({...g,type:items.find(x=>x.cargoId===g.id).type})),doorEnd:access.doorEnd,
   status:model.status,issues:model.issues,validatedOrder:true,model,items};
});
const count=plans.reduce((n,p)=>n+p.items.length,0);
const expected=request.cargos.reduce((n,p)=>n+Number(p.quantity),0);
if(count!==expected)throw Error('Not all requested pieces are accounted for');
plans.forEach((plan,i)=>writeFileSync('realdata/pack-plan-'+(i+1)+'.json',JSON.stringify(plan)));
writeFileSync('realdata/pack-plan.json',JSON.stringify(plans.length===1?plans[0]:{boxes:plans.length,count,plans}));
console.log(id,plans.length,'boxes',count,'pieces');
