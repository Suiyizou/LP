import { questions, guardReason, inspectInstruction, vaguePeriod, asksShipment, isReceiptQuestion, mailQuestion, cancelReply, safeToClarify } from "../../i18n/copilotQuestions.js";
import { answerChoice, continuation, purposeOptions, periodOptions } from "./clarifications";
import { lex } from "../../i18n/copilotIntent.js";
import { computed, onScopeDispose, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useWorkspaceContext,workspaceSessionKey } from "../../modules/workspaceContext";
import { canUse, identityView } from "../../services/identityCenter";
import { fetchAvailableBusinessShipments, fetchBusinessShipmentSnapshot, assignmentTransport, readAssistantShipments, readAssistantCustomers, fetchBusinessCustomers } from "../../services/businessCustomerApi";
import { requestJson, markApiErrorHandled } from "../../services/apiClient";
import { normalizeBusinessShipment } from "../shipments/shipmentModel";
import { copilot, classify, bill, allocationExample } from "../../i18n/copilot";
import { toCustomerCodes } from "../../i18n/assignmentAssistant";
import { trackingCopy, wantsAttached, wantsSelectedClient, wantsSummary } from "../../i18n/customerTracking";
import { taskText } from "./trackingRows";
import { deskCopy } from "../../i18n/operations";
import { candidates,tooSensitive,wantsCurrent,askAgain,potentialRead,followNumber,followCustomer,ordinal,targetsAlias } from "../../i18n/operationRules";
import { latestWork,permitted,explainRow,explainBatch } from "./deskState";
import { interpret } from "./intent";
import { workflows, normalizeTicket } from "./deskState";
import { workflowAction } from "./workflowInput";
import { bookmarks, remember } from "./sessionHistory";
import { ticketTable, operate } from "./operations";
import { takeTickets } from "./handoff";

import { allocationTools, readTools } from "../lpAssistant/tools.js";
import { isLookup, normalizeCustomer, normalizeShipment, summarize } from "../lpAssistant/lookup.js";

const history = new WeakMap();
let seq=0;
const blank = () => ({id:++seq,messages:[],draft:"",file:null,tickets:[],clients:[],plan:null,publish:true});
const ordered = selected => selected.slice().sort((a,b)=>bill(a).localeCompare(bill(b),"en",{numeric:true}));

export function useCopilot(){
 const { user }=useWorkspaceContext();
 const tools=allocationTools(assignmentTransport);
 const reviewed=ref(false);
 const { locale, t: translate }=useI18n();
 const toolsOpen=ref(false);
 const d=computed(()=>deskCopy[locale.value.startsWith("en")?"en":"zh"]);
 const words=computed(()=>questions(locale.value));
 const allowed=id=>permitted(id,identityView());
 const c=computed(()=>copilot[locale.value.startsWith("en")?"en":"zh"]);
 const tracking=computed(()=>trackingCopy[locale.value.startsWith("en")?"en":"zh"]);
 const canTrack=()=>canUse("business")&&canUse("tracking");
 const name=computed(()=>user.value?.displayName||user.value?.username||"");
 const key=identityView(), scope=workspaceSessionKey(user.value);
 const threads=ref(history.get(key)||[blank()]);
 if(key)history.set(key,threads.value);
 const active=ref(threads.value[0].id);
 if(threads.value.length===1&&!threads.value[0].messages.length){
   for(const b of bookmarks(key)){
     const t=blank();
     t.bookmark=b;
     t.messages.push({id:++seq,role:"assistant",text:[d.value.tools[b.topic]||d.value.shipment,b.ids.length+" "+c.value.units,new Date(b.time).toLocaleString()].join(" · ")});
     threads.value.push(t);
   }
 }
 const room=computed(()=>threads.value.find(t=>t.id===active.value) || threads.value[0]);
 const historyOpen=ref(false), picking=ref(""), busy=ref(""),review=ref(null), error=ref("");
 const saving=ref(false), checking=ref(false);
 const locked=computed(()=>saving.value||checking.value||!!busy.value||room.value.messages.some(m=>m.job?.saving||m.card?.form?.saving));
 const example=computed(()=>allocationExample(room.value.tickets,room.value.clients,locale.value));
 const conversation=computed(()=>room.value.messages);
 const canPlan=computed(()=>room.value.tickets.length && room.value.clients.length);
 let turn=0, controller;
 const context=computed(()=>latestWork(conversation.value));
 const persist=()=>{if(key&&key.version===identityView()?.version)remember(key,threads.value,active.value)};
 watch([active,()=>context.value.rows?.length,()=>conversation.value.length],persist,{flush:"post"});
 function add(message){room.value.time=Date.now();conversation.value.push({id:++seq,role:"assistant",text:"",...message})}
 function attach(files){
   if(locked.value||!canTrack())return;
   if(files?.length!==1){add({text:d.value.single});return}
   room.value.file=files[0];
 }
 async function restore(t){
   const b=t.bookmark;
   if(!b)return;
   const n=++turn;
   controller=new AbortController();
   busy.value=d.value.read;
   try{
     const customer=b.customerId?(await fetchBusinessCustomers()).items.find(x=>x.id===b.customerId):null;
     if(b.customerId&&!customer)throw Error("scope");
     const result=await requestJson("/business/shipments/assistant/insights",{method:"POST",signal:controller.signal,
       body:{customerId:b.customerId,shipmentIds:b.ids,filters:[]}},import.meta.env.VITE_API_BASE_URL);
     if(n!==turn||t!==room.value||identityView()?.version!==key.version)return;
     const rows=result.items.map(normalizeTicket);
     if(rows.length!==b.ids.length||rows.some((r,i)=>r.shipmentId!==b.ids[i]))throw Error("scope");
     const grid=ticketTable(rows,d.value,"recent");
     const card={type:"recent",title:customer?.displayName||d.value.all,grid,rows,next:["issues","export","notify","tracking"]};
     t.bookmark=null;
     add({kind:"desk",text:d.value.restored,source:d.value.using,card,work:{topic:"recent",customer,rows,report:grid}});
   }catch(e){markApiErrorHandled(e);if(n===turn){t.bookmark=null;add({text:d.value.stale,work:{}})}}
   finally{if(n===turn)busy.value=""}
 }
 function newChat(){
   if(locked.value||review.value)return;
   const t=blank();
   threads.value.splice(0,threads.value.length,t,...threads.value.filter(v=>v.messages.length||v.draft).slice(0,19));
   switchTo(t.id);
 }
 function switchTo(id){
   if(locked.value||review.value)return;
   active.value=id;review.value=null;error.value="";historyOpen.value=false;picking.value="";
   if(room.value.bookmark)void restore(room.value);
 }
 function forget(id){
   if(locked.value)return;
   const keep=threads.value.filter(t=>t.id!==id);
   if(!keep.length)keep.push(blank());
   threads.value.splice(0,threads.value.length,...keep);
   if(id===active.value)switchTo(keep[0].id);persist();
 }
 function records(tickets,clients){
   if(locked.value)return;
   const r=room.value;
   r.file=null;r.tickets=ordered(tickets);r.clients=clients.slice();r.plan=null;r.publish=true;
   picking.value="";review.value=null;error.value="";
   if(!tickets.length){add({text:c.value.fresh,work:clients.length===1?{customer:clients[0]}:{}});return}
   add({text:clients.length?c.value.ready:c.value.boot,kind:"selection",rows:r.tickets,clients:r.clients,owners:r.tickets.map(()=>""),action:"select"});
 }
 const handoff=takeTickets();
 if(handoff.length){newChat();records(handoff,[])}
 function interrupt(){
   if(!busy.value)return;
   turn++;controller?.abort();busy.value="";
   add({text:c.value.again,retry:true});
 }
 function resetScope(){
   turn++;controller?.abort();
   if(key)history.delete(key);
   threads.value=[blank()];toolsOpen.value=false;busy.value="";picking.value="";historyOpen.value=false;review.value=null;error.value="";
 }
 watch(()=>workspaceSessionKey(user.value),resetScope,{flush:"sync"});
 onScopeDispose(()=>{cancelReview();persist();turn++;controller?.abort()});
 function setPlan(owners,source,updated=false){
   const r=room.value;
   if(owners.length!==r.tickets.length||owners.some(i=>!Number.isInteger(i)||!r.clients[i])||new Set(owners).size!==r.clients.length){
     add({text:c.value.invalidChange,retry:true});return;
   }
   const plan={id:++seq,owners:owners.slice(),rows:r.tickets,clients:r.clients};
   r.plan=plan;review.value=null;r.publish=true;
   add({kind:"plan",text:updated?c.value.swapped:c.value.draftMessage,plan,source});
 }
 function mapSelection(message){
   const r=room.value;
   if(locked.value || review.value || !canUse("business") || scope!==workspaceSessionKey(user.value) ||
      message!==r.messages.at(-1) || message.kind!=="selection" ||
      message.clients!==r.clients || message.rows!==r.tickets) return;
   const owners=message.owners.map(id=>r.clients.findIndex(c=>c.id===id));
   if(owners.some(i=>i<0) || new Set(owners).size!==r.clients.length)return;
   setPlan(owners,c.value.rules);
 }
 function startTracking(question,customer,after=[],source="",selection=null,options={}){
   const r=room.value;
   if(!canTrack()){add({text:tracking.value.denied});return}
   const [command,...lines]=question.split(/\r?\n/);
   const attached=selection|| (wantsAttached(command)?r.tickets.map(t=>t.shipmentId):[]);
   const initialId=customer?.id||(wantsSelectedClient(command)&&r.clients.length===1?r.clients[0].id:"");
   add({kind:"tracking",text:tracking.value.intro,source:source||tracking.value.source,
     trace:options.trace,job:{...options,command,initialId,attached,after,text:lines.join("\n").trim(),customerId:"",task:null}});
 }
 function retryTracking({customer,selection}){
   if(!locked.value&&selection?.length)startTracking(tracking.value.start,customer,[],tracking.value.source,selection);
 }
 function execute(action,from=null,customer=null,automatic=false){
   if(locked.value||review.value)return;
   if(from?.card?.type==="choose"&&from!==room.value.messages.at(-1))return;
   toolsOpen.value=false;
   const ids=Array.isArray(action)?action:[action];
   const label=ids.map(x=>d.value.tools[x]).join(" → ");
   return send(from?.card?.type==="choose"?from.card.query:label,{ids,from,customer,automatic});
 }
 function askPurpose(query,work){
   add({kind:"clarify",ask:"purpose",query,work,text:words.value.purpose,
     source:d.value.rules,options:purposeOptions(null,words.value)});
 }
 function clarify(message,choice,answer=choice.label){
   if(locked.value||review.value||room.value.messages.at(-1)!==message)return;
   const next=continuation(message,choice,answer);
   if(next)return send(next.query,{...next,from:message,automatic:false});
 }
 async function send(input,override=null){
   const r=room.value;
   const file=override?(override.from?.card?.type==="choose"?override.from.card.file:null):r.file;
   const question=String(input??r.draft).trim()||(file?tracking.value.start:"");
   if(!question||locked.value||review.value||question.length>800||scope!==workspaceSessionKey(user.value))return;
   if(!override)r.draft="";error.value="";
   const prior=r.messages.at(-1),t=words.value;
   const sensitive=tooSensitive(question)||lex.secret.test(question);
   // Do not leave a previous assignment actionable after a lookup or a failed correction.
   if(r.plan && (prior?.plan?.id!==r.plan.id || (!lex.undo.test(question) && classify(question).kind!=="adjust"))){
     r.plan=null;r.publish=true;
   }
   if(!override&&!file&&!sensitive&&isLookup(question)){
     const n=++turn, copy=(k,params)=>translate("lpAssistant."+k,params);
     add({role:"user",text:question});
     busy.value=d.value.read;
     try{
       const [page,directory]=await Promise.all([readTools.shipments(readAssistantShipments,true),readTools.customers(readAssistantCustomers)]);
       if(n!==turn||scope!==workspaceSessionKey(user.value))return;
       const clients=directory.items.filter(c=>c.status!=="DELETED").map(normalizeCustomer);
       const result=readTools.query(question,page.items.map(x=>normalizeShipment(x)),clients);
       const partial=result?.kind==="customers"?clients.length<directory.total:page.items.length<page.total;
       const answer=summarize(result,question,copy,partial);
       const lines=answer.block?.items.map(x=>(answer.block.type==="customers"
          ? [x.name,x.username,x.clientCode,x.agent||copy("noAgent")]
          : [x.reference,x.carrier,x.customer||(x.knownOwnership&&!x.bound?copy("noCustomer"):"—"),x.accountNames,x.publication&&copy(x.publication)]
       ).filter(Boolean).join(" · "))||[];
       add({text:[answer.text,...lines].join("\n"),work:{}});
     }catch(e){
       markApiErrorHandled(e);
       if(n===turn)add({text:copy("missing"),work:{}});
     }finally{if(n===turn)busy.value=""}
     return;
   }
   if(!override&&!file&&!sensitive&&(prior?.ask||prior?.card?.type==="choose")){
     if(cancelReply(question)){
       add({role:"user",text:question});add({text:t.cancel,work:prior.work||{}});return
     }
     const picked=answerChoice(prior,question);
     if(picked)return clarify(prior,picked,question);
     if(picked===false){
       add({role:"user",text:question});
       const {kind,ask,card,options,work,fact,query,ids}=prior;
       add({kind,ask,card,options,work,fact,query,ids,text:prior.ask==="one"?t.single:card?.type==="choose"?t.another:t.uncertain});
       return;
     }
   }
   const {kind,index,owner,row,alias}=classify(question);
   const current=override?.scope||override?.from?.card?.prior||(override?.from?latestWork([override.from]):latestWork(r.messages));
   let local=override?.ids||interpret(question,candidates(question,kind,!!current.rows),current,!!file);
   let fact=override?.fact||override?.from?.card?.fact||"";
   if(!override&&lex.undo.test(question)){
     const last=r.messages.at(-1);
     add({role:"user",text:question});
     const pending=last?.kind==="workflow"&&!last.job.receipt&&!last.job.creationUnknown&&!last.job.cancelled;
     if(pending){last.job.cancelled=true;add({text:d.value.cancelled});return}
     if(last?.kind==="plan"&&r.plan){r.plan=null;add({text:d.value.cancelled});return}
     if(last?.card?.form&&!last.card.form.changeState?.attempted&&!last.card.form.newClientReceipt&&!last.card.form.creationUnknown&&!last.card.form.receipt){
       last.card.form.cancelled=true;add({text:d.value.cancelled});return
     }
     const prev=r.messages.slice(0,-2);
     const prior=latestWork(prev);
     if(!current.rows||!prior.rows||current.customer?.id!==prior.customer?.id||last?.kind==="workflow"||last?.job||last?.card?.form){
       add({text:d.value.noUndo});return
     }
     const grid=ticketTable(prior.rows,d.value,"restore");
     add({kind:"desk",text:d.value.undo,card:{type:"restore",grid,rows:prior.rows,next:["tracking","issues","export"]},work:{...prior,report:grid}});
     return;
   }
   const workflow=override?(workflows.includes(local[0])?local[0]:""):workflowAction(question);
   if(!override&&!sensitive&&!file&&safeToClarify(question)){
     const guard=guardReason(question);
     if(guard){
       add({role:"user",text:question});add({text:t[guard],work:{}});return;
     }
     if(!workflow&&!local.includes("blocked")&&!question.includes("\n")){
       if(mailQuestion(question)){
         add({role:"user",text:question});add({text:t.noMail});return;
       }
       if(isReceiptQuestion(question)){
         const receipt=prior?.job?.receipt?.receiptId||prior?.card?.form?.receipt?.receiptId;
         add({role:"user",text:question});
         add({text:receipt?String(receipt):t.noReceipt});return;
       }
       const purpose=inspectInstruction(question,local);
       if(purpose==="purpose"){
         add({role:"user",text:question});return askPurpose(question,current);
       }
       if(vaguePeriod.test(question)&&asksShipment(question)&&!local.some(x=>workflows.includes(x)||["publish","unpublish","handover","note","assign","newClient"].includes(x))){
         add({role:"user",text:question});
         add({kind:"clarify",ask:"period",text:t.chooseDate,options:periodOptions(t),query:question,work:current});return;
       }
       if(purpose){fact=purpose;local=["insights"]}
     }
   }
   if(!sensitive&&!local.includes("blocked")&&workflow&&allowed(workflow)){
     add({role:"user",text:lex.hide.test(question)?d.value.tools[workflow]:question});
     const rows=current.rows??[];
     if(file)r.file=null;
     add({kind:"workflow",text:d.value.tools[workflow],source:d.value.rules,trace:{steps:[workflow]},
       job:{action:workflow,file,command:question,rows,customer:current.customer,clients:current.topic==="selection"?r.clients:[]}});
     return
   }
   if(!override&&file&&local.includes("tracking"))r.file=null;
   if(!override&&current.rows&&!local.length&&kind==="chat"&&followNumber(question)){
     const item=(targetsAlias(question)?r.tickets:current.rows)[ordinal(question)];
     add({role:"user",text:question});add({text:item?explainRow(item,d.value):d.value.billMissing,source:item?.replay?d.value.replay:d.value.using});return;
   }
   if(!override&&kind==="chat"&&!local.length&&current.customer&&followCustomer(question)){
     // Follow a customer switch only for reads, never repeat the previous change.
     local.push("customerBills");
     if(current.topic==="visibility")local.push("visibility");
     if(["issues","exceptions"].includes(current.topic))local.push("issues");
   }
   const secrets=tooSensitive(question);
   if(secrets||lex.secret.test(question)||local.includes("newClient")){
     add({role:"user",text:local.includes("newClient")?d.value.tools.newClient:c.value.privacy});
     if(!local.includes("newClient")){add({text:c.value.privacy});return}
   }else if(!override?.automatic)add({role:"user",text:override?.answer??question});
   
   if(local.includes("blocked")){add({text:d.value.blocked});return}

   if(!override&&!local.length&&kind==="detail"&&!alias&&current.rows&&!current.waiting&&!["list","selection","plan"].includes(current.topic)){
     const entry=current.rows[row];
     add({text:entry?explainRow(entry,d.value):d.value.billMissing,source:entry?.replay?d.value.replay:d.value.using});return;
   }
   if(!override&&!fact&&local.length<=1&&current.topic==="tracking"&&((kind==="detail"&&!alias)||wantsSummary(question))){
     const recent=r.messages.slice().reverse().find(m=>["list","selection","plan","tracking"].includes(m.kind));
     if(recent?.job){
       const t=tracking.value;
       const source=recent.job.task?.items.some(x=>x.replay)?t.history:t.source;
       let text=taskText(recent.job,t,kind==="detail"?row:undefined);
       if(kind!=="detail"&&current.rows?.length&&!current.waiting){
         text=[text.split("\n")[0],explainBatch(current.rows,d.value)].join("\n");
       }
       add({source,text:canTrack()?(text||c.value.noRow):t.denied});
       return;
     }
   }
   
   const infer=!override&&kind==="chat"&&!local.length&&potentialRead(question);
   if(fact||override||infer||!!file||((kind==="chat"||kind==="tracking"||kind==="list"&&local.length>1)&&local.length)){
     const n=++turn;
     const version=identityView()?.version;
     let handled=true;
     const alive=()=>n===turn&&r===room.value&&version===identityView()?.version&&scope===workspaceSessionKey(user.value);
     controller=new AbortController();
     try{
       busy.value=d.value.running;
       const trace={started:Date.now(),stages:[]};
       const result=await operate({local,file,trace,query:local.includes("newClient")?d.value.tools.newClient:question,work:current,
         forced:!!override&&!override.reinterpret,forcedCustomer:override?.customer,signal:controller.signal,alive,d:d.value,room:r,
         fact,purpose:override?.purpose,words:t,
         englishDraft:override?.automatic&&lex.english.test(override.from?.job?.command||""),
         emit:m=>{if(alive())add({...m,trace})},stage:s=>{if(alive()){busy.value=s;trace.stages.push(s)}},
         tracking:startTracking,choose:assign=>{
           if(assign){add({text:c.value.need,action:"select"});picking.value="bills"}
           else {add({text:d.value.chooseOps});toolsOpen.value=true}
         }});
        trace.ms=Date.now()-trace.started;
       if(infer&&result===false&&alive())handled=false;
     }catch(e){
       markApiErrorHandled(e);
       if(alive())add({text:e.status===403?d.value.denied:e.message==="scope"||e.status===409?d.value.stale:e.status===422?d.value.limit:d.value.failed,retry:true});
     }finally{if(n===turn)busy.value=""}
     if(handled)return;
   }
   if(kind==="tracking"){startTracking(question);return}
   if(kind==="select"){add({text:c.value.need,action:"select"});picking.value="bills";return}
   if(kind==="confirm"){add({text:c.value.noAction});return}
   if(kind==="adjust"){
     if(!r.plan){add({text:c.value.invalid});return}
     if(index>=r.tickets.length||!r.clients[owner]){add({text:c.value.invalidChange});return}
     const owners=[...r.plan.owners];owners[index]=owner;
     setPlan(owners,c.value.rules,true);return;
   }
   const n=++turn;
   controller=new AbortController();
   busy.value=c.value.thinking;
   try{
     if(kind==="detail"){
       const recent=r.messages.slice().reverse().find(m=>m.kind==="list"||m.kind==="selection"||m.kind==="plan");
       const ticket=(alias?r.tickets:(recent?.rows||r.tickets))[row];
       if(!ticket){add({text:c.value.noRow,action:"select"});return}
       busy.value=c.value.updating;
       const snapshot=normalizeBusinessShipment(await fetchBusinessShipmentSnapshot(ticket.shipmentId));
       if(n===turn)add({kind:"detail",text:c.value.detail,rows:[{...ticket,...snapshot}],source:c.value.data});
       return;
     }
     if(kind==="list"){
       busy.value=c.value.updating;
       const page=await fetchAvailableBusinessShipments({page:1,pageSize:8});
       if(n===turn)add({kind:"list",text:page.items.length?c.value.viewOnly:c.value.noRecords,rows:page.items.map(normalizeBusinessShipment),source:c.value.data});
       return;
     }
     if(kind==="allocation"){
       if(!canPlan.value){add({text:c.value.notReady,action:"select"});r.draft=question;return}
       r.plan=null;r.publish=true;
       busy.value=c.value.parsing;
       const result=await tools.interpret(toCustomerCodes(question),r.tickets.length,r.clients.length);
       if(n!==turn)return;
       if(!result.assignments?.length){
         add({text:result.note?.replace(/\bC([1-8])\b/g,(_,x)=>String.fromCharCode(64+Number(x)))||c.value.incomplete,retry:true});
         return;
       }
       setPlan(r.tickets.map((_,i)=>result.assignments.find(x=>x.ticket===i+1)?.customer-1),c.value.rules);
       return;
     }
     // An unknown instruction is never forwarded to a model or a write handler.
     add({text:translate("lpAssistant.fixedOnly"),source:d.value.rules,work:{}});
   }catch(e){
     markApiErrorHandled(e);
     if(n===turn)add({text:e.message||c.value.failed,retry:true});
   }finally{if(n===turn)busy.value=""}
 }
 async function preview(){
   if(!canUse("business")||locked.value||!room.value.plan||review.value||room.value.messages.at(-1)?.plan?.id!==room.value.plan.id)return;
   const n=++turn,r=room.value,plan=r.plan;
   checking.value=true;error.value="";
   try{
     const items=plan.rows.map((t,i)=>({shipmentId:t.shipmentId,customerId:plan.clients[plan.owners[i]].id}));
     const body={items,publish:true};
     const response=await tools.preview(body);
     if(n!==turn||r!==room.value||r.plan?.id!==plan.id||scope!==workspaceSessionKey(user.value)){
       await tools.cancel(response);
       return;
     }
     reviewed.value=false;
     review.value={...response,planId:plan.id,receipt:response};
   }catch(e){markApiErrorHandled(e);if(n===turn)error.value=e.message||c.value.failed}
   finally{checking.value=false}
 }
 async function cancelReview(){
   if(!review.value||saving.value)return;
   const current=review.value;
   review.value=null;
   reviewed.value=false;
   checking.value=true;
   try{await tools.cancel(current.receipt)}
   catch(e){markApiErrorHandled(e);error.value=translate("lpAssistant.cancelUnknown")}
   finally{checking.value=false}
 }
 async function confirm(){
   if(!canUse("business")||!reviewed.value||!review.value||locked.value||!room.value.plan||review.value.planId!==room.value.plan.id||
     room.value.messages.at(-1)?.plan?.id!==room.value.plan.id||scope!==workspaceSessionKey(user.value))return;
   const n=++turn;
   saving.value=true;
   try{
     const operation=review.value.publish?tools.publish:tools.saveDraft;
     const result=await operation(review.value.receipt,reviewed.value);
     if(n!==turn)return;
     room.value.plan=null;
     add({text:[c.value.done+" "+result.total+" "+c.value.units,result.customerCount+" "+c.value.orgs,
       result.publish?c.value.released+" "+result.visibleCount+" "+c.value.units:c.value.doneDraft].join(" · "),kind:"done",work:{}});
   }catch(e){
     markApiErrorHandled(e);
     if(n===turn){
       room.value.plan=null;
       add({text:e.status>=400&&e.status<500?(e.message||c.value.old):translate("lpAssistant.checkOutcome"),work:{}});
     }
   }
   finally{saving.value=false;reviewed.value=false;review.value=null}
 }
 return {name,c,d,words,clarify,retryTracking,attach,context,toolsOpen,allowed,execute,tracking,canTrack,threads,active,room,conversation,historyOpen,picking,locked,busy,saving,checking,error,review,example,
   newChat,switchTo,forget,send,interrupt,records,mapSelection,preview,confirm,reviewed,cancelReview};
}
