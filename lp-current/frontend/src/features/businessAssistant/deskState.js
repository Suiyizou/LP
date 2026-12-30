import { lex } from "../../i18n/copilotIntent.js";
import {toolGroups,eventTerms} from "../../i18n/operations.js";
import {ordinal} from "../../i18n/operationRules.js";
import {finished} from "./trackingRows.js";

const permissions={refreshJobs:"tracking",quoteAudit:"booking",tracking:"tracking",tasks:"tracking",schedule:"schedules",railPack:"rail",seaPack:"packing",booking:"booking",forecast:"forecast"};
const actions=new Set([...toolGroups.flat(),"capabilities","restore","prev","next"]);
export const changes=["note","publish","unpublish","handover","newClient"];
export const workflows=["allocateClients","createShipment","editShipment","editClient"];
const manual=new Set([...changes,...workflows,"assign","refreshJobs","quoteAudit","pending","booking","forecast","restore","prev","next","dailyReport"]);
export const registry=Object.freeze(Object.fromEntries([...actions].map(id=>[id,Object.freeze({
  id,permission:permissions[id]||"business",role:["refreshJobs","quoteAudit"].includes(id)?"ADMIN":id==="handover"?"BUSINESS":null,
  mode:["booking","forecast"].includes(id)?"link":changes.includes(id)||workflows.includes(id)||["assign","refreshJobs"].includes(id)?"review":"read",
  suggestible:!manual.has(id)
})])));
export function permitted(action,view){
 const member=["BUSINESS","ADMIN"].includes(view?.role)&&view?.permissions?.includes("business");
 return !!member&&actions.has(action)&&(!permissions[action]||view.permissions.includes(permissions[action]))
    &&(!registry[action].role||view.role===registry[action].role);
}

// Plans describe UI operations only. Never accept payloads or write targets from a provider.
export function mergePlan(local,proposed){
 const explicit=local.filter(id=>actions.has(id));
 if(explicit.length>5)return [];
 const suggested=[...new Set((proposed||[]).filter(id=>actions.has(id)&&
   registry[id].suggestible))];
 const inferred=suggested.filter(id=>["stale","arrivals","etaChanges","drafts"].includes(id));
 if(inferred.length===1&&explicit.every(x=>["recent","customerBills","schedule","insights","summary","export"].includes(x)))
   return [inferred[0],...explicit.filter(id=>["summary","export"].includes(id))];
 if(!explicit.length)return suggested.length>5?[]:suggested.filter(id=>!["tracking","notify","export"].includes(id));
 // A specific workflow takes precedence over an ambiguous synonym.
 if(explicit.some(x=>changes.includes(x)||x==="assign"))return explicit.slice(0,1);
 // The model cannot put the export before the user's filter, or reverse explicit steps.
 return explicit;
}

export function normalizeTicket(row){
 const s=row.snapshot||{}, summary=s.summary||{};
 return {issue:row.issue,arrivalRecorded:row.arrivalRecorded,arrivalUnknown:row.arrivalUnknown,stale:row.stale,draftClients:row.draftClients,previousEta:row.previousEta,
  actualDeparture:row.actualDeparture,estimatedDeparture:row.estimatedDeparture,currentLocation:row.currentLocation,vesselVoyage:row.vesselVoyage,sourceChannel:row.sourceChannel,
  shipmentId:row.shipmentId,carrier:row.carrier,referenceNo:row.referenceNo||row.number||row.originalBillOfLading||row.forwarderJobNumber,
  referenceType:row.referenceType||row.type,forwarderJobNumber:row.forwarderJobNumber,
  trackingStatus:row.trackingStatus||row.event||s.tracking?.status||summary.latestEvent?.name||"",
  portOfLoading:row.portOfLoading||row.origin||summary.origin?.name,
  portOfDischarge:row.portOfDischarge||row.destination||summary.destination?.name,
  estimatedArrival:row.estimatedArrival||row.eta,actualArrival:row.actualArrival,actualDelivery:row.actualDelivery,
  asOf:row.asOf||row.snapshotFetchedAt||row.lastTrackedAt,replay:isReplay(row),
  outcome:row.outcome||row.status,lastRefreshResult:row.lastRefreshResult,
  customerIds:row.customerIds||row.boundCustomers?.map(x=>x.id),publicationStatus:row.publicationStatus};
}
const isReplay=r=>r.replay===true||r.snapshot?.replay===true||
 [r.sourceChannel,r.source,r.snapshot?.source].some(s=>String(s||"").toUpperCase()==="HISTORY_REPLAY");
const evidence=(status,pattern)=>status.split(eventTerms.clause).some(s=>pattern.test(s)&&!eventTerms.uncertain.test(s));
const shanghaiDay=ms=>new Date(Number(ms)+8*3600000).toISOString().slice(0,10);
function businessDay(value){
 const raw=String(value||"").trim();
 if(!/^\d{4}-\d\d-\d\d(?:[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:\d\d)?)?$/.test(raw))return "";
 const day=raw.slice(0,10);
 if(!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day)return "";
 if(!/(?:Z|[+-]\d\d:\d\d)$/.test(raw))return day;
 const stamp=Date.parse(raw.replace(" ","T"));
 return Number.isFinite(stamp)?shanghaiDay(stamp):"";
}
function observed(value,today){
 const date=businessDay(value);
 return date&&date<=today?date:"";
}
const statusText=r=>typeof r.trackingStatus==="string"?r.trackingStatus.trim():"";
const hasArrival=(r,today)=>r.arrivalRecorded===true||!!observed(r.actualArrival,today)||
 !!observed(r.actualDelivery,today)||evidence(statusText(r),eventTerms.arrived);
const pending=new Set(["error","noStatus","partial","notQueried","inconsistent"]);
export function issueKey(row,now=Date.now()){
 if(row.issue==="error"||row.outcome==="FAILED"||row.lastRefreshResult==="FAILED")return "error";
 if(row.issue==="partial"||row.outcome==="PARTIAL"||row.lastRefreshResult==="PARTIAL")return "partial";
 if(["PENDING","RUNNING","RETRY_WAIT","STOPPED","CANCELLED"].includes(row.outcome))return "notQueried";
 const status=statusText(row), today=shanghaiDay(now), replay=isReplay(row);
 const eta=businessDay(row.estimatedArrival), ata=observed(row.actualArrival,today);
 const arrived=hasArrival(row,today);
 if(!replay){
   const delayed=!!(eta&&ata&&ata>eta)||evidence(status,lex.delayed);
   if(row.issue==="inconsistent"||delayed&&eventTerms.onTime.test(status)||arrived&&eventTerms.notArrived.test(status))return "inconsistent";
   if(delayed)return "confirmedLate";
   if(evidence(status,eventTerms.incident))return "incident";
 }
 if(row.issue==="notQueried"||eventTerms.pending.test(status))return "notQueried";
 if(row.issue==="noStatus"||!status||eventTerms.unknown.test(status))return "noStatus";
 if(!replay&&!arrived&&eta&&eta<today)return "late";
 return "";
}
export const routeLabel=r=>[r.portOfLoading,r.portOfDischarge].filter(Boolean).join(" → ");
export const date=v=>String(v||"").slice(0,10);
export function textRow(row,d){
 return [row.referenceNo,row.carrier,routeLabel(row),row.trackingStatus||d.na,
  row.estimatedArrival?d.eta+" "+date(row.estimatedArrival):"",row.asOf?d.date+" "+date(row.asOf):""].filter(Boolean).join(" · ");
}
export function explainRow(row,d){
 const key=issueKey(row),missing=pending.has(key),replay=isReplay(row),today=shanghaiDay(Date.now());
 const status=statusText(row),asOf=observed(row.asOf,today),eta=businessDay(row.estimatedArrival);
 const actual=observed(row.actualArrival,today);
 const parts=[missing||!status?[row.referenceNo,d[key]||d.missingNode].filter(Boolean).join(" · "):d.snapshot(row.referenceNo,status,asOf)];
 if(!missing&&evidence(status,eventTerms.empty))parts.push(d.emptyBack);
 if(replay)parts.push(d.historic);
 else if(!asOf&&!missing&&!actual)parts.push(d.noTimestamp);
 if(key==="late")parts.push(d.late,d.checkDate);
 if(!replay&&!missing&&actual)parts.push(d.arrivalDate(actual));
 if(missing&&key!=="inconsistent")parts.push(d.missingNode);
 parts.push([row.carrier,routeLabel(row),!missing&&eta?d.eta+" "+eta:""].filter(Boolean).join(" · "));
 return parts.filter(Boolean).join("\n");
}
export function explainBatch(rows,d){
 if(!rows.length)return d.noRows;
 const counts=new Map();
 for(const r of rows){
   const key=issueKey(r);
   if(key)counts.set(key,(counts.get(key)||0)+1);
 }
 const caveats=[rows.some(isReplay)&&d.historic,
   rows.some(r=>!isReplay(r)&&!observed(r.asOf,shanghaiDay(Date.now())))&&d.noTimestamp];
 if(!counts.size)return rows.length===1?explainRow(rows[0],d):[d.completeMsg(rows.length),...caveats].filter(Boolean).join("\n");
 const n=[...counts.values()].reduce((a,b)=>a+b,0);
 const reasons=[...counts].map(([key,num])=>d.groupsText(d[key],num)).join(" · ");
 const tips=[counts.has("late")&&d.checkDate,(counts.has("error")||counts.has("partial"))&&d.checkFail,counts.has("noStatus")&&d.checkMissing];
 return [d.scopeInfo(rows.length,n,reasons),...tips,...caveats].filter(Boolean).join("\n");
}
export function summaryStats(rows,d){
 const count=key=>rows.filter(r=>issueKey(r)===key).length;
 return [[d.total,rows.length],[d.ok,rows.filter(r=>!issueKey(r)).length],[d.noStatus,count("noStatus")],[d.flagged,rows.filter(r=>issueKey(r)).length]];
}

export function draftFor(customer,rows,proof,d){
 if(!customer?.id||!Array.isArray(proof?.items)||proof?.customerId!==customer.id||proof.active!==true||proof.trackingMenu!==true)return null;
 const approved=new Set(proof.items.filter(v=>v?.visible===true&&v.publicationStatus==="PUBLISHED").map(x=>x.shipmentId));
 const visible=rows.filter(r=>r.shipmentId&&approved.has(r.shipmentId)&&
   (r.customerIds==null||Array.isArray(r.customerIds)&&r.customerIds.includes(customer.id)));
 if(!visible.length)return null;
 const today=shanghaiDay(Date.now());
 const lines=visible.map(r=>{
   const key=issueKey(r),replay=isReplay(r),asOf=observed(r.asOf,today),status=statusText(r);
   const eta=businessDay(r.estimatedArrival),actual=observed(r.actualArrival,today);
   const safe=!pending.has(key)&&status&&status.length<=160&&!/[\r\n<>]/.test(status);
   // A snapshot's date qualifies the quoted event. Never send a stale estimate as a new ETA.
   const observation=safe&&replay?d.archivedStatus(status):safe&&asOf?d.recordedStatus(status,asOf):
     !pending.has(key)&&actual&&!replay?d.arrivalDate(actual):d.pendingStatus;
   const showEta=safe&&asOf&&!replay&&!hasArrival(r,today)&&!r.stale&&eta;
   return [r.referenceNo,r.carrier,routeLabel(r),observation,
     showEta?(eta<today?d.pastEta:d.eta+" "+eta):""].filter(Boolean).join(" · ");
 });
 return {text:[visible.some(isReplay)?d.replay:"",d.notifyIntro,...lines,d.notifyEnd].filter(Boolean).join("\n"),
   approvedIds:visible.map(x=>x.shipmentId),skipped:rows.length-visible.length};
}
export function latestWork(messages){
 for(let i=messages.length-1;i>=0;i--){
   const m=messages[i];
   if(m.kind==="workflow"&&m.job?.receipt)return m.job.action==="createShipment"&&m.job.createdRows?.length?
     {topic:"selection",rows:m.job.createdRows.map(normalizeTicket)}:{};
   if(m.cards?.some(x=>x.form?.changeState?.done||x.form?.newClientReceipt))return {};
   if(m.kind==="tracking"){
     const t=m.job.task;
     return {customer:m.job.person,topic:"tracking",tracking:true,waiting:!finished(t),rows:t?.items.map(normalizeTicket)||[]};
   }
   if(m.work)return m.work;
   if(["selection","list","plan"].includes(m.kind))return {rows:(m.rows||m.plan?.rows||[]).map(normalizeTicket),
    topic:m.kind,customer:m.clients?.length===1?m.clients[0]:null};
 }
 return {};
}
export function selectRows(rows,question){
 const index=ordinal(question);
 return index==null?rows:rows[index]?[rows[index]]:[];
}
