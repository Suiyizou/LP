import { apiBaseCandidates } from "./apiClient.js";

const [apiBase] = apiBaseCandidates(import.meta.env.VITE_API_BASE_URL);
const api = `${apiBase}/public/sailing-schedules`;
const locationsByCode = /^[A-Z]{2}[A-Z0-9]{3}$/;

export function findPorts(term, signal) {
  return request("/ports", { q: term, pageSize: 20 }, signal);
}

export function findCarrierCities(term, signal) {
  return request("/ports", { q: term, source: "cosco" }, signal);
}

export function portIdentity(port) {
  return String(port?.locode || port?.code || port?.id || "").toUpperCase();
}

export function sailingPortLabel(port, locale) {
  const name = locale === "zh-CN" ? port.nameZh || port.localName || port.name : port.name;
  const code = port.code || port.locode;
  return code && name !== code ? `${name} (${code})` : name;
}

export function findSailings(query, page, signal, action) {
  const params = {
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    page,
    pageSize: 100
  };
  for (const field of ["origin", "destination"]) {
    const port = query[field];
    const city = port.coscoCity;
    const code = portIdentity(port);
    params[field] = locationsByCode.test(code) ? code : city?.name || port.id;
    // Prefer an exact DB ID when one is available to make the route unambiguous.
    if (!city && !port.id.startsWith("cosco:")) params[field] = port.id;
    if (city) {
      params[`${field}City`] = city.fullName;
      params[`${field}CityUuid`] = city.uuid;
    }
  }
  if (query.directOnly) params.direct = "true";
  if (action === "refresh" || action === "retry") params[action] = "true";
  return request("/search", params, signal);
}

async function request(path, params, signal) {
  const response = await fetch(`${api}${path}?${new URLSearchParams(params)}`, {
    headers: { Accept: "application/json" },
    credentials: "omit",
    signal
  });
  if (!response.ok) {
    throw Object.assign(new Error(`Schedule API ${response.status}`), { status: response.status });
  }
  const result = await response.json();
  if (!Array.isArray(result?.data)) throw new Error("Invalid schedule response");
  return result;
}
