# Carrier Agent Lab architecture

This module is deliberately separate from the existing shipment application and from the local service on port `30141`.

## Execution flow

1. The Web page posts a reference, reference type, carrier selection, and browser mode.
2. The deterministic router applies explicit carrier selection first, then strong prefix hints. Numeric booking numbers remain ambiguous unless a carrier is supplied.
   For an unlisted carrier, the caller supplies a carrier name and may supply its public URL; without a URL the Agent starts from a public search and accepts only the carrier's official domain.
3. COSCO returns `DELEGATED_TO_EXISTING`; the existing accurate channel remains authoritative.
4. Other configured carriers launch an isolated headed Chromium/Chrome context.
5. The pi SDK loads the `shipment-web-tracker` skill and exposes only a read tool, browser tools, and a terminating structured-output tool.
6. The Agent starts from the official carrier URL, reads the DOM, operates browser inputs, and requests screenshots when vision is needed.
7. The terminating tool validates the payload; the server adds router metadata and returns schema `1.0`.

## Browser and vision boundary

- Playwright drives a normal browser process with click, fill, keyboard, select, mouse-wheel, frame inspection, and screenshots.
- Interactive element handles are produced from the current DOM snapshot and become stale after a new snapshot.
- Screenshot bytes are returned as image tool content, so the selected pi model must advertise image input support.
- Navigation is HTTPS-only and blocks localhost/private address ranges. `official-only` restricts navigation further to configured carrier domains.
- CAPTCHA, login, and other human-only challenges stop with `HUMAN_REQUIRED`; there is no stealth or challenge-bypass code.

## Carrier detection

| Prefix hint | Route |
|---|---|
| `MAEU`, `MSKU` | Maersk |
| `OOLU` | OOCL |
| `CMDU`, `CMAU` | CMA CGM |
| `COSU` | Existing COSCO channel |
| `HLCU` | Hapag-Lloyd |
| `MSCU`, `MEDU` | MSC |

These are hints, not proof. ISO container prefixes normally identify equipment ownership and pure numeric booking numbers overlap between carriers. Business-supplied carrier data therefore has precedence.

## Test levels

- Router and contract unit tests require no model or network.
- Browser fixture test exercises DOM snapshot, field fill, click, keyboard-compatible browser input, result reading, and screenshot capture.
- Server test exercises the standalone Web API without an LLM by using an ambiguous numeric booking.
- `npm run smoke:sites` opens the five official websites without submitting a ticket. A real tracking test still requires authorized, currently valid sample references.
