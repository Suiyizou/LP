# Result contract

The server wraps the terminating tool submission in schema version `1.0`.

- `status`: `FOUND`, `NOT_FOUND`, `HUMAN_REQUIRED`, or `ERROR` from the Agent. Router-only results can also be `AMBIGUOUS` or `DELEGATED_TO_EXISTING`.
- `carrier`: resolved code, display name, official start URL, detection source, and confidence.
- `query`: normalized reference and reference type.
- `shipment`: booking/B/L, status, route endpoints, key times, vessel and voyage. The three identity/status fields are always present; unknown values are `null`.
- `containers`: container summaries and ordered events.
- `evidence`: field, exact observed value, source URL, and `DOM`/`VISION`/`HYBRID` method.
- `warnings`: routing or extraction caveats.
- `note`: short human-readable conclusion.

Example:

```json
{
  "status": "FOUND",
  "shipment": {
    "bookingNumber": "EXAMPLE123",
    "billOfLading": null,
    "status": "Loaded on vessel",
    "origin": "Shanghai",
    "destination": "Rotterdam",
    "eta": "2026-09-01 08:00 UTC+2"
  },
  "containers": [
    {
      "number": "ABCD1234567",
      "latestEvent": "Loaded on vessel",
      "events": []
    }
  ],
  "evidence": [
    {
      "field": "shipment.status",
      "value": "Loaded on vessel",
      "sourceUrl": "https://carrier.example/track/result",
      "method": "DOM"
    }
  ],
  "warnings": [],
  "note": "Public carrier page returned a matching shipment."
}
```
