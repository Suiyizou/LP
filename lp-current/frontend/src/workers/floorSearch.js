// Single dry container. Search several height budgets, then assign complete
// columns to transverse rows. No split, invented pose or overhanging top load.
// These are proposals only: the worker independently certifies every finalist.
const EPS=1e-7;
const sum=(a,f)=>a.reduce((s,x)=>s+f(x),0);
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
function groupsFor(c,units) {
  const byId=new Map();
  for(const unit of units){
    if(unit.groupQuantity>1)return [];
    const poses=unit.orientations.filter(p=>['LWH','WLH'].includes(p.orientationKey)&&
      p.widthCm<=c.widthCm+EPS && p.lengthCm<=c.lengthCm+EPS && p.heightCm<=c.heightCm+EPS);
    if(!poses.length)return [];
    const key=[unit.cargoIndex,unit.weightKg,unit.nonStack,...poses.map(p=>p.orientationKey)].join('/');
    if(!byId.has(key))byId.set(key,{pieces:[],poses,h:poses[0].heightCm,area:poses[0].lengthCm*poses[0].widthCm,
      mass:unit.weightKg,levels:unit.nonStack?1:Math.min(4,Math.floor((c.heightCm+EPS)/poses[0].heightCm))});
    byId.get(key).pieces.push(unit);
  }
  return [...byId.values()];
}

// A series of Pareto alternatives. Price each extra top load by its additional
// vertical moment and height envelope per square cm of floor recovered.
function* configurations(groups,c){
  const area=c.widthCm*c.lengthCm;
  const base=Math.max(...groups.map(g=>g.h));
  const seen=new Set();
  for(const weight of [1,0,2,3,4]){
    const cols=groups.map(g=>g.pieces.length);
    let used=sum(groups,g=>g.pieces.length*g.area);
    for(;;){
      if(used<=area*.985){
        const key=cols.join('/');
        if(!seen.has(key)){seen.add(key);yield cols.slice()}
      }
      if(used<area*.6)break;
      let cost=Infinity,choice=-1;
      groups.forEach((g,i)=>{
        const next=cols[i]-1,n=g.pieces.length;
        if(next<=0 || next*g.levels<n)return;
        const rise=Math.ceil(n/next)*g.h;
        const penalty=weight===0 ? 1 : weight===1 ? Math.sqrt(g.mass)*g.h : g.h;
        const value=weight===3 ? rise-0.001*g.area :
          weight===4 ? rise*rise*Math.sqrt(g.mass)/g.area :
          (1+Math.max(0,rise-base)/base*5)*penalty*(1+n/next)/g.area;
        if(value<cost){cost=value;choice=i}
      });
      if(choice<0)break;
      cols[choice]--;used-=groups[choice].area;
    }
  }
}

function columns(groups,counts){
  return groups.flatMap((g,i)=>{
    let j=0;
    return Array.from({length:counts[i]},(_,k)=>{
      const n=Math.floor(g.pieces.length/counts[i])+(k<g.pieces.length%counts[i]?1:0);
      const items=g.pieces.slice(j,j+n);j+=n;
      return {items,poses:g.poses,h:g.h*n,kg:g.mass*n,area:g.area};
    });
  });
}

function layout(cols,c,mode){
  const options=cols.map(col=>{
    const pref=col.poses.reduce((a,b)=>{
      const loss=p=>c.widthCm%p.widthCm/p.widthCm;
      return (mode===0 ? b.lengthCm>a.lengthCm : mode===1 ? b.widthCm>a.widthCm : loss(b)<loss(a)) ? b:a;
    });
    return {col,pref};
  }).sort((a,b)=>b.pref.lengthCm-a.pref.lengthCm||b.pref.widthCm-a.pref.widthCm||b.col.kg-a.col.kg);
  let total=0;
  const rows=[];
  for(const {col,pref} of options){
    let min=Infinity,pick;
    for(const p of col.poses){
      const w=p.widthCm,d=p.lengthCm;
      for(let i=0;i<=rows.length;i++){
        const row=rows[i],space=c.widthCm-(row?.used||0)-w;
        if(space< -EPS)continue;
        const depth=row?.depth||0,extra=Math.max(0,d-depth);
        const loss=extra*c.widthCm+(depth>d?(depth-d)*w:0)+space*d*.15+
          (p===pref?0:col.area*(row ? 0.5 : 1.45));
        if(loss<min){min=loss;pick={i,w,d,p,extra}}
      }
    }
    if(!pick || (total+=pick.extra)>c.lengthCm+EPS)return null;
    const {i,w,d,p}=pick;
    const row=rows[i]??(rows[i]={slots:[],depth:0,used:0,kg:0});
    row.depth+=pick.extra;row.used+=w;row.kg+=col.kg;row.slots.push({...col,w,d,p});
  }
  return {rows,total};
}

// Solve each horizontal axis against both the half-load split and first
// moment. For a fixed ordering both are monotone in translation.
function align(items,D,slack,goal=0){
  const mid=D/2, mass=sum(items,p=>p.kg);
  const centered=mid-sum(items,p=>p.kg*(p.at+p.span/2))/mass;
  const half=shift=>sum(items,p=>p.kg*(2*clamp((mid-p.at-shift)/p.span,0,1)-1))/mass;
  let lo=0,hi=Math.max(0,slack);
  if(hi>EPS)for(let i=0;i<14;i++){
    const m=(lo+hi)/2;
    if(half(m)>0)lo=m;else hi=m;
  }
  const median=(lo+hi)/2;
  let best=null;
  for(const x of [median,clamp(centered,0,Math.max(0,slack)),(median+clamp(centered,0,Math.max(0,slack)))/2]){
    const diff=half(x),moment=(x-centered)/D;
    const score=diff*diff+moment*moment*6+goal*Math.abs(x-slack/2)/D;
    if(!best||score<best.score)best={x,diff,moment,score};
  }
  return best;
}
function balance(shelves,c,trials){
  let seed=317;
  const shuffle=arr=>{
    const a=arr.slice();
    for(let j=a.length-1;j>0;j--){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      const i=Math.floor(seed/4294967296*(j+1));[a[i],a[j]]=[a[j],a[i]];
    }
    return a;
  };
  let dy=0,my=0;
  // A reflection preserves every slot within the row and reverses its
  // transverse moment. Combine rows so that residual offsets cancel.
  for(const row of [...shelves.rows].sort((a,b)=>b.kg-a.kg)){
    let best;
    for(let k=0;k<Math.min(12,row.slots.length*3);k++){
      let at=0;
      const slots=(k?shuffle(row.slots):row.slots).map(slot=>{
        const item={...slot,at,span:slot.w};at+=slot.w;return item;
      });
      const a=align(slots,c.widthCm,c.widthCm-row.used);
      for(const sign of [1,-1]){
        const d=dy+sign*a.diff*row.kg,m=my+sign*a.moment*row.kg;
        const score=d*d+m*m*6;
        if(!best||score<best.score)best={d,m,score,sign,x:a.x,slots};
      }
    }
    dy=best.d;my=best.m;
    row.slots=best.slots.map(p=>({...p,y:best.sign===1?p.at+best.x:c.widthCm-p.at-best.x-p.w}));
  }
  const freedom=Math.max(0,c.lengthCm-shelves.total);
  let best;
  for(let k=0;k<trials;k++){
    const order=k?shuffle(shelves.rows):shelves.rows;
    const gap=order.length<2?0:Math.min(6,freedom/(order.length-1))*(k%3)/2;
    let at=0;
    const items=[];
    for(const row of order){
      for(const p of row.slots)items.push({slot:p,at:at+(row.depth-p.d)/2,span:p.d,kg:p.kg});
      at+=row.depth+gap;
    }
    const a=align(items,c.lengthCm,freedom-gap*(order.length-1));
    const score=a.score-gap*.000001;
    if(!best||score<best.score)best={score,x:a.x,items};
    if(a.score<1e-9)break;
  }
  const mass=sum(best.items,p=>p.kg);
  return {items:best.items,x:best.x,penalty:Math.sqrt(Math.max(0,best.score)+(dy*dy+6*my*my)/(mass*mass))};
}

export function floorCandidates(c,units,place){
  if(units.length<4||units.length>160)return [];
  const groups=groupsFor(c,units);
  if(!groups.length || groups.length>36)return [];
  const fast=c.searchMode==='fast';
  const shortlist=[];
  for(const counts of configurations(groups,c)){
    const cols=columns(groups,counts);
    const peak=Math.max(...cols.map(v=>v.h));
    const volume=sum(cols,p=>p.area);
    const raised=sum(cols,p=>p.kg*(p.h-p.h/p.items.length)/2);
    const score=peak/c.heightCm*1.5+(1-cols.length/units.length)*.72+
      (1-volume/(c.widthCm*c.lengthCm))*.46+raised/(sum(cols,p=>p.kg)*c.heightCm);
    for(let m=0;m<3;m++){
      const layoutResult=layout(cols,c,m);
      if(layoutResult)shortlist.push({layoutResult,score});
    }
  }
  const ranked=[];
  for(const {layoutResult,score} of shortlist.sort((a,b)=>a.score-b.score).slice(0,fast?10:26)){
    const result=balance(layoutResult,c,fast?28:92);
    ranked.push({...result,score:score+result.penalty*3});
  }
  return ranked.sort((a,b)=>a.score-b.score).map(({x,items})=>{
    const placed=[];
    for(const {at,slot:{p,y,items:stack}} of items){
      stack.forEach((u,i)=>placed.push(place(u,{...p,x:Math.max(0,x+at),y:Math.max(0,y),z:i*p.heightCm})));
    }
    return placed.sort((a,b)=>a.x-b.x||a.z-b.z||a.y-b.y);
  });
}

