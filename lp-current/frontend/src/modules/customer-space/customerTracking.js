import { normalizeBusinessShipment } from "../../features/shipments/shipmentModel.js";
import { compactShipmentDate } from "../../features/shipments/compactShipmentPresentation.js";
import { oceanLegs, seaJourney, shipmentMilestones } from "../../features/shipments/ocean/shipment-milestones.mjs";

const text = value => typeof value === "string" ? value.trim() : "";
const location = value => text(value?.name) || text(value?.city) || text(value);
const list = value => Array.isArray(value) ? value : [];

// Give the read-only map the published transport fields only. Do not pass through
// the source record, internal references, notes, links or other customer bindings.
function publishedSeaRoute(snapshot, base) {
  const fields = (entry, keys) => Object.fromEntries(keys.filter(key =>
    ["string", "number", "boolean"].includes(typeof entry?.[key])).map(key => [key, entry[key]]));
  const flags = ["actual", "estimated", "planned", "timeType", "semanticKind", "reportedTime", "sourceTime", "estimatedAt", "plannedTime", "plannedAt"];
  const leg = entry => fields(entry, [...flags, "sequence", "mode", "vesselName", "voyage",
    "loadPort", "dischargePort", "polPort", "podPort", "loadCountryCode", "dischargeCountryCode",
    "actualDeparture", "actualArrival", "estimatedDeparture", "estimatedArrival", "etd", "eta", "atd", "ata"]);
  const legs = {
    routingLegs: list(snapshot.routingLegs).filter(Boolean).map(leg),
    sailingSchedule: list(snapshot.sailingSchedule).filter(Boolean).map(leg)
  };
  const hasPortChain = list(snapshot.route).some(n => /^(FPOL|POL)$/i.test(n?.locationType)) &&
    list(snapshot.route).some(n => /^(LPOD|POD)$/i.test(n?.locationType));
  const movement = entry => fields(entry, [...flags, "name", "eventName", "event", "status",
    "actualTime", "estimatedTime", "occurredAt", "actualEventDateTime", "eventTime", "dateTime",
    "sequence", "location", "city", "locationType", "eventLocation", "containerNumber", "loadStatus", "phase"]);
  const summary = snapshot.summary || {};
  const route = {
    ...legs,
    provider: {code: text(snapshot.provider?.code) || base.carrier},
    tracking: {number: base.reference},
    fetchedAt: text(snapshot.fetchedAt),
    routeSource: text(snapshot.routeSource),
    summary: {
      origin: {name: location(summary.origin)},
      destination: {name: location(summary.destination)},
      latestEvent: movement(summary.latestEvent),
      containerCount: fields(summary.containerCount, ["declared"])
    },
    keyTimes: Object.fromEntries(["actualDeparture", "actualArrival", "estimatedDeparture",
      "estimatedArrival", "estimatedFinalArrival"].map(key => {
      const record = snapshot.keyTimes?.[key];
      return [key, text(record) || fields(record, [...flags, "time", "location", "actualTime", "estimatedTime"])];
    })),
    events: list(snapshot.events).filter(Boolean).map(movement),
    transportStatuses: list(snapshot.transportStatuses).filter(Boolean).map(movement),
    route: list(snapshot.route).filter(Boolean).map(movement),
    containers: list(snapshot.containers).filter(Boolean).map(box => ({
      ...fields(box, ["number", "type", "currentLocation", "latestEventTime", "etaAtLastPod", "ataAtLastPod"]),
      latestEvent: text(box.latestEvent) || movement(box.latestEvent),
      milestones: list(box.milestones).filter(Boolean).map(movement)
    }))
  };
  if (!hasPortChain && !oceanLegs(route).some(l => l.loadPort || l.dischargePort || l.polPort || l.podPort)) return null;
  return route;
}

// Only the public attributes from /customer/shipments. Never expose sourceDetails,
// business notes, unfiltered tracking fields or a raw provider response.
export function customerTracking(row) {
  const base = {
    id: row.shipmentId,
    reference: text(row.referenceNo) || row.shipmentId,
    carrier: text(row.carrier),
    status: text(row.trackingStatus),
    lastTracked: row.lastTrackedAt ? compactShipmentDate(row.lastTrackedAt) : ""
  };
  const normalized = normalizeBusinessShipment(row);
  const snapshot = normalized?.snapshot;
  if (!normalized?.dataAvailable || !snapshot || snapshot.noBusinessData || snapshot.sourceDetails?.noBusinessData) {
    return {
      ...base, available: false, ocean: null, origin: "", destination: "", seaDestination: "", route: [], vessel: "", latest: "",
      place: "", arrival: "", eta: "", containers: "", events: []
    };
  }
  const summary = snapshot.summary || {};
  const ocean = publishedSeaRoute(snapshot, base);
  const journey = ocean && seaJourney(ocean);
  const oceanMilestones = ocean ? shipmentMilestones(ocean) : null;
  const latest = summary.latestEvent;
  const events = [];
  const seen = new Set();
  function add(name, time, place) {
    const event = { name: text(name), time: text(time), place: location(place) };
    if (!event.name || !event.time) return;
    const key = JSON.stringify([event.name, event.time, event.place]);
    if (!seen.has(key)) {
      seen.add(key);
      events.push(event);
    }
  }
  add(latest?.name, latest?.occurredAt, latest?.location);
  for (const node of list(snapshot.route)) {
    add(node?.event || node?.locationType, node?.actualTime, node?.city);
  }
  for (const item of [...list(snapshot.transportStatuses), ...list(snapshot.events)]) {
    add(item?.eventName || item?.event || item?.name || item?.status || item?.description,
      item?.actualEventDateTime || item?.actualTime || item?.occurredAt || item?.eventTime || item?.dateTime || item?.time,
      item?.eventLocation || item?.location || item?.city);
  }
  events.sort((a, b) => (Date.parse(b.time) || 0) - (Date.parse(a.time) || 0));
  const containerNumbers = list(snapshot.containers).map(item => text(item?.number)).filter(Boolean);
  const times = snapshot.keyTimes;
  const milestoneLatest = oceanMilestones?.latestEvent;
  const summaryLatestTime = latest?.occurredAt || latest?.reportedTime || latest?.actualTime || latest?.time;
  const latestEvent = milestoneLatest?.time && milestoneLatest?.name &&
    (!latest?.name || !summaryLatestTime || Date.parse(milestoneLatest.time) > Date.parse(summaryLatestTime))
    ? milestoneLatest : null;
  return {
    ...base, available: true,
    ocean: ocean && {referenceNo: base.reference, carrier: base.carrier, snapshot: ocean},
    origin: journey?.origin || location(summary.origin) || text(summary.portOfLoading),
    destination: journey?.finalDestination || journey?.destination || location(summary.destination) || text(summary.portOfDischarge),
    seaDestination: journey?.seaDestination || journey?.destination || location(summary.destination) || text(summary.portOfDischarge),
    route: journey?.routeNodes || [],
    vessel: [journey?.vessel, journey?.voyage].filter(Boolean).join(" / ") ||
      text(normalized.vesselVoyage) || text(snapshot.routingLegs?.[0]?.vesselName),
    latest: text(latestEvent?.name) || text(latest?.name) || events[0]?.name || base.status,
    place: location(latestEvent?.location) || location(latest?.location) || (!latest?.name ? events[0]?.place : ""),
    arrival: journey ? text(journey.finalArrival?.actual) : text(normalized.actualArrival) || text(times?.actualArrival?.reportedTime),
    eta: journey ? (text(journey.finalArrival?.estimated)) : text(normalized.estimatedArrival) || text(times?.estimatedFinalArrival?.reportedTime) ||
      text(times?.estimatedArrival?.reportedTime) || text(summary.estimatedArrival),
    containers: [...new Set(containerNumbers)].join(" · "),
    events
  };
}
