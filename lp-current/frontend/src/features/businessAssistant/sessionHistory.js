// Tab-local bookmarks, never raw messages, attachments, model prompts, form contents or receipts.
// A reload resolves the identifiers through the current LP access guard before showing any row.
import { latestWork } from "./deskState.js";
const storageKey="lp-copilot:bookmarks:v1";
const owner=view=>view&&JSON.stringify([view.subject,view.version,view.role,view.permissions]);
export function remember(view,threads,active) {
 try{
   const list=[];
   for(const t of threads){
     if(t.bookmark){list.push(t.bookmark);continue}
     const work=latestWork(t.messages);
     if(!work.rows?.length||work.rows.length>2000||work.waiting||work.rows.some(x=>!x.shipmentId))continue;
     list.push({topic:work.topic,customerId:work.customer?.id||null,ids:work.rows.map(r=>r.shipmentId),time:t.time||Date.now(),active:t.id===active});
   }
   if(view?.subject&&view?.version)sessionStorage.setItem(storageKey,JSON.stringify({user:owner(view),list:list.slice(0,20)}));
 }catch{/* Private windows can disable sessionStorage. */}
}
export function bookmarks(view){
 try{
   const data=JSON.parse(sessionStorage.getItem(storageKey));
   if(!view?.version||!view?.subject||data?.user!==owner(view)){sessionStorage.removeItem(storageKey);return []}
   return data.list.filter(x=>Array.isArray(x.ids)&&x.ids.length&&x.ids.length<=2000&&x.ids.every(id=>typeof id==="string"));
 }catch{return []}
}
