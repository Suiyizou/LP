import assert from "node:assert/strict";
import test from "node:test";
import { Value } from "typebox/value";
import { AgentSubmissionSchema, buildTrackingResult } from "../src/contracts.js";
import { resolveCarrier } from "../src/router.js";

test("agent submission contract accepts evidence-backed normalized data", () => {
  const submission = {
    status: "FOUND" as const,
    shipment: { bookingNumber: "OOLU123", billOfLading: null, status: "Loaded" },
    containers: [{ number: "OOLU1234567", events: [] }],
    evidence: [{
      field: "shipment.status",
      value: "Loaded",
      sourceUrl: "https://www.oocl.com/track/result",
      method: "DOM" as const,
    }],
    warnings: [],
    note: null,
  };
  assert.equal(Value.Check(AgentSubmissionSchema, submission), true);
  const request = { carrier: "OOCL" as const, reference: " oolu-123 ", referenceType: "BOOKING" as const };
  const result = buildTrackingResult("run-1", request, resolveCarrier(request), submission);
  assert.equal(result.schemaVersion, "1.0");
  assert.equal(result.query.reference, "OOLU123");
  assert.equal(result.carrier.code, "OOCL");
  assert.equal(result.shipment?.status, "Loaded");
});

test("agent submission contract rejects unsupported status and evidence-free output", () => {
  assert.equal(Value.Check(AgentSubmissionSchema, { status: "DONE", evidence: [] }), false);
  assert.equal(Value.Check(AgentSubmissionSchema, { status: "FOUND", evidence: [] }), false);
});
