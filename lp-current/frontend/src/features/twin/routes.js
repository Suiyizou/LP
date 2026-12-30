import {place} from "../../i18n/twinPlaces.js";
import {twinText} from "../../i18n/twin.js";

const arr=v=>Array.isArray(v)?v.filter(Boolean):[];
const field=v=>["string","number"].includes(typeof v)?String(v).trim():"";
const time=v=>{
  const raw=field(v).replace(/^(\d{4}-\d\d-\d\d) /,"$1T");
  if(!raw)return null;
  const n=Date.parse(/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(raw)?raw+"+08:00":raw);
  return Number.isFinite(n)?n:null;
};
export function shipment(raw,locale="zh-CN",now=Date.now()){
  const snap=raw.dataAvailable===false?{}:raw.snapshot||{};
  const sum=snap.summary||{},kt=snap.keyTimes||{},legs=arr(snap.routingLegs);
  const pol=field(raw.portOfLoading)||field(sum.origin?.name)||field(legs[0]?.loadPort);
  const pod=field(raw.portOfDischarge)||field(sum.destination?.name)||field(legs.at(-1)?.dischargePort);
  const nodes=[];
  const add=(label,type)=>{
    if(!label)return;
    const xy=place(label),name=locale.startsWith("zh")&&xy ? xy.zh : label.split(",")[0].trim();
    const prior=nodes.at(-1);
    if(prior && (label===prior.raw || (xy&&prior.lat===xy.lat&&prior.lon===xy.lon))){
      if(type==="LPOD")Object.assign(prior,{type,role:twinText(locale,"pod")});
      return;
    }
    const key=type==="FPOL"?"pol":type==="LPOD"?"pod":"ts";
    nodes.push({name,raw:label,lat:xy?.lat,lon:xy?.lon,type,role:twinText(locale,key)});
  };
  const route=arr(snap.route).filter(n=>field(n.city));
  if(route.length>=2){
    route.forEach((n,i)=>add(field(n.city),i===0?"FPOL":i===route.length-1?"LPOD":"TRANSSHIPMENT"));
  }else{
    add(pol,"FPOL");
    for(const leg of legs){
      add(field(leg.loadPort),"TRANSSHIPMENT");
      add(field(leg.dischargePort),"TRANSSHIPMENT");
    }
    add(pod,"LPOD");
  }
  const mapped=nodes.length>=2 && nodes.every(n=>Number.isFinite(n.lat)&&Number.isFinite(n.lon));
  const etd=field(raw.estimatedDeparture)||field(kt.estimatedDeparture?.time);
  const atd=field(raw.actualDeparture)||field(kt.actualDeparture?.time);
  const eta=field(raw.estimatedArrival)||field(kt.estimatedFinalArrival?.time)||field(kt.estimatedArrival?.time);
  const ata=field(raw.actualArrival)||field(kt.actualArrival?.time);
  const a=time(atd),b=time(eta);
  const state=raw.dataAvailable===false?"stale":time(raw.actualDelivery||kt.actualDelivery?.time)?"delivered":
    time(ata)?"arrived":b&&b<now?"delayed":a&&a<=now?"transit":time(etd)>now?"pending":"stale";
  // Never invent a midpoint, a live position or an arrival from a missed ETA.
  const u=!mapped?null:["arrived","delivered"].includes(state)?1:state==="pending"?0:
    state==="transit" && a && b && b>a && now<b?(now-a)/(b-a):null;
  const boxes=arr(snap.containers).map(c=>({
    no:field(c.number||c.containerNumber||c.containerNo),type:field(c.type||c.containerType),location:field(c.currentLocation),event:field(c.latestEvent?.name||c.latestEvent)
  })).filter(c=>c.no);
  if(!boxes.length && raw.containerNumber)for(const no of field(raw.containerNumber).split(/[,;/\s]+/).filter(Boolean))boxes.push({no});
  return {id:raw.shipmentId,ref:field(raw.referenceNo||raw.bookingNumber||raw.masterBill||raw.shipmentId),
    carrier:field(raw.carrier||raw.carrierCode),vessel:field(raw.vesselVoyage||sum.vesselVoyage||legs[0]?.vesselName),
    pol:nodes[0]?.type==="FPOL"?nodes[0].name:pol,pod:nodes.at(-1)?.type==="LPOD"?nodes.at(-1).name:pod,
    boxes,nodes,mapped,u,state,etd,atd,eta,ata,event:field(sum.latestEvent?.name||raw.trackingStatus),updated:field(raw.snapshotFetchedAt||raw.lastTrackedAt)};
}

// Use server-side filters and server page numbers. Never merge different
// versions of a result set or read data for another account.
export async function readPage(fetchPage,filters,page,limit=100){
  const r=await fetchPage({...filters,page,pageSize:limit});
  if(!Array.isArray(r?.items) || !Number.isInteger(r.total) || r.total<0 ||
    !Number.isInteger(r.page)||r.page<1||!Number.isInteger(r.pageSize)||r.pageSize<1||
    r.items.length!==Math.min(r.pageSize,Math.max(0,r.total-(r.page-1)*r.pageSize)) ||
    r.items.some(s=>!s?.shipmentId) || new Set(r.items.map(s=>s.shipmentId)).size!==r.items.length)
    throw Error("Invalid shipment page");
  return {items:r.items,total:r.total,page:r.page,pages:Math.max(1,Math.ceil(r.total/r.pageSize))};
}
