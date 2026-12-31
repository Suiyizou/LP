import test from "node:test";
import assert from "node:assert/strict";
import { effectScope, ref } from "vue";
import { accountRows, completePages, directoryRows, filterDirectory } from "../src/features/admin/adminDirectory.js";
import { useAdminAccounts } from "../src/features/admin/useAdminAccounts.js";

test("directory joins customers with several agents, merges duplicate staff and preserves disabled accounts", () => {
  const employee = { id: 8, username: "sales", role: "BUSINESS" };
  const agent = { id: 9, role: "OVERSEA_AGENT", username: "export" };
  const client = { customerId: "8", customerDisplayName: "Logistics", businessUserId: 8, businessUsername: "sales" };
  const rows = directoryRows([employee, agent],
    [{ ...client, agentUserId: 9, agentUsername: "export" }, { ...client, agentUserId: 10, agentUsername: "second" }],
    [{ ...agent, id: "9" }], [
      { subject: "customer:8", role: "customer", status: "ACTIVE" },
      { subject: "customer:disabled", role: "customer", status: "DISABLED", username: "HOLD" }
    ]);
  assert.deepEqual(rows.map(row => row.key), ["internal:8", "internal:9", "customer:8", "customer:disabled"]);
  assert.equal(rows[2].related, "sales、export、second");
  assert.deepEqual(accountRows(rows, "agents", "internal:9").map(row => row.username), ["export"]);
  assert.deepEqual(accountRows(rows, "customers", "customer:8").map(row => row.key), ["customer:8"]);
  assert.deepEqual(accountRows(rows, "agents", "internal:8"), []);
  assert.deepEqual(accountRows(rows, "agents", "customer:8"), []);
  assert.deepEqual(accountRows(rows, "customers", ["customer:8","customer:disabled"]), []);
  assert.deepEqual(accountRows(rows, "customers", "customer:missing"), []);
  assert.deepEqual(accountRows([...rows, rows[2]], "customers", "customer:8"), []);
  assert.deepEqual(filterDirectory(rows, "", "staff", "").map(row => row.key), ["internal:8", "internal:9"]);
  assert.equal(filterDirectory(rows, " logistics ", "internal", "")[0].username, "sales");
  assert.equal(filterDirectory(rows, "hold", "CUSTOMER", "DISABLED")[0].id, "disabled");
  assert.equal(filterDirectory(rows, "logistics", "OVERSEA_AGENT", "")[0].username, "export");
});

test("remaining pages use zero-based API indices and do not continue after invalidation", async () => {
  const calls = [];
  const fetchPage = async options => { calls.push(options); return { items: [options.page] }; };
  assert.deepEqual(await completePages([0], 3, 1, fetchPage, () => true), [0, 1, 2]);
  assert.deepEqual(calls, [{ page: 1, size: 1 }, { page: 2, size: 1 }]);
  await completePages([0], 10, 1, fetchPage, () => false);
  assert.equal(calls.length, 2);
  await assert.rejects(completePages([0], 2, 1, async () => ({ items: [] }), () => true));
});

test("external roles use separate services, not employee writes, even for a customer sharing the admin ID", async t => {
  const scope = effectScope();
  t.after(() => scope.stop());
  const calls = [];
  const workflow = scope.run(() => useAdminAccounts({
    currentUser: ref({ role: "ADMIN", id: 1, username: "admin" }),
    isHostBusy: () => false, t: key => key, translate: text => text,
    feedback: { clear() {}, handled() {}, success() {}, error: assert.fail },
    services: {
      fetchEmployees: async () => ({ items: [], total: 0 }),
      external: {
        save: async (id, form) => calls.push([id, form.role, form.partyRole]),
        toggle: async (row, status) => calls.push([row.id, status]),
        reloadCustomers: async () => calls.push("reload"),
        reset: async (id, role) => { calls.push([id, role]); return { temporaryPassword: "sample" }; }
      }
    }
  }));
  const client = { id: "1", role: "CUSTOMER", status: "DISABLED", username: "buyer" };
  workflow.openEmployeeDialog(client);
  assert.equal(workflow.editingEmployeeIsSelf.value, false);
  workflow.employeeForm.role = "ADMIN";
  assert.equal(await workflow.handleSaveEmployee(), false);
  workflow.employeeForm.role = "CUSTOMER";
  assert.equal(await workflow.handleSaveEmployee(), true);
  assert.equal(await workflow.toggleEmployee(client), true);
  assert.equal(workflow.openResetPasswordDialog(client), true);
  assert.equal(await workflow.confirmResetPassword(), true);
  workflow.closeTemporaryPasswordDialog();
  assert.equal(workflow.temporaryPasswordDialog.password, "");
  workflow.openEmployeeDialog(null, "OVERSEA_AGENT");
  Object.assign(workflow.employeeForm, { username: "agent", displayName: "Agency", password: "Sample_test1", passwordConfirm: "Sample_test1" });
  assert.equal(await workflow.handleSaveEmployee(), true);
  assert.deepEqual(calls, [["1", "CUSTOMER", ""], "reload", ["1", "ACTIVE"], "reload",
    ["1", "CUSTOMER"], ["", "OVERSEA_AGENT", "AGENT"]]);
});
