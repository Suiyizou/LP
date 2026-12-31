// Bounded alternative for one or two repeated handling units. Allocate full and
// partial rows to BOTH boxes before committing the contents of the first.
export function* rowSplits(equipment, units, ceiling, place, includeEqual = false) {
  if (units.length < 4 || units.length > 160) return;
  const groups = new Map();
  for (const u of units) {
    if (u.groupQuantity !== 1) return;
    if (!groups.has(u.cargoIndex)) groups.set(u.cargoIndex, []);
    groups.get(u.cargoIndex).push(u);
  }
  if (groups.size > 2) return;
  const [a,b=[]] = groups.values();
  const volume = c => c.lengthCm*c.widthCm*c.heightCm/1e6;
  const total = units.reduce((s,u)=>s+u.volumeM3,0);
  const pairs = equipment.flatMap((c,i)=>equipment.slice(i+1).map(d=>({c,d,cost:volume(c)+volume(d)})))
    .filter(p=>(includeEqual ? p.cost<=ceiling+1e-6 : p.cost<ceiling-1e-6) && p.cost>=total-1e-6).sort((a,b)=>a.cost-b.cost);
  for (const {c,d} of pairs) {
    const first = patterns(c,a,b), last = patterns(d,a,b);
    const splits=[];
    for (let i=0;i<=a.length;i++) for (let j=0;j<=b.length;j++) {
      const left = first(i,j), right = last(a.length-i,b.length-j);
      if (left && right) splits.push({i,j,left,right,score:left.score+right.score});
    }
    splits.sort((a,b)=>a.score-b.score);
    for (const {i,j,left,right} of splits.slice(0,16)) {
      const x = arrange(c,left.rows,[a.slice(0,i),b.slice(0,j)],place);
      if (!x) continue;
      const y = arrange(d,right.rows,[a.slice(i),b.slice(j)],place);
      if(y) yield [{c,placed:x,left:[...a.slice(i),...b.slice(j)]},{c:d,placed:y,left:[]}];
    }
  }
}

function patterns(c,a,b) {
  const shapes = [a,b].map(([u])=>(u?.orientations ?? []).map(p=>{
    const ny=Math.floor((c.widthCm+1e-6)/p.widthCm);
    const nz=Math.min(u.nonStack?1:Infinity,Math.floor((c.heightCm+1e-6)/p.heightCm));
    return {p,ny,size:ny*nz};
  }).filter(t=>t.size>0));
  const profiles = [a,b].map((group,k)=>Array.from({length:group.length+1},(_,n)=>{
    if (!n) return {rows:[],depth:0};
    const best=shapes[k].map(t=>({...t,depth:Math.ceil(n/t.size)*t.p.lengthCm}))
      .filter(t=>t.depth<=c.lengthCm+1e-6)
      .sort((x,y)=>x.depth-y.depth ||
        Number(y.p.orientationKey.endsWith("H"))-Number(x.p.orientationKey.endsWith("H")) || x.p.heightCm-y.p.heightCm)[0];
    if (!best) return null;
    const rows=[];
    for(let r=n;r>0;r-=best.size) {
      const count=Math.min(r,best.size);
      rows.push({...best,k,count,mass:count*group[0].weightKg});
    }
    return {rows,depth:best.depth};
  }));
  return (i,j)=>{
    if (!i && !j || i*a[0].weightKg+j*(b[0]?.weightKg ?? 0)>c.payloadKg+1e-6) return null;
    const x=profiles[0][i], y=profiles[1][j];
    if (!x || !y || x.depth+y.depth>c.lengthCm+1e-6) return null;
    const rows=[...x.rows,...y.rows];
    if (rows.length>14) return null;
    return {rows,score:rows.length+rows.filter(t=>t.size!==t.count).length};
  };
}

// Enumerate distinct row orders, translating the load to bring both mass
// moment and fore/aft split close to zero. Final checks belong to the worker.
function arrange(c,rows,items,place) {
  const mass=rows.reduce((s,r)=>s+r.mass,0), mid=c.lengthCm/2;
  const slack=c.lengthCm-rows.reduce((s,r)=>s+r.p.lengthCm,0);
  const order=[], used=new Set();
  let best=null, score=Infinity, budget=180;
  function visit(depth,moment) {
    if (budget<=0 || score<1e-7) return;
    if (order.length<rows.length) {
      const tried=new Set();
      for(const r of rows) {
        const key=r.k+":"+r.count;
        if (used.has(r)||tried.has(key)) continue;
        tried.add(key); used.add(r); order.push(r);
        visit(depth+r.p.lengthCm,moment+r.mass*(depth+r.p.lengthCm/2));
        order.pop(); used.delete(r);
      }
      return;
    }
    budget--;
    let cumulative=0, pos=0;
    for (const r of order) {
      if (cumulative+r.mass>=mass/2) {
        pos+=r.p.lengthCm*(mass/2-cumulative)/r.mass;
        break;
      }
      cumulative+=r.mass; pos+=r.p.lengthCm;
    }
    const center=mid-moment/mass, median=mid-pos;
    for(const target of [median,center,(median+center)/2]) {
      const offset=Math.max(0,Math.min(slack,target));
      let x=offset, front=0;
      for(const r of order) {
        front+=r.mass*Math.max(0,Math.min(1,(mid-x)/r.p.lengthCm));
        x+=r.p.lengthCm;
      }
      const value=Math.max(Math.abs(2*front/mass-1),Math.abs(offset-center)/mid);
      if (value<score) {score=value; best={offset,rows:order.slice()};}
    }
  }
  visit(0,0);
  if (!best || score>0.050001) return null;
  const result=[];
  let x=best.offset;
  for (const {p,ny,k,count} of best.rows) {
    for(let n=0;n<count;n++) {
      const layer=Math.floor(n/ny), width=Math.min(ny,count-layer*ny);
      // Keep the centre of a partial upper row clear of the seam below.
      const shift = layer && (ny-width)%2 ? items[k][0].gapCm/2+p.physicalWidthCm*0.05 : 0;
      const y=(c.widthCm-width*p.widthCm)/2+(n%ny)*p.widthCm+shift;
      result.push(place(items[k].shift(),{...p,x,y,z:layer*p.heightCm}));
    }
    x+=p.lengthCm;
  }
  return result;
}
