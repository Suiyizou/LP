// Positions are lower corners in the planner's original cm coordinate system.
// Interpolate the access plan only. Never generate a second packing order.
export function replaySteps(plan) {
  if (!plan || !["pass","review"].includes(plan.status) || !plan.steps?.length ||
      plan.steps.length !== plan.units?.length || ![plan.lengthCm,plan.widthCm,plan.heightCm]
        .every(n=>Number.isFinite(n) && n>0)) return [];
  const units=new Map(plan.units.map(u=>[u.index,u]));
  const out=[];
  const left=plan.doorEnd==="min";
  const opening=Math.min(plan.widthCm,plan.doorWidthCm ?? plan.widthCm);
  const jamb=(plan.widthCm-opening)/2;
  for(const s of plan.steps) {
    const u=units.get(s.index);
    if (!u || !units.delete(s.index) || s.order!==out.length+1 ||
        ![u.x,u.y,u.z,u.l,u.w,u.h,s.entryYCm].every(Number.isFinite) ||
        Math.min(u.l,u.w,u.h)<=0 || Math.min(u.x,u.y,u.z)<-1e-5 ||
        u.x+u.l>plan.lengthCm+1e-5 || u.y+u.w>plan.widthCm+1e-5 || u.z+u.h>plan.heightCm+1e-5) return [];
    const startX=left ? -u.l-16 : plan.lengthCm+16;
    const startY=s.entryYCm-u.w/2;
    const lift=Math.max(u.z+(u.z>0 ? plan.gapCm || 0 : 0),s.travelZCm ?? 0);
    const insideX=left?0:plan.lengthCm-u.l;
    const shift=Math.abs(startY-u.y)>1e-5;
    const inside=left?u.x>=0:u.x<=insideX;
    // Show a location marker rather than inventing a route through a header or a jamb.
    const locateOnly=lift+u.h>Math.min(plan.doorHeightCm ?? plan.heightCm,plan.heightCm)+1e-5 ||
      startY<jamb-1e-5 || startY+u.w>plan.widthCm-jamb+1e-5 || (shift&&!inside) ||
      plan.issues?.some(i=>i.code==="stackAtDoor" && i.index===u.index);
    out.push({u,startX,startY,lift,insideX,shift,locateOnly});
  }
  return out;
}

const ease=t=>t*t*(3-2*t);
const phase=(t,a,b)=>ease(Math.max(0,Math.min(1,(t-a)/(b-a))));
export function loadingPose(step,t) {
  const {u,startX,startY,lift,insideX,shift,locateOnly}=step;
  if(t>=1 || locateOnly) return {x:u.x,y:u.y,z:u.z};
  const x=shift ? startX+(insideX-startX)*phase(t,0,.29)+(u.x-insideX)*phase(t,.41,.86)
    : startX+(u.x-startX)*phase(t,0,.86);
  return {x,y:startY+(u.y-startY)*phase(t,.29,.41),z:lift+(u.z-lift)*phase(t,.86,1)};
}
