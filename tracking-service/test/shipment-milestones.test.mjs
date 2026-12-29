import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCmaSnapshot } from "../lib/cma-tracking.mjs";
import { recentMovements, shipmentMilestones } from "../public/shipment-milestones.mjs";

test("missing data has no dates, counts or inferred stage", () => {
  assert.deepEqual(shipmentMilestones(null), {
    origin: "", destination: "", vessel: "", voyage: "", total: 0,
    gate: { count: 0, time: null }, pickup: { count: 0, time: null },
    returned: { count: 0, time: null }, departure: { actual: null, estimated: null },
    arrival: { actual: null, estimated: null }, stage: "pending"
  });
});

test("CMA cards retain local timestamps and distinguish laden and empty movements", () => {
  const snapshot = normalizeCmaSnapshot({
    containers: [{
      number: "DEMO0000001", origin: { name: "TIANJIN (CN)" },
      destination: { name: "SAVANNAH (US)" }, etaAtPod: "2026-06-14T09:30",
      milestones: [
        { name: "Empty in depot", occurredAt: "2026-06-22T09:03" },
        { name: "Gate out to consignee", occurredAt: "2026-06-17T09:00" },
        { name: "Vessel arrival at final discharge port", occurredAt: "2026-06-15T10:00" },
        { name: "Vessel departure from first load port", occurredAt: "2026-05-20T16:40" },
        { name: "Gate in full", occurredAt: "2026-05-18T09:00" },
        { name: "Gate out empty from depot", occurredAt: "2026-05-15T09:00" }
      ]
    }]
  }, { type: "BOOKING", number: "DEMO" }, "2026-06-30T00:00:00Z");
  const m = shipmentMilestones(snapshot);
  assert.deepEqual([m.origin, m.destination, m.stage], ["TIANJIN", "SAVANNAH", "returned"]);
  assert.deepEqual(m.gate, { count: 1, time: "2026-05-18T09:00:00" });
  assert.deepEqual(m.departure, { actual: "2026-05-20T16:40:00", estimated: null });
  assert.deepEqual(m.arrival, { actual: "2026-06-15T10:00:00", estimated: "2026-06-14T09:30:00" });
  assert.deepEqual(m.pickup, { count: 1, time: "2026-06-17T09:00:00" });
  assert.deepEqual(m.returned, { count: 1, time: "2026-06-22T09:03:00" });
});

test("COSCO intermediate ATA and inland delivery cannot establish final port arrival", () => {
  const snapshot = {
    routingLegs: [
      { mode: "SEA", loadPort: "YANTIAN", dischargePort: "BUSAN",
        actualDeparture: "2026-08-01", actualArrival: "2026-08-06", vesselName: "FIRST" },
      { mode: "SEA", loadPort: "BUSAN", dischargePort: "SAVANNAH",
        actualDeparture: "2026-08-07", estimatedArrival: "2026-09-20", vesselName: "SECOND", voyage: "060E" },
      { mode: "TRUCK", loadPort: "SAVANNAH", dischargePort: "ATLANTA" }
    ],
    keyTimes: {
      actualArrival: { time: "2026-08-06", location: "BUSAN" },
      estimatedDelivery: { actualTime: "2026-09-21", location: "ATLANTA" }
    }
  };
  const m = shipmentMilestones(snapshot);
  assert.deepEqual([m.origin, m.destination, m.vessel, m.voyage], ["YANTIAN", "SAVANNAH", "SECOND", "060E"]);
  assert.equal(m.departure.actual, "2026-08-01");
  assert.deepEqual(m.arrival, { actual: null, estimated: "2026-09-20" });
  assert.equal(m.stage, "sailing");
  snapshot.routingLegs[1].actualArrival = "2026-09-20";
  assert.equal(shipmentMilestones(snapshot).stage, "arrived");
});

test("an intermediate CMA arrival from the normalized single leg is not a final ATA", () => {
  const snapshot = normalizeCmaSnapshot({
    containers: [{
      number: "DEMO0000002", origin: { name: "TIANJIN (CN)" },
      destination: { name: "SAVANNAH (US)" },
      milestones: [
        { name: "Vessel arrival", location: "BUSAN", occurredAt: "2026-08-06T00:14" },
        { name: "Vessel departure", location: "TIANJIN", occurredAt: "2026-08-01T11:00" }
      ]
    }]
  }, { type: "BOOKING", number: "DEMO" }, "2026-08-06T10:00:00Z");
  const m = shipmentMilestones(snapshot);
  assert.equal(m.stage, "sailing");
  assert.equal(m.arrival.actual, null);
});

test("duplicate container records and incomplete details do not overstate returns", () => {
  const snapshot = {
    summary: { containerCount: { declared: "3" }, latestEvent: { name: "Empty Returned" } },
    containers: [
      { number: "ABC-1", latestEvent: "Empty Returned", latestEventTime: "2026-06-03" },
      { number: "abc1", milestones: [{ name: "已还空箱", occurredAt: "2026-06-02" }] },
      { number: "ABC2", latestEvent: { name: "提重箱", occurredAt: "2026-06-04" } }
    ]
  };
  const m = shipmentMilestones(snapshot);
  assert.equal(m.total, 3);
  assert.equal(m.stage, "partialReturn");
  assert.deepEqual(m.returned, { count: 1, time: "2026-06-03" });
  assert.deepEqual(m.pickup, { count: 1, time: "2026-06-04" });
  snapshot.containers[2].latestEvent = "MTY in depot";
  assert.equal(shipmentMilestones(snapshot).stage, "partialReturn");
  snapshot.containers.push({ number: "ABC3", latestEvent: "空箱已归还" });
  assert.equal(shipmentMilestones(snapshot).stage, "returned");
});

test("planned and reported events, empty pickups and ordinary gate-outs are not evidence", () => {
  const m = shipmentMilestones({
    summary: { latestEvent: { name: "Empty returned", timeType: "REPORTED" } },
    containers: [{ number: "ABC1", milestones: [
      { name: "Gate out", oceanStage: "EXPORT" },
      { name: "Gate in empty at Depot", timeType: "ESTIMATED" },
      { name: "Empty returned", actual: false },
      { name: "预计还空箱" }, { name: "Empty pickup at depot" }, { name: "空箱进场" },
      { name: "提货单" }, { name: "Truck gate out" }
    ] }],
    keyTimes: { actualArrival: { time: "2026-01-05", timeType: "REPORTED" } },
    route: [{ locationType: "POD", active: true, estimatedTime: "2026-01-01" }]
  });
  assert.equal(m.stage, "pending");
  assert.deepEqual([m.gate.count, m.pickup.count, m.returned.count], [0, 0, 0]);
});

test("plan and source fields supply estimates without inferring progress from elapsed time", () => {
  const m = shipmentMilestones({
    routeSource: "SYNTHESIZED_FROM_PLAN",
    route: [{ locationType: "FPOL", city: "天津", estimatedTime: "2020-01-04" }],
    extraInformation: [{ key: "portOfDischarge", value: "釜山" }],
    sourceDetails: { vessel: "TEST SHIP", voyage: "A1", fields: [
      { key: "eta", source: "shipment.fields", value: "2020-01-12" },
      { key: "ata", source: "shipment.legs", value: "2020-01-09" }
    ] }
  });
  assert.deepEqual([m.origin, m.destination, m.vessel, m.voyage], ["天津", "釜山", "TEST SHIP", "A1"]);
  assert.deepEqual(m.departure, { actual: null, estimated: "2020-01-04" });
  assert.deepEqual(m.arrival, { actual: null, estimated: "2020-01-12" });
  assert.equal(m.stage, "waiting");
});

test("an undated summary return does not manufacture container identities or dates", () => {
  const snapshot = { summary: { latestEvent: { name: "Empty returned" } } };
  const m = shipmentMilestones(snapshot);
  assert.deepEqual(m.returned, { count: 0, time: null, reported: true });
  assert.equal(m.total, 0);
  assert.equal(m.stage, "returnReported");
  const multi = shipmentMilestones({ ...snapshot, containerCount: 4 });
  assert.equal(multi.total, 4);
  assert.equal(multi.stage, "returnReported");
  assert.equal(multi.returned.count, 0);
});

test("tracking.v1 events deduplicate by box, with no promotion of copied planned labels", () => {
  const m = shipmentMilestones({
    sourceDetails: { vessel: "STAR", voyage: "902W" },
    summary: { containerCount: { declared: null }, latestEvent: { name: "Empty returned" } },
    events: [
      { containerNumber: "C1", name: "Gate out to consignee", occurredAt: "2026-05-01", timeType: "ACTUAL" },
      { containerNumber: "C2", name: "Gate out to consignee", occurredAt: "2026-05-04", timeType: "ACTUAL" }
    ],
    containers: [
      { number: "C1", latestEvent: "Empty returned", milestones: [
        { name: "Gate out to consignee", occurredAt: "2026-05-01", timeType: "ACTUAL" },
        { name: "Empty returned", estimatedAt: "2026-05-11", timeType: "ESTIMATED" }
      ] },
      { number: "C2", latestEvent: "Empty returned", currentMilestone: {
        name: "Empty returned", timeType: "REPORTED", reportedTime: "2026-05-13"
      } }
    ]
  });
  assert.equal(m.total, 2);
  assert.deepEqual(m.pickup, { count: 2, time: "2026-05-04" });
  assert.deepEqual(m.returned, { count: 0, time: null });
  assert.equal(m.stage, "picked");
});

test("an import pickup is distinct from availability and transit gate events", () => {
  const s = {
    containerCount: 3,
    summary: { origin: { name: "Shanghai" }, destination: { name: "Hamburg" } },
    events: [
      { name: "Gate In", location: "BUSAN", occurredAt: "2026-08-06" },
      { name: "Available for pickup", location: "HAMBURG", occurredAt: "2026-09-07" },
      { name: "还空期限", occurredAt: "2026-09-12" }
    ]
  };
  assert.equal(shipmentMilestones(s).stage, "pending");
  s.summary.latestEvent = { name: "提重箱", occurredAt: "2026-09-09" };
  assert.equal(shipmentMilestones(s).stage, "pickupReported");
  s.containers = [{ number: "BOX1", latestEvent: "提重箱" }];
  assert.equal(shipmentMilestones(s).stage, "partialPickup");
});

test("the activity feed includes dated box events once and excludes unconfirmed events", () => {
  const event = { name: "卸船", occurredAt: "2026-11-05T09:08:00", location: "SAVANNAH" };
  const feed = recentMovements({
    summary: { latestEvent: event },
    containers: [{ milestones: [event, { name: "预计提货", timeType: "ESTIMATED", occurredAt: "2026-11-07" }] }],
    events: [{ name: "中转港离港", occurredAt: "2026-10-04" }],
    keyTimes: { actualArrival: { time: "2026-11-05T07:00:00", location: "SAVANNAH" } }
  }, { actualArrival: "ATA" });
  assert.deepEqual(feed.map(item => item.name), ["卸船", "ATA", "中转港离港"]);
});
