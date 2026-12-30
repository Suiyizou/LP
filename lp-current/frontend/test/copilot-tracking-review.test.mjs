import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {runInNewContext} from "node:vm";
import {build} from "esbuild";
import {compileScript, compileTemplate, parse} from "@vue/compiler-sfc";
import * as vue from "vue";
import {trackingCopy} from "../src/i18n/customerTracking.js";
import {trackingReview} from "../src/i18n/trackingReview.js";
import {parseTrackingInput,suggestImageCorrections} from "../src/features/businessAssistant/trackingInput.js";
import {checkList,customerRows,retryIds,selectedRows,trackingDelta,yesterdayRows,summarizeTask} from "../src/features/businessAssistant/trackingRows.js";

const data=[1,2,3,4,5].map(n=>({shipmentId:"id"+n,referenceNo:"LPDEMO00000"+n,carrier:n===2?"MAERSK":"MSC",
  referenceType:"BILL_OF_LADING",publicationStatus:"PUBLISHED"}));
const live=customerRows(data);
const [a,b]=live;
const c=trackingCopy.zh, l=trackingReview.zh;
const ocr="Carrier\tReference\nMSC\tLPDEM0000001\nMAERSK\tLPDEM0000002";

test("OCR text remains unchanged until a user explicitly accepts the proposed changes",async()=>{
  const suggestions=suggestImageCorrections(ocr,live);
  assert.equal(suggestions.proposals.length,2);
  const raw=checkList(await parseTrackingInput(ocr),live,c);
  assert.equal(raw.errors.length,2);
  const reviewed=checkList(await parseTrackingInput(suggestions.revised),live,c);
  assert.deepEqual(reviewed.rows,[a,b]);
  assert.equal(suggestImageCorrections(ocr,[a,{...a,shipmentId:"duplicate"}]).proposals.length,0);
  assert.equal(suggestImageCorrections("ONE LPDEM0000001",live).proposals.length,0);
  assert.equal(suggestImageCorrections("MSC LPDEMO000001",live).proposals.length,0);
});
test("one missing, repeated, or ambiguous ID blocks the whole ordinal selection",()=>{
  assert.deepEqual(selectedRows(live,["id5","id2"]),[live[4],b]);
  for(const ids of [[],["id1","missing"],["id1","id1"]])assert.equal(selectedRows(live,ids),null);
  assert.equal(selectedRows([a,a],["id1"]),null);
});
test("yesterday comparison rejects reference drift and separates missing data, failures and replays",()=>{
  const prior={...a,status:"SUCCEEDED",event:"loading",eta:"2026-12-25"};
  const now={...prior,event:"departed",eta:"2026-12-26"};
  assert.deepEqual(yesterdayRows([prior],live),[a]);
  assert.equal(yesterdayRows([{...prior,number:"NEW1234"}],live),null);
  assert.match(trackingDelta(now,[prior],l),/loading → departed.*ETA 2026-12-25 → 2026-12-26/);
  assert.equal(trackingDelta(now,[now],l),l.stable);
  assert.equal(trackingDelta({...now,replay:true},[prior],l),l.historyReplay);
  assert.equal(trackingDelta(now,[{...prior,status:"FAILED"}],l),l.failedCompare);
  assert.equal(trackingDelta({...now,event:"",eta:""},[prior],l),l.unavailableCompare);
  assert.equal(trackingDelta({...now,shipmentId:"moved"},[prior],l),l.unavailableCompare);
});
test("retry is scoped to failed or skipped linked rows and is disabled during execution",()=>{
  const task={status:"STOPPED",items:[{...a,status:"SUCCEEDED"},{...b,status:"FAILED"},
    {...live[2],status:"PENDING"},{shipmentId:null,status:"FAILED"}]};
  assert.deepEqual(retryIds(task),["id2","id3"]);
  assert.deepEqual(retryIds({...task,status:"RUNNING"}),[]);
});
test("transport timeline keeps only dated workbench events without raw payload fields",()=>{
  const snapshot={keyTimes:{actualArrival:{time:"2026-12-19"}},summary:{latestEvent:{name:"gate",occurredAt:"2026-12-19"}},
    events:[{name:"gate",occurredAt:"2026-12-19"},{name:"in transit",occurredAt:"2026-12-18",extra:"PRIVATE"},{name:"missing date"}]};
  const result=summarizeTask({taskId:"q1",mode:"QUERY_ONLY",status:"COMPLETED",
    items:[{...a,id:"row-1",status:"SUCCEEDED",payload:{snapshot}}]},[a]);
  assert.deepEqual(result.items[0].timeline.map(event=>event.name),["gate","in transit"]);
  assert.equal(result.items[0].actualArrival,"2026-12-19");
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE|missing date/);
});

// Compile the actual SFC including template and exercise its setup with isolated transports.
const url=new URL("../src/features/businessAssistant/TrackingTaskCard.vue",import.meta.url);
const {descriptor}=parse(await readFile(url,"utf8"),{filename:fileURLToPath(url)});
const script=compileScript(descriptor,{id:"tracking-review"});
const template=compileTemplate({source:descriptor.template.content,filename:fileURLToPath(url),id:"tracking-review",
  compilerOptions:{bindingMetadata:script.bindings}});
assert.deepEqual(template.errors,[]);
const {outputFiles}=await build({stdin:{contents:script.content,resolveDir:fileURLToPath(new URL(".",url))},
  write:false,platform:"node",format:"cjs",bundle:true,
  define:{"import.meta.env.VITE_API_BASE_URL":"undefined","import.meta.env":"{}"},
  plugins:[{name:"isolated-tracking",setup(builder){
    builder.onResolve({filter:/^(?:vue|vue-i18n|@element-plus\/icons-vue|xlsx)$|\/(?:businessCustomerApi|apiClient|identityCenter)$/},
      ({path})=>({path:path.split("/").at(-1),external:true}));
  }}]});
async function fixture(extra={}, options={}){
  const job=vue.reactive({initialId:"a",customerId:"",command:"tracking",autoRun:true,text:"",attached:[],...extra});
  const calls=[];
  const identity={version:"v1",subject:"user",role:"BUSINESS"};
  let mount,dispose;
  const mocks={
    vue:{...vue,onMounted:fn=>{mount=fn},onScopeDispose:fn=>{dispose=fn}},
    "vue-i18n":{useI18n:()=>({locale:vue.ref("zh")})},
    "icons-vue":{},
    identityCenter:{identityView:()=>identity,canUse:()=>true},
    businessCustomerApi:{
      fetchBusinessCustomers:async()=>({items:[{id:"a",displayName:"安禾设备",partyRole:"SHIPPER",status:"ACTIVE"},
        {id:"b",displayName:"博远贸易",partyRole:"SHIPPER",status:"ACTIVE"}]}),
      fetchBusinessCustomerShipments:async id=>({items:id==="a"?(options.rows??data):[]})
    },
    apiClient:{markApiErrorHandled:()=>{},requestJson:async(path,req)=>{
      if(path.endsWith("/image"))return {text:ocr,source:"LOCAL_RAPIDOCR",requiresReview:true};
      if(path.endsWith("/yesterday/a"))return {customerId:"a",items:options.previous||[]};
      assert.equal(path,"/business/shipments/assistant/tracking");
      calls.push(req.body);
      if(options.reject&&calls.length===1)throw Object.assign(new Error("transport"),{status:503});
      return {taskId:"test",mode:"QUERY_ONLY",status:"COMPLETED",processed:req.body.items.length,
        succeeded:req.body.items.length,items:req.body.items.map((r,i)=>({...r,id:"row-"+(i+1),status:"SUCCEEDED"}))};
    }}
  };
  const mod={exports:{}};
  runInNewContext(outputFiles[0].text,{module:mod,AbortController,URL,FormData,crypto,clearTimeout,setTimeout,
    TextDecoder,require:name=>{assert.ok(Object.hasOwn(mocks,name),"unexpected dependency "+name);return mocks[name]}});
  const setup=()=>mod.exports.default.setup({job,c,disabled:false},{expose:()=>{},emit:()=>{}});
  const card=setup();
  mount();
  await new Promise(resolve=>setImmediate(resolve));
  return {job,card,calls,identity,dispose,remount:async()=>{
    dispose();setup();mount();await new Promise(resolve=>setImmediate(resolve));
  }};
}
async function approveTracking(f) {
  assert.equal(f.calls.length,0,"an old autoRun flag must have no effect");
  await f.card.submit();
  assert.equal(f.calls.length,0,"submit without review must have no effect");
  f.card.reviewed.value=true;
  await f.card.submit();
  assert.equal(f.card.reviewed.value,false);
}
test("only the requested records run once, in the requested order, including history remount",async()=>{
  const f=await fixture({attached:["id5","id2"]});
  await approveTracking(f);
  assert.equal(f.calls.length,1);
  assert.deepEqual(Array.from(f.calls[0].items,r=>r.shipmentId),["id5","id2"]);
  assert.equal(f.job.task.items[0].shipmentId,"id5");
  await f.remount();
  assert.equal(f.calls.length,1);
});
test("foreign IDs, conflicting customer, missing history and unsupported rows never auto-submit",async()=>{
  for(const job of [{attached:["missing","id2"]},{command:"博远贸易"},{compareYesterday:true},
    {text:"LPDEMO000001\nLPDEMO000007"},{text:"船司,提单号\nMSC,OTHER1234"}]){
    const f=await fixture(job);
    assert.equal(f.calls.length,0);
    assert.equal(f.card.canRun.value,false);
  }
});
test("an explicit customer-wide request requires every row to be valid",async()=>{
  const f=await fixture({command:"查安禾设备所有货踪"});
  await approveTracking(f);
  assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].items.length,5);
  for(const extra of [{carrier:"CMA"},{carrier:"not-a-carrier"},{referenceNo:"A"},{referenceType:"UNKNOWN"}]){
    const rows=[data[0],{...data[1],...extra}];
    const denied=await fixture({command:"查安禾设备所有货踪"},{rows});
    assert.equal(denied.calls.length,0);
    assert.equal(denied.card.hasIssues.value,true);
  }
});
test("history narrows to matching references without widening to all linked shipments",async()=>{
  const f=await fixture({compareYesterday:true},{previous:[b]});
  await approveTracking(f);
  assert.equal(f.calls.length,1);
  assert.deepEqual(Array.from(f.calls[0].items,r=>r.shipmentId),["id2"]);
});
test("raw image remains editable and cannot trigger automatic queries",async()=>{
  const f=await fixture({file:new File(["synthetic"],"sample.png",{type:"image/png"})});
  assert.equal(f.calls.length,0);
  assert.equal(f.job.file,null);
  assert.equal(f.job.text,ocr);
  assert.equal(f.card.suggestions.value.proposals.length,2);
  assert.equal(f.card.canRun.value,false);
  f.job.text=f.card.suggestions.value.revised;
  await f.card.parse(f.job.text);
  assert.equal(f.calls.length,0);
  await approveTracking(f);
  assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].items.length,2);
  f.dispose();
});
test("a changed identity cannot resubmit, and an unknown transport result reuses the same key",async()=>{
  const f=await fixture({attached:["id2"]},{reject:true});
  await approveTracking(f);
  assert.equal(f.calls.length,1);
  assert.equal(f.card.error.value,c.unknown);
  f.card.reviewed.value=true;
  await f.card.submit();
  assert.equal(f.calls[0].requestId,f.calls[1].requestId);
  const next=await fixture({attached:["id2"],autoRun:false});
  next.card.reviewed.value=true;
  next.identity.version="new-user";
  await next.card.submit();
  assert.equal(next.calls.length,0);
});

test("manual customer changes do not drop a ticket constraint even if forced by an event",async()=>{
 const f=await fixture({attached:["id2"],autoRun:false});
 f.job.customerId="b";
 await f.card.loadRows(false);
 assert.deepEqual(Array.from(f.job.attached),["id2"]);
 assert.equal(f.card.canRun.value,false);
 assert.equal(f.calls.length,0);
 f.dispose();
});
