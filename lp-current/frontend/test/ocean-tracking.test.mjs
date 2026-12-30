import test from "node:test";
import assert from "node:assert/strict";
import { samples } from "../scripts/ocean-preview/examples.mjs";
import { buildOceanRoute, resolvePort } from "../src/features/shipments/ocean/ocean-route.mjs";
import { shipmentMilestones, recentMovements } from "../src/features/shipments/ocean/shipment-milestones.mjs";
import { chartSegments } from "../src/features/shipments/ocean/geo/ocean-path.mjs";
import { trackingWorkspaceLink } from "../src/features/navigation/trackingWorkspaceLink.js";
import { oceanQueryFields } from "../src/features/shipments/ocean/ocean-query.js";

test("a historical unsupported carrier or reference cannot be submitted as another booking", () => {
  const bill = {carrier:"CMA",referenceNo:"BL123456",referenceType:"BILLOFLADING"};
  assert.deepEqual(oceanQueryFields(bill,"LOCAL_QUEUE"),{carrier:"CMA",type:"BOOKING",number:""});
  assert.equal(oceanQueryFields({...bill,bookingNumber:"BOOK987"},"LOCAL_QUEUE").number,"BOOK987");
  assert.deepEqual(oceanQueryFields({...bill,carrier:"HEDE"},"LOCAL_QUEUE"),{carrier:"",type:"",number:""});
  assert.equal(oceanQueryFields({carrier:"MSC",referenceNo:"no-type"},"LOCAL_QUEUE").number,"");
  assert.equal(oceanQueryFields({...bill,carrier:"KMTC",referenceType:"CONTAINER"},"LOCAL_QUEUE").number,"");
});
test("a raw tracking response preserves its supported carrier and reference type", () => {
  const snapshot = {provider:{code:"yml"},tracking:{type:"BILLOFLADING",number:"BL123456"}};
  assert.deepEqual(oceanQueryFields({snapshot},"LOCAL_QUEUE"),{carrier:"YML",type:"BILLOFLADING",number:"BL123456"});
});

test("carrier history preserves absent estimated and actual events and local clock precision", () => {
  const {replay} = samples();
  const [yang,one,multi,maersk,matson,evergreen] = replay.map(shipmentMilestones);
  assert.equal(replay.length,6);
  assert.deepEqual(yang.arrival,{actual:"2026-08-14T13:00",estimated:null});
  assert.equal(yang.returned.time,null);
  assert.equal(yang.stage,"returned");
  assert.equal(one.arrival.actual,null);
  assert.equal(one.arrival.estimated,"2026-08-14T07:26");
  assert.equal(one.vessel,"MOL EXPERIENCE");
  assert.equal(multi.total,5);
  assert.equal(maersk.pickup.time,"2026-08-21");
  assert.equal(matson.origin,"");
  assert.equal(evergreen.departure.actual,"2026-07-31");
});
test("map uses a continuous Pacific projection with no invented port calls", () => {
  const route = buildOceanRoute(samples().replay[0]);
  assert.equal(route.segments.length,1);
  const [leg] = route.segments;
  assert.deepEqual([leg.from.code,leg.to.code],["CNSHA","USCHS"]);
  const [chart] = chartSegments(route.segments);
  assert(chart.start[0] > 100 && chart.finish[0] > 180);
  assert(chart.points.every(([x],i) => !i || Math.abs(x-chart.points[i-1][0]) < 180));
});
test("ambiguous names and missing coordinates never create false connections", () => {
  assert.equal(resolvePort("Manzanillo"),null);
  assert.equal(resolvePort("Manzanillo","MX").id,"MXZLO");
  assert.equal(resolvePort("Manzanillo","PA").id,"PAMIT");
  assert.equal(resolvePort("奥克兰"),null);
  assert.equal(resolvePort("奥克兰","US").id,"USOAK");
  assert.equal(resolvePort("盐田").id,"CNYTN");
  const [missing] = chartSegments(buildOceanRoute(samples().replay[4]).segments);
  assert.equal(missing.start,null);
  assert.deepEqual(missing.points,[]);
});
test("the overview cannot promote transfer ATA or last-mile delivery to final ATA", () => {
  const s = {routingLegs:[
    {sequence:3,mode:"TRUCK",loadPort:"SAVANNAH",dischargePort:"ATLANTA",actualArrival:"2026-10-04"},
    {sequence:2,mode:"SEA",loadPort:"BUSAN",dischargePort:"SAVANNAH",vesselName:"B"},
    {sequence:1,mode:"SEA",loadPort:"YANTIAN",dischargePort:"BUSAN",actualDeparture:"2026-08-01",actualArrival:"2026-08-06",vesselName:"A"}
  ],keyTimes:{actualArrival:{time:"2026-08-06",location:"BUSAN"},estimatedArrival:{time:"2026-08-06",location:"BUSAN"}}};
  const route = buildOceanRoute(s);
  assert.equal(route.segments.length,2);
  assert.deepEqual(route.segments.at(-1).arrival,{actual:null,estimated:null});
  assert.equal(shipmentMilestones(s).stage,"sailing");
  assert.equal(shipmentMilestones(s).vessel,"A");
  assert.equal(s.routingLegs[0].mode,"TRUCK");
});
test("chain-only calls retain separately reported arrival and departure at transfer", () => {
  const s = {route:[
    {locationType:"FPOL",city:"YANTIAN",actualTime:"2026-08-01"},
    {locationType:"TSP",city:"BUSAN",event:"Arrival",actualTime:"2026-08-06"},
    {locationType:"TSP",city:"BUSAN",event:"Departure",actualTime:"2026-08-07"},
    {locationType:"LPOD",city:"SAVANNAH",estimatedTime:"2026-09-20"}
  ]};
  const [a,b] = buildOceanRoute(s).segments;
  assert.equal(a.arrival.actual,"2026-08-06");
  assert.equal(b.departure.actual,"2026-08-07");
  assert.equal(b.arrival.estimated,"2026-09-20");
  assert.equal(b.arrival.actual,null);
});
test("partial collection and scheduled legs remain distinct from confirmed events", () => {
  const [actual,planned] = samples().simulated.map(shipmentMilestones);
  assert.equal(actual.stage,"partialPickup");
  assert.equal(actual.pickup.count,2);
  assert.equal(actual.total,3);
  assert.equal(planned.stage,"waiting");
  assert.equal(planned.arrival.actual,null);
});
test("shipment navigation retains the authorized record ID and the list return path", () => {
  const link = trackingWorkspaceLink({returnTo:"/customers/shipments?page=2",shipment:{
    shipmentId:"A-100",carrier:"COSCO",referenceType:"BOOKING",referenceNo:"9999999999"}});
  const url = new URL(link,"http://localhost");
  assert.equal(url.searchParams.get("shipmentId"),"A-100");
  assert.equal(url.searchParams.get("returnTo"),"/customers/shipments?page=2");
});

test("a mirrored ocean ATA belongs to the discharge port, not the inland destination", () => {
  const stamp = "2026-07-08 14:33:41";
  const snapshot = {
    schemaVersion: "tracking.v1",
    summary: { destination: { name: "Atlanta, US" } },
    routingLegs: [{ dischargePort: "Savannah", actualArrival: stamp }],
    keyTimes: { actualArrival: { time: stamp, location: "Atlanta, US" } }
  };
  const labels = { actualArrival: "Arrived" };
  assert.deepEqual(recentMovements(snapshot, labels), [
    { time: stamp, location: "Savannah", name: "Arrived" }
  ]);
  const other = "2026-07-10 07:45:00";
  snapshot.keyTimes.actualArrival.time = other;
  assert.equal(recentMovements(snapshot, labels)[0].location, "Atlanta, US");
  snapshot.keyTimes.actualArrival = { time: stamp, location: "Busan" };
  assert.equal(recentMovements(snapshot, labels)[0].location, "Busan");
});
