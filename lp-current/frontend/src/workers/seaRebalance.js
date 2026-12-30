// Horizontal re-stowing. Keep support chains rigid, including bridges and
// overhangs. Use occupied rectangles for separation, physical ones for mass.
const EPS = 1e-6;
const size = { x: "lengthCm", y: "widthCm", z: "heightCm" };
const overlap = (a,b,k) => a[k]<b[k]+b[size[k]]-EPS && b[k]<a[k]+a[size[k]]-EPS;
const ordered = (units,k) => units.map((_,i)=>i).sort((a,b)=>units[a][k]-units[b][k]);

function towers(units) {
  const parent=units.map((_,i)=>i);
  function root(i) {
    while (parent[i]!==i) i=parent[i]=parent[parent[i]];
    return i;
  }
  const ids=ordered(units,"x");
  for (let i=0;i<ids.length;i++) {
    const p=units[ids[i]];
    for (let j=i+1;j<ids.length;j++) {
      const q=units[ids[j]];
      if (q.x>=p.x+p.lengthCm-EPS) break;
      if (overlap(p,q,"y")) parent[root(ids[j])]=root(ids[i]);
    }
  }
  const sets=new Map();
  units.forEach((_,i)=>{
    const key=root(i);
    if (!sets.has(key)) sets.set(key,[]);
    sets.get(key).push(i);
  });
  return [...sets.values()];
}

function bands(units,k) {
  const result=[];
  let end=-Infinity;
  for (const i of ordered(units,k)) {
    if (units[i][k]>=end-EPS) result.push([]);
    result.at(-1).push(i);
    end=Math.max(end,units[i][k]+units[i][size[k]]);
  }
  return result;
}

function packAxis(c,units,k,sets,physical,limit) {
  const length=c[size[k]], half=length/2, cross=k==="x"?"y":"x";
  const maxMoment=k==="x" ? half*limit/100 :
    Math.min(half*limit/100,c.balanceSettings?.lateralOffsetLimitCm ?? 8);
  const stacks=sets.map(indices=>{
    let start=Infinity,end=0,kg=0,moment=0;
    const loads=new Map();
    for (const i of indices) {
      const p=units[i];
      start=Math.min(start,p[k]);
      end=Math.max(end,p[k]+p[size[k]]);
      for (const q of physical(p)) {
        const a=q[k],d=q[size[k]],key=a+"/"+d;
        if (!loads.has(key)) loads.set(key,{a,d,w:0});
        loads.get(key).w+=q.weightKg;
        moment+=(a+d/2)*q.weightKg;
        kg+=q.weightKg;
      }
    }
    return {indices,start,end,kg,moment,loads:[...loads.values()]};
  }).sort((a,b)=>a.start-b.start);
  const mass=stacks.reduce((sum,s)=>sum+s.kg,0);
  function split(s,delta) {
    let diff=0;
    for (const {a,d,w} of s.loads) diff+=w*Math.max(-1,Math.min(1,1-2*(half-a-delta)/d));
    return diff;
  }
  let best=null,bestScore=Infinity,edges;
  const n=stacks.length,zero=Array(n).fill(0);
  // Both signed half-load difference and centre offset increase monotonically.
  // Minimise the larger normalised error by bisecting their signed sum.
  function fit(shifts,movable) {
    let lo=-Infinity,hi=Infinity,variable=0,moment=0,fixed=0;
    const moving=[];
    for (let i=0;i<n;i++) {
      const s=stacks[i],delta=shifts[i];
      moment+=s.moment+delta*s.kg;
      if (!movable || movable[i]) {
        lo=Math.max(lo,-s.start-delta);
        hi=Math.min(hi,length-s.end-delta);
        variable+=s.kg;
        moving.push(i);
      } else fixed+=split(s,delta);
    }
    if (lo>hi+EPS || !variable) return;
    if (movable) {
      for (const i of moving) for (let j=0;j<n;j++) {
        if (movable[j] || edges[i][j]===-Infinity) continue;
        if (shifts[i]+edges[i][j]<=shifts[j]+EPS)
          hi=Math.min(hi,shifts[j]-shifts[i]-edges[i][j]);
        else lo=Math.max(lo,shifts[j]-shifts[i]+edges[j][i]);
      }
      if (lo>hi+EPS) return;
    }
    function measure(dx) {
      let diff=fixed;
      for (const i of moving) diff+=split(stacks[i],shifts[i]+dx);
      const a=diff*100/(mass*limit),b=((moment+dx*variable)/mass-half)/maxMoment;
      return [a+b,Math.max(Math.abs(a),Math.abs(b))];
    }
    for (let t=0;t<26 && hi-lo>1e-6;t++) {
      const dx=(lo+hi)/2;
      if (measure(dx)[0]>0) hi=dx;
      else lo=dx;
    }
    const dx=(lo+hi)/2,score=measure(dx)[1];
    if (score>=bestScore-1e-7) return;
    bestScore=score;
    best=shifts.slice();
    for (const i of moving) best[i]+=dx;
  }
  fit(zero);
  if (n>1 && n<=100 && units.length<=1600 && bestScore>0.01) {
    // Translation inequalities for every pair that can collide. Irregular
    // towers can interlock when their cross-axis projections allow it.
    edges=stacks.map(()=>Array(n).fill(-Infinity));
    for (let i=0;i<n;i++) for (let j=i+1;j<n;j++) {
      for (const a of stacks[i].indices) for (const b of stacks[j].indices) {
        const p=units[a],q=units[b];
        if (!overlap(p,q,cross)) continue;
        edges[i][j]=Math.max(edges[i][j],p[k]+p[size[k]]-q[k]);
        edges[j][i]=Math.max(edges[j][i],q[k]+q[size[k]]-p[k]);
      }
    }
    function compact(order) {
      const shifts=zero.slice();
      for (let k=0;k<n;k++) {
        const i=order[k],s=stacks[i];
        let dx=-s.start;
        for (let t=0;t<k;t++) dx=Math.max(dx,shifts[order[t]]+edges[order[t]][i]);
        if (s.end+dx>length+EPS) return;
        shifts[i]=dx;
      }
      fit(shifts);
    }
    const ids=stacks.map((_,i)=>i);
    function slide() {
      if (!best) return;
      for (const i of ids) {
        if (bestScore<0.005) break;
        fit(best,ids.map(j=>j===i));
      }
      if (bestScore>0.005) for (const direction of [-1,1]) {
        fit(best,ids.map(i=>direction>0 ? stacks[i].end+best[i]<length-EPS :
          stacks[i].start+best[i]>EPS));
      }
    }
    slide();
    for (let i=0;i<n && bestScore>0.01;i++) {
      compact(ids.slice(i).concat(ids.slice(0,i)));
      compact([...ids.slice(0,i).reverse(),...ids.slice(i)]);
      compact([...ids.slice(0,i),...ids.slice(i).reverse()]);
    }
    const stride=n>36 ? Math.ceil(n/16) : 1;
    for (let i=0;i<n && bestScore>0.01;i+=stride) for (let j=i+1;j<n;j+=stride) {
      const swap=ids.slice();
      [swap[i],swap[j]]=[swap[j],swap[i]];
      compact(swap);
      const move=ids.slice();
      move.splice(j,0,...move.splice(i,1));
      compact(move);
    }
    slide();
  }
  if (!best) return null;
  const shifted=units.slice();
  stacks.forEach((s,i)=>{
    for (const index of s.indices) {
      const p=units[index];
      shifted[index]={...p,[k]:Math.max(0,p[k]+best[i])};
    }
  });
  return shifted;
}

// Two neighbouring stacks may have different widths. Swap their order,
// then restore cross-lane clearance from the floor plan before centring.
function* laneMoves(c,units,sets) {
  const cells=sets.map(indices=>{
    const before=indices.map(i=>units[i]);
    const x=Math.min(...before.map(p=>p.x)), y=Math.min(...before.map(p=>p.y));
    const lengthCm=Math.max(...before.map(p=>p.x+p.lengthCm))-x;
    const widthCm=Math.max(...before.map(p=>p.y+p.widthCm))-y;
    return {indices,x,y,lengthCm,widthCm};
  }).sort((a,b)=>a.y-b.y);
  for (const a of cells) for (const b of cells) {
    if (a.x>=b.x || !overlap(a,b,"y") || Math.abs(a.x+a.lengthCm-b.x)>2) continue;
    const trial=units.slice(),done=[];
    for (const cell of cells) {
      const x=cell===a ? b.x+b.lengthCm-a.lengthCm : cell===b ? a.x : cell.x;
      let y=0;
      for (const q of done) if (overlap({...cell,x},q,"x")) y=Math.max(y,q.y+q.widthCm);
      if (y+cell.widthCm>c.widthCm+EPS) break;
      done.push({...cell,x,y});
      for (const i of cell.indices) trial[i]={...units[i],x:units[i].x+x-cell.x,y:units[i].y+y-cell.y};
    }
    if (done.length===cells.length) yield trial;
  }
}

export function rebalanceSea(c,placed,initial,{physical,assess,allowed}) {
  if (!placed.length || !initial.valid || initial.severity==="green" ||
      c.balanceSettings?.profile==="rail") return null;
  const limit=initial.limits.redPercent;
  const sets=placed.length<=1600 ? towers(placed) : null;
  let best=null;
  for (const order of [["x","y"],["y","x"]]) {
    let trial=placed;
    for (const axis of order) {
      const slices=bands(trial,axis);
      const variants=[slices];
      if (sets && sets.length!==slices.length && sets.length<=100) variants.push(sets);
      let chosen=trial,score=Infinity;
      for (const groups of variants) {
        const proposal=packAxis(c,trial,axis,groups,physical,limit);
        if (!proposal) continue;
        const v=assess(proposal);
        const s=axis==="x" ? Math.max(Math.abs(v.offset.longitudinalPercent),Math.abs(v.loads.frontPercent-v.loads.rearPercent)) :
          Math.max(Math.abs(v.offset.lateralPercent),Math.abs(v.loads.leftPercent-v.loads.rightPercent),
            Math.abs(v.offset.lateralCm)*limit/v.limits.lateralOffsetLimitCm);
        if (s<score) {score=s;chosen=proposal;}
      }
      trial=chosen;
    }
    const validation=assess(trial);
    if (validation.severity==="red" || validation.score>=initial.score-EPS ||
        (best && validation.score>=best.validation.score) || !allowed(trial)) continue;
    best={placed:trial,validation};
    if (validation.severity==="green") break;
  }
  if (!best && initial.severity==="red" && sets && sets.length<=28 && placed.length<=140) {
    for (const trial of laneMoves(c,placed,sets)) {
      const centered=packAxis(c,trial,"x",[trial.map((_,i)=>i)],physical,limit);
      if (!centered) continue;
      const moved=packAxis(c,centered,"y",sets,physical,limit);
      if (!moved) continue;
      const validation=assess(moved);
      if (validation.severity!=="red" && allowed(moved)) return {placed:moved,validation};
    }
  }
  // A continuous deck can support a different arrangement of the next
  // layer. Cut only at clear horizontal planes. Recheck every support
  // contact and the insertion path on the full load before accepting.
  if (!best && initial.severity==="red" && placed.length<=160) {
    const levels=bands(placed,"z");
    if (levels.length>1) {
      for (const order of [["y"],["x","y"],["y","x"]]) {
        const trial=placed.slice();
        for (const indices of levels) {
          let layer=indices.map(i=>placed[i]);
          for (const k of order) {
            const groups=towers(layer);
            layer=packAxis(c,layer,k,groups,physical,limit) || layer;
          }
          indices.forEach((i,j)=>{ trial[i]=layer[j]; });
        }
        const validation=assess(trial);
        if (validation.severity!=="red" && allowed(trial)) return {placed:trial,validation};
      }
    }
  }
  return best;
}

// For short, fully enumerated sea manifests a dense bay may leave no room
// to move its centre of mass. Exchange compatible pieces between the original
// containers. No new poses other than the per-item permitted orientations.
function alternatives(c,items,index,replacement,api) {
  const slot=items[index], poses=api.poses(replacement);
  const results=[];
  for (const pose of poses) {
    const placed=items.slice();
    placed[index]=api.place(replacement,{...pose,x:slot.x,y:slot.y,z:slot.z});
    const dz=pose.heightCm-slot.heightCm;
    if (Math.abs(dz)>EPS) for (const [i,other] of items.entries()) {
      if (other.z>=slot.z+slot.heightCm-EPS && overlap(slot,other,"x") && overlap(slot,other,"y"))
        placed[i]={...other,z:other.z+dz};
    }
    if (api.valid(c,placed)) {
      results.push(placed);
      break;
    }
  }
  if (results.length) return results;
  const row=bands(items,"x").find(ids=>ids.includes(index));
  if (row.length!==2) return results;
  const j=row.find(i=>i!==index),peer=items[j];
  const x=Math.min(peer.x,slot.x);
  const span=Math.max(peer.x+peer.lengthCm,slot.x+slot.lengthCm)-x;
  for (const p of poses) for (const q of api.poses(peer)) {
    const free=c.widthCm-p.widthCm-q.widthCm;
    if (free<-EPS || Math.max(p.lengthCm,q.lengthCm)>span+EPS) continue;
    const placed=items.slice();
    placed[index]=api.place(replacement,{...p,x,y:free/2,z:0});
    placed[j]=api.place(peer,{...q,x,y:free/2+p.widthCm,z:0});
    if (api.valid(c,placed)) return [placed];
  }
  return results;
}

export function exchangeSeaLoads(path,api) {
  const count=path.reduce((s,b)=>s+b.placed.length,0);
  if (path.length<2 || count>64 || path.some(b=>b.placed.some(p=>p.groupQuantity>1))) return null;
  const base=path.map(({c,placed})=>api.finish(c,placed));
  const bad=base.findIndex(b=>b.balanceValidation.severity==="red");
  if (bad<0 || base.filter(b=>b.balanceValidation.severity==="red").length>2) return null;
  const a=path[bad];
  const moves=[];
  for (const [k,b] of path.entries()) {
    if (k===bad || base.some((r,i)=>i!==k && i!==bad && r.balanceValidation.severity==="red")) continue;
    for (const [i,p] of a.placed.entries()) for (const [j,q] of b.placed.entries()) {
      if (p.cargoIndex===q.cargoIndex || Math.abs(p.weightKg-q.weightKg)<EPS) continue;
      const gain=Math.abs(q.weightKg-p.weightKg);
      moves.push({i,j,k,gain});
    }
  }
  moves.sort((u,v)=>v.gain-u.gain);
  let budget=96;
  function* swaps(left,right,{i,j,k}) {
    const c=path[k].c;
    for (const one of alternatives(a.c,left,i,right[j],api)) {
      for (const two of alternatives(c,right,j,left[i],api)) yield [one,two];
    }
  }
  function tryPair(k,one,two) {
    budget--;
    const first=api.finish(a.c,one);
    if (first.balanceValidation.severity==="red") return null;
    const second=api.finish(path[k].c,two);
    if (second.balanceValidation.severity==="red") return null;
    const next=path.map((b,index)=>({...b,placed:index===bad?first.placed:index===k?second.placed:b.placed,
      exchanged:index===bad || index===k}));
    if (!api.allowed(a.c,first.placed) || !api.allowed(path[k].c,second.placed)) return null;
    for (let i=0;i<next.length;i++) next[i].left=next.slice(i+1).flatMap(b=>b.placed);
    return next;
  }
  const pairs=[];
  for (const move of moves.slice(0,256)) {
    for (const [one,two] of swaps(a.placed,path[move.k].placed,move)) {
      const next=tryPair(move.k,one,two);
      if (next) return next;
      if (budget<=0) return null;
      pairs.push({one,two,move});
    }
  }
  for (const {one,two,move} of pairs) for (const other of moves.slice(0,128)) {
    if (other.k!==move.k || move.i===other.i || move.j===other.j) continue;
    for (const [left,right] of swaps(one,two,other)) {
      const next=tryPair(move.k,left,right);
      if (next) return next;
      if (budget<=0) return null;
    }
  }
  return null;
}
