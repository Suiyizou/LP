import { withOceanRoute } from "../../src/features/shipments/ocean/ocean-route.mjs";

// The carrier agent stores local dates in a mix of portal-specific formats.
// Preserve the precision supplied by the site, including date-only records.
function timestamp(input) {
  if (typeof input !== "string") return null;
  const value = input.trim();
  let match = /^(\d{4})[/-](\d\d)[/-](\d\d)(?:[T ](\d\d:\d\d(?::\d\d)?))?$/.exec(value);
  if (match) return match.slice(1,4).join("-") + (match[4] ? "T" + match[4] : "");
  match = /^(\d\d)\/(\d\d)\/(\d\d) (\d\d:\d\d)$/.exec(value);
  if (match) return "20" + match[3] + "-" + match[1] + "-" + match[2] + "T" + match[4];
  if (/^\d{1,2} [a-z]{3} \d{4}$/i.test(value) && Number.isFinite(Date.parse(value))) {
    return new Date(value + " UTC").toISOString().slice(0,10);
  }
  return null;
}

export function carrierReplay(record) {
  const { shipment, carrier, reference, foundAt } = record;
  const voyage = shipment.voyage || "";
  let vessel = shipment.vessel || "";
  const ending = vessel.replace(/\s+\([^)]*\)$/, "");
  if (voyage && ending.endsWith(" " + voyage)) {
    vessel = ending.slice(0, -voyage.length).replace(/[\s/]+$/, "");
  }
  const containers = record.containers.map(c => ({
    number: c.number, type: c.type, latestEvent: c.status, currentLocation: c.currentLocation,
    latestEventTime: timestamp(c.latestEvent)
  }));
  const leg = {
    mode: "SEA", sequence: 1, vesselName: vessel, voyage,
    loadPort: shipment.origin, dischargePort: shipment.destination,
    estimatedDeparture: timestamp(shipment.etd), actualDeparture: timestamp(shipment.actualDeparture),
    estimatedArrival: timestamp(shipment.eta), actualArrival: timestamp(shipment.actualArrival)
  };
  const latestEvent = {name: shipment.status};
  if (containers.length === 1 && containers[0].latestEvent === shipment.status) {
    latestEvent.occurredAt = containers[0].latestEventTime;
    latestEvent.location = containers[0].currentLocation;
  }
  return withOceanRoute({
    tracking: { type: "BILLOFLADING", number: reference, carrier },
    provider: { code: carrier }, fetchedAt: foundAt, containers, routingLegs: [leg],
    summary: {
      origin: {name:shipment.origin}, destination: {name:shipment.destination}, latestEvent,
      containerCount: {declared:containers.length}
    }
  });
}
