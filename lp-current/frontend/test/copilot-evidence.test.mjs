import { test } from "node:test";
import assert from "node:assert/strict";
import { deskCopy } from "../src/i18n/operations.js";
import {
  normalizeTicket, issueKey, explainRow, explainBatch, draftFor
} from "../src/features/businessAssistant/deskState.js";

const now=Date.parse("2026-06-03T01:00:00+08:00");
const client={id:"client"};
const ticket={shipmentId:"id1",referenceNo:"SAMPLE001",carrier:"MSC",trackingStatus:"In transit",asOf:"2026-06-01"};
const proof={customerId:client.id,active:true,trackingMenu:true,
  items:[{shipmentId:"id1",visible:true,publicationStatus:"PUBLISHED"}]};
const draft=(extra,d=deskCopy.zh)=>draftFor(client,[{...ticket,...extra}],proof,d).text;

test("negated and tentative arrivals cannot turn a passed ETA into a recorded arrival",()=>{
  for(const trackingStatus of ["未到港","还没到","未还空箱","尚未还空箱","没有已到港记录","预计已到港","已签收？",
    "Undelivered","not delivered","not discharged","not yet arrived at destination","expected empty returned"]){
    const item={...ticket,estimatedArrival:"2026-05-31",trackingStatus};
    assert.equal(issueKey(item,now),"late",trackingStatus);
    assert.ok(!explainRow(item,deskCopy.zh).includes(deskCopy.zh.emptyBack),trackingStatus);
  }
  assert.equal(issueKey({...ticket,estimatedArrival:"2026-05-31",trackingStatus:"已提货，尚未还空箱"},now),"");
});
test("negated, resolved and tentative events are not confirmed transport incidents or delays",()=>{
  for(const trackingStatus of ["未延误","尚未确认延误","可能已延误","无运输异常","查验已解除","not delayed",
    "not yet delayed","no customs hold","no exception","Delayed?","may be delayed","undamaged"]){
    assert.equal(issueKey({...ticket,trackingStatus,issue:"confirmedLate"},now),"",trackingStatus);
  }
  assert.equal(issueKey({...ticket,trackingStatus:"未到港，确认延误"},now),"confirmedLate");
  assert.equal(issueKey({...ticket,trackingStatus:"Customs hold"},now),"incident");
  for(const trackingStatus of ["状态未知","未知","待确认","unknown","N/A"])
    assert.equal(issueKey({...ticket,trackingStatus},now),"noStatus");
});
test("actual dates must be coherent in Shanghai, and contradictory evidence needs review",()=>{
  const late={...ticket,estimatedArrival:"2026-05-31",actualArrival:"2026-06-02"};
  assert.equal(issueKey(late,now),"confirmedLate");
  assert.equal(issueKey({...late,trackingStatus:"not delayed"},now),"inconsistent");
  assert.equal(issueKey({...late,trackingStatus:"尚未到港"},now),"inconsistent");
  for(const actualArrival of ["2026-06-04","2026-02-30","2026-06-01???"])
    assert.equal(issueKey({...late,actualArrival},now),"late");
  assert.equal(issueKey({...ticket,estimatedArrival:"2026-06-02T16:30:00Z"},now),"");
  assert.equal(issueKey({...ticket,estimatedArrival:"2026-06-02T15:30:00Z"},now),"late");
  assert.equal(normalizeTicket({...ticket,arrivalRecorded:false}).arrivalRecorded,false);
});
test("replays from the envelope, source channel or snapshot never prove a live delay",()=>{
  for(const extra of [{replay:true},{sourceChannel:"HISTORY_REPLAY"},{snapshot:{source:"HISTORY_REPLAY"}},{snapshot:{replay:true}}]){
    const row=normalizeTicket({...ticket,...extra,trackingStatus:"Delayed",estimatedArrival:"2026-05-30",actualArrival:"2026-06-01"});
    assert.equal(row.replay,true);
    assert.equal(issueKey(row,now),"");
    assert.ok(explainBatch([row,ticket],deskCopy.zh).includes(deskCopy.zh.historic));
    const text=draft(row);
    assert.ok(text.startsWith(deskCopy.zh.replay));
    assert.ok(text.includes("当前状态待核实"));
    assert.ok(!text.includes("2026-05-30"));
  }
});
test("no stale ETA or unverified live status in either language of a customer draft",()=>{
  for(const d of [deskCopy.zh,deskCopy.en]){
    for(const extra of [{asOf:""},{asOf:"invalid"},{asOf:"2999-12-31"},{outcome:"FAILED"},
      {lastRefreshResult:"PARTIAL"},{issue:"notQueried"},{issue:"inconsistent"},{trackingStatus:"状态未知"}]){
      const text=draft({estimatedArrival:"2999-01-01",...extra},d);
      assert.ok(text.includes(d.pendingStatus),text);
      assert.doesNotMatch(text,/In transit|2999|invalid/);
    }
    const past=draft({estimatedArrival:"2000-01-01"},d);
    assert.ok(past.includes(d.pastEta));
    assert.ok(!past.includes(d.confirmedLate));
    const quoted=draft({estimatedArrival:"2999-01-01"},d);
    assert.match(quoted,/2026-06-01/);
    assert.match(quoted,/2999-01-01/);
    assert.ok(explainRow({...ticket,asOf:null},d).includes(d.noTimestamp));
  }
});
test("malformed customer proof or a multiline injected carrier note cannot enter a draft",()=>{
  for(const p of [{active:"false"},{trackingMenu:"true"},{items:[null]}])
    assert.equal(draftFor(client,[ticket],{...proof,...p},deskCopy.zh),null);
  assert.equal(draftFor(client,[{...ticket,customerIds:"other-client"}],proof,deskCopy.zh),null);
  assert.doesNotMatch(draft({trackingStatus:"In transit\nEXTRA TEXT"}),/EXTRA TEXT/);
});
