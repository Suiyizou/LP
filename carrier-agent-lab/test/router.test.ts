import assert from "node:assert/strict";
import test from "node:test";
import { resolveCarrier } from "../src/router.js";

test("explicit carrier selection always has precedence", () => {
  const resolution = resolveCarrier({
    carrier: "MSC",
    referenceType: "BOOKING",
    reference: "123456789",
  });
  assert.equal(resolution.kind, "TRACK");
  assert.equal(resolution.carrier, "MSC");
  assert.equal(resolution.detectedBy, "EXPLICIT");
  assert.equal(resolution.confidence, 1);
});

test("numeric booking numbers remain ambiguous instead of being guessed", () => {
  const resolution = resolveCarrier({ reference: "123456789", referenceType: "BOOKING" });
  assert.equal(resolution.kind, "AMBIGUOUS");
  assert.match(resolution.warnings[0]!, /纯数字订舱号/);
});

test("strong prefixes route known carriers and COSCO delegates", () => {
  assert.equal(resolveCarrier({ reference: "OOLU1234567890" }).carrier, "OOCL");
  const cosco = resolveCarrier({ reference: "COSU1234567890" });
  assert.equal(cosco.carrier, "COSCO");
  assert.equal(cosco.kind, "DELEGATE_EXISTING");
});

test("container prefix routing carries an ownership warning", () => {
  const resolution = resolveCarrier({ reference: "MSCU1234567", referenceType: "CONTAINER" });
  assert.equal(resolution.carrier, "MSC");
  assert.equal(resolution.confidence, 0.65);
  assert.match(resolution.warnings[0]!, /箱号前缀只代表箱主/);
});

test("other carriers accept a supplied URL or an agent discovery route", () => {
  assert.equal(resolveCarrier({ carrier: "OTHER", reference: "ABC12345" }).kind, "AMBIGUOUS");
  const custom = resolveCarrier({
    carrier: "OTHER",
    reference: "ABC12345",
    customUrl: "https://carrier.example/track",
  });
  assert.equal(custom.kind, "TRACK");
  assert.equal(custom.detectedBy, "CUSTOM_URL");
  const discovery = resolveCarrier({
    carrier: "OTHER",
    carrierName: "Evergreen Marine",
    reference: "ABC12345",
  });
  assert.equal(discovery.kind, "TRACK");
  assert.equal(discovery.detectedBy, "AGENT_DISCOVERY");
  assert.match(discovery.trackingUrl!, /^https:\/\/www\.bing\.com\/search\?/);
});
