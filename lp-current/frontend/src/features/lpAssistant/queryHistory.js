// Only replayable read intents and account-scoped digests of record IDs. Never persist free text,
// customer names, response bodies, write plans or confirmation handles.
export const topics = ["chipShipmentsPrompt","chipCustomersPrompt","chipPendingPrompt","chipAdvicePrompt",
  "draftSearch","unassignedSearch","publishedSearch","withinFree","withinDraft","withinPublished","withinNoAgent"];
const customScopes = ["savedShipments","savedCustomers"];
const keyFor = view => view?.subject && view.role && view.version && Array.isArray(view.permissions)
  ? "lp:read-history:v1:" + JSON.stringify([view.kind,view.subject,view.role,[...view.permissions].sort()]) : null;
export const scopeFor = view => keyFor(view) && JSON.stringify([keyFor(view),view.version]);
const safeId = id => typeof id === "string" && /^[a-zA-Z0-9._:-]{1,120}$/.test(id);
const digest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
async function recordDigest(view,kind,id) {
  const input = new TextEncoder().encode(JSON.stringify([keyFor(view),kind,String(id)]));
  const bytes = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",input));
  return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
}
export async function bookmarkScope(view,scope) {
  if (!keyFor(view) || !scope?.ids?.length || scope.ids.length>200 || !globalThis.crypto?.subtle)
    return {key:"privateQuestion"};
  const hashes = await Promise.all(scope.ids.map(id=>recordDigest(view,scope.kind,id)));
  return cleanTurn({key:scope.kind==="customers" ? "savedCustomers" : "savedShipments",hashes});
}
// Build at most one index per resource type per refresh. Only rows returned by
// the authenticated service are ever eligible for matching.
export async function indexVisible(view,kind,items) {
  if (!keyFor(view) || !globalThis.crypto?.subtle) throw Error("Read history unavailable");
  const index = new Map(), {ids} = makeScope(kind,items);
  for (let offset=0;offset<ids.length;offset+=128) {
    await Promise.all(ids.slice(offset,offset+128).map(async id=>{
      index.set(await recordDigest(view,kind,id),id);
    }));
  }
  return index;
}
export function cleanTurn(turn) {
  if (topics.includes(turn?.key)) return {key:turn.key};
  if (customScopes.includes(turn?.key) && Array.isArray(turn.hashes) &&
      turn.hashes.length && turn.hashes.length <= 200 && turn.hashes.every(digest))
    return {key:turn.key,hashes:[...new Set(turn.hashes)]};
  return {key:"privateQuestion"};
}
function sanitize(rows, now) {
  if (!Array.isArray(rows)) return [];
  return rows.filter(r => safeId(r?.id) && Number.isSafeInteger(r.at) && r.at <= now &&
    now-r.at < 30*86400000 && Array.isArray(r.turns) && r.turns.length).slice(0,20)
    .map(r => ({id:r.id,at:r.at,turns:r.turns.slice(-20).map(cleanTurn)}));
}
export function readHistory(view, storage, now = Date.now()) {
  try {
    const key = keyFor(view);
    if (!key) return [];
    const db = storage ?? window.localStorage;
    const raw = JSON.parse(db.getItem(key));
    const rows = sanitize(raw, now);
    if (Array.isArray(raw) && raw.length !== rows.length) saveHistory(view,rows,db,now);
    return rows;
  } catch { return []; }
}
export function saveHistory(view, rows, storage, now = Date.now()) {
  try {
    const key = keyFor(view);
    if (!key) return false;
    const db = storage ?? window.localStorage;
    const data = sanitize(rows, now);
    if (data.length) db.setItem(key,JSON.stringify(data));
    else db.removeItem(key);
    return true;
  } catch { return false; }
}
const subsets = {
  withinFree: {kind:"shipments", match:s => s.knownOwnership && !s.bound},
  withinDraft: {kind:"shipments", match:s => s.bindings.some(b => b.publicationStatus === "DRAFT")},
  withinPublished: {kind:"shipments", match:s => s.bindings.some(b => b.publicationStatus === "PUBLISHED")},
  withinNoAgent: {kind:"customers", match:c => !c.hasAgent && ["SHIPPER","CONSIGNEE"].includes(c.partyRole.toUpperCase())}
};
export const isSubset = key => Object.hasOwn(subsets,key);
export function makeScope(kind, items) {
  return {kind,ids:items.map(i => String(kind==="shipments" ? i.shipmentId : i.id))};
}
export function resolveScope(scope, shipments, customers, filter) {
  if (!scope?.ids?.length || !["shipments","customers"].includes(scope.kind)) return null;
  const {kind,ids} = scope;
  const rule = filter && isSubset(filter) ? subsets[filter] : null;
  if (filter && rule?.kind !== kind) return null;
  const allowed = new Set(ids);
  const items = (kind === "shipments" ? shipments : customers).filter(i =>
    allowed.has(String(kind === "shipments" ? i.shipmentId : i.id)) && (!rule || rule.match(i)));
  return {kind,items,duplicate:kind==="customers" && new Set(items.map(c=>String(c.name ?? "").toLowerCase())).size < items.length};
}
// Count all matches, including those beyond the six preview rows. A partially
// published shipment belongs to both the draft and published subsets.
export function breakdown(kind,items) {
  return Object.entries(subsets).filter(([,rule])=>rule.kind===kind)
    .map(([key,rule])=>({key,count:items.filter(rule.match).length}));
}
