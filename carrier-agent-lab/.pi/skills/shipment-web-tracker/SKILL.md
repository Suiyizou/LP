---
name: shipment-web-tracker
description: Track a public ocean shipment with a real browser, DOM evidence, screenshots, and a strict structured result.
---

# Shipment Web Tracker

Use this skill only for public carrier tracking pages. The supplied reference is business-authorized input. Do not log in, bypass access controls, solve CAPTCHA, call private APIs, or infer missing facts.

## Known routes

| Carrier | Public tracking URL | Notes |
|---|---|---|
| Maersk | `https://www.maersk.com/tracking/` | Booking/B/L may be labelled shipment number. |
| OOCL | `https://www.oocl.com/eng/ourservices/eservices/cargotracking/pages/cargotracking.aspx` | Supports B/L, container, and booking. |
| CMA CGM | `https://www.cma-cgm.com/ebusiness/tracking` | Select the matching request type when shown. |
| Hapag-Lloyd | `https://www.hapag-lloyd.com/solutions/tracking/#/?language=en` | Track by booking or container. |
| MSC | `https://www.msc.com/en/track-a-shipment` | The tracking widget may be embedded or dynamically rendered. |
| COSCO | Existing system route | Do not query it from this browser module. |

For an unlisted carrier, the starting URL may be a public search result page. Select only a domain demonstrably controlled by the named carrier; never use a third-party tracking aggregator as the authoritative source.

## Required workflow

1. Confirm that the routed carrier and starting URL match the task.
2. Call `browser_open` with the starting URL.
3. Call `browser_snapshot` before interacting. References such as `e1` are valid only until the next snapshot.
4. Handle an ordinary cookie banner only when it blocks the public tracking form. Do not accept unrelated marketing choices.
5. Fill the correct reference-type control and tracking input. Use `browser_click`, `browser_fill`, `browser_select`, or `browser_press`.
6. Wait briefly, then take a new DOM snapshot.
7. Use `browser_screenshot` when the DOM is incomplete, a visual timeline is used, labels are ambiguous, or a challenge must be documented.
8. Read shipment facts only from visible results. Keep source wording for statuses and preserve displayed date/time zones.
9. Call `submit_tracking_result` once. This is the final action.

## Decision rules

- `FOUND`: the page visibly identifies the requested shipment and returns tracking data.
- A `FOUND` result must echo the exact queried identifier in `shipment.bookingNumber`, `shipment.billOfLading`, or `containers[].number`, and the identifier must appear in evidence.
- `NOT_FOUND`: the carrier page visibly reports no matching result for the exact reference.
- `HUMAN_REQUIRED`: CAPTCHA, slider verification, login, inaccessible consent, or another human-only step blocks progress.
- `ERROR`: navigation or page behavior fails without a reliable business conclusion.
- Never convert an empty page, timeout, or blocked widget into `NOT_FOUND`.
- Add DOM evidence for each important field. Add VISION or HYBRID evidence when a screenshot was required.
- Container prefixes indicate ownership, not necessarily the active ocean carrier. Do not silently change the routed carrier.

## Output

The terminating tool schema is authoritative. See [result contract](references/result-contract.md) for field semantics and a sample.
