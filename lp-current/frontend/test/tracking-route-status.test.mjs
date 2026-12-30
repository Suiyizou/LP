import test from "node:test";
import assert from "node:assert/strict";
import { shipmentMilestones, transportLegs, seaJourney } from "../src/features/shipments/ocean/shipment-milestones.mjs";
import { buildOceanRoute, resolvePort } from "../src/features/shipments/ocean/ocean-route.mjs";
import { chartSegments } from "../src/features/shipments/ocean/geo/ocean-path.mjs";
import { customerTracking } from "../src/modules/customer-space/customerTracking.js";

const multimodal = {
  schemaVersion: "tracking.v1",
  provider: { code: "ONE" },
  tracking: { number: "BL-MULTI", type: "BILLOFLADING" },
  summary: {
    origin: { name: "Shanghai, CN" },
    destination: { name: "Atlanta, US" },
    latestEvent: { name: "Empty Container Returned", location: "Atlanta, US", occurredAt: "2026-10-10T10:00" },
    containerCount: { declared: 1 }
  },
  keyTimes: {
    actualDeparture: { time: "2026-09-01T10:00", location: "Shanghai, CN" },
    actualArrival: { time: "2026-09-20T08:00", location: "Oakland, CA" }
  },
  routingLegs: [
    { sequence: 1, mode: "SEA", loadPort: "Shanghai, CN", dischargePort: "Oakland, CA", vesselName: "PACIFIC STAR", voyage: "001E", actualDeparture: "2026-09-01T10:00", actualArrival: "2026-09-20T08:00" },
    { sequence: 2, mode: "RAIL", loadPort: "Oakland, CA", dischargePort: "Atlanta, GA", actualDeparture: "2026-09-22T09:00", actualArrival: "2026-09-27T15:00" }
  ],
  containers: [{
    number: "BOX0001", type: "40HQ",
    latestEvent: "Empty Container Returned", latestEventTime: "2026-10-10T10:00", currentLocation: "Atlanta, US",
    milestones: [
      { name: "Empty Container Returned", occurredAt: "2026-10-10T10:00", location: "Atlanta, US", timeType: "ACTUAL" },
      { name: "Gate Out for Delivery", occurredAt: "2026-09-27T15:00", location: "Atlanta, GA", timeType: "ACTUAL" },
      { name: "Vessel Arrived", occurredAt: "2026-09-20T08:00", location: "Oakland, CA", timeType: "ACTUAL" }
    ]
  }]
};

test("multimodal snapshot exposes origin, transshipment/sea discharge and final inland destination", () => {
  const p = shipmentMilestones(multimodal);
  assert.equal(p.origin, "Shanghai, CN");
  assert.equal(p.seaDestination, "Oakland, CA");
  assert.equal(p.finalDestination, "Atlanta, US");
  assert.deepEqual(p.routeNodes.map(n => [n.name, n.role]), [
    ["Shanghai, CN", "origin"], ["Oakland, CA", "transit"], ["Atlanta, GA", "destination"]
  ]);
  assert.equal(p.routeNodes[1].viaMode, "sea");
  assert.equal(p.routeNodes[2].viaMode, "rail");
  assert.equal(p.stage, "returned");
  const legs = transportLegs(multimodal);
  assert.deepEqual(legs.map(l => [l.mode, l.from, l.to]), [
    ["sea", "Shanghai, CN", "Oakland, CA"], ["rail", "Oakland, CA", "Atlanta, GA"]
  ]);
});

test("ocean route keeps sea arrival separate from inland final leg while exposing all transport segments", () => {
  const route = buildOceanRoute(multimodal);
  assert.equal(route.segments.length, 1);
  assert.deepEqual([route.segments[0].from.code, route.segments[0].to.code], ["CNSHA", "USOAK"]);
  assert.equal(route.transportSegments.length, 2);
  assert.equal(route.transportSegments[0].mode, "sea");
  assert.equal(route.transportSegments[1].mode, "rail");
  assert.equal(route.transportSegments[1].from.name, "Oakland, CA");
  assert.equal(route.transportSegments[1].to.name, "Atlanta, GA");
  assert.equal(route.transportSegments[1].arrival.actual, "2026-09-27T15:00");
  const journey = seaJourney(multimodal);
  assert.equal(journey.arrival.actual, "2026-09-20T08:00");
  assert.equal(journey.finalDestination, "Atlanta, US");
});

test("customer tracking publishes final destination and full route without leaking private fields", () => {
  const row = { shipmentId: "s1", carrier: "ONE", referenceNo: "BL-MULTI", snapshot: { ...multimodal, sourceDetails: { secret: "NEVER_RENDER" } } };
  const item = customerTracking(row);
  assert.equal(item.origin, "Shanghai, CN");
  assert.equal(item.destination, "Atlanta, US");
  assert.equal(item.seaDestination, "Oakland, CA");
  assert.deepEqual(item.route.map(n => [n.name, n.role, n.viaMode]), [
    ["Shanghai, CN", "origin", ""], ["Oakland, CA", "transit", "sea"], ["Atlanta, GA", "destination", "rail"]
  ]);
  assert.equal(item.arrival, "2026-09-27T15:00");
  assert.equal(item.eta, "");
  assert.equal(item.ocean.snapshot.containers[0].milestones.length, 3);
  assert(!JSON.stringify(item).includes("NEVER_RENDER"));
  const route = buildOceanRoute(item.ocean.snapshot);
  assert.equal(route.transportSegments.length, 2);
});

test("rail/inland hubs resolve to coordinates and the map draws sea and rail legs separately", () => {
  assert.equal(resolvePort("Atlanta", "US").id, "USATL");
  assert.equal(resolvePort("亚特兰大").id, "USATL");
  assert.equal(resolvePort("Dallas", "US").id, "USDFW");
  const route = buildOceanRoute(multimodal);
  assert.equal(route.segments.length, 1);
  assert.equal(route.transportSegments.length, 2);
  assert.equal(route.transportSegments[1].to.code, "USATL");
  assert.equal(route.transportSegments[1].to.latitude, 33.749);
  const charts = chartSegments(route.transportSegments);
  assert(charts[0].points.length > 2);
  assert.equal(charts[1].points.length, 2);
  assert(charts[1].points.every(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat)));
  const finishLon = charts[1].finish[0] > 180 ? charts[1].finish[0] - 360 : charts[1].finish[0];
  assert(Math.abs(finishLon - (-84.388)) < 1e-6);
});

test("multi-sea transshipment route shows transit ports in order", () => {
  const s = {
    summary: { origin: { name: "Shanghai" }, destination: { name: "Oakland" } },
    routingLegs: [
      { sequence: 1, mode: "SEA", loadPort: "Shanghai", dischargePort: "Busan", vesselName: "A", voyage: "1", actualDeparture: "2026-08-01", actualArrival: "2026-08-03" },
      { sequence: 2, mode: "SEA", loadPort: "Busan", dischargePort: "Oakland", vesselName: "B", voyage: "2", estimatedArrival: "2026-08-20" }
    ]
  };
  const p = shipmentMilestones(s);
  assert.deepEqual(p.routeNodes.map(n => [n.name, n.role]), [["Shanghai", "origin"], ["Busan", "transit"], ["Oakland", "destination"]]);
  assert.equal(p.seaDestination, "Oakland");
  assert.equal(p.finalDestination, "Oakland");
  const route = buildOceanRoute(s);
  assert.equal(route.segments.length, 2);
  assert.equal(route.transportSegments.length, 2);
});

function statusOf(container, summary = {}) {
  return shipmentMilestones({
    summary: { destination: { name: "Atlanta, US" }, containerCount: { declared: 1 }, ...summary },
    routingLegs: [{ sequence: 1, mode: "SEA", loadPort: "Shanghai", dischargePort: "Oakland", actualDeparture: "2026-09-01", actualArrival: "2026-09-20" }],
    containers: Array.isArray(container) ? container : [container]
  });
}

test("reported tracking.v1 milestone timestamps update pickup and empty-returned status", () => {
  const reported = (name, time) => ({ name, occurredAt: null, reportedTime: time, sourceTime: time, timeType: "REPORTED", semanticKind: "SOURCE_ENTRY", location: "Atlanta, US" });
  const picked = statusOf({ number: "B1", milestones: [reported("Gate Out for Delivery", "2026-09-27T15:00")], latestEvent: reported("Gate Out for Delivery", "2026-09-27T15:00") });
  assert.equal(picked.stage, "picked");
  assert.equal(picked.pickup.time, "2026-09-27T15:00");
  const returned = statusOf({ number: "B1", milestones: [reported("Empty Container Returned", "2026-10-10T10:00")], latestEvent: reported("Empty Container Returned", "2026-10-10T10:00") });
  assert.equal(returned.stage, "returned");
  assert.equal(returned.returned.time, "2026-10-10T10:00");
});

test("carrier-specific pickup and empty-return wording is recognized without plans", () => {
  for (const name of ["已提货", "提重箱", "提柜", "已提离", "Cargo Delivered", "Delivered to Consignee", "Gate out for delivery", "Container Released to Consignee"]) {
    const p = statusOf({ number: "B1", milestones: [{ name, occurredAt: "2026-09-27T15:00" }], latestEvent: name, latestEventTime: "2026-09-27T15:00" });
    assert.equal(p.stage, "picked", name);
  }
  for (const name of ["空箱已归还", "还空箱", "空箱返回", "回空", "Empty Returned", "Empty container returned", "RETURNED FROM CONSIGNEE", "EMPTY GATE IN", "Returned from Customer"]) {
    const p = statusOf({ number: "B1", milestones: [{ name, occurredAt: "2026-10-10T10:00" }], latestEvent: name, latestEventTime: "2026-10-10T10:00" });
    assert.equal(p.stage, "returned", name);
  }
  for (const name of ["提货单", "预计提货", "预约提货", "还空期限", "Delivery Order", "Empty pickup", "Empty container pickup at origin"]) {
    const p = statusOf({ number: "B1", milestones: [{ name, occurredAt: "2026-09-27T15:00" }], latestEvent: name, latestEventTime: "2026-09-27T15:00" });
    assert.equal(p.stage, "arrived", name);
  }
});

test("newer reported container milestone refreshes latest activity even when summary is stale", () => {
  const s = {
    summary: { origin: { name: "Shanghai" }, destination: { name: "Oakland" }, latestEvent: { name: "Vessel Arrived", occurredAt: "2026-09-20T08:00", location: "Oakland" }, containerCount: { declared: 1 } },
    routingLegs: [{ sequence: 1, mode: "SEA", loadPort: "Shanghai", dischargePort: "Oakland", actualArrival: "2026-09-20T08:00" }],
    containers: [{ number: "B1", milestones: [{ name: "Gate Out for Delivery", reportedTime: "2026-09-25T09:00", timeType: "REPORTED", location: "Oakland" }] }]
  };
  const p = shipmentMilestones(s);
  assert.equal(p.stage, "picked");
  assert.deepEqual(p.latestEvent, { name: "Gate Out for Delivery", time: "2026-09-25T09:00", location: "Oakland" });
  const item = customerTracking({ shipmentId: "s", carrier: "ONE", referenceNo: "R1", snapshot: s });
  assert.equal(item.latest, "Gate Out for Delivery");
  assert.equal(item.place, "Oakland");
});

test("estimated or planned copies never promote pickup/returned status", () => {
  const p = statusOf({
    number: "B1",
    milestones: [{ name: "Empty Returned", estimated: true, estimatedAt: "2026-10-10T10:00", timeType: "ESTIMATED" }],
    latestEvent: "Empty Returned", latestEventTime: "2026-10-10T10:00"
  });
  assert.equal(p.stage, "arrived");
  const planned = statusOf({
    number: "B1",
    milestones: [{ name: "Empty Returned", actual: false, reportedTime: "2026-10-10T10:00", timeType: "PLANNED" }]
  });
  assert.equal(planned.stage, "arrived");
});

test("partial container updates and summary-only returned records stay conservative", () => {
  const partial = statusOf([
    { number: "B1", latestEvent: "Empty Returned", latestEventTime: "2026-10-10T10:00" },
    { number: "B2", latestEvent: "Gate Out for Delivery", latestEventTime: "2026-09-27T15:00" }
  ], { containerCount: { declared: 2 } });
  assert.equal(partial.stage, "partialReturn");
  assert.equal(partial.returned.count, 1);
  assert.equal(partial.pickup.count, 1);
  const summaryOnly = shipmentMilestones({
    summary: { destination: { name: "Atlanta" }, latestEvent: { name: "Empty Returned", occurredAt: "2026-10-10T10:00" }, containerCount: { declared: 2 } },
    routingLegs: [{ mode: "SEA", loadPort: "Shanghai", dischargePort: "Oakland", actualArrival: "2026-09-20" }]
  });
  assert.equal(summaryOnly.stage, "returnReported");
  assert.equal(summaryOnly.returned.count, 0);
});

test("inland destination and transshipment chain fallback from route nodes", () => {
  const s = {
    summary: { origin: { name: "Yantian" }, destination: { name: "Atlanta, US" } },
    route: [
      { sequence: 1, locationType: "FPOL", city: "Yantian", event: "Departed", actualTime: "2026-08-01T07:45" },
      { sequence: 2, locationType: "TSP", city: "Busan", event: "Arrival", actualTime: "2026-08-06T00:14" },
      { sequence: 3, locationType: "TSP", city: "Busan", event: "Departure", actualTime: "2026-08-08T06:44" },
      { sequence: 4, locationType: "LPOD", city: "Savannah", event: "Arrival", actualTime: "2026-09-20T04:20" },
      { sequence: 5, locationType: "FND", city: "Atlanta", event: "Cargo Pickup Estimated Time", estimatedTime: "2026-09-25T12:00" }
    ]
  };
  const p = shipmentMilestones(s);
  assert.deepEqual(p.routeNodes.map(n => [n.name, n.role]), [["Yantian", "origin"], ["Busan", "transit"], ["Savannah", "transit"], ["Atlanta", "destination"]]);
  assert.equal(p.seaDestination, "Savannah");
  assert.equal(p.finalDestination, "Atlanta, US");
  const customer = customerTracking({ shipmentId: "shipment", snapshot: s });
  assert.deepEqual(customer.route.map(n => n.name), p.routeNodes.map(n => n.name));
  assert.equal(customer.arrival, "");
});

test("customer view keeps rail arrival separate from port ATA and ignores planned returns", () => {
  const s = structuredClone(multimodal);
  const customer = () => customerTracking({ shipmentId: "s", snapshot: s });
  assert.equal(customer().arrival, s.routingLegs[1].actualArrival);
  delete s.routingLegs[1].actualArrival;
  assert.equal(customer().arrival, "");
  s.routingLegs[1].estimatedArrival = "2026-09-27T17:00";
  assert.equal(customer().eta, s.routingLegs[1].estimatedArrival);
  s.containers = [{ number: "B1", milestones: [{ name: "Empty Returned", planned: true, occurredAt: "2026-10-10T10:00" }] }];
  delete s.summary.latestEvent;
  assert.equal(shipmentMilestones(customer().ocean.snapshot).returned.count, 0);
});

test("plans and estimate-only timestamps cannot be promoted through the latest-event fallback", () => {
  for (const name of ["Empty Returned", "Gate Out for Delivery"]) {
    for (const fields of [{ planned: true }, { estimatedAt: "2026-10-01T09:00" },
      { plannedTime: "2026-10-01T09:00", timeType: "REPORTED" }]) {
      const p = statusOf({ number: "B1", milestones: [{ name, ...fields }], latestEvent: name });
      assert.equal(p.stage, "arrived");
      assert.equal(p.returned.count + p.pickup.count, 0);
    }
  }
});

const oneEventsOnly = () => ({
  schemaVersion: "tracking.v1", provider: {code: "ONE"}, tracking: {number: "TEST"},
  routingLegs: [], route: [], summary: {origin:{name:"Shanghai"},destination:{name:"Pusan"}},
  events: [
    ["Vessel Departure from Port of Loading", "SHANGHAI, SHANGHAI, CHINA"],
    ["Vessel Arrival at T/S Port", "PUSAN, REPUBLIC OF KOREA"],
    ["Departure from Transshipment Port", "PUSAN, REPUBLIC OF KOREA"],
    ["Vessel Arrival at Port of Discharge", "SAVANNAH, GA, UNITED STATES"],
    ["Inbound Rail Departure", "SAVANNAH, GA, UNITED STATES"],
    ["Inbound Rail Arrival", "ATLANTA, GA, UNITED STATES"]
  ].map(([name, location], i) => ({name, location, containerNumber: "BOX", timeType: "REPORTED",
    reportedTime: "2026-08-0" + (i + 1) + "T12:00:00", raw: "DO NOT EXPOSE"})).reverse()
});
test("ONE event-only itineraries include T/S, sea discharge and a verified rail pair on both surfaces", () => {
  const s = oneEventsOnly();
  const item = customerTracking({shipmentId:"t1", carrier:"ONE",snapshot:s});
  assert.ok(item.ocean);
  assert.ok(!JSON.stringify(item).includes("DO NOT EXPOSE"));
  for (const data of [s,item.ocean.snapshot]) {
    const p = shipmentMilestones(data);
    assert.match(p.finalDestination,/ATLANTA/);
    assert.match(p.seaDestination,/SAVANNAH/);
    assert.equal(p.finalArrival.actual,null);
    const route = buildOceanRoute(data);
    assert.deepEqual(route.transportSegments.map(s => s.to.code), ["KRPUS","USSAV","USATL"]);
    assert.deepEqual(route.transportSegments.map(s => s.mode), ["sea","sea","rail"]);
  }
});
test("ONE routing cannot join mixed containers, create rail legs from plans or promote a transfer to delivery",()=>{
  for (const flag of [{containerNumber:"OTHER"}, {planned:true}, {timeType:"ESTIMATED"}, {location:""}]) {
    const s = oneEventsOnly();
    Object.assign(s.events[0],flag);
    const p = shipmentMilestones(s);
    assert.match(p.finalDestination,/SAVANNAH/);
    assert.deepEqual(buildOceanRoute(s).transportSegments.map(s=>s.mode),["sea","sea"]);
  }
});
test("a known inland city beyond the sea leg is shown without assigning a mode or reusing sea ATA",()=>{
  const s = structuredClone(multimodal);
  s.routingLegs.pop();
  const end = buildOceanRoute(s).transportSegments.at(-1);
  assert.equal(end.to.code,"USATL");
  assert.equal(end.mode,"inland");
  assert.equal(end.arrival.actual,null);
});


