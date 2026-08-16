# Carrier Agent Lab

An isolated TypeScript proof of concept for public carrier tracking with the official pi SDK, a real Playwright browser, DOM inspection, visual screenshots, and a strict result contract. It is not wired into the existing tracking application and does not reuse the local agent/Web extension on port `30141`.

## Official carrier entry points

- Maersk: <https://www.maersk.com/tracking/>
- OOCL: <https://www.oocl.com/eng/ourservices/eservices/cargotracking/pages/cargotracking.aspx>
- CMA CGM: <https://www.cma-cgm.com/ebusiness/tracking>
- Hapag-Lloyd: <https://www.hapag-lloyd.com/solutions/tracking/#/?language=en>
- MSC: <https://www.msc.com/en/track-a-shipment>
- COSCO: delegated to the existing application channel.

## Run

```powershell
Copy-Item .env.example .env
npm install
npx playwright install chromium
npm start
```

Open <http://127.0.0.1:4317>. pi uses its normal `~/.pi/agent/auth.json`, `models.json`, or provider environment variables. If `PI_PROVIDER` and `PI_MODEL` are omitted, the module chooses the first authenticated model that supports image input.

Vision support alone does not guarantee reliable tool calling. For repeatable validation, explicitly choose a model that passes `smoke:agent`, for example:

```powershell
$env:PI_PROVIDER='siliconflow'
$env:PI_MODEL='Qwen/Qwen3-VL-8B-Instruct'
npm run smoke:agent
```

## Verify

```powershell
npm run build
npm test
npm run smoke:agent
npm run smoke:sites
```

`smoke:agent` runs the complete pi skill/browser/result loop against an isolated local fixture. `smoke:sites` checks only public-page reachability and captures screenshots; it does not submit arbitrary identifiers. End-to-end business validation requires valid authorized booking/B/L/container samples.

See [architecture](docs/ARCHITECTURE.md) and the packaged [skill](.pi/skills/shipment-web-tracker/SKILL.md).
