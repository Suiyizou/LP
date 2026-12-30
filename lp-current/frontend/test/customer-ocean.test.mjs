import { test } from "node:test";
import assert from "node:assert/strict";
import { customerTracking } from "../src/modules/customer-space/customerTracking.js";
import { buildOceanRoute } from "../src/features/shipments/ocean/ocean-route.mjs";
import { samples } from "../scripts/ocean-preview/examples.mjs";

const row = {shipmentId:"s", carrier:"YML", referenceNo:"DEMO0001"};
test("the customer route reads vessel, voyage and final ATA from a published sailing", () => {
  const [snapshot] = samples().replay;
  const journey = customerTracking({...row,snapshot});
  assert.match(journey.vessel,/HMM AQUAMARINE/);
  assert.match(journey.vessel,/EC12624E/);
  assert.equal(journey.arrival,"2026-08-14T13:00");
  assert.equal(journey.eta,"");
  const [leg] = buildOceanRoute(journey.ocean.snapshot).segments;
  assert.deepEqual([leg.from.code,leg.to.code],["CNSHA","USCHS"]);
});
test("the customer map only receives permitted fields and omits internal associations", () => {
  const [s] = samples().replay;
  const secret="NEVER_RENDER";
  const snapshot={...s, sourceDetails:{origin:secret}, tracking:{originalNumber:secret},references:{business:secret},
    routingLegs:s.routingLegs.map(v=>({...v,note:secret})), containers:[{number:"TEST",latestEvent:{raw:secret}}],
    events:[{eventName:"Loaded",description:secret}],summary:{...s.summary,internalComment:secret}};
  const data=customerTracking({...row,snapshot,notes:secret,boundCustomers:[secret]});
  assert(!JSON.stringify(data).includes(secret));
  assert.equal(data.ocean.snapshot.tracking.number,row.referenceNo);
  assert.equal(customerTracking({...row,snapshot,dataAvailable:false}).ocean,null);
  assert.equal(customerTracking({...row,snapshot:{...snapshot,noBusinessData:true}}).available,false);
});
test("intermediate ATA remains distinct from the customer's final arrival and non-sea data keeps its detail list", () => {
  const s={routingLegs:[
    {mode:"SEA",loadPort:"SHANGHAI",dischargePort:"BUSAN",actualArrival:"2026-08-03"},
    {mode:"SEA",loadPort:"BUSAN",dischargePort:"OAKLAND",estimatedArrival:"2026-08-21"}
  ],keyTimes:{actualArrival:{time:"2026-08-03",location:"BUSAN"}}};
  const item=customerTracking({...row,snapshotJson:JSON.stringify(s)});
  assert.equal(item.arrival,"");
  assert.equal(item.eta,"2026-08-21");
  const other=customerTracking({...row,snapshot:{routingLegs:[{mode:"TRUCK",loadPort:"SHANGHAI"}],events:[{name:"Delivered",occurredAt:"2026-08-21"}]}});
  assert.equal(other.ocean,null);
  assert.equal(other.events[0].name,"Delivered");
});
