// Candidate for a light, partially filled dry box. Mirror rows about the
// middle, not the individual stack heights. The normal solver remains the
// fallback when geometry or the independently checked door path rules it out.
export function lowRows(c, units, place) {
  if (units.length > 160 || units.length < 4 || units.some(u => u.groupQuantity > 1)) return null;
  const groups = new Map();
  for (const u of units) {
    if (!groups.has(u.cargoIndex)) groups.set(u.cargoIndex, []);
    groups.get(u.cargoIndex).push(u);
  }
  if (groups.size > 12 || groups.size < 2) return null;
  const upright = u => u.orientations.filter(p =>
    ["LWH","WLH"].includes(p.orientationKey) && p.widthCm <= c.widthCm && p.heightCm <= c.heightCm
  );
  // Keep a unique unpaired unit on the centreline. Never split a handling unit.
  const odd = [...groups.values()].filter(g => g.length % 2);
  if (odd.length > 1) return null;
  const center = odd.length ? odd[0].pop() : null;
  const mid = center && upright(center).sort((a,b) => a.lengthCm-b.lengthCm)[0];
  if (center && !mid) return null;
  const limit = (c.lengthCm - (mid?.lengthCm || 0)) / 2;
  const batches = [...groups.values()].filter(g=>g.length)
    .sort((a,b) => b[0].weightKg-a[0].weightKg);
  // Carry leftover row width across SKUs. Prefer the least raised mass
  // before the number of stacks, height and occupied floor length.
  const better=(a,b)=>a.raised-b.raised || a.count-b.count || a.height-b.height || b.length-a.length;
  let states=[{length:0,raised:0,count:0,height:0,rows:[]}];
  for(const group of batches) {
    const u=group[0], n=group.length/2, next=new Map();
    for(const pose of upright(u)) {
      const maxTop=u.nonStack || 2*pose.heightCm>c.heightCm ? 0 : Math.floor(n/2);
      for(let top=0;top<=maxTop;top++) {
        for(const old of states) {
          const rows=old.rows.slice();
          let row=rows.pop(), length=old.length;
          if(row) row={...row,slots:row.slots.slice()};
          let index=0;
          for(let k=0;k<n-top;k++) {
            if(!row || row.used+pose.widthCm>c.widthCm+1e-7) {
              if(row) rows.push(row);
              row={used:0,depth:0,slots:[]};
            }
            length+=Math.max(0,pose.lengthCm-row.depth);
            if(length>limit+1e-7) break;
            row.depth=Math.max(row.depth,pose.lengthCm);
            row.used+=pose.widthCm;
            const qty=k<top ? 4:2;
            row.slots.push({pose,pair:group.slice(index,index+qty)});
            index+=qty;
          }
          if(index!==group.length) continue;
          rows.push(row);
          const trial={length,raised:old.raised+top*u.weightKg,count:old.count+top,
            height:Math.max(old.height,pose.heightCm*(top?2:1)),rows};
          const key=[length,row.depth,row.used].join("/");
          if(!next.has(key)||better(trial,next.get(key))<0) next.set(key,trial);
        }
      }
    }
    if(!next.size) return null;
    const choices=[...next.values()].sort(better);
    states=choices.length<=96 ? choices :
      [...choices.slice(0,64), ...choices.slice(64).sort((a,b)=>a.length-b.length).slice(0,32)];
  }
  const best=states.filter(s=>s.length>=limit*0.55).sort(better)[0];
  if(!best)return null;
  const placed=[];
  if(center)placed.push(place(center,{...mid,x:limit,y:(c.widthCm-mid.widthCm)/2,z:0}));
  let x=limit-best.length;
  for(const row of best.rows) {
    let y=(c.widthCm-row.used)/2;
    for(const {pose,pair} of row.slots) {
      for(let k=0;k<pair.length;k+=2){
        const z=k/2*pose.heightCm;
        placed.push(place(pair[k],{...pose,x,y,z}));
        placed.push(place(pair[k+1],{...pose,x:c.lengthCm-x-pose.lengthCm,y:c.widthCm-y-pose.widthCm,z}));
      }
      y+=pose.widthCm;
    }
    x+=row.depth;
  }
  return placed.sort((a,b)=>a.x-b.x || a.z-b.z || a.y-b.y);
}
