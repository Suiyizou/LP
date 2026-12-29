// World convention in this module: cm, X from the closed wall to the threshold,
// Y across the floor, Z up. The renderer mirrors X only for a left-hand drawing.
const EPS=1e-6;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const example={truckWidthCm:95,truckLengthCm:230,truckHeightCm:198,liftHeightCm:170,shiftCm:12,travelLiftCm:5,forkLengthCm:120,sideClearanceCm:2,capacityKg:2000,approachCm:600};
const geometric=new Set(['cycle','doorHeight','doorWidth','truckHeight','truckWidth','forkWall','roof','motion']);
const smooth=t=>t*t*(3-2*t);
const inverseSmooth=t=>.5-Math.sin(Math.asin(clamp(1-2*t,-1,1))/3);
const numeric=['x','y','z','shift','loadX','loadY','loadZ','travel'];
function pose(phase,t){
 const p={phase:phase.key,attached:phase.attached}
 for(const key of numeric)p[key]=phase.a[key]+t*(phase.b[key]-phase.a[key])
 return p
}
export function sampleMotion(cycle,seconds=0){
 if(!cycle?.phases?.length)return null
 const time=clamp(Number(seconds)||0,0,cycle.duration)
 const phase=cycle.phases.find(p=>time<p.end) || cycle.phases.at(-1)
 return {...pose(phase,smooth(clamp((time-phase.start)/(phase.end-phase.start),0,1))),time}
}

// Open interval overlap: touching a supporting surface is legal. All faces are
// affine in one path parameter, including during lift, insertion and side shift.
// Intersect the six inequalities rather than sampling the animation frames.
export function sweepContact(a,b,o){
 let enter=0, leave=1
 for(let k=0;k<3;k++){
   const lo=a[k], hi=a[k+3], dl=b[k]-lo, dh=b[k+3]-hi
   if(Math.abs(dl)<EPS){if(lo>=o[k+3]-EPS)return null}
   else if(dl>0)leave=Math.min(leave,(o[k+3]-lo)/dl)
   else enter=Math.max(enter,(o[k+3]-lo)/dl)
   if(Math.abs(dh)<EPS){if(hi<=o[k]+EPS)return null}
   else if(dh>0)enter=Math.max(enter,(o[k]-hi)/dh)
   else leave=Math.min(leave,(o[k]-hi)/dh)
   if(leave-enter<EPS*0.01)return null
 }
 return enter
}
function parts(p,s,u){
 const {x,y,z,shift,loadX,loadY,loadZ}=p
 const point=y+shift, h=s.truckHeightCm, r=s.truckWidthCm*.5, top=z+Math.min(76,h*.385)
 const volumes=[
 ['body',[x,y-r,0,x+s.truckLengthCm,y+r,h]],
 ['carriage',[x,point-r*.74,z+2,x+9,point+r*.74,top]],
 ['mast',[x+9,y-r*.6,0,x+22,y+r*.6,top+4]]
 ]
 for(const sign of [-1,1]){
  const c=point+sign*s.forkSpacingCm/2,d=s.forkWidthCm/2
  volumes.push(['fork',[x-s.forkLengthCm,c-d,z+2,x,c+d,z+6]])
 }
 volumes.push(['load',[loadX,loadY,loadZ,loadX+u.l,loadY+u.w,loadZ+u.h]])
 return volumes
}
function boundaries(p){
 const {lengthCm:L,widthCm:W,heightCm:H}=p
 const jamb=Math.max(0,(W-p.doorWidthCm)/2), opening=Math.min(H,p.doorHeightCm), m=1e7
 const o=[
   ['end',[-m,-m,-m,0,m,m]],['wall',[0,-m,-m,L,0,m]],['wall',[0,W,-m,L,m,m]],
   ['roof',[0,0,H,L,W,m]],['header',[L,0,opening,L+5,W,m]],
   ['post',[L,-m,0,L+5,jamb,H]],['post',[L,W-jamb,0,L+5,m,H]]
 ]
 return o.map(([kind,bounds])=>({kind,bounds}))
}
function collision(cycle,step,s,u,obstacles){
 for(const phase of cycle.phases){
  const a=parts(phase.a,s,u), b=parts(phase.b,s,u)
  let first=null
  for(let i=0;i<a.length;i++){
    const [part,box]=a[i], next=b[i][1]
    for(const obstacle of obstacles){
      const o=obstacle.bounds
      if((o[3]<=box[0]+EPS && o[3]<=next[0]+EPS)||(o[0]>=box[3]-EPS && o[0]>=next[3]-EPS))continue
      const t=sweepContact(box,next,o)
      if(t===null || (first && t>=first.t))continue
      const contact=box.map((v,j)=>v+(next[j]-v)*t)
      const point=[0,1,2].map(k=>(Math.max(contact[k],o[k])+Math.min(contact[k+3],o[k+3]))/2)
      first={t,part,obstacle:obstacle.kind,otherIndex:obstacle.index,phase:phase.key,index:step.index,order:cycle.order,point,
       bounds:contact,obstacleBounds:o,time:phase.start+inverseSmooth(t)*(phase.end-phase.start)}
    }
  }
  if(first)return first
 }
 return null
}
function createCycle(plan,s,step,u,order,obstacles){
 const L=plan.lengthCm,W=plan.widthCm,opening=Math.min(W,plan.doorWidthCm),edge=(W-opening)/2
 const centered=(v,half)=>half*2>opening?W/2:clamp(v,edge+half,W-edge-half)
 const target=u.y+u.w/2, y=centered(target,s.truckWidthCm/2+s.sideClearanceCm)
 const entry=centered(target,(u.w+plan.gapCm)/2)
 const shift=entry-y, finalShift=target-y, fork=s.forkLengthCm
 const front=u.x+u.l, extent=Math.max(fork,u.l), free=s.approachCm-s.truckLengthCm-extent
 const run=Math.max(0,Math.min(80,free/2))
 const staged=L+extent+run, insertion=clamp(free-run,0,fork+18)
 const start=staged+insertion
 const carry=s.travelLiftCm
 const stack=u.z>EPS, level=stack?Math.max(carry,u.z+plan.gapCm):carry
 const inside=Math.max(front,L-8)
 // Raise just before reaching the supporting stack, where there is space
 // for the load. Otherwise the lift occurs at the threshold or on the apron.
 const liftX=stack?Math.min(staged,front+extent+4):front
 const alignX=Math.max(front,Math.min(inside,staged))
 const phases=[]
 let time=0, state={x:start,y,z:0,shift,loadX:staged-u.l,loadY:entry-u.w/2,loadZ:0,travel:0}
 function segment(key,delta,attached,seconds){
  const a=state,b={...a,...delta}
  if(attached){b.loadX=b.x-u.l;b.loadY=b.y+b.shift-u.w/2;b.loadZ=b.z}
  b.travel=b.x-start
  if(seconds>0){phases.push({key,start:time,end:time+seconds,a,b,attached});time+=seconds}
  state=b
 }
 function drive(key,x,attached,speed){
  const d=Math.abs(x-state.x)
  if(d>EPS)segment(key,{x},attached,Math.max(.28,d/speed))
 }
 function height(key,z,attached){
  const d=Math.abs(z-state.z)
  if(d>EPS)segment(key,{z},attached,Math.max(.55,d/32))
 }
 segment('ready',{},false,.38)
 drive('insert',staged,false,64)
 height('pick',carry,true)
 const events=[]
 if(stack)events.push({key:'raise',x:liftX})
 if(Math.abs(shift-finalShift)>EPS)events.push({key:'shift',x:alignX})
 events.sort((a,b)=>b.x-a.x)
 for(const event of events){
  drive('enter',event.x,true,107)
  if(event.key==='raise')height('raise',level,true)
  else segment('shift',{shift:finalShift},true,.68)
 }
 drive('enter',Math.min(state.x,front+40),true,107)
 drive('place',front,true,44)
 height('lower',u.z,true)
 segment('release',{},false,.42)
 drive('extract',Math.min(start,front+fork+6),false,66)
 height('reset',Math.min(carry,4),false)
 if(Math.abs(state.shift)>EPS)segment('center',{shift:0},false,.58)
 drive('reverse',start,false,124)
 height('park',0,false)
 segment('done',{},false,.35)
 const c={index:u.index,order,phases,duration:time,hit:null,unit:u,distanceCm:L-front}
 c.hit=collision(c,step,s,u,obstacles)
 if(c.hit)c.duration=c.hit.time
 return c
}

// Diagnostic replay never becomes an approved loading order. A step-less
// obstruction can only be replayed up to contact, never beyond it.
export function buildMotion(plan){
 const supplied=plan?.settings||{}
 const settings={...supplied}
 let estimated=false
 for(const [key,v] of Object.entries(example)){
   if(!(settings[key]>0) && !(key==='shiftCm' && settings[key]===0)){
     settings[key]=v;estimated=true
   }
 }
 const tw=settings.truckWidthCm
 settings.forkWidthCm=Math.min(10,tw*.105)
 settings.forkSpacingCm=Math.min(44,tw*.46)
 const out={cycles:[],hit:null,estimated,settings,diagnostic:plan?.status==='blocked',units:[]}
 if(!plan?.units?.length || ![plan.lengthCm,plan.widthCm,plan.heightCm,plan.doorHeightCm,plan.doorWidthCm].every(n=>Number.isFinite(n)&&n>0))return out
 if(plan.issues?.some(i=>i.severity==='blocked'&&!geometric.has(i.code)))return out
 if(plan.units.some(u=>![u.x,u.y,u.z,u.l,u.w,u.h,u.weightKg].every(Number.isFinite)||Math.min(u.l,u.h,u.w,u.weightKg)<=0||u.count>1))return out
 const units=plan.units.map(u=>({...u,x:plan.doorEnd==='min'?plan.lengthCm-u.x-u.l:u.x}))
 out.units=units
 out.narrow=units.find(u=>u.w+EPS<settings.forkSpacingCm+settings.forkWidthCm)?.index
 if(out.narrow!==undefined)return out
 let order=plan.steps?.length?plan.steps:plan.interruptedSteps
 if(!order?.length){
   if(!out.diagnostic)return out
   order=units.slice().sort((a,b)=>a.x-b.x||a.z-b.z||a.y-b.y||a.index-b.index)
 }
 if(order.length!==units.length)return out
 const obstacles=boundaries(plan)
 for(const step of order){
   const u=units[step.index]
   const c=createCycle(plan,settings,step,u,out.cycles.length+1,obstacles)
   out.cycles.push(c)
   if(c.hit){out.hit=c.hit;break}
   obstacles.push({kind:'cargo',index:u.index,bounds:[u.x,u.y,u.z,u.x+u.l,u.y+u.w,u.z+u.h]})
 }
 if(out.diagnostic && !out.hit)out.cycles=[]
 return out
}

