import { draft, published, free, shipment, customer, termsFor } from "../../i18n/assistantPatterns.js";
export { isLookup } from "../../i18n/assistantPatterns.js";
import { shipmentOwnership, overseasAgent } from "./ownership.js";

const norm = value => String(value ?? "").normalize("NFKC").trim().toLowerCase();
const customerFields = c => [c?.displayName, c?.name, c?.username, c?.clientCode].map(norm).filter(Boolean);
const references = s => [s.reference, s.shipmentId, ...s.numbers].map(norm).filter(Boolean);
export function normalizeShipment(item, unknown = "") {
  const shipmentId = item.shipmentId || item.publicId || item.id;
  return {
    shipmentId,
    reference: item.referenceNo || item.displayNumber || item.bookingNumber || item.billOfLading || item.reference || shipmentId,
    numbers: [item.bookingNumber, item.masterBill, item.billOfLading, item.originalBillOfLading,
      item.forwarderJobNumber, item.clientPoNumber, ...String(item.containerNumber || "").split(/[\s,;/]+/)],
    carrier: item.carrier || item.carrierCode || "",
    status: item.trackingStatus || item.status || item.businessStatus || item.latestEventName || unknown,
    vesselVoyage: item.vesselVoyage || "",
    bindings: Array.isArray(item.boundCustomers) ? item.boundCustomers.filter(Boolean) : [],
    ...shipmentOwnership(item)
  };
}
export function normalizeCustomer(item) {
  return {
    id: item.id || item.publicId || item.customerId,
    name: item.displayName || item.name || item.username || item.id,
    clientCode: item.clientCode || item.client_code || "",
    partyRole: item.partyRole || item.party_role || "",
    username: item.username || "",
    ...overseasAgent(item),
    status: item.status || "ACTIVE"
  };
}

// Overview is bounded. A requested lookup follows stable server totals across all pages.
// Keep only the columns needed for matching, never the page's full tracking snapshots.
export async function readShipments(fetchPage, complete = false) {
  const seen = new Map();
  let total;
  for (let page = 1; complete || page <= 10; page++) {
    const response = await fetchPage({ page, pageSize: 100 });
    const rows = Array.isArray(response) ? response : response?.items ?? response?.rows;
    if (!Array.isArray(rows)) throw Error("Incomplete shipment page");
    if (response.total != null && Number.isFinite(+response.total)) {
      if (total != null && total !== +response.total) throw Error("Shipment list changed");
      total = +response.total;
    }
    for (const row of rows) {
      const id = row?.shipmentId || row?.publicId || row?.id;
      if (!id || seen.has(id)) throw Error("Unstable shipment page");
      const {snapshot, snapshotJson, ...summary} = row;
      seen.set(id, summary);
    }
    if (total != null && seen.size >= total) break;
    if (!rows.length || (total == null && rows.length < 100)) break;
    if (page === 10 && total == null) throw Error("Missing shipment count");
  }
  if (total != null && seen.size > total) throw Error("Invalid shipment count");
  return {items: [...seen.values()], total: total ?? seen.size};
}

export function lookup(raw, shipments, customers) {
  const text = norm(raw);
  const exactCustomer = customers.some(c => customerFields(c).includes(text));
  const exactRef = shipments.some(s => references(s).includes(text));
  const flags = exactCustomer || exactRef ? [] :
    [draft.test(text) && "DRAFT", published.test(text) && "PUBLISHED", free.test(text) && "FREE"].filter(Boolean);
  const terms = exactCustomer || exactRef ? [text] : termsFor(text);
  const byCustomer = exactCustomer || (!exactRef && !flags.length && !shipment.test(text) &&
    (customer.test(text) || customers.some(c => customerFields(c).some(x => x.includes(text)))));
  if (flags.length > 1 || (exactCustomer && exactRef)) return {ambiguous:true};
  if (!byCustomer && !exactRef && !flags.length && !shipment.test(text) && !/\d/.test(text)) return null;

  // Resolve identities before applying availability filters. Missing numbers must not become prefixes.
  const kind = byCustomer ? "customers" : "shipments";
  const filters = terms.map(term => {
    const clients = customers.some(c => customerFields(c).includes(term)) ||
      shipments.some(s => s.bindings.some(c => customerFields(c).includes(term)));
    const number = !byCustomer && shipments.some(s => references(s).includes(term));
    const exact = clients || /[0-9@_-]/.test(term);
    return {term, number, match: c => customerFields(c).some(label => exact ? label === term : label.includes(term))};
  });
  if (byCustomer) {
    const items = customers.filter(c => filters.every(f => f.match(c)));
    return {kind, items, duplicate: new Set(items.map(c => norm(c.name))).size < items.length};
  }
  const [state] = flags;
  const items = shipments.filter(s => {
    if (state === "FREE" && (s.bound || !s.knownOwnership)) return false;
    const requiresStatus = state === "PUBLISHED" || state === "DRAFT";
    const bindings = requiresStatus ? s.bindings.filter(c => c.publicationStatus === state) : s.bindings;
    if (requiresStatus && !bindings.length) return false;
    const related = [];
    for (const f of filters) {
      if (f.number) {
        if (!references(s).includes(f.term)) return false;
      } else if (![s.carrier,s.vesselVoyage,s.status].some(v => norm(v) === f.term)) {
        related.push(f);
      }
    }
    return !related.length || bindings.some(c => related.every(f => f.match(c)));
  });
  return {kind, items};
}

export function summarize(result, raw, copy, partial = false) {
  if (result?.ambiguous || !result) return {text: copy("clarifyLookup")};
  const {kind, items, duplicate} = result;
  const clients = kind === "customers";
  if (partial) return {text: copy("incompleteLookup")};
  if (!items.length) return {text: copy(clients ? "noCustomerFound" : "noShipmentFound", {query:raw})};
  const key = clients ? "customerFound" : "shipmentFound";
  const count = items.length, limit = 6;
  return {
    text: [copy(key,{count}), count > limit && copy("firstRows",{limit}), duplicate && copy("sameName")]
      .filter(Boolean).join(" "),
    block:{type:kind, items:items.slice(0,limit)}
  };
}
