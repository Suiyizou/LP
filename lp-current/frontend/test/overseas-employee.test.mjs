import assert from "node:assert/strict";
import test from "node:test";
import { verifiedView, identityDestination, identityHome } from "../src/services/identityRouting.js";
import { parseManifest } from "../src/publicRail/manifest.js";
import { setWorkerLocale } from "../src/i18n/publicRailMessages.js";

const session = {
  subject: "internal:34", kind: "internal", role: "employee", version: "example-view",
  session: { token: "example-view", user: { id: 34, role: "OVERSEA_AGENT" } },
  permissions: ["tracking", "business", "booking", "forecast", "packing"]
};

test("employee login retains the overseas role and never widens its permissions", () => {
  const view = verifiedView(session);
  assert.equal(view.role, "OVERSEA_AGENT");
  assert.deepEqual(view.permissions, ["business", "tracking"]);
  assert.equal(identityHome(view.role), "/customers");
  for (const path of ["/planner/rail", "/admin/users", "/planner/config"])
    assert.equal(identityDestination({ path, matched: [] }, view).status, 403);
  assert.throws(() => verifiedView({ ...session, role: "admin" }), /Invalid LP session/);
  assert.throws(() => verifiedView({ ...session, kind: "customer" }), /Invalid LP session/);
});

test("narrower stored grants stay in force for overseas employees", () => {
  const view = verifiedView({ ...session, permissions: ["tracking"] });
  assert.deepEqual(view.permissions, ["tracking"]);
  assert.deepEqual(identityDestination({ path: "/workbenches" }, view), { path: "/workspace/tracking/overview" });
  assert.equal(identityDestination({ path: "/customers/shipments", matched: [] }, view).status, 403);
});

test("rail import worker selects messages independently of the spreadsheet language", async () => {
  try {
    setWorkerLocale("en-US");
    assert.match((await parseManifest(null)).errors[0], /non-empty/i);
    setWorkerLocale("zh-CN");
    assert.match((await parseManifest(null)).errors[0], /非空/);
  } finally {
    setWorkerLocale("zh-CN");
  }
});

