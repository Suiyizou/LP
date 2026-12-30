const rows = (value) => Array.isArray(value) ? value.filter(Boolean) : [];
const text = (...values) => values.find((v) =>
  typeof v === "string" && v.trim() && !/^(N\/?A|—|-|NULL)$/i.test(v.trim()))?.trim() ?? "";
const key = (value) => text(value).normalize("NFKC").toUpperCase().replace(/[^A-Z0-9\p{Script=Han}]+/gu, " ").trim();

// Keep carrier-local timestamps intact. Neither elapsed time nor ETA proves an event.
function time(...values) {
  return values.map((v) => text(v)).find((v) => v && Number.isFinite(Date.parse(v))) ?? null;
}

export function actualEvidence(event) {
  return event && event.actual !== false && event.estimated !== true && event.planned !== true &&
    !/^(REPORTED|ESTIMATED|PLANNED|SCHEDULED)$/.test(key(event.timeType)) &&
    !((event.reportedTime || event.estimatedAt) && !event.occurredAt && !event.actualTime) &&
    event.semanticKind !== "CARRIER_REPORTED";
}

// Completed container milestones may arrive as source-reported events (for example
// tracking.v1 events with timeType=REPORTED and reportedTime/sourceTime only).
// They still prove that the carrier reported the step; estimates and plans never do.
export function milestoneEvidence(event) {
  if (!event) return false;
  if (typeof event === "string") return true;
  if (event.actual === false || event.estimated === true || event.planned === true) return false;
  if ((event.estimatedAt || event.estimatedTime || event.plannedAt || event.plannedTime) &&
      !time(event.occurredAt, event.actualTime, event.actualEventDateTime, event.reportedTime, event.sourceTime)) return false;
  if (/^(ESTIMATED|PLANNED|SCHEDULED)$/.test(key(event.timeType))) return false;
  return true;
}

const placeHead = (value) => text(value).split(/[,，(/]/)[0].trim();
export function samePlace(a, b) {
  if (!text(a) || !text(b)) return false;
  return key(a) === key(b) || key(placeHead(a)) === key(placeHead(b));
}

export function transportMode(value) {
  const name = key(value);
  if (!name) return "";
  if (/^(SEA|OCEAN|VESSEL|FEEDER|海运|海路)$/.test(name)) return "sea";
  if (/RAIL|TRAIN|铁路|铁运|火车/.test(name)) return "rail";
  if (/TRUCK|ROAD|TRAILER|CARTAGE|卡车|拖车|公路|汽运/.test(name)) return "truck";
  if (/BARGE|驳船/.test(name)) return "barge";
  if (/INLAND|内陆|内河/.test(name)) return "inland";
  if (/MULTIMODAL|INTERMODAL|联运/.test(name)) return "intermodal";
  return "other";
}

function normalizeTransportLeg(leg, index) {
  const rawMode = text(leg.mode, leg.transportMode);
  const actualOk = actualEvidence(leg);
  const from = text(leg.loadPort, leg.polPort, leg.origin);
  const to = text(leg.dischargePort, leg.podPort, leg.destination);
  return {
    sequence: Number.isFinite(Number(leg.sequence)) ? Number(leg.sequence) : index,
    raw: leg,
    mode: transportMode(rawMode) || "sea",
    modeRaw: rawMode,
    from, to,
    fromCountryCode: text(leg.loadCountryCode, leg.fromCountryCode),
    toCountryCode: text(leg.dischargeCountryCode, leg.toCountryCode),
    departure: {
      actual: actualOk ? text(leg.actualDeparture, leg.atd) : null,
      estimated: text(leg.estimatedDeparture, leg.etd)
    },
    arrival: {
      actual: actualOk ? text(leg.actualArrival, leg.ata) : null,
      estimated: text(leg.estimatedArrival, leg.eta)
    },
    vessel: text(leg.vesselName, leg.vessel),
    voyage: text(leg.voyage)
  };
}

// Some ONE snapshots only include the carrier's event log. Build a route
// per box, and only use it when the reported endpoints are unambiguous.
// Reported events establish the order of stops, not an official ATD or ATA.
function eventRoute(snapshot) {
  if (key(snapshot.provider?.code) !== "ONE" || rows(snapshot.route).length ||
      rows(snapshot.routingLegs).length || rows(snapshot.sailingSchedule).length) return [];
  const boxes = new Map();
  const collect = (e, number) => {
    const name = eventName(e);
    const city = text(e.location, e.eventLocation, e.city);
    if (!city || !milestoneEvidence(e) || !time(e.actualTime, e.occurredAt, e.reportedTime, e.sourceTime)) return;
    let kind;
    if (/^(VESSEL DEPARTURE FROM|LOADED ON VESSEL AT) PORT OF LOADING$/.test(name)) kind = "load";
    else if (/^(VESSEL ARRIVAL AT|UNLOADED FROM VESSEL AT) PORT OF DISCHARG(E|ING)$/.test(name)) kind = "discharge";
    else if (/^(VESSEL ARRIVAL AT|UNLOADED FROM VESSEL AT|LOADED ON VESSEL AT|DEPARTURE FROM) (T S|TRANSSHIPMENT) PORT$/.test(name)) kind = "transfer";
    else if (/^(INBOUND RAIL DEPARTURE|LOADED ON RAIL AT INBOUND RAIL ORIGIN)$/.test(name)) kind = "railFrom";
    else if (/^(INBOUND RAIL ARRIVAL|UNLOADED FROM RAIL AT INBOUND RAIL DESTINATION)$/.test(name)) kind = "railTo";
    else return;
    const id = text(number, e.containerNumber);
    if (!boxes.has(id)) boxes.set(id, []);
    boxes.get(id).push({kind, city, when:Date.parse(time(e.actualTime, e.occurredAt, e.reportedTime, e.sourceTime))});
  };
  for (const e of rows(snapshot.events)) collect(e);
  for (const box of rows(snapshot.containers)) for (const e of rows(box.milestones)) collect(e, box.number);
  let result = [];
  for (const events of boxes.values()) {
    events.sort((a,b) => a.when - b.when);
    const places = kind => {
      const stops = [];
      for (const e of events) if (e.kind === kind && !stops.some(s => samePlace(e.city, s.city))) stops.push(e);
      return stops;
    };
    const start = places("load"), end = places("discharge");
    if (start.length > 1 || end.length > 1) return [];
    if (!end.length) continue;
    const origin = start[0]?.city || text(snapshot.summary?.origin?.name);
    if (!origin || samePlace(origin, end[0].city)) continue;
    const transit = places("transfer").filter(t => !samePlace(t.city, origin) && !samePlace(t.city, end[0].city));
    const stops = [origin, ...transit.map(t => t.city), end[0].city];
    const legs = stops.slice(1).map((to, i) => ({
      sequence: i + 1, mode: "SEA", loadPort: stops[i], dischargePort: to
    }));
    const from = places("railFrom"), to = places("railTo");
    if (from.length === 1 && to.length === 1 && samePlace(from[0].city, end[0].city)
        && !samePlace(from[0].city, to[0].city) && from[0].when <= to[0].when) {
      legs.push({sequence: legs.length + 1, mode: "RAIL", loadPort: from[0].city, dischargePort: to[0].city});
    }
    if (result.length && (result.length !== legs.length || result.some((leg,i) =>
      leg.mode !== legs[i].mode || !samePlace(leg.loadPort,legs[i].loadPort) ||
      !samePlace(leg.dischargePort,legs[i].dischargePort)))) return [];
    result = legs;
  }
  return result;
}

// All announced transport legs (sea, rail, truck, ...), preserving the sea-only
// helpers above for arrival/departure semantics. Falls back to route call nodes
// when carriers only provide an ordered chain of calls.
export function transportLegs(snapshot = {}) {
  let sourceLegs = rows(snapshot.routingLegs).filter((leg) =>
    leg && (text(leg.loadPort, leg.polPort, leg.origin) || text(leg.dischargePort, leg.podPort, leg.destination)));
  if (!sourceLegs.length) {
    sourceLegs = rows(snapshot.sailingSchedule).filter((leg) =>
      leg && (text(leg.loadPort, leg.polPort, leg.origin) || text(leg.dischargePort, leg.podPort, leg.destination)));
  }
  if (!sourceLegs.length) {
    sourceLegs = eventRoute(snapshot);
  }
  if (!sourceLegs.length) {
    const nodes = rows(snapshot.route)
      .map((node, index) => ({ node, seq: Number.isFinite(Number(node.sequence)) ? Number(node.sequence) : index }))
      .sort((a, b) => a.seq - b.seq).map((item) => item.node)
      .filter((node) => text(node.city, node.location, node.name));
    const chain = [];
    let previous = "";
    for (const node of nodes) {
      const city = text(node.city, node.location, node.name);
      const type = key(node.locationType);
      const event = text(node.event);
      const actualOk = snapshot.routeSource !== "SYNTHESIZED_FROM_PLAN" && actualEvidence(node);
      const arrivalEvent = /ARRIV|到港|抵达/i.test(event);
      const departureEvent = /DEPART|离港|开船/i.test(event);
      if (/^(FPOL|POL|POR)$/.test(type) || !previous) {
        if (!previous || /^(FPOL|POL)$/.test(type)) previous = city;
        continue;
      }
      if (samePlace(previous, city)) {
        const lastLeg = chain.at(-1);
        if (lastLeg) {
          if (departureEvent && actualOk && text(node.actualTime)) lastLeg.actualDeparture = text(node.actualTime);
          if (text(node.estimatedTime) && !lastLeg.estimatedDeparture && /DEPART|离港|开船/i.test(event)) lastLeg.estimatedDeparture = text(node.estimatedTime);
          if (arrivalEvent && actualOk && text(node.actualTime)) lastLeg.actualArrival = text(node.actualTime);
          if (text(node.estimatedTime) && !lastLeg.estimatedArrival && !/DEPART|离港|开船/i.test(event)) lastLeg.estimatedArrival = text(node.estimatedTime);
        }
        continue;
      }
      const isFinal = /^(FND|DEL|DOOR|DELIVERY|DESTINATION)$/.test(type);
      chain.push({
        mode: isFinal ? "INLAND" : "SEA",
        sequence: chain.length,
        loadPort: previous,
        dischargePort: city,
        actualArrival: arrivalEvent && actualOk ? text(node.actualTime) : null,
        estimatedArrival: text(node.estimatedTime),
        estimatedDeparture: null
      });
      previous = city;
    }
    sourceLegs = chain;
  }
  return sourceLegs.map((leg, index) => normalizeTransportLeg(leg, index))
    .filter((leg) => leg.from || leg.to)
    .sort((a, b) => a.sequence - b.sequence);
}

function buildRouteNodes(legs, origin, seaDestination, finalDestination, route) {
  const nodes = [];
  function add(name, viaMode = "", times = null) {
    const label = text(name);
    if (!label) return null;
    const last = nodes.at(-1);
    if (last && samePlace(last.name, label)) {
      if (label.length > last.name.length) last.name = label;
      if (last.arrival == null && times?.arrival) last.arrival = times.arrival;
      if (last.departure == null && times?.departure) last.departure = times.departure;
      return last;
    }
    const node = { name: label, role: "transit", viaMode: viaMode || "", arrival: times?.arrival ?? null, departure: times?.departure ?? null };
    nodes.push(node);
    return node;
  }
  if (legs.length) {
    legs.forEach((leg, index) => {
      if (index === 0) add(leg.from, "", { departure: leg.departure });
      else if (!nodes.length || !samePlace(nodes.at(-1).name, leg.from)) add(leg.from, leg.mode);
      const current = nodes.at(-1);
      if (current && samePlace(current.name, leg.from) && !current.departure) current.departure = leg.departure;
      add(leg.to, leg.mode, { arrival: leg.arrival, departure: leg.departure });
    });
  } else {
    add(origin, "");
    for (const node of rows(route)) {
      if (!/^(TSP|TS|TRANSSHIPMENT|TRANSHIPMENT)$/.test(key(node.locationType))) continue;
      add(text(node.city, node.location, node.name), "sea");
    }
    add(seaDestination, "sea");
  }
  if (finalDestination && (!nodes.length || !samePlace(nodes.at(-1).name, finalDestination))) {
    const lastMode = legs.at(-1)?.mode;
    const mode = lastMode === "sea" || !legs.length ? "inland" : "";
    add(finalDestination, mode);
  }
  nodes.forEach((node, index) => {
    node.role = index === 0 ? "origin" : index === nodes.length - 1 ? "destination" : "transit";
  });
  return nodes;
}

export function oceanLegs(snapshot) {
  const legs = rows(snapshot.routingLegs);
  if (!legs.length && !rows(snapshot.sailingSchedule).length) return eventRoute(snapshot).filter(l => l.mode === "SEA");
  const sea = legs.filter((l) => transportMode(l.mode) === "sea");
  const sailings = rows(snapshot.sailingSchedule);
  // Manual records can omit the mode. Never substitute a truck or rail leg.
  const ocean = sea.length ? sea : sailings.length ? sailings : legs.filter((l) => !l.mode);
  if (ocean.every(l => Number.isFinite(Number(l.sequence)))) {
    ocean.sort((a, b) => a.sequence - b.sequence);
  }
  return ocean;
}

export function seaJourney(snapshot = {}, containers = rows(snapshot.containers)) {
  const route = rows(snapshot.route);
  const load = route.find((n) => /^(FPOL|POL)$/.test(key(n.locationType)));
  const discharge = route.findLast((n) => /^(LPOD|POD)$/.test(key(n.locationType)));
  const legs = rows(snapshot.routingLegs);
  const ocean = oceanLegs(snapshot);
  const first = ocean[0] ?? {};
  const last = ocean.at(-1) ?? {};
  const extra = (name) => rows(snapshot.extraInformation).find((i) => i.key === name)?.value;
  const source = snapshot.sourceDetails ?? {};
  const fields = new Map(rows(source.fields)
    .filter((f) => (!f.source || f.source === "shipment.fields") && key(f.timeType) !== "REPORTED")
    .map((f) => [key(f.key), f]));
  const field = (name) => fields.get(name);
  const origin = text(first.loadPort, first.polPort, load?.city, field("POL")?.value, extra("portOfLoading"),
    snapshot.summary?.origin?.name, route.find((n) => n.locationType === "POR")?.city);
  const destination = text(last.dischargePort, last.podPort, discharge?.city, field("POD")?.value, extra("portOfDischarge"),
    snapshot.summary?.destination?.name, route.find((n) => n.locationType === "FND")?.city);
  const allLegs = transportLegs(snapshot);
  const summaryFinal = text(field("FINAL_DESTINATION")?.value, extra("finalDestination"),
    snapshot.summary?.destination?.name, route.findLast((n) => /^(FND|DEL|DOOR|DELIVERY|DESTINATION)$/.test(key(n.locationType)))?.city);
  const lastLeg = allLegs.at(-1);
  let finalDestination = destination;
  if (lastLeg?.to) {
    const seaOnly = allLegs.every((leg) => leg.mode === "sea");
    const summaryIsTransfer = allLegs.slice(0, -1).some(leg => samePlace(leg.to, summaryFinal));
    if (seaOnly && summaryFinal && !summaryIsTransfer && !samePlace(summaryFinal, lastLeg.to)) finalDestination = summaryFinal;
    else if (!samePlace(lastLeg.to, lastLeg.from)) finalDestination = lastLeg.to;
    if (summaryFinal && samePlace(summaryFinal, finalDestination)) finalDestination = summaryFinal;
  } else if (summaryFinal) {
    finalDestination = summaryFinal;
  }
  const routeNodes = buildRouteNodes(allLegs, origin, destination, finalDestination, route);
  const current = ocean.findLast((l) => actualEvidence(l) && time(l.actualDeparture, l.atd) && l.vesselName)
    ?? ocean.find((l) => l.vesselName) ?? first;
  const times = snapshot.keyTimes ?? {};
  const planned = snapshot.routeSource === "SYNTHESIZED_FROM_PLAN";
  const single = containers.length === 1 ? containers[0] : null;

  // COSCO keyTimes can describe the last *completed* leg, including a transfer
  // or inland movement. For a multi-leg trip require an explicit matching port.
  function endpoint(record, port) {
    if (!actualEvidence(record)) return null;
    if (record?.location && port) {
      if (key(record.location) !== key(port)) return null;
    } else if (Math.max(legs.length, ocean.length, allLegs.length) > 1) return null;
    return time(record.time, record.actualTime, record.value, record);
  }
  // CMA builds one leg from event names. Its inferred ATA/ATD can refer to
  // a transshipment even when that single leg names the final discharge port.
  function legTime(leg, value, record, port) {
    if (!actualEvidence(leg)) return null;
    if (snapshot.provider?.code === "CMA" && value && value === record?.time &&
        port && record.location && key(record.location) !== key(port)) return null;
    return value;
  }
  function estimate(record, port) {
    if (record?.location && port && key(record.location) !== key(port)) return null;
    return time(record?.time, record?.estimatedTime, record);
  }
  const departure = {
    actual: time(legTime(first, first.actualDeparture || first.atd, times.actualDeparture, origin),
      !planned && actualEvidence(load) && load.actualTime,
      endpoint(times.actualDeparture, origin), endpoint(field("ATD"), origin)),
    estimated: time(first.estimatedDeparture, first.etd, estimate(times.estimatedDeparture, origin),
      load?.estimatedTime, field("ETD")?.value, extra("estimatedDeparture"))
  };
  const arrival = {
    actual: time(legTime(last, last.actualArrival || last.ata, times.actualArrival, destination),
      !planned && actualEvidence(discharge) && discharge.actualTime,
      endpoint(times.actualArrival, destination), single?.ataAtLastPod, endpoint(field("ATA"), destination)),
    estimated: time(last.estimatedArrival, last.eta, estimate(times.estimatedFinalArrival, destination),
      estimate(times.estimatedArrival, destination), discharge?.estimatedTime, single?.etaAtLastPod,
      field("ETA")?.value, extra("estimatedArrival"))
  };
  // A discharged container may still have a rail or road leg ahead of it.
  // Never substitute the ocean ATA for an unreported final delivery.
  const onward = lastLeg && lastLeg.mode !== "sea";
  const finalArrival = onward || (finalDestination && !samePlace(finalDestination, destination))
    ? { actual: onward ? time(lastLeg.arrival.actual) : null,
        estimated: time(onward && lastLeg.arrival.estimated, estimate(times.estimatedFinalArrival, finalDestination)) }
    : arrival;
  return {
    origin, destination, seaDestination: destination, finalDestination, routeNodes,
    departure, arrival, finalArrival, transportLegs: allLegs,
    vessel: text(current.vesselName, source.vessel, field("VESSEL")?.value,
      snapshot.summary?.vesselVoyage, extra("vesselVoyage")),
    voyage: text(current.voyage, source.voyage, field("VOYAGE")?.value)
  };
}

function eventName(event) {
  return key(text(event?.name, event?.eventName, event?.event, event?.status, event?.description, event));
}

function eventKind(event, journey) {
  const name = eventName(event);
  if (!name || /\b(ESTIMATED|EXPECTED|PLANNED|SCHEDULED|PENDING|AWAITING|NOT|READY|AVAILABLE|DUE|CANCELLED|DEADLINE|APPOINTMENT|INSTRUCTIONS|ORDER|NOTICE|PRE ALERT)\b|预计|计划|待|未|可提|截止|取消|提货单|放货单|预约|还空地点|还空期限|空[箱柜].*(期限|地点|截止)/.test(name)) return null;
  if (/还空|还箱|还柜|回空|空[箱柜](已)?(退回|归还|返还|返回|回场|交回|入场|进港)|空[箱柜].{0,10}(已)?(归还|退回|返还|还空)/.test(name)) return "returned";
  const loadStatus = key(event.loadStatus);
  const emptyHint = loadStatus === "EMPTY" || loadStatus === "MTY" || /\b(EMPTY|MTY)\b|空[箱柜]/.test(name);
  if (emptyHint) {
    if (/PICK(ED)? ?UP|GATED? OUT|提空/.test(name)) return null;
    return /\b(RETURNED|RETURN OF EMPTY|RETURN (COMPLETE|CONFIRMED)|DROP(PED)? OFF|IN DEPOT|AT DEPOT|RECEIVED (AT|IN) DEPOT|RETURNED TO (DEPOT|PORT|TERMINAL|YARD)|RETURN TO (DEPOT|PORT|TERMINAL|YARD)|GATED? IN|GATE IN)\b|^(EMPTY|MTY) (CONTAINER )?RETURN$/.test(name)
      ? "returned" : null;
  }
  if (/\bRETURNED FROM (CONSIGNEE|CUSTOMER|SHIPPER|CONSIGNOR)\b|\b(CONTAINER|EQUIPMENT) RETURNED\b|^RETURNED$/.test(name)) return "returned";
  const phase = key(text(event.oceanStage, event.eventStage, event.stage));
  const locationText = text(event.location, event.eventLocation, event.city);
  const location = key(locationText);
  const inbound = phase === "IMPORT" || (locationText &&
    (samePlace(locationText, journey.destination) || samePlace(locationText, journey.finalDestination)));
  const outbound = phase === "EXPORT" || (locationText && samePlace(locationText, journey.origin));
  if (/TRANSSHIP|中转/.test(name + " " + phase)) return null;
  if (/\bGATED? IN\b|\b(FULL|LADEN) (CONTAINER )?RECEIVED\b|进场|进港|还重[箱柜]/.test(name)
      && (outbound || (!inbound && (!location || !journey.origin)))) return "gate";
  if (phase === "EXPORT") return null;
  if (/提重[箱柜]?|提[箱柜]? ?货(?!单)|提[箱柜]|提离|提走|已提|送货完成|派送完成|签收完成|已签收|\b(FULL|LADEN|CARGO|CONTAINER) (CONTAINER )?PICK(ED)? ?UP\b|\bPICK(ED)? ?UP BY (CONSIGNEE|CUSTOMER)\b|\bDELIVERED\b|\bDELIVERY (COMPLETE|COMPLETED|CONFIRMED|DONE|SUCCESSFUL)\b|\bCOLLECT(ED)?\b|\bRELEASED TO (CONSIGNEE|CUSTOMER)\b/.test(name)
      || (inbound && /提[箱柜]|提货|PICK(ED)? ?UP|DELIVERED/.test(name))
      || (/\bGATED? OUT\b/.test(name) && (inbound || loadStatus === "LADEN" || /DELIVERY|CONSIGNEE|FINAL HUB|IMPORT|FULL|LADEN/.test(name)))) {
    return "pickup";
  }
  return null;
}

function containerEvents(snapshot, containers, journey) {
  const id = (value) => key(value).replaceAll(" ", "");
  const movements = [...rows(snapshot.transportStatuses), ...rows(snapshot.events), ...rows(snapshot.route)];
  const numbers = new Set(containers.map((c) => id(c.number) || c));
  for (const event of movements) {
    if (id(event.containerNumber)) numbers.add(id(event.containerNumber));
  }
  const summarized = rows(snapshot.summary?.containers).reduce((sum, item) => {
    const quantity = Number(item.quantity ?? item.count ?? (item.containerNumber ? 1 : 0));
    return sum + (Number.isSafeInteger(quantity) && quantity > 0 ? quantity : 0);
  }, 0);
  const declared = Number(snapshot.summary?.containerCount?.declared ?? snapshot.containerCount ?? NaN);
  const total = Math.max(Number.isSafeInteger(declared) ? declared : 0, summarized, numbers.size);
  const gate = { count: 0, time: null };
  const pickup = { count: 0, time: null };
  const returned = { count: 0, time: null };
  const events = { gate, pickup, returned };
  const observed = new Map();
  const unconfirmed = new Map();
  let latestEvent = null;

  function record(event, number, fallbackTime) {
    if (!event) return;
    if (!milestoneEvidence(event)) {
      const name = eventName(event);
      if (!unconfirmed.has(name)) unconfirmed.set(name, new Set());
      unconfirmed.get(name).add(number);
      return;
    }
    const kind = eventKind(event, journey);
    if (!kind) return;
    if (!observed.has(kind)) observed.set(kind, new Set());
    const seen = observed.get(kind);
    const metric = events[kind];
    if (number) seen.add(number);
    metric.count = seen.size;
    const stamp = time(event.occurredAt, event.actualEventDateTime, event.actualTime,
      typeof event === "object" ? event.reportedTime : null, typeof event === "object" ? event.sourceTime : null,
      typeof event === "object" ? event.eventTime : null, typeof event === "object" ? event.dateTime : null, fallbackTime);
    if (stamp && (!metric.time || Date.parse(stamp) > Date.parse(metric.time))) metric.time = stamp;
    const displayName = text(event.name, event.eventName, event.event, event.status, event.description);
    if (stamp && displayName && (!latestEvent || Date.parse(stamp) > Date.parse(latestEvent.time))) {
      latestEvent = { name: displayName, time: stamp, location: text(event.location, event.eventLocation, event.city) };
    }
  }

  // A shipment-level event has no container identity. Never count it as another
  // box or infer that all boxes passed this milestone.
  const single = total === 1 ? numbers.values().next().value ?? "single" : null;
  for (const event of movements) {
    if (!actualEvidence(event) || event.occurredAt || event.actualEventDateTime || event.actualTime) {
      record(event, id(event.containerNumber) || single);
    }
  }
  for (const container of containers) {
    const number = id(container.number) || container;
    for (const event of rows(container.milestones)) record(event, number);
    record(container.currentMilestone, number);
  }
  for (const container of containers) {
    const number = id(container.number) || container;
    // A text-only copy in latestEvent must not upgrade a planned milestone.
    const latest = typeof container.latestEvent === "string"
      ? { name: container.latestEvent, location: container.currentLocation }
      : container.latestEvent;
    const conflicts = unconfirmed.get(eventName(latest));
    if (!conflicts?.has(number) && !conflicts?.has(null)) {
      record(latest, number, container.latestEventTime);
    }
  }
  const summary = snapshot.summary?.latestEvent || snapshot.tracking?.status;
  if (!unconfirmed.has(eventName(summary))) record(summary, single);
  for (const kind of observed.keys()) {
    if (!events[kind].count) events[kind].reported = true;
  }
  let stage = "pending";
  const consistent = !Number.isSafeInteger(declared) || (declared > 0 && declared === total);
  if (observed.has("returned")) {
    if (!returned.count) stage = "returnReported";
    else stage = consistent && returned.count === total ? "returned" : "partialReturn";
  } else if (observed.has("pickup")) {
    if (!pickup.count) stage = "pickupReported";
    else stage = consistent && pickup.count === total ? "picked" : "partialPickup";
  } else if (journey.arrival.actual) stage = "arrived";
  else if (journey.departure.actual) stage = "sailing";
  else if (journey.departure.estimated || observed.has("gate")) stage = "waiting";
  return { total, ...events, latestEvent, stage };
}

export function shipmentMilestones(snapshot) {
  const source = snapshot ?? {};
  const containers = rows(source.containers);
  const journey = seaJourney(source, containers);
  return { ...journey, ...containerEvents(source, containers, journey) };
}

// Keep transshipments in the activity feed, separate from the endpoints on the rail.
export function recentMovements(snapshot, labels, limit = 3) {
  const movements = new Map();
  function add(event) {
    if (!actualEvidence(event)) return;
    const name = text(event.name, event.eventName, event.event, event.status, event.description, event.locationType);
    const stamp = time(event.occurredAt, event.actualEventDateTime, event.actualTime, event.eventTime, event.dateTime);
    if (!name || !stamp) return;
    const location = text(event.location, event.eventLocation, event.city);
    const id = [stamp, key(location), key(name)].join("|");
    movements.set(id, { name, time: stamp, location });
  }
  add(snapshot.summary?.latestEvent);
  for (const group of [snapshot.route, snapshot.transportStatuses, snapshot.events]) {
    for (const event of rows(group)) add(event);
  }
  for (const box of rows(snapshot.containers)) {
    for (const event of rows(box.milestones)) add(event);
  }
  // A tracking.v1 summary may describe inland delivery. Its mirrored ATA/ATD
  // is the same event as the timed sea leg, not another call at the inland city.
  const journey = seaJourney(snapshot);
  for (const [field, endpoint, port, actual] of [
    ["actualDeparture", "origin", journey.origin, journey.departure.actual],
    ["actualArrival", "destination", journey.destination, journey.arrival.actual]
  ]) {
    const record = snapshot.keyTimes?.[field];
    if (!record?.time) continue;
    const mirrored = snapshot.schemaVersion === "tracking.v1" && port && record.time === actual &&
      key(record.location) === key(snapshot.summary?.[endpoint]?.name);
    const location = mirrored ? port : record.location;
    if (![...movements.values()].some(item =>
      item.time === record.time && key(item.location) === key(location))) {
      add({ ...record, location, name: labels[field], actualTime: record.time });
    }
  }
  return [...movements.values()].sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).slice(0, limit);
}
