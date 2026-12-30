import test from "node:test";
import assert from "node:assert/strict";
import { isValidAgentUsername, isValidAgentDisplayName, isStrongAgentPassword, validateAgentImportRows } from "../src/features/agents/agentImport.js";
import { validateCustomerImportRows } from "../src/services/customerExcelImport.js";
import { reviewClient } from "../src/features/businessAssistant/copilotChangeClient.js";
import { isStrongEmployeePassword } from "../src/features/admin/useAdminAccounts.js";

test("简化后的密码规则：至少6位、非全空格，不再强制字母+数字", () => {
  for (const p of ["123456", "abcdef", "888888", "a1".repeat(3), "Aa1!@#", "a".repeat(128)]) {
    assert.equal(isStrongEmployeePassword(p), true, p);
    assert.equal(isStrongAgentPassword(p), true, p);
  }
  for (const p of ["12345", "      ", "a".repeat(129), ""]) {
    assert.equal(isStrongEmployeePassword(p), false, p);
    assert.equal(isStrongAgentPassword(p), false, p);
  }
});

test("客户名/账号放宽：允许中英文、空格、常用标点与1个字符，拒绝换行和超长", () => {
  for (const name of ["a", "AB", "ACME 上海采购部", "Acme (Shanghai) Co., Ltd.", "测试_客户-01", "A&B Trading"]) {
    assert.equal(isValidAgentUsername(name), true, name);
    assert.equal(isValidAgentDisplayName(name), true, name);
    assert.doesNotThrow(() => reviewClient({
      displayName: "x", username: name, userCode: "ABC-001", partyRole: "SHIPPER",
      contactEmail: "", remark: ""
    }, "123456"));
  }
  for (const name of ["bad\nname", "bad\rname", "bad\tname"]) {
    assert.equal(isValidAgentUsername(name), false, name);
    assert.equal(isValidAgentDisplayName(name), false, name);
  }
  assert.equal(isValidAgentUsername("a".repeat(65)), false);
  assert.equal(isValidAgentDisplayName("a".repeat(65)), true);
  assert.equal(isValidAgentDisplayName("a".repeat(81)), false);
  assert.equal(isValidAgentDisplayName("  "), false);
});

test("海外代理导入与客户导入接受简单密码和带空格/标点的客户名", () => {
  const keys = new Map([
    ["customers.agentUsernameRule", "agentUsernameRule"], ["customers.agentDisplayNameRule", "agentDisplayNameRule"],
    ["customers.agentPasswordRule", "agentPasswordRule"], ["customers.agentDuplicateUsername", "agentDuplicateUsername"],
    ["customers.usernameRule", "usernameRule"], ["customers.customerImportPasswordLength", "pwLength"],
    ["customers.customerImportPasswordComplexity", "pwComplexity"], ["customers.displayNameRule", "displayNameRule"],
    ["customers.roleRule", "roleRule"], ["customers.customerImportRemarkLength", "remarkLength"],
    ["customers.customerImportDuplicateUsername", "dupUser"], ["customers.customerImportDuplicateClientCode", "dupCode"]
  ]);
  const t = k => keys.get(k) || k;
  const agents = validateAgentImportRows([{ username: "ACME 上海", displayName: "x", password: "123456" }], t);
  assert.equal(agents[0].status, "READY");
  const customers = validateCustomerImportRows([
    { rowNumber: 2, username: "ACME 上海采购部", displayName: "A", password: "123456", clientCode: "", partyRole: "SHIPPER", remark: "" }
  ]);
  assert.equal(customers.rows[0].errors.length, 0);
  const invalid = validateCustomerImportRows([
    { rowNumber: 2, username: "a".repeat(65), displayName: "a".repeat(81), password: "12345", clientCode: "", partyRole: "SHIPPER", remark: "" }
  ]);
  assert.equal(invalid.rows[0].errors.length, 3);
});

test("Copilot 新建客户校验同步接受简单密码和带空格客户名", () => {
  const fields = { displayName: "Demo Client", username: "ACME 上海采购部", userCode: "ABC-001", partyRole: "SHIPPER", contactEmail: "", remark: "" };
  assert.doesNotThrow(() => reviewClient(fields, "123456"));
  assert.throws(() => reviewClient(fields, "12345"), /badPassword/);
  assert.throws(() => reviewClient(fields, "      "), /badPassword/);
  assert.doesNotThrow(() => reviewClient({ ...fields, displayName: "A", username: "A" }, "abcdef"));
});
