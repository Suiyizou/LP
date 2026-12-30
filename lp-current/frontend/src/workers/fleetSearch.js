import { mixedStackSearch, rebalanceRows, uniformGrids } from "./mixedStackSearch.js";

const EPS = 1e-6;
const sum = (list, fn) => list.reduce((s, p) => s + fn(p), 0);
const volume = c => c.lengthCm * c.widthCm * c.heightCm / 1e6;
const positive = n => Number.isFinite(Number(n)) && Number(n) > 0;
const eligible = c => c && c.packingEligible !== false &&
  [c.lengthCm,c.widthCm,c.heightCm,c.payloadKg,volume(c)].every(positive);
const mass = u => u.weightKg;
const raw = u => u.volumeM3;

function occupied(units) {
  let x=Infinity, y=Infinity, X=0, Y=0, Z=0;
  for (const p of units) {
    const a = p.x ?? p.xCm, b = p.y ?? p.yCm, z = p.z ?? p.zCm;
    x=Math.min(x,a); y=Math.min(y,b);
    X=Math.max(X,a+p.lengthCm); Y=Math.max(Y,b+p.widthCm); Z=Math.max(Z,z+p.heightCm);
  }
  return (X-x)*(Y-y)*Z/1e6;
}

// Relax orientation and indivisible pieces. Enumerate multisets only until
// both resources suffice. Never claim a bound if enumeration was truncated.
export function capacityBound(containers, cargo, kg, incumbent, required=cargo) {
  if (!containers.length || ![cargo,incumbent,required].every(positive) ||
      !Number.isFinite(kg) || kg<0 || required>incumbent+EPS ||
      cargo>required+EPS || containers.some(c => !eligible(c))) return {};
  const sizes = containers.slice().sort((a,b) => volume(b)-volume(a));
  let best=incumbent, without=incumbent, visits=0;
  function visit(start, cube, weight) {
    if (++visits>20000) return;
    if (cube+EPS>=required) {
      without=Math.min(without,cube);
      if (weight+EPS>=kg) { best=Math.min(best,cube); return; }
    }
    for (let i=start; i<sizes.length && visits<=20000; i++) {
      const c=sizes[i], v=cube+volume(c);
      if (v<best) visit(i,v,weight+Number(c.payloadKg));
    }
  }
  if (incumbent/volume(sizes.at(-1))>80) return {};
  visit(0,0,0);
  return visits>20000 ? {} : {maxPercent: Math.min(100,100*cargo/best),payloadLimited:best>without+EPS};
}

// Retain distinct remainders. Each state is the actual unallocated physical
// units so a multi-container search can change the original split.
export function createFleetSearch(containers, units, fast, api) {
  const large=units.length>400;
  const width=large ? 2 : fast ? 3 : 6;
  const first=new Map();
  const all=containers.filter(eligible);
  const metrics={searched:0,expansions:0, minimumVolume:sum(units,u=>
    Math.min(...u.orientations.map(o=>volume(o))))};
  const rounds=large ? (fast?4:8) : (fast?6:16);
  const limit=large ? 48 : fast ? 120 : 400;
  function candidates(c,rest,initial=false) {
    // Different equipment profiles can share a display ID. Reusing an old
    // profile's dimensions, payload or door check can invalidate a load.
    const profile=initial ? JSON.stringify(c) : null;
    if (initial && first.has(profile)) return first.get(profile);
    const options={orientations:u=>u.orientations, place:api.place, rounds:initial?rounds:Math.min(rounds,large?3:8)};
    if (!initial && ++metrics.expansions>limit) return [];
    const list=[];
    function* trials() {
      yield* uniformGrids(c,rest,api.place);
      yield* mixedStackSearch(c,rest,options);
    }
    for (const placed of trials()) {
      metrics.searched++;
      const balance=api.balance(c,placed);
      if (balance.severity==="red") continue;
      const v=sum(placed,raw);
      const key=JSON.stringify(placed.map(u=>u.unitKey).sort());
      list.push({c,placed,key,v,kg:sum(placed,mass),score:occupied(placed),penalty:balance.score});
    }
    list.sort((a,b)=>Math.abs(b.v-a.v)>EPS ? b.v-a.v : a.penalty-b.penalty||a.score-b.score);
    const kept=[], seen=new Set();
    for (const option of list) {
      if (seen.has(option.key)) continue;
      const shifted = option.penalty>2.5 ? rebalanceRows(c,option.placed,api.balance) : option.placed;
      if (shifted!==option.placed && api.allowed(c,shifted)) {
        option.placed=shifted;
        option.score=occupied(shifted);
      } else if (!api.allowed(c,option.placed)) continue;
      const picked=new Set(option.placed.map(u=>u.unitKey));
      if (picked.size!==option.placed.length) continue;
      const left=rest.filter(u=>!picked.has(u.unitKey));
      if (left.length+picked.size!==rest.length) continue;
      kept.push({...option,left});
      seen.add(option.key);
      if (!left.length || kept.length>=width) break;
    }
    if (initial) first.set(profile,kept);
    return kept;
  }
  function single(c) {
    if (!eligible(c)) return null;
    let rest=units;
    const path=[];
    while (rest.length && path.length<24) {
      const choices=candidates(c,rest,!path.length);
      if (!choices.length) return null;
      path.push(choices[0]);
      rest=choices[0].left;
    }
    return rest.length ? null : path;
  }
  // An unfinished state needs at least one more cabinet, sufficient raw
  // volume and enough payload. Discard branches unable to beat the incumbent.
  function mixed(ceiling) {
    if (all.length<2) return null;
    const smallest=Math.min(...all.map(volume));
    const density=Math.max(...all.map(c=>c.payloadKg/volume(c)));
    const initial={cost:0,path:[],left:units,v:sum(units,raw),kg:sum(units,mass),compact:0};
    let beam=[initial], best=null;
    for (let level=0; level<24 && beam.length; level++) {
      const next=new Map();
      for (const state of beam) {
        for (const c of all) {
          const cost=state.cost+volume(c);
          if (cost>=ceiling-EPS) continue;
          if (cost+smallest>=ceiling-EPS && (state.v>volume(c)+EPS || state.kg>c.payloadKg+EPS)) continue;
          for (const pick of candidates(c,state.left,!level)) {
            const path=[...state.path,pick];
            if (!pick.left.length) {
              if (new Set(path.map(p=>p.c.id)).size>1 && cost<ceiling-EPS) {best=path;ceiling=cost;}
              continue;
            }
            const v=state.v-pick.v, kg=state.kg-pick.kg;
            const lower=cost+Math.max(smallest,v,kg/density);
            if (lower>=ceiling-EPS) continue;
            const compact=state.compact+pick.score;
            const key=JSON.stringify(pick.left.map(u=>u.unitKey));
            const score=lower+0.18*(cost+v)+0.02*compact;
            if (!next.has(key) || next.get(key).score>score)
              next.set(key,{cost,path,left:pick.left,v,kg,compact,score,lower});
          }
        }
      }
      beam=[...next.values()].filter(s=>s.lower<ceiling-EPS).sort((a,b)=>a.score-b.score).slice(0,width);
    }
    return best;
  }
  return {single,mixed,metrics};
}

export function sectionVolume(evaluation) {
  return sum(evaluation.packedBoxes, b=>occupied(b.placed));
}

export function utilizationAdvice(best,original,containers,metrics,alternatives=[]) {
  const boxes=best.packedBoxes.map((b,i)=>{
    const c=b.container||best.container;
    const volumeM3=sum(b.placed,raw), capacityM3=volume(c);
    return {id:c.id,qty:b.placed.length,volumeM3,capacityM3,weightKg:sum(b.placed,mass),
      payloadKg:Number(c.payloadKg),percent:100*volumeM3/capacityM3,status:best.boxAccess?.[i]||"unknown"};
  });
  const capacityM3=sum(boxes,b=>b.capacityM3), cargoM3=sum(boxes,raw);
  const bound=capacityBound(containers,cargoM3,sum(boxes,mass),capacityM3,metrics.minimumVolume);
  const overall=best.volumeUtilization.overallPercent;
  const placed = best.packedBoxes.length === 1 && best.packedBoxes[0].strategyId === "low-rows"
    ? best.packedBoxes[0].placed : null;
  const floor = placed?.length ? {
    count:placed.filter(p=>p.physicalZCm<=EPS).length, total:placed.length,
    height:Math.max(...placed.map(p=>p.physicalZCm+p.physicalHeightCm))
  } : undefined;
  return {overall,...(floor ? {floor} : {}),target:90,capacityM3,cargoM3,gapM3:Math.max(0,.9*capacityM3-cargoM3),
    maxPercent:bound.maxPercent==null?null:Math.max(overall,bound.maxPercent),payloadLimited:!!bound.payloadLimited,
    compared:containers.map(c=>c.id),searched:metrics.searched,boxes,alternatives,
    originalPercent:original?.volumeUtilization.overallPercent??null,originalCount:original?.boxes??null,
    improved:!!original && overall>original.volumeUtilization.overallPercent+EPS};
}
