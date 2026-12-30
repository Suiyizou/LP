// Presentation boundary. Never recalculate orientation, balance or the work
// order here. Indices in loadingAccess reference the original placement list.
const palette = ["#399bff","#18c7b2","#b287ff","#ffb041","#fb7eab","#8ddde9"];
export function buildBox(box, container, access, boxes, stale = false) {
  if (!box || !container || !access || !Array.isArray(box.placed) || !box.placed.length) return null;
  const {units,steps,status,doorEnd}=access;
  if (units.length!==box.placed.length || ![container.lengthCm,container.widthCm,container.heightCm].every(n=>Number(n)>0)) return null;
  const groups = new Map();
  const model = {L:container.lengthCm/100, W:container.widthCm/100, H:container.heightCm/100, max:doorEnd==="max"};
  const items = box.placed.map((p,i)=>{
    const u=units[i],cid=String(p.cargoIndex ?? p.cargoId ?? i);
    if (!groups.has(cid)) groups.set(cid,{id:cid,name:p.baseName||p.name||cid,color:palette[(Number.isInteger(p.cargoIndex)?p.cargoIndex:groups.size)%palette.length],qty:0,kg:0});
    const g=groups.get(cid);
    g.qty+=u.count;
    g.kg+=u.weightKg;
    return {index:i,key:p.unitKey,cid,name:p.name||g.name,color:g.color,
      x:u.x/100,y:u.z/100,z:(u.y-container.widthCm/2)/100,w:u.l/100,h:u.h/100,d:u.w/100,
      wt:u.weightKg,count:u.count,keepUpright:u.keepUpright,noRotate:u.noRotate,nonStack:u.nonStack};
  });
  if(items.some(p=>![p.x,p.y,p.z,p.w,p.h,p.d,p.wt].every(Number.isFinite) || Math.min(p.w,p.h,p.d)<=0)) return null;
  const seen=new Set();
  const playable=!stale && ["pass","review"].includes(status) && steps.length===items.length &&
    steps.every((s,i)=>{
      const p=items[s.index];
      if(!p || seen.has(s.index) || p.count!==1 || s.order!==i+1 ||
        !Number.isFinite(s.entryYCm) || !Number.isFinite(s.distanceCm) ||
        s.supportIndices?.some(k=>!seen.has(k))) return false;
      seen.add(s.index);
      return true;
    });
  const ordered=playable ? steps.map(s=>{
    const p=items[s.index];
    return {...p,order:s.order,entry:s.entryYCm/100-model.W/2-p.d/2,
      clearance:Math.max(0,s.travelZCm||0)/100,doorDistance:s.distanceCm/100};
  }):items;
  const sum=(list,fn)=>list.reduce((a,b)=>a+fn(b),0);
  const kg=sum(items,p=>p.wt), m3=sum(items,p=>p.w*p.h*p.d);
  return {...model,items:ordered,groups:[...groups.values()],playable,kg,m3,
    count:sum(items,p=>p.count),total:sum(boxes,b=>sum(b.placed,p=>Number(p.groupQuantity)||1)),
    capacity:model.L*model.W*model.H,checks:box.balanceValidation,issues:access.issues,status:stale?"stale":status};
}
export function placementAt(model,p,progress) {
  if(progress>=1 || !model.playable) return {x:p.x,y:p.y,z:p.z};
  const q=Math.max(0,progress);
  const ease=t=>t*t*(3-2*t);
  const start=model.max ? model.L+0.35 : -p.w-0.35;
  // Enter through the actual opening, shift inside the jamb, then lower.
  const carry=Math.max(p.y, p.clearance);
  const enter=model.max ? model.L-p.w : 0;
  const slide=ease(Math.min(q/0.45,1));
  const travel=ease(Math.min(1,Math.max(0,(q-0.45)/0.45)));
  const side=ease(Math.min(1,Math.max(0,(q-0.45)/0.25)));
  const lower=ease(Math.max(0,(q-0.9)/0.1));
  return {x:start+(enter-start)*slide+(p.x-enter)*travel,y:carry+(p.y-carry)*lower,z:p.entry+(p.z-p.entry)*side};
}
export function inspectDeck(model){
  const {items,L,W}=model;
  const byBase=items.slice().sort((a,b)=>a.y-b.y||a.index-b.index);
  const levels=[...new Set(byBase.map(p=>Math.round(p.y*1e7)/1e7))];
  const onFloor=byBase.filter(p=>p.y<1e-7);
  const highest=items.reduce((a,b)=>b.y+b.h>a.y+a.h?b:a);
  return {highest,peak:(highest.y+highest.h)*100,levels,byBase,
    floor:onFloor.reduce((v,p)=>v+p.count,0),
    coverage:onFloor.reduce((v,p)=>v+p.d*p.w,0)/(L*W)*100};
}
export function progressAt(model,step) {
  const n=model.playable ? Math.min(model.items.length,Math.max(0,Math.floor(step))) : model.items.length;
  const done=model.items.slice(0,n);
  return {n, moving:model.playable?model.items[n]:null,kg:done.reduce((v,p)=>v+p.wt,0),
    m3:done.reduce((v,p)=>v+p.w*p.h*p.d,0),count:done.reduce((v,p)=>v+p.count,0)};
}
