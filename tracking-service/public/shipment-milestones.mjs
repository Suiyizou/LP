const rows = (value) => Array.isArray(value) ? value.filter(Boolean) : [];
const text = (...values) => values.find((v) =>
  typeof v === "string" && v.trim() && !/^(N\/?A|—|-|NULL)$/i.test(v.trim()))?.trim() ?? "";
const key = (value) => text(value).normalize("NFKC").toUpperCase().replace(/[^A-Z0-9\p{Script=Han}]+/gu, " ").trim();

// Keep carrier-local timestamps intact. Neither elapsed time nor ETA proves an event.
function time(...values) {
  return values.map((v) => text(v)).find((v) => v && Number.isFinite(Date.parse(v))) ?? null;
}

function actualEvidence(event) {
  return event && event.actual !== false && event.estimated !== true &&
    !/^(REPORTED|ESTIMATED|PLANNED|SCHEDULED)$/.test(key(event.timeType)) &&
    !((event.reportedTime || event.estimatedAt) && !event.occurredAt && !event.actualTime) &&
    event.semanticKind !== "CARRIER_REPORTED";
}

export function seaJourney(snapshot = {}, containers = rows(snapshot.containers)) {
  const route = rows(snapshot.route);
  const load = route.find((n) => /^(FPOL|POL)$/.test(key(n.locationType)));
  const discharge = route.findLast((n) => /^(LPOD|POD)$/.test(key(n.locationType)));
  const legs = rows(snapshot.routingLegs);
  const sea = legs.filter((l) => /^(SEA|OCEAN|VESSEL|海运)$/.test(key(l.mode)));
  const sailings = rows(snapshot.sailingSchedule);
  // Manual records can omit the mode. Never substitute a truck or rail leg.
  const ocean = sea.length ? sea : sailings.length ? sailings : legs.filter((l) => !l.mode);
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
  const current = ocean.findLast((l) => (l.actualDeparture || l.atd) && l.vesselName)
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
    } else if (Math.max(legs.length, ocean.length) > 1) return null;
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
  const departure = {
    actual: time(legTime(first, first.actualDeparture || first.atd, times.actualDeparture, origin),
      !planned && actualEvidence(load) && load.actualTime,
      endpoint(times.actualDeparture, origin), endpoint(field("ATD"), origin)),
    estimated: time(first.estimatedDeparture, first.etd, times.estimatedDeparture?.time,
      load?.estimatedTime, field("ETD")?.value, extra("estimatedDeparture"))
  };
  const arrival = {
    actual: time(legTime(last, last.actualArrival || last.ata, times.actualArrival, destination),
      !planned && actualEvidence(discharge) && discharge.actualTime,
      endpoint(times.actualArrival, destination), single?.ataAtLastPod, endpoint(field("ATA"), destination)),
    estimated: time(last.estimatedArrival, last.eta, times.estimatedFinalArrival?.time,
      times.estimatedArrival?.time, discharge?.estimatedTime, single?.etaAtLastPod,
      field("ETA")?.value, extra("estimatedArrival"))
  };
  return {
    origin, destination, departure, arrival,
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
  if (!name || /\b(ESTIMATED|EXPECTED|PLANNED|SCHEDULED|PENDING|AWAITING|NOT|READY|AVAILABLE|DUE|CANCELLED|DEADLINE|APPOINTMENT|INSTRUCTIONS)\b|预计|计划|待|未|可提|截止|取消|提货单|预约|还空地点|还空期限/.test(name)) return null;
  if (/还空[箱柜]?|空[箱柜](已)?(退回|归还|返还)/.test(name)) return "returned";
  const loadStatus = key(event.loadStatus);
  if (loadStatus === "EMPTY" || /\b(EMPTY|MTY)\b|空[箱柜]/.test(name)) {
    if (/PICK(ED)? ?UP|GATED? OUT|提空/.test(name)) return null;
    return /\b(RETURNED|RETURN OF EMPTY|RETURN (COMPLETE|CONFIRMED)|DROP OFF|IN DEPOT|AT DEPOT)\b|^(EMPTY|MTY) (CONTAINER )?RETURN$/.test(name)
      ? "returned" : null;
  }
  const phase = key(text(event.oceanStage, event.eventStage, event.stage));
  const location = key(text(event.location, event.eventLocation, event.city));
  const inbound = phase === "IMPORT" || (location && location === key(journey.destination));
  const outbound = phase === "EXPORT" || (location && location === key(journey.origin));
  if (/TRANSSHIP|中转/.test(name + " " + phase)) return null;
  if (/\bGATED? IN\b|\b(FULL|LADEN) (CONTAINER )?RECEIVED\b|进场|进港|还重[箱柜]/.test(name)
      && (outbound || (!inbound && (!location || !journey.origin)))) return "gate";
  if (phase === "EXPORT") return null;
  if (/提重[箱柜]?|提[箱柜] 货|提货|\b(FULL|LADEN|CARGO) (CONTAINER )?PICK(ED)? ?UP\b/.test(name)
      || (inbound && /提[箱柜]|PICK(ED)? ?UP/.test(name))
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

  function record(event, number, fallbackTime) {
    if (!event) return;
    if (!actualEvidence(event)) {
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
    const stamp = time(event.occurredAt, event.actualEventDateTime, event.actualTime, fallbackTime);
    if (stamp && (!metric.time || Date.parse(stamp) > Date.parse(metric.time))) metric.time = stamp;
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
  return { total, ...events, stage };
}

export function shipmentMilestones(snapshot) {
  const source = snapshot ?? {};
  const containers = rows(source.containers);
  const journey = seaJourney(source, containers);
  return { ...journey, ...containerEvents(source, containers, journey) };
}

// Keep transshipments in the activity feed, separate from the endpoints on the rail.
export function recentMovements(snapshot, labels) {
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
  for (const field of ["actualDeparture", "actualArrival"]) {
    const record = snapshot.keyTimes?.[field];
    if (record?.time && ![...movements.values()].some(item =>
      item.time === record.time && key(item.location) === key(record.location))) {
      add({ ...record, name: labels[field], actualTime: record.time });
    }
  }
  return [...movements.values()].sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).slice(0, 3);
}
