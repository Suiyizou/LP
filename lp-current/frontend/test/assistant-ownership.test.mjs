import test from "node:test";
import assert from "node:assert/strict";
import { shipmentOwnership, overseasAgent } from "../src/features/lpAssistant/ownership.js";
import { intent } from "../src/i18n/assistantPatterns.js";

test("an employee responsible for a customer is not their overseas agent", () => {
  assert.equal(overseasAgent({responsibleAgentDisplayName:"Me"}).hasAgent, false);
  assert.equal(overseasAgent({overseaAgentUsername:"Alex"}).agent,"Alex");
});
test("published and draft bindings keep distinct statuses, usernames and agent role", () => {
  const b={username:"demo", displayName:"Harbor",clientCode:"HY01",publicationStatus:"PUBLISHED"};
  const row={boundCustomers:[b],participants:[
    {bindingRole:"RESPONSIBLE_AGENT", partyRole:"OVERSEA_AGENT",displayName:"Sales"},
    {bindingRole:"OVERSEA_AGENT",displayName:"Alex"}]};
  let a=shipmentOwnership(row);
  assert.equal(a.customer,"Harbor"); assert.equal(a.accountNames,"demo");
  assert.equal(a.customerClientCode,"HY01"); assert.equal(a.customerAgent,"Alex");
  assert.equal(a.publication,"PUBLISHED");
  let draft={displayName:"Pine",publicationStatus:"DRAFT"};
  assert.equal(shipmentOwnership({boundCustomers:[draft]}).publication,"DRAFT");
  assert.equal(shipmentOwnership({boundCustomers:[b,draft]}).publication,"MIXED");
});
test("incomplete data never implies published access",()=>{
  assert.equal(shipmentOwnership({customerCount:1}).bound,true);
  assert.equal(shipmentOwnership({trackingStatus:"Completed"}).publication,"");
  assert.equal(shipmentOwnership({boundCustomers:[]}).bound,false);
  assert.equal(shipmentOwnership({customerDisplayName:"Test"}).customer,"Test");
});
test("search commands work in both languages without consuming names",()=>{
  assert(intent.draft.test("找出草稿票单"));assert(intent.draft.test("Show draft shipments"));
  assert(intent.unassigned.test("未分配票单"));assert(intent.unassigned.test("Show unassigned shipments"));
  assert(intent.pending.test("Pending"));assert(intent.create.test("new shipment"));
  assert.equal("MEDU12345 Allison".replace(intent.stopWords,""),"MEDU12345 Allison");
});
