export const missingScheduleValue = "—";

export function scheduleDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(value)) return "";
  const date = value.slice(0, 10);
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date) ? date : "";
}

export function scheduleTime(value, timeKnown = true) {
  const date = scheduleDate(value);
  if (!date) return "";
  return timeKnown && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value)
    ? `${date} ${value.slice(11, 16)}`
    : date;
}

export function formatCarrier(row) {
  return row.carrier || row.carrierCode || "";
}

export function formatVoyage(row) {
  return [row.vesselName, row.voyageNumber].filter(Boolean).join(" / ");
}

export function formatPort(name, code) {
  if (!name || name === code) return code || name || "";
  return code ? `${name} (${code})` : name;
}

export function routeMode(row) {
  if (row.direct === true) return "direct";
  if (row.direct === false) return "transfer";
  return "unknown";
}

export function defaultScheduleFilters() {
  return {
    carriers: [],
    routing: "",
    stops: "",
    departure: "",
    transitDays: "",
    service: "",
    vessel: "",
    terminal: "",
    favorites: false
  };
}

function includesText(value, filter) {
  return !filter || (value ?? "").toLowerCase().includes(filter);
}

export function filterSchedules(rows, filters, favorites) {
  const service = filters.service.trim().toLowerCase();
  const vessel = filters.vessel.trim().toLowerCase();
  const terminal = filters.terminal.trim().toLowerCase();
  const range = (filters.transitDays || "").split("-").map(Number);
  return rows.filter((row) => {
    if (filters.carriers.length && !filters.carriers.includes(formatCarrier(row))) return false;
    if (filters.routing && routeMode(row) !== filters.routing) return false;
    if (filters.stops && (!Number.isFinite(row.stopCount) || String(Math.min(row.stopCount, 2)) !== filters.stops)) return false;
    if (filters.departure && scheduleDate(row.etd) < filters.departure) return false;
    if (filters.transitDays && (!Number.isFinite(row.transitDays)
      || row.transitDays < range[0] || row.transitDays > range[1])) return false;
    if (!includesText(row.serviceName || row.routeName, service) || !includesText(row.vesselName, vessel)) return false;
    if (terminal) {
      const terminals = [row.terminal, row.destinationTerminal, ...(row.transitPorts || []).map((port) => port.terminal)];
      if (!terminals.some((name) => includesText(name, terminal))) return false;
    }
    return !filters.favorites || favorites.has(row.id);
  });
}

export function sortSchedules(rows, sort) {
  const last = "9999";
  const numberLast = Number.MAX_SAFE_INTEGER;
  const departure = (first, second) => (first.etd || last).localeCompare(second.etd || last);
  const arrival = (first, second) => (first.eta || last).localeCompare(second.eta || last);
  const transit = (first, second) => (first.transitDays ?? numberLast) - (second.transitDays ?? numberLast);
  const stops = (first, second) => (first.stopCount ?? numberLast) - (second.stopCount ?? numberLast);
  const order = {
    arrival,
    transit,
    stops: (first, second) => stops(first, second) || transit(first, second)
  };
  return [...rows].sort((first, second) =>
    (order[sort]?.(first, second) ?? 0)
    || departure(first, second) || arrival(first, second)
    || formatCarrier(first).localeCompare(formatCarrier(second))
    || String(first.id).localeCompare(String(second.id))
  );
}

export function scheduleGroups(rows, byWeekday = false) {
  const groups = new Map();
  for (const row of rows) {
    const date = scheduleDate(row.etd);
    const weekday = byWeekday && date ? (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7 : -1;
    const carrier = formatCarrier(row);
    const service = row.serviceName || row.routeName || "";
    const routing = routeMode(row);
    const key = JSON.stringify([routing, weekday, carrier, service]);
    const group = groups.get(key) || { key, routing, weekday, carrier, service, dates: new Set(), count: 0, min: null, max: null };
    if (date) group.dates.add(date);
    group.count += 1;
    if (Number.isFinite(row.transitDays)) {
      group.min = Math.min(group.min ?? row.transitDays, row.transitDays);
      group.max = Math.max(group.max ?? row.transitDays, row.transitDays);
    }
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({ ...group, dates: [...group.dates].sort() }))
    .sort((first, second) => routingOrder(first.routing) - routingOrder(second.routing)
      || weekdayOrder(first.weekday) - weekdayOrder(second.weekday)
      || first.carrier.localeCompare(second.carrier)
      || first.service.localeCompare(second.service));
}

function routingOrder(mode) {
  return ["direct", "transfer", "unknown"].indexOf(mode);
}

function weekdayOrder(day) {
  return day === -1 ? 7 : day;
}
