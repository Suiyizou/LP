import { customerEvidence,customerOptions,evidenceCard,rowOptions } from "./clarifications";
import { needsOne, referring } from "../../i18n/copilotQuestions.js";
import { lex } from "../../i18n/copilotIntent.js";
import { deskCopy } from "../../i18n/operations";
import { criteria, indexes, compareYesterday, switchClient, explicitTracking, insightTools, insightDescription } from "./intent";
import { requestJson,markApiErrorHandled } from "../../services/apiClient";
import { identityView } from "../../services/identityCenter";
import {fetchBusinessCustomers,fetchBusinessDashboardTodayStats,fetchBusinessHandoverRequests,
 fetchShipmentBatchTaskSummaries} from "../../services/businessCustomerApi";
import {fetchTodayAnnouncements} from "../../services/announcementApi";
import {normalizeBusinessShipment} from "../shipments/shipmentModel";
import {inlineNumbers} from "./trackingRows";
import {permitted,mergePlan,changes,issueKey,summaryStats,normalizeTicket,
 draftFor,date,routeLabel,explainBatch} from "./deskState";
import {briefPhrase,ordinal,wantsCurrent,wantsAll,asksForNewScope,scopeClue,targetsAlias,askAgain,followCustomer,newToday} from "../../i18n/operationRules";


const base=import.meta.env.VITE_API_BASE_URL;
const api=(path,signal,body)=>requestJson("/business/"+path,{signal,...(body?{method:"POST",body}:{})},base);
const describe=x=>[x.displayName,x.username].filter(Boolean).join(" · ");
const visibility=(id,signal)=>api("shipments/assistant/visibility/"+encodeURIComponent(id),signal);
const businessClients=async()=>{
 const data=await fetchBusinessCustomers();
 return data.items.filter(x=>["SHIPPER","CONSIGNEE"].includes(x.partyRole))
   .map(({id,displayName,clientCode,username,partyRole,status,shipmentCount,responsibleAgentId,responsibleAgentDisplayName})=>
    ({id,displayName,clientCode,username,partyRole,status,shipmentCount,responsibleAgentId,responsibleAgentDisplayName}));
};
const relevant=[...insightTools,"refreshJobs","quoteAudit","customers","customerBills","visibility","exceptions","unfinished","issues","notify","summary","export","recent","note","publish","unpublish","handover","tracking"];
const analyzers=["issues","notify","summary","export","visibility","restore"];
const views=["today","handovers","catalog","announcements","tasks"];
const table=(headers,rows)=>({headers,rows:rows.map(row=>row.map(v=>v==null||v===""?"—":String(v)))});
export function ticketTable(rows,d,topic){
 const column=topic==="visibility"?d.access:topic==="issues"||topic==="exceptions"?d.reason:d.eta;
 return table([d.shipment,d.carrier,d.route,d.status,column],rows.map(x=>[x.referenceNo,x.carrier,routeLabel(x),x.trackingStatus||d.na,
   topic==="visibility"?x.visibility:topic==="issues"||topic==="exceptions"?d[issueKey(x)]:date(x.estimatedArrival)]));
}
async function directory(action,d,page,signal){
 switch(action){
 case "today":{
   const s=await fetchBusinessDashboardTodayStats();
   return {title:s.date,stats:[[d.newCount,s.newShipments],[d.updateCount,s.updatedShipments],[d.shipmentCount,s.shipmentTotal],[d.customer,s.customerTotal]],
     bars:s.dailyTrend?.slice(-7),metrics:[[d.fileCount,s.followUpFiles],[d.messageCount,s.messages],[d.loginCount,s.customerLogins]],
     next:["exceptions","unfinished","pending","customers"]};
 }
 case "handovers":{
   const result=await fetchBusinessHandoverRequests({page:page-1,size:25});
   return {grid:table([d.from,d.to,d.customer,d.shipment,d.status],result.items.map(x=>[x.sourceBusinessUserName,x.targetBusinessUserName,x.customerCount,x.shipmentCount,x.status])),
     total:result.total,pages:result.totalPages,next:["handover"]};
 }
 case "catalog":{
   const result=await api("service-catalog?page="+(page-1)+"&pageSize=25",signal);
   return {grid:table([d.code,d.service,d.desc,d.status],result.items.map(x=>[x.code,x.name,x.description,x.enabled?d.active:d.off])),
     total:result.total,pages:result.totalPages};
 }
 case "announcements":{
   const items=await fetchTodayAnnouncements();
   return {grid:table([d.messages,d.desc],items.map(x=>[x.title,x.content||x.body]))};
 }
 case "tasks":{
   const res=await fetchShipmentBatchTaskSummaries();
   const items=res.items||res;
   return {grid:table([d.task,d.status,d.total,d.error,d.time],items.map(x=>[x.sourceFileName||x.taskId,x.status,x.total,x.failed,date(x.createdAt)])),next:["tracking"]};
 }
 }
}
async function readTickets(customer,action,page,signal,day){
 const query=new URLSearchParams({page:String(page),pageSize:"100"});
 if(customer)query.set("customerId",customer.id);
 if(day){query.set("createdFrom",day);query.set("createdTo",day)}
 if(action==="unfinished")query.set("unfinishedOnly","true");
 const data=await api("shipments?"+query,signal);
 const rows=data.items.map(normalizeBusinessShipment).map(normalizeTicket);
 if(customer&&rows.some(x=>!x.customerIds?.includes(customer.id)))throw Error("scope");
 return {topic:action,customer,rows,page,day,total:data.total,pages:data.totalPages,
   paged:data.total>rows.length,baseAction:action};
}

function planFilter(ids,work,command){
 const usingBatch=!!work.rows&&!wantsAll(command)&&!asksForNewScope(command)&&!scopeClue(command)
    &&!ids.some(id=>["today","recent","customerBills","unfinished"].includes(id));
 const set=new Set(ids.map(x=>{
   if(x==="issues"&&!work.rows&&!ids.includes("tracking"))return "exceptions";
   if(x==="exceptions"&&(usingBatch||ids.includes("tracking")))return "issues";
   return x;
 }));
 if(set.has("issues")&&set.has("exceptions"))set.delete("issues");
 return [...set];
}

// A reference, an ordinal and a customer scope all narrow the previous selection.
// Missing or ambiguous references must never silently fall back to the entire page.
function narrow(active,command,customer,room){
 const indices=indexes(command);
 const exact=new Set(inlineNumbers(command,customer).split("\n").filter(s=>s.length>=5&&/\d{3,}/.test(s)));
 if(indices===null&&!exact.size)return active;
 const byAlias=targetsAlias(command);
 let rows=active.rows||[];
 if(indices!==null){
   if(!indices.length)return null;
   const chosen=indices.map(i=>(byAlias&&room.tickets?.length?room.tickets:rows)[i]);
   if(chosen.some(p=>!p?.shipmentId||!rows.some(x=>x.shipmentId===p.shipmentId)))return null;
   rows=chosen.map(p=>rows.find(x=>x.shipmentId===p.shipmentId));
 }
 if(exact.size){
   const found=new Set();
   for(const code of exact){
     const matches=rows.filter(x=>code===x.referenceNo?.toUpperCase()||code===x.forwarderJobNumber?.toUpperCase());
     if(matches.length!==1)return null;
     found.add(matches[0]);
   }
   rows=rows.filter(x=>found.has(x));
 }
 return {...active,rows,all:null,report:null,page:1,pages:1,paged:false,total:rows.length};
}

// Only this dispatcher calls LP APIs. Model replies never supply a URL, identifier, or write payload.
export async function operate({local,query,work,forced,forcedCustomer,englishDraft,fact,purpose,words,signal,alive,d,room,emit,stage,tracking,choose,file,trace}){
 const stop=message=>{if(alive())emit({text:message,source:d.using,work:{}})};
 if(local[0]==="blocked"){stop(d.blocked);return}
 if(local.length>5){stop(d.unsupported);return}
 const first=briefPhrase(query);
 const permittedNow=id=>permitted(id,identityView());
 if(local.some(id=>!permittedNow(id))){stop(d.denied);return}
 let planned,source=d.using;
 // Explicit clicks, local transfer forms, lists of references, and new credentials need no LLM.
 if(!forced&&!local.some(id=>changes.includes(id)||["capabilities","assign","booking","forecast","pending","tasks","catalog","announcements"].includes(id))
     &&!query.includes("\n")&&!file){
   stage(d.planning);
   try{
     planned=await api("shipments/assistant/plan",signal,{instruction:first,previous:work.topic||"",
       hasCustomer:!!work.customer,hasRows:!!work.rows?.length,hasTracking:!!work.tracking});
   }catch(e){markApiErrorHandled(e);if(e.status===403||e.status===401)throw e}
 }
 if(!alive())return;
 const ids=fact?["insights"]:planFilter(mergePlan(local,planned?.actions),work,query);
 if(trace){trace.suggested=planned?.actions||[];trace.provider=planned?.source;trace.steps=ids;}
 if(!ids.length){if(!local.length)return false;stop(d.blocked);return}
 if(ids.some(id=>!permittedNow(id))){stop(d.denied);return}
 if(planned?.source==="deepseek"&&planned.actions?.length&&planned.actions.every(x=>ids.includes(x)))source="DeepSeek";
 else if(!forced)source=d.rules;
 stage(d.read);
 let customer=null,people=[],page=1,uncertain=false,evidence={};
 if(ids.some(x=>relevant.includes(x))||forcedCustomer){
   people=await businessClients();
   if(!alive())return;
   evidence=forcedCustomer?{}:customerEvidence(first,people,ids);
   if(evidence.mixed||evidence.ambiguous&&ids.some(x=>changes.includes(x)||x==="refreshJobs")){
     stop(words.separate);return;
   }
   const direct=forcedCustomer?people.find(x=>x.id===forcedCustomer.id):evidence.direct;
   if(forcedCustomer&&!direct){stop(d.stale);return}
   if(direct)customer=direct;
   const analysis=ids.some(x=>insightTools.includes(x));
   const general=analysis&&lex.general.test(first)&&!lex.subset.test(first);
   uncertain=!direct&&(evidence.ambiguous||(!forced||purpose)&&!wantsAll(first)&&(switchClient(first)||scopeClue(first)||ids.includes("customerBills")&&followCustomer(first)
     ||analysis&&!general&&!wantsCurrent(first)&&lex.newScope.test(first)&&!lex.only.test(first)));
   if(!direct&&!forcedCustomer&&referring(first)&&wantsAll(first)&&!lex.namedContext.test(first))uncertain=true;
   const reuse=!uncertain&&(!wantsAll(first)||lex.namedContext.test(first))&&(!asksForNewScope(first)||lex.namedContext.test(first)||lex.filter.test(first)||compareYesterday(first)||fact||purpose)&&!ids.includes("customers")&&
     (forced||fact||purpose||referring(first)||wantsCurrent(first)||lex.namedContext.test(first)||askAgain(first)||compareYesterday(first)||!!file||
        analysis&&!!work.rows&&!general&&!lex.time.test(first)||ids.some(id=>analyzers.includes(id)||changes.includes(id)||id==="unfinished"||id==="refreshJobs"));
   if(!customer&&reuse&&work.customer)customer=people.find(x=>x.id===work.customer.id);
   if(!customer&&reuse&&work.customer){stop(d.stale);return}
   if(!customer&&!uncertain&&work.customer&&analysis&&lex.subsetOnly.test(first)&&!wantsAll(first)){
     customer=people.find(x=>x.id===work.customer.id);
     if(!customer){stop(d.stale);return}
   }
   if(trace)trace.customer=customer?.displayName;
 }
 const requestCustomer=()=>emit({kind:"desk",source,text:evidence.branch?words.nameTooLong:uncertain?words.unmatched:words.another,
   options:customerOptions(evidence.hints||[]),
   card:{type:"choose",people,query,actions:ids,next:[],prior:work,file,fact},work:{}});
 const needClient=!!fact&&!work.rows?.length||referring(first)||lex.namedContext.test(first)||ids.includes("customerBills")||ids.includes("visibility")||ids.includes("notify");
 if(!customer&&(needClient||uncertain||(!forced&&!ids.some(id=>insightTools.includes(id))&&asksForNewScope(first)&&ids.some(x=>relevant.includes(x)&&x!=="customers"&&x!=="recent"&&x!=="tracking")))){
   requestCustomer();return;
 }
 const same=!!work.rows&&((!customer&&!work.customer)||customer?.id===work.customer?.id);
 let active=(same||work.report&&!work.rows&&!customer)&&!wantsAll(query)?{...work}:{customer};
 if(!fact&&needsOne(first)&&ordinal(first)===null&&!file&&!inlineNumbers(first,customer)&&
    ids.some(id=>["tracking","notify","export","issues","publish","unpublish","note","refreshJobs"].includes(id))){
   if(!active.rows&&customer)active=await readTickets(customer,"customerBills",1,signal);
   if(!alive())return;
   if(!active.rows?.length||active.waiting){stop(words.noScope);return}
   if(active.rows.length>1){
     emit({kind:"clarify",ask:"one",query,ids,work:active,text:words.single,options:rowOptions(active.rows)});return;
   }
 }
 const analysisOnly=ids.every(id=>analyzers.includes(id));
 if(analysisOnly&&customer&&work.rows&&!same&&!wantsAll(query)){
   // Picking a recipient within an existing result cannot bring in additional shipments.
   const proof=await visibility(customer.id,signal);
   if(!alive())return;
   if(proof.customerId!==customer.id)throw Error("scope");
   const bound=new Set(proof.items.map(x=>x.shipmentId));
   const rows=work.rows.filter(r=>bound.has(r.shipmentId));
   if(!rows.length){stop(d.cross);return}
   active={customer,rows,topic:work.topic,tracking:work.tracking,waiting:work.waiting};
 }
 if(!customer&&wantsAll(query))active={};
 const cards=[];
 const show=(type,props={})=>cards.push({type,...props});
 const insight=ids.find(id=>insightTools.includes(id));
 if(ids.filter(id=>insightTools.includes(id)).length>1){stop(d.unsupported);return}
 if(insight){
   if(!customer&&work.customer&&lex.subset.test(first)){requestCustomer();return}
   const requested=criteria(first,!fact&&(insight!=="insights"||forced&&!forcedCustomer)?insight:"");
   const {days,staleDays}=requested,filters=fact?[]:requested.filters;
   const useSelection=!!work.rows&&same&&!days&&!wantsAll(first)&&!file&&
     (fact||lex.subsetOnly.test(first)||!customer&&!work.customer&&lex.onlyWord.test(first));
   if(useSelection&&(!work.rows.length||work.waiting||work.rows.some(x=>!x.shipmentId))){stop(d.noRows);return}
   const response=await api("shipments/assistant/insights",signal,{customerId:customer?.id,
     shipmentIds:useSelection?work.rows.map(x=>x.shipmentId):null,filters,days,staleDays});
   if(!alive())return;
   let rows=response.items.map(normalizeTicket);
   if(customer&&rows.some(x=>!x.customerIds?.includes(customer.id)))throw Error("scope");
   if(useSelection&&fact&&(rows.length!==work.rows.length||rows.some((x,i)=>x.shipmentId!==work.rows[i].shipmentId||
        work.rows[i].referenceNo&&work.rows[i].referenceNo!==x.referenceNo)))throw Error("scope");
   active={customer,topic:insight,rows,total:rows.length,pages:1,page:1};
   if(!ids.includes("tracking"))active=narrow(active,first,customer,room);
   if(!active){stop(d.billMissing);return}
   rows=active.rows;
   if(fact){
     if(needsOne(first)&&rows.length>1){
       emit({kind:"clarify",ask:"one",fact,query,work:active,text:words.single,options:rowOptions(rows)});return;
     }
     const card=evidenceCard(fact,rows,active,d,words,first);
     trace.count=rows.length;
     emit({kind:"desk",source,text:words.verified,work:{...active,report:card.grid,title:card.title},card});return;
   }
   const label=insightDescription(filters,days,staleDays,d);
   const grid=ticketTable(rows,d,"insights");
   const en=d===deskCopy.en;
   grid.headers.push(d.reason,d.date);
   if(filters.includes("DRAFT"))grid.headers.push(d.customer);
   if(filters.includes("CHANGE"))grid.headers.push(en?"Previous ETA":lex.previous);
   rows.forEach((r,i)=>{
     grid.rows[i].push(d[issueKey(r)]||(r.stale?d.staleReason:"—"),date(r.asOf)||"—");
     if(filters.includes("DRAFT"))grid.rows[i].push(r.draftClients);
     if(filters.includes("CHANGE"))grid.rows[i].push(r.previousEta);
   });
   const note=[response.from?response.from+" — "+response.today:response.today,
     filters.includes("OPEN")&&response.unknownArrival?(en?"Arrival unverified · ":lex.unverified)+response.unknownArrival:"",
     filters.includes("CHANGE")&&response.noBaseline?(en?"Insufficient comparison data · ":lex.noEta)+response.noBaseline:"",
     rows.length?"":d.empty].filter(Boolean).join("  /  ");
   const stats=[[d.reviewed,response.scanned],[d.result,rows.length],...Object.entries(response.counts).slice(0,2).map(([k,n])=>[k==="stale"?d.staleReason:d[k],n])];
   active.report=grid;
   const title=[customer?.displayName||d.all,label].filter(Boolean).join(" · ");
   active.title=title;
   show(insight,{grid,note,title,rows,stats,next:rows.length?[(customer&&rows.length<=60?"tracking":""),"issues","export","notify"].filter(Boolean):[]});
   if(trace)trace.count=rows.length;
 }
 const endpoint=ids.find(id=>id==="tracking");
 if(endpoint){
   if(ids.some(id=>id!=="tracking"&&id!==insight&&!analyzers.includes(id))){stop(d.unsupported);return}
   const after=ids.filter(x=>x!=="tracking"&&x!==insight);
   // An ordinal after a customer switch is relative to the newly authorized list, never the old customer's rows.
   const newOrder=!!customer&&!same&&!insight&&!file&&ordinal(query)!==null&&!targetsAlias(query)&&!compareYesterday(query);
   if(newOrder)active=await readTickets(customer,"customerBills",1,signal);
   if(!alive())return;
   const useCurrent=!file&&!compareYesterday(query)&&!query.includes("\n")&&(!!insight||newOrder||needsOne(first)&&active.rows?.length===1||same&&(forced||askAgain(query)||ordinal(query)!==null));
   if(!file&&work.rows&&askAgain(query)&&!same&&!insight&&!compareYesterday(query)&&!customer){requestCustomer();return}
   if(!useCurrent&&ordinal(query)!==null&&!file){stop(d.billMissing);return}
   let selection=null;
   if(useCurrent){
     const target=narrow(active,first,customer,room);
     if(!target?.rows.length||target.waiting||target.rows.some(r=>!r.shipmentId)){
       if(insight&&target?.rows.length===0&&cards.length){emit({kind:"desk",source,text:d.noRows,work:active,cards,card:cards.at(-1)});return}
       stop(d.billMissing);return
     }
     selection=target.rows.map(r=>r.shipmentId);
   }
   if(selection?.length>60){stop(d===deskCopy.en?"Limit to 60 shipments.":lex.max);return}
   if(insight&&cards.length)emit({kind:"desk",text:"",source,cards,work:active,card:cards.at(-1)});
   if(trace)trace.count=selection?.length;
   tracking(query,customer,after,source,selection,{file,compareYesterday:compareYesterday(query),
     autoRun:!forced&&!!customer&&!file&&(compareYesterday(first)||explicitTracking(first)&&(!!selection?.length||lex.all.test(first))),trace});return;
 }
 let narrowed=!!insight,day=null;
 for(let id of ids){
   if(!alive())return;
   if(!permittedNow(id)){stop(d.denied);return}
   if(id===insight)continue;
   if(id==="quoteAudit"){
     const params=new URLSearchParams({limit:"50"});
     if(customer)params.set("customerId",customer.id);
     try{
       const result=await requestJson("/admin/booking/quote-audit?"+params,{signal},base);
       const grid=table([d.customer,d.task,d.status,d.date],result.items.map(r=>[r.customerDisplayName||r.customerUsername,r.taskId,r.status,date(r.recordedAt)]));
       active={customer,topic:id,report:grid};show(id,{grid,title:customer?.displayName,subset:!!result.nextBeforeId});
     }catch(e){markApiErrorHandled(e);if(e.status===403||e.status===401)throw e;show(id,{note:d.bookFail})}
     continue;
   }
   if(id==="refreshJobs"){
     if(!active.rows&&customer)active=await readTickets(customer,"customerBills",1,signal);
     const target=narrow(active,first,customer,room);
     if(!target?.rows?.length||target.waiting||target.rows.some(x=>!x.shipmentId)){stop(d.selectFirst);return}
     show(id,{form:{action:id,rows:target.rows.slice(),command:first}});continue;
   }
   if(id==="capabilities"){choose();return}
   if(id==="assign"){choose(true);return}
   if(["booking","forecast"].includes(id)){show(id,{link:id,note:d.jumpOnly});continue}
   if(["seaPack","railPack","schedule","pending",...changes].includes(id)){
     let index=ordinal(first);
     if(["note","publish","unpublish"].includes(id)&&inlineNumbers(first,customer).split("\n").some(s=>s.length>=5&&/\d{3,}/.test(s))){
       if(!active.rows&&customer)active=await readTickets(customer,"customerBills",1,signal);
       active=narrow(active,first,customer,room);
       if(!active||active.rows?.length!==1){stop(d.billMissing);return}
       index=0;
     }
     if(index!==null&&!active.rows&&customer)active=await readTickets(customer,"customerBills",1,signal);
     if(index!==null&&(!active.rows||!active.rows[index])){stop(d.billMissing);return}
     const target=active.rows||room.tickets||[];
     if(changes.includes(id)&&active.rows?.length===0&&id!=="newClient"&&id!=="handover"){stop(d.noRows);return}
     show(id,{form:{action:id,customer,rows:target.slice(),index,command:id==="newClient"?"":query,mode:id==="seaPack"?"sea":"rail"}});
     continue;
   }
   if(views.includes(id)){
     const data=await directory(id,d,page,signal);
     if(id==="today"&&newToday(first))day=data.title;
     active={topic:id,baseAction:id,page,pages:data.pages,report:data.grid,day};
     show(id,data);continue;
   }
   if(id==="customers"){
     const list=customer?[customer]:people;
     const grid=table([d.customer,d.user,d.clientCode,d.rep,d.count,d.status],list.map(x=>[x.displayName,x.username,x.clientCode,x.responsibleAgentDisplayName,x.shipmentCount,x.status==="ACTIVE"?d.active:d.off]));
     active={topic:id,customer,report:grid};
     show(id,{grid,people:list,next:["newClient","export"]});continue;
   }
   const paging=["next","prev"].includes(id);
   if(paging){
     page=work.page+(id==="next"?1:-1);
     if(!(page>0&&page<=work.pages)){stop(d.stale);return}
     customer=work.customer;
     if(views.includes(work.baseAction)){
       const data=await directory(work.baseAction,d,page,signal);
       active={...work,page,report:data.grid};show(work.baseAction,data);continue;
     }
     active=await readTickets(customer,work.baseAction,page,signal,work.day);
     if(work.baseAction==="exceptions")id="exceptions";
   }
   const primary=["recent","customerBills","unfinished","exceptions"].includes(id);
   const fetchScope=(primary&&!paging)||(!active.rows&&customer&&!active.report);
   if(fetchScope)active=await readTickets(customer,primary?id:"customerBills",1,signal,day);
   if(active.topic==="today"&&active.day&&["summary","export","issues","notify","visibility"].includes(id)){
     active=await readTickets(customer,"recent",1,signal,active.day);
   }
   if(id==="summary"&&active.topic==="today"&&cards.length)continue;
   if(id==="export"&&!active.rows&&active.report){show(id,{download:active.report});continue}
   if(!active.rows){
     if(work.waiting){stop(d.waiting);return}
     if(room.tickets.length&&!customer)active={rows:room.tickets.map(normalizeTicket),topic:"selection"};
     else{requestCustomer();return}
   }
   if(active.waiting){stop(d.waiting);return}
   if(!narrowed){
     active=narrow(active,first,customer,room);
     if(!active){stop(d.billMissing);return}
     narrowed=true;
   }
   if(id==="issues"||id==="exceptions"){
     const all=active.rows;
     active={...active,topic:id,rows:all.filter(r=>issueKey(r)),all};
   }
   if(id==="restore"&&active.all)active={...active,rows:active.all,all:null,topic:"restore"};
   let note="",stats;
   if(id==="visibility"){
     const check=await visibility(customer.id,signal);
     if(check.customerId!==customer.id)throw Error("scope");
     const lookup=new Map(check.items.map(x=>[x.shipmentId,x]));
     const rows=active.rows.map(r=>{
       const proof=lookup.get(r.shipmentId);
       return {...r,visible:!!proof?.visible,visibility:!check.active?d.off:!check.trackingMenu?d.closedMenu:
          !proof?d.notBound:proof.visible?d.visible:d.draft};
     });
     const count=rows.filter(x=>x.visible).length;
     active={...active,topic:id,rows};
     stats=[[d.account,check.active?d.active:d.off],[d.readAccess,check.trackingMenu?d.active:d.off],[d.visible,count],[d.hidden,rows.length-count]];
     note=d.visibilityAdvice(count,rows.length)+" "+d.visibleOnly;
   }
   if(id==="notify"){
     const proof=await visibility(customer.id,signal);
     const draft=draftFor(customer,active.rows,proof,englishDraft||lex.english.test(query)?deskCopy.en:d);
     show(id,{title:describe(customer),customerId:customer.id,rows:active.rows.filter(r=>draft?.approvedIds.includes(r.shipmentId)),draft:draft?.text,
       note:!draft?d.private:draft.skipped?d.skipped(draft.skipped):d.ready});continue;
   }
   if(id==="export"){
     const grid=active.report||ticketTable(active.rows,d,active.topic);
     show(id,{download:grid,title:active.title||customer?.displayName,customerId:customer?.id,rows:active.rows,empty:!grid.rows.length,subset:active.paged});continue;
   }
   if(id==="summary"){stats=summaryStats(active.rows,d);note=explainBatch(active.rows,d)}
   if(id==="issues"||id==="exceptions"){
     note=active.rows.length?explainBatch(active.all,d):d.noIssue;
     stats=summaryStats(active.all,d);
   }
   const topic=id==="restore"?"restore":active.topic;
   const data=ticketTable(active.rows,d,topic);
   active={...active,report:data};
   const next=active.rows.length?["issues","visibility","notify","export","note"]:[];
   if(customer&&active.rows.length>0&&active.rows.length<=60&&!active.tracking)next.unshift("tracking");
   if(active.all)next.unshift("restore");
   if(active.pages>(active.page||page))next.push("next");
   if((active.page||page)>1)next.push("prev");
   
   show(id,{grid:data,stats,note,subset:active.paged,total:active.total,pages:active.pages,
     title:[customer?describe(customer):d.all,active.day?d.todayAdded+" · "+active.day:""].filter(Boolean).join(" · "),next:next.filter(n=>n!==id&&!ids.includes(n)),
     rows:active.rows,replay:active.rows.some(x=>x.replay)});
 }
 if(!alive())return;
 if(trace&&active.rows)trace.count=active.rows.length;
 if(cards.length)emit({kind:"desk",source,text:cards.length>1?d.plan+" · "+cards.map(x=>d.tools[x.type]).join(" → "):"",
   cards,work:active,card:cards.at(-1)});
}
