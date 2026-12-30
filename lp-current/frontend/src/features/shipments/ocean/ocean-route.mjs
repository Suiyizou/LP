import { logisticsPortCatalog } from "./geo/logistics-port-catalog.mjs";
import { inlandPlaces } from "./geo/inland-places.mjs";
import { actualEvidence, oceanLegs, seaJourney, transportLegs } from "./shipment-milestones.mjs";

const clean = value => typeof value === "string" ? value.trim() : "";
const key = value => clean(value).normalize("NFD").replace(/\p{M}/gu, "").toUpperCase()
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const locationCatalog = [...logisticsPortCatalog, ...inlandPlaces];
const byCode = new Map(locationCatalog.map(p => [p.id, p]));
const byName = new Map();
for (const port of locationCatalog) {
  for (const name of [port.label, ...port.aliases]) {
    const k = key(name);
    if (!byName.has(k)) byName.set(k, new Set());
    byName.get(k).add(port);
  }
}

// Accept an explicit code or a unique alias. Never silently choose between
// ports with the same city name in two different countries.
export function resolvePort(name, country) {
  const cc = /^[a-z]{2}$/i.test(clean(country)) ? key(country) : "";
  const parts = clean(name).split(/[,，()/]/).map(key).filter(Boolean);
  const coded = parts.map(part => byCode.get(part)).filter(Boolean);
  if (coded.length === 1 && (!cc || coded[0].countryCode === cc)) return coded[0];
  const options = [...(byName.get(parts[0]) ?? [])].filter(p => !cc || p.countryCode === cc);
  if (options.length === 1) return options[0];
  const narrowed = options.filter(p => parts.slice(1).some(v =>
    v === p.countryCode || p.subdivisions.some(s => key(s) === v)));
  return narrowed.length === 1 ? narrowed[0] : null;
}

export function portSearchTerms(name) {
  const port = resolvePort(name);
  return port ? [port.id,port.label,...port.aliases] : [];
}

function endpoint(name, country) {
  const point = resolvePort(name, country);
  return {
    name: clean(name), code: point?.id ?? null, label: point?.label ?? clean(name),
    zh: point?.aliases.find(value => /\p{Script=Han}/u.test(value)) ?? "",
    latitude: point?.latitude ?? null, longitude: point?.longitude ?? null
  };
}

function intermediate(leg, kind) {
  const departure = kind === "Departure";
  const valid = value => clean(value) && Number.isFinite(Date.parse(value)) ? value : null;
  return {
    actual: actualEvidence(leg) ? valid(leg["actual" + kind] || (departure ? leg.atd : leg.ata)) : null,
    estimated: valid(leg["estimated" + kind] || (departure ? leg.etd : leg.eta))
  };
}

// Some carriers provide only a chain of calls. Use explicit transfer ports,
// never inland nodes, and keep calls with no known time on the itinerary.
function callLegs(snapshot, journey) {
  const nodes = Array.isArray(snapshot.route) ? snapshot.route : [];
  const transfers = nodes.filter(n => n?.city && /^(TSP|TS|TRANSSHIPMENT|TRANSHIPMENT)$/i.test(n.locationType));
  if (!transfers.length) return [{}];
  const legs = [];
  let leg = { loadPort: journey.origin };
  for (const n of transfers) {
    if (key(n.city) !== key(leg.loadPort)) {
      leg.dischargePort = n.city;
      leg.dischargeCountryCode = n.countryCode;
      legs.push(leg);
      leg = { loadPort: n.city, loadCountryCode: n.countryCode };
    }
    const actual = snapshot.routeSource !== "SYNTHESIZED_FROM_PLAN" && actualEvidence(n) ? n.actualTime : null;
    if (/depart|离港|开船/i.test(n.event)) {
      leg.actualDeparture = actual;
      leg.estimatedDeparture = n.estimatedTime;
    } else if (legs.length && /arriv|抵港|到港/i.test(n.event)) {
      legs.at(-1).actualArrival = actual;
      legs.at(-1).estimatedArrival = n.estimatedTime;
    }
  }
  return [...legs, { ...leg, dischargePort: journey.destination }];
}

// Shared by the live adapter and older persisted tracking.v1 records.
// This projection intentionally contains no references, contacts or raw responses.
export function buildOceanRoute(snapshot) {
  const journey = seaJourney(snapshot);
  const sea = oceanLegs(snapshot);
  const legs = sea.length ? sea : callLegs(snapshot, journey);
  const country = (name, item) => name && key(item?.name) === key(name) ? item.countryCode : null;
  const segments = legs.map((leg, index) => {
    const first = index === 0;
    const last = index === legs.length - 1;
    const origin = first ? journey.origin : leg.loadPort || leg.polPort;
    const destination = last ? journey.destination : leg.dischargePort || leg.podPort;
    return {
      from: endpoint(origin, leg.loadCountryCode || country(origin, snapshot.summary?.origin)),
      to: endpoint(destination, leg.dischargeCountryCode || country(destination, snapshot.summary?.destination)),
      departure: first ? journey.departure : intermediate(leg, "Departure"),
      arrival: last ? journey.arrival : intermediate(leg, "Arrival"),
      vessel: clean(leg.vesselName) || (legs.length === 1 ? journey.vessel : ""),
      voyage: clean(leg.voyage) || (legs.length === 1 ? journey.voyage : "")
    };
  });
  const allLegs = transportLegs(snapshot);
  let seaIndex = 0;
  const transportSegments = allLegs.some((leg) => leg.mode !== "sea")
    ? allLegs.map((leg) => {
        if (leg.mode === "sea" && segments[seaIndex]) return { ...segments[seaIndex++], mode: "sea" };
        return {
          from: endpoint(leg.from, leg.fromCountryCode || country(leg.from, snapshot.summary?.origin)),
          to: endpoint(leg.to, leg.toCountryCode || country(leg.to, snapshot.summary?.destination)),
          departure: { actual: leg.departure.actual, estimated: leg.departure.estimated },
          arrival: { actual: leg.arrival.actual, estimated: leg.arrival.estimated },
          vessel: leg.vessel || (leg.mode === "sea" && legs.length === 1 ? journey.vessel : ""),
          voyage: leg.voyage || (leg.mode === "sea" && legs.length === 1 ? journey.voyage : ""),
          mode: leg.mode
        };
      })
    : segments.map((segment) => ({ ...segment, mode: "sea" }));
  // A carrier may report the sea discharge and an inland delivery city, but
  // omit the mode. Only connect known inland hubs. Do not invent a train.
  const final = resolvePort(journey.finalDestination);
  const last = transportSegments.at(-1);
  if (final?.kind === "inland" && last?.mode === "sea" && last.to.code && last.to.code !== final.id) {
    transportSegments.push({ mode: "inland", from: last.to, to: endpoint(journey.finalDestination),
      departure: { actual: null, estimated: null }, arrival: journey.finalArrival, vessel: "", voyage: "" });
  }
  return { version: 1, segments, transportSegments };
}

export function withOceanRoute(snapshot) {
  return { ...snapshot, oceanRoute: buildOceanRoute(snapshot) };
}
