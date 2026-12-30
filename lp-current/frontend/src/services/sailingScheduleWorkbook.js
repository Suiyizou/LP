import {
  formatCarrier, formatPort, formatVoyage, routeMode, scheduleGroups, scheduleTime
} from "../utils/sailingScheduleResults.js";

const beijingTimeFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23"
});

function excelDate(value, timeKnown = true) {
  const publishedTime = scheduleTime(value, timeKnown);
  if (!publishedTime) return null;
  const hasTime = publishedTime.length > 10;
  const seconds = hasTime && /:\d{2}$/.test(value.slice(0, 19)) && value.length >= 19
    ? value.slice(17, 19)
    : "00";
  const civilTime = hasTime ? `${publishedTime.replace(" ", "T")}:${seconds}Z` : `${publishedTime}T00:00:00Z`;
  const serial = Date.parse(civilTime) / 86_400_000 + 25_569;
  if (!Number.isFinite(serial)) return null;
  return { t: "n", v: serial, z: hasTime ? "yyyy-mm-dd hh:mm" : "yyyy-mm-dd" };
}

function fetchedTime(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return null;
  const result = excelDate(beijingTimeFormat.format(new Date(value)));
  if (result) result.z = "yyyy-mm-dd hh:mm:ss";
  return result;
}

function routingLabel(mode, copy) {
  return { direct: copy.direct, transfer: copy.transfer, unknown: copy.unknownRouting }[mode];
}

function prettyFieldWidth(value) {
  const display = value && typeof value === "object" ? "yyyy-mm-dd hh:mm:ss" : String(value ?? "");
  return Math.max(...display.split("\n").map((line) =>
    [...line].reduce((width, char) => width + (char.charCodeAt(0) > 255 ? 2 : 1), 0)));
}

function appendSheet(XLSX, book, name, headers, rows) {
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  sheet["!cols"] = headers.map((label, index) => ({
    wch: Math.min(36, rows.reduce((width, row) => Math.max(width, prettyFieldWidth(row[index]) + 2),
      Math.max(10, prettyFieldWidth(label) + 2)))
  }));
  sheet["!autofilter"] = { ref: XLSX.utils.encode_range({
    s: { r: 0, c: 0 }, e: { r: rows.length, c: headers.length - 1 }
  }) };
  XLSX.utils.book_append_sheet(book, sheet, name);
}

export function createSailingScheduleWorkbook(XLSX, schedules, copy) {
  const book = XLSX.utils.book_new();
  const detailHeaders = [
    copy.carrier, copy.origin, copy.originCode, copy.destination, copy.destinationCode,
    copy.vessel, copy.voyage, copy.service, copy.departure, copy.arrival, copy.transitDays,
    copy.routing, copy.stops, copy.loadingTerminal, copy.destinationTerminal,
    copy.cutoff, copy.siCutoff, copy.cargoNature, copy.availableTime, copy.dataTime, copy.source,
    copy.transferPorts, copy.transferArrival, copy.transferDeparture, copy.nextVesselVoyage, copy.transitBasis
  ];
  const detailRows = [];
  const transferRows = [];
  for (const [index, row] of schedules.entries()) {
    const transfers = row.transitPorts || [];
    const times = (key) => transfers.map((port) => scheduleTime(port[key])).join("\n");
    detailRows.push([
      formatCarrier(row), row.originPort, row.originPortCode, row.destinationPort, row.destinationPortCode,
      row.vesselName, row.voyageNumber, row.serviceName || row.routeName,
      excelDate(row.etd, row.etdTimeKnown !== false), excelDate(row.eta, row.etaTimeKnown !== false), row.transitDays,
      row.direct == null ? null : routingLabel(routeMode(row), copy), row.stopCount, row.terminal, row.destinationTerminal,
      excelDate(row.cutOffTime, row.source !== "OOCL_LIVE_QUERY"), excelDate(row.siCutOffTime), row.cargoNature,
      excelDate(row.availableTime), fetchedTime(row.lastUpdated), row.sourceDescription || row.source,
      transfers.map((port) => formatPort(port.portName, port.portCode)).join(" → "),
      times("arrivalTime"), times("departureTime"),
      transfers.map((port) => formatVoyage({ vesselName: port.nextVesselName, voyageNumber: port.nextVoyageNumber })).join("\n"),
      row.transitDays == null ? null : row.transitDaysBasis
    ]);
    for (const [sequence, port] of transfers.entries()) {
      transferRows.push([
        index + 1, formatCarrier(row), row.vesselName, row.voyageNumber, sequence + 1,
        port.portName, port.portCode, excelDate(port.arrivalTime), excelDate(port.departureTime),
        port.nextVesselName, port.nextVoyageNumber, port.terminal
      ]);
    }
  }
  appendSheet(XLSX, book, copy.sheets[0], detailHeaders, detailRows);
  appendSheet(XLSX, book, copy.sheets[1], [
    copy.rowNumber, copy.carrier, copy.vessel, copy.voyage, copy.transferOrder, copy.transferPort,
    copy.portCode, copy.transferArrival, copy.transferDeparture, copy.nextVessel, copy.nextVoyage, copy.terminal
  ], transferRows);
  const headers = [copy.routing, copy.carrier, copy.service, copy.scheduleCount, copy.departures, copy.minDays, copy.maxDays];
  const summaryRow = (group) => [
    routingLabel(group.routing, copy), group.carrier, group.service, group.count,
    group.dates.join(", "), group.min, group.max
  ];
  appendSheet(XLSX, book, copy.sheets[2], headers, scheduleGroups(schedules).map(summaryRow));
  appendSheet(XLSX, book, copy.sheets[3], [copy.weekday, ...headers],
    scheduleGroups(schedules, true).map((group) => [copy.weekdays[group.weekday] || copy.unknownDate, ...summaryRow(group)]));
  return book;
}
