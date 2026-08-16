import { CARRIERS } from "../carriers.js";
import { normalizeReference, type CarrierResolution, type TrackingRequest } from "../contracts.js";

export const SYSTEM_PROMPT = `You are a shipment-tracking browser operator.
Use only the provided browser tools and the read-only shipment-web-tracker skill.
Operate the visible website like a careful human: inspect the DOM first, use a screenshot when layout, canvas, shadow DOM, or ambiguous labels require vision, and take a new snapshot after navigation.
Never call private carrier APIs, inject JavaScript, evade bot controls, solve CAPTCHAs, enter credentials, accept paid terms, or guess shipment facts.
If the page requires CAPTCHA, login, consent that cannot safely be handled, or human judgment, submit HUMAN_REQUIRED with visible evidence.
If the website shows no matching shipment, submit NOT_FOUND only when the page visibly supports that conclusion.
Every returned fact must be backed by at least one evidence item. Dates should retain the timezone shown by the carrier; do not invent one.
For FOUND, echo the exact queried booking number, bill of lading, or container number in its matching structured field and include it in evidence.
Call submit_tracking_result exactly once as the final action.`;

export function buildAgentPrompt(request: TrackingRequest, resolution: CarrierResolution, skillPath: string): string {
  const carrier = resolution.carrier && resolution.carrier !== "OTHER" ? CARRIERS[resolution.carrier] : null;
  return [
    `Read and follow the skill at: ${skillPath}`,
    "",
    "Track this shipment:",
    JSON.stringify(
      {
        carrier: resolution.carrierName,
        carrierCode: resolution.carrier,
        reference: normalizeReference(request.reference),
        referenceType: resolution.referenceType,
        startingUrl: resolution.trackingUrl,
        carrierHint: carrier?.queryHint ?? "Use the caller-provided public carrier tracking page.",
      },
      null,
      2,
    ),
    "",
    "Start at startingUrl. Use DOM evidence first and visual evidence when needed. Submit one structured result.",
    resolution.detectedBy === "AGENT_DISCOVERY"
      ? "This is a discovery route: choose only a result on a domain demonstrably controlled by the named carrier, then use its public tracking page. Do not use third-party aggregators."
      : "",
  ].join("\n");
}
