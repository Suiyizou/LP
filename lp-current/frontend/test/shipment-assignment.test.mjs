import assert from "node:assert/strict";
import test from "node:test";
import { collectShipmentAssignment, shipmentAssignmentNotice } from "../src/features/shipments/shipmentAssignment.js";

test("final visibility counts override the requested mode including repeated assignments", () => {
  assert.deepEqual(shipmentAssignmentNotice({ visibleCount: 3, draftCount: 0 }, 3, false),
    ["assignedVisible", { count: 3 }]);
  assert.deepEqual(shipmentAssignmentNotice({ visibleCount: 1, draftCount: 2 }, 3, false),
    ["assignedMixed", { visible: 1, drafts: 2 }]);
  assert.deepEqual(shipmentAssignmentNotice({ visibleCount: 0, draftCount: 3 }, 3, true),
    ["assignedDraft", { count: 3 }]);
  assert.deepEqual(shipmentAssignmentNotice({ alreadyAssigned: 1 }, 3, false),
    ["assignedPreserved", { count: 3 }]);
  assert.deepEqual(shipmentAssignmentNotice({ alreadyAssigned: 0 }, 3, false),
    ["assignedDraft", { count: 3 }]);
  assert.deepEqual(shipmentAssignmentNotice({ requested: 3 }, 3, true),
    ["assignedVisible", { count: 3 }]);
});

test("all-filtered assignment collects all pages and preserves date, batch and access filters", async () => {
  const requests = [];
  const all = Array.from({length: 205}, (_, index) => ({shipmentId: `s${index}`}));
  const filters = {createdFrom: "2026-12-01", createdTo: "2026-12-11", batchId: "batch-1", customerId: "customer-A", refreshIssuesOnly: true};
  const rows = await collectShipmentAssignment(async (query) => {
    requests.push(query);
    return {total: all.length, items: all.slice((query.page - 1) * 100, query.page * 100)};
  }, filters);
  assert.deepEqual(rows, all);
  assert.deepEqual(requests.map(({page}) => page), [1, 2, 3]);
  for (const query of requests) for (const [key, value] of Object.entries(filters)) assert.equal(query[key], value);
});

test("oversized scopes are rejected before a second page is requested", async () => {
  let requests = 0;
  await assert.rejects(collectShipmentAssignment(async () => { requests++; return {total: 501, items: []}; }), /ASSIGNMENT_LIMIT/);
  assert.equal(requests, 1);
});

test("changed totals, missing pages and duplicate rows never yield a partial assignment", async () => {
  const first = Array.from({length: 100}, (_, index) => ({shipmentId: `s${index}`}));
  for (const second of [{total: 102, items: [{shipmentId: "next"}]}, {total: 101, items: []}, {total: 101, items: [first[0]]}]) {
    await assert.rejects(collectShipmentAssignment(async ({page}) => page === 1 ? {total: 101, items: first} : second), /ASSIGNMENT_SCOPE_CHANGED/);
  }
});

test("a failed later page rejects the entire selection", async () => {
  await assert.rejects(collectShipmentAssignment(async ({page}) => {
    if (page === 2) throw new Error("offline");
    return {total: 101, items: Array.from({length: 100}, (_, index) => ({shipmentId: String(index)}))};
  }), /offline/);
});
