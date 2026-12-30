import { queryResultFields } from "../shipments/shipmentQueryResult.js";
import { customerTracking } from "../../modules/customer-space/customerTracking.js";
const upper = x => String(x || "").trim().toUpperCase();
const normalize = n => upper(n).replace(/\s/g,"");
const types = { BILL_OF_LADING:"BILLOFLADING", BOOKING_NUMBER:"BOOKING" };
const field = (s, i) => !s[i] || !/[a-z0-9_.-]/i.test(s[i]);

// Never infer the customer from initials, a non-unique label or a partial login.
export function matchingCustomers(input, customers) {
 const q=upper(input.normalize("NFKC"));
 const hits=customers.filter(person=>[person.displayName,...String(person.displayName||"").split(/\s+·\s+/).slice(1),person.username,person.clientCode].some(value=>{
   const token=upper(value);
   if(token.length<2)return false;
   let at=q.indexOf(token);
   while(at>=0){
     if ((!/^[A-Z0-9]/.test(token)||field(q,at-1)) &&
         (!/[A-Z0-9]$/.test(token)||field(q,at+token.length))) return true;
     at=q.indexOf(token,at+1);
   }
   return false;
 }));
 return hits;
}
export function matchCustomer(input, customers) {
 const hits=matchingCustomers(input,customers);
 return hits.length===1 ? hits[0] : null;
}

// Inline numbers must narrow the query. Never expand an unknown reference to all bills.
export function inlineNumbers(command, customer) {
 let line=upper(command.normalize("NFKC"));
 for(const identifier of [customer?.displayName,customer?.clientCode,customer?.username]){
   if(identifier)line=line.replaceAll(upper(identifier)," ");
 }
 return (line.match(/[A-Z0-9][A-Z0-9.-]{3,}/g)||[]).filter(x=>/\d/.test(x)).join("\n");
}

export function customerRows(records) {
 return records.map(r=>({
   shipmentId:r.shipmentId,number:normalize(r.referenceNo),carrier:upper(r.carrier),
   type:types[r.referenceType]||upper(r.referenceType),draft:r.publicationStatus==="DRAFT"
 })).sort((a,b)=>a.number.localeCompare(b.number,"en",{numeric:true}));
}

// An explicit selection must never silently widen to "all shipments" or be re-sorted.
export function selectedRows(current, ids) {
 if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)return null;
 const byId=new Map();
 for(const row of current){
   byId.set(row.shipmentId,byId.has(row.shipmentId)?null:row);
 }
 const result=ids.map(id=>id&&byId.get(id));
 return result.every(Boolean)?result:null;
}
const sameReference=(a,b)=>a.shipmentId===b.shipmentId&&a.number===b.number&&a.type===b.type&&a.carrier===b.carrier;
export function yesterdayRows(previous,current) {
 if(!Array.isArray(previous))return null;
 const subset=previous.map(prior=>current.find(row=>sameReference(row,prior)));
 return subset.every(Boolean)?subset:null;
}

export function trackingDelta(row,previous,copy) {
 const prior=previous?.find(p=>sameReference(p,row));
 if(!prior)return copy.unavailableCompare;
 if(prior.status==="FAILED"||row.status==="FAILED")return copy.failedCompare;
 if(prior.status!=="SUCCEEDED"||row.status!=="SUCCEEDED")return copy.unavailableCompare;
 if(prior.replay||row.replay)return copy.historyReplay;
 const changes=[], missing=[];
 for(const [field,label] of [["event",copy.noMovement],["eta",copy.noEta]]){
   if(!row[field]||!prior[field])missing.push(label);
   else if(row[field]!==prior[field])changes.push((field==="eta"?"ETA ":"")+prior[field]+" → "+row[field]);
 }
 if(missing.length===2)return copy.unavailableCompare;
 return [changes.length?changes.join(" · "):copy.stable,...missing].join(" · ");
}

export function retryIds(task) {
 if(!finished(task))return [];
 return [...new Set(task.items.filter(x=>x.shipmentId&&["FAILED","PENDING","CANCELLED","STOPPED","RETRY_WAIT"].includes(x.status))
   .map(x=>x.shipmentId))];
}

export function checkList(parsed, current, labels) {
 const rows=[], errors=[...parsed.errors], used=new Set();
 let duplicates=parsed.duplicates;
 for(const item of parsed.items){
   const number=normalize(item.number);
   const same=current.filter(r=>r.number===number);
   const exact=same.filter(r=>(!item.carrier||r.carrier===item.carrier)&&(!item.type||r.type===item.type));
   const fail=reason=>errors.push(labels.row(item.sourceRow)+" · "+reason);
   if(exact.length>1){fail(labels.duplicate);continue}
   if(same.length&&!exact.length){fail(labels.partial);continue}
   if(!same.length&&(!item.carrier||!item.type)){fail(labels.noCarrier);continue}
   const row=exact[0]||{shipmentId:null,carrier:item.carrier,type:item.type,number};
   const id=row.shipmentId||[row.carrier,row.type,row.number].join("|");
   if(used.has(id)){duplicates++;continue}
   used.add(id);
   rows.push(row);
 }
 return {rows,errors,duplicates};
}

export const finished = task => ["COMPLETED","STOPPED","PAUSED","FAILED","CANCELLED"].includes(task?.status);
export function describeRow(row,task,c) {
 const status=row.status==="SUCCEEDED"?row.event||c.noStatus:
    row.status==="FAILED"?c.failed:finished(task)?c.stopped:c.processing;
 return [row.carrier,row.number,[row.origin,row.destination].filter(Boolean).join(" → "),
   status,row.eta?c.eta+" "+row.eta:"",row.asOf].filter(Boolean).join(" · ");
}
export function taskText(job,c,index) {
 const task=job.task;
 if(!task)return c.noTask;
 if(index!=null)return task.items[index]?describeRow(task.items[index],task,c):"";
 const missing=task.items.filter(x=>x.status==="SUCCEEDED"&&!x.event).length;
 return [c.batchSummary(task.items.length,task.succeeded,task.failed,missing),
   ...task.items.map(row=>describeRow(row,task,c))].join("\n");
}
export function summarizeTask(value, rows, prevId) {
 if (!value?.taskId || (prevId && prevId!==value.taskId) || value.mode!=="QUERY_ONLY" ||
     !Array.isArray(value.items) || value.items.length!==rows.length) return null;
 const items=[];
 for(const [index,item] of value.items.entries()){
   const row=rows[index];
   if(item.id!=="row-"+(index+1)||row.carrier!==item.carrier||row.type!==item.type||
      row.number!==(item.displayNumber||item.number)) return null;
   const payload=item.payload||{}, snapshot=payload.snapshot||{};
   const fields=Object.fromEntries(queryResultFields(snapshot,x=>x).map(f=>[f.key,f.value]));
   const asText=v=>typeof v==="string"?v.trim():"";
   // The workbench projection allows event name, date and location only. Keep neither provider
   // diagnostics nor raw snapshots in the conversation.
   const journey=customerTracking({snapshot});
   const actual=entry=>asText(entry?.reportedTime||entry?.time||entry?.value);
   items.push({
     ...row,status:item.status,code:item.errorCode,
     replay:!!(payload.replay||snapshot.replay||payload.source==="HISTORY_REPLAY"),
     asOf:asText(payload.asOf||snapshot.asOf),
     origin:fields.origin, destination:fields.destination, eta:fields.eta,
     actualArrival:journey.arrival,actualDeparture:actual(snapshot.keyTimes?.actualDeparture),
     actualDelivery:actual(snapshot.keyTimes?.actualDelivery),vesselVoyage:journey.vessel,
     timeline:journey.events.slice(0,30),
     event:asText(fields.status)||asText(snapshot.tracking?.status)||asText(snapshot.summary?.latestEvent?.name),
     containers:Number(snapshot.containerCount)||null,
   });
 }
 return {taskId:value.taskId,status:value.status,items,processed:value.processed||0,
   failed:value.failed||0,succeeded:value.succeeded||0};
}
