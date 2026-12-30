import {aliasTrim,possibleName,explicitRecipient,genericTarget,branchName,hasNamedObject,
 tally,periodPhrase,compact,simpleAnswer,optionIndex,wrongUnit,followFilter,replyKind,vagueReply,standalone,intents,vaguePeriod,statusFlags} from "../../i18n/copilotQuestions.js";
import {matchingCustomers} from "./trackingRows.js";
import {issueKey,date,routeLabel} from "./deskState";

// Partial names may rank the picker. They can never be treated as a resolved account.
const names=p=>[p.displayName,...String(p.displayName||"").split(/\s+·\s+/).slice(1),p.username,p.clientCode].filter(Boolean);
const norm=s=>String(s||"").normalize("NFKC").trim().toLowerCase();
const exact=(s,list)=>list.filter(p=>names(p).some(n=>norm(n)===norm(s)));
export function customerEvidence(q,people,ids){
 const matches=matchingCustomers(q,people);
 const direct=matches.length===1?matches[0]:null;
 const possible=people.filter(p=>names(p).some(n=>{
   const short=aliasTrim(n);
   return short!==n&&possibleName(short)&&q.includes(short);
 }));
 const hints=[...new Map([...matches,...possible].map(p=>[p.id,p])).values()];
 const left=direct?names(direct).reduce((s,n)=>s.replaceAll(n," "),q):q;
 const branch=branchName(left);
 const clientWord=hasNamedObject(q);
 const recipient=ids.some(id=>["publish","unpublish","notify"].includes(id))?explicitRecipient(q):"";
 const target=recipient&&!genericTarget(recipient)?exact(recipient,people):null;
 const wrongRecipient=!!target&&(target.length!==1||target[0].id!==direct?.id);
 const mixed=!!direct&&(possible.some(p=>p.id!==direct.id&&!names(direct).some(n=>n.includes(aliasTrim(p.displayName))))||
    wrongRecipient||hasNamedObject(left));
 const ambiguous=branch||matches.length>1||mixed||!direct&&(possible.length>0||clientWord||wrongRecipient);
 return {direct:ambiguous?null:direct,hints:branch||wrongRecipient?[]:hints,ambiguous,branch,mixed};
}
export function purposeOptions(recommendation,t){
 const choices=Array.isArray(recommendation?.choices)?recommendation.choices:[];
 const valid=choices.length===intents.length&&new Set(choices).size===intents.length&&choices.every(x=>intents.includes(x));
 return (valid?choices:intents).map(value=>({value,label:t[value]}));
}
export const periodOptions=t=>[7,30,90].map(days=>({days,label:t.range(days)}));
export const rowOptions=rows=>rows.slice(0,5).map((row,i)=>({row:i,label:row.referenceNo||row.forwarderJobNumber||String(i+1)}));
export const customerOptions=people=>people.slice(0,4).map(p=>({clientId:p.id,label:[p.displayName,p.username].filter(Boolean).join(" · ")}));
export function answerChoice(m,q){
 const clean=compact(q),answer=simpleAnswer(q);
 const list=m.options||[],i=optionIndex(clean);
 if(vagueReply(clean))return false;
 if(m.card?.type==="choose"){
   const hits=exact(answer,m.card.people);
   if(hits.length===1)return {clientId:hits[0].id};
 }
 if(m.ask==="period"){
   const days=tally(clean)||(/^\d+$/.test(clean)&&Number(clean)>list.length?Number(clean):0);
   if(days>0&&days<=366)return {days};
 }
 if(i!==null&&wrongUnit(clean,m.ask||"customer"))return false;
 if(i!==null)return (m.ask==="one"&&m.work.rows[i]?{row:i}:list[i])||false;
 const choice=list.find(x=>x.label===clean||(x.value&&replyKind[x.value]?.test(clean)));
 if(choice)return choice;
 if(m.ask==="one"){
   const matches=m.work.rows.map((x,index)=>({x,index})).filter(({x})=>norm(x.referenceNo)===norm(answer));
   if(matches.length===1)return {row:matches[0].index};
 }
 // A new, explicit request supersedes the question. A vague response does not.
 return !followFilter(clean)&&standalone(clean)?null:false;
}
export function continuation(m,choice,answer){
 if(choice.clientId){
   const customer=m.card.people.find(p=>p.id===choice.clientId);
   return customer?{ids:m.card.actions,customer,query:m.card.query,fact:m.card.fact,answer}:null;
 }
 if(choice.days)return {query:m.query.replace(vaguePeriod,periodPhrase(choice.days)),answer,reinterpret:true};
 if(Number.isInteger(choice.row)){
   const row=m.work.rows[choice.row];
   if(!row?.shipmentId)return null;
   return {ids:m.ids||["insights"],fact:m.fact,query:m.query,answer,scope:{...m.work,rows:[row],narrowed:true}};
 }
 if(!intents.includes(choice.value))return null;
 const action=choice.value==="draft"?"notify":choice.value==="access"?"visibility":"insights";
 return {ids:[action],fact:action==="insights"?choice.value:"",query:m.query,answer,purpose:true};
}

export function evidenceCard(type,rows,context,d,t,query){
 const flags=statusFlags(query);
 const past=x=>x.replay===true;
 const delay=type==="delay";
 const grid={headers:[d.shipment,d.route,t.expected,t.actual,t.asOf,t.basis],rows:[]};
 let supported=0;
 for(const row of rows){
   const issue=issueKey(row);
   const conflict=issue==="inconsistent",problem=["notQueried","partial","error"].includes(issue);
   const known=!past(row)&&!conflict&&!problem&&(delay?issue==="confirmedLate":row.arrivalRecorded===true);
   if(known)supported++;
   const reason=past(row)?t.replay:conflict?t.inconsistent:problem?d[issue]||t.unverified:known?(delay?d.confirmedLate:t.recorded):
     delay?t.noDelay:type==="arrival"?t.noArrival:d[issue]||row.trackingStatus||t.unverified;
   grid.rows.push([row.referenceNo,routeLabel(row)||"—",date(row.estimatedArrival)||"—",date(row.actualArrival)||"—",
     date(row.asOf)||"—",reason]);
 }
 const stats=[[d.reviewed,rows.length]];
 if(delay||type==="arrival")stats.push([delay?d.confirmedLate:t.recorded,supported],[t.unverified,rows.length-supported]);
 const note=[t.snapshot,flags.hearsay?t.report:"",flags.cause?t.reason:"",flags.promise?t.noPromise:"",
   !rows.length?d.empty:"",rows.some(past)?d.replay:""].filter(Boolean).join(" ");
 const title=[context.customer?.displayName,t[type]].filter(Boolean).join(" · ");
 return {type:"insights",title,grid,stats,note,rows,replay:rows.some(past),next:rows.length?
   [context.customer&&rows.length<=60?"tracking":"","export","visibility"].filter(Boolean):[]};
}
