import { lookup, readShipments } from "./lookup.js";

// Only the adapters below know the transport. A message never supplies a method, URL,
// approval flag or business ID. All write inputs originate from an explicit selection.
const ensure = condition => {
  if (!condition) throw new Error("ASSISTANT_TOOL_INVALID");
};
const identifier = value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(value);
const exactKeys = (obj, keys) => obj != null && Object.keys(obj).length === keys.length &&
  keys.every(key => Object.hasOwn(obj, key));
export const readTools = Object.freeze({
  shipments: (fetchPage, complete) => readShipments(fetchPage, complete),
  async customers(fetchDirectory) {
    const data = await fetchDirectory();
    ensure(Array.isArray(data?.items) && (data.total == null || data.total === data.items.length));
    const ids = data.items.map(c => c?.id);
    ensure(ids.every(identifier) && new Set(ids).size === ids.length);
    return data;
  },
  query(text, shipments, customers) {
    ensure(typeof text === "string" && text.trim() && text.length <= 800 &&
      Array.isArray(shipments) && Array.isArray(customers));
    const answer = lookup(text, shipments, customers);
    if (!answer || answer.ambiguous) return answer;
    ensure(["shipments","customers"].includes(answer.kind));
    return answer;
  }
});

export function allocationTools(api) {
  // A ticket list from another component, a stale preview, or a typed "confirm" has no authority.
  let active = null;
  function take(preview) {
    ensure(active && preview === active);
    const current = active;
    active = null;
    return current;
  }
  async function commit(preview, approved, operation) {
    ensure(approved === true && preview?.operation === operation);
    const current = take(preview);
    ensure(Number.isFinite(current.expiresAt) && Date.now() < current.expiresAt);
    const {items,publish,proof} = current;
    const result = await api.confirm({items,publish,proof,operation,approved:true});
    ensure(Array.isArray(result?.receipts) && result.receipts.length===items.length &&
      result.receipts.every((row,i)=>row.shipmentId===items[i].shipmentId && row.customerId===items[i].customerId &&
        row.publicationStatus===(publish?"PUBLISHED":"DRAFT")) &&
      result.atomic === true && result.publish === publish && result.total === items.length &&
      result.customerCount === new Set(items.map(x=>x.customerId)).size &&
      result.visibleCount === (publish ? items.length : 0) &&
      result.assigned === current.rows.filter(x=>x.previous==="NEW").length);
    return result;
  }
  return Object.freeze({
    async interpret(text, count, clients) {
      ensure(typeof text === "string" && text.trim() && text.length <= 500);
      ensure(Number.isInteger(count) && Number.isInteger(clients) &&
        count >= clients && count <= 20 && clients >= 1 && clients <= 8);
      const result = await api.interpret(text,count,clients);
      ensure(Array.isArray(result?.assignments));
      if (!result.assignments.length) return result;
      const a = result.assignments;
      ensure(result.source === "rules" && a.length === count &&
        a.every((x,i)=>x.ticket===i+1 && Number.isInteger(x.customer) && x.customer>=1 && x.customer<=clients) &&
        new Set(a.map(x=>x.customer)).size===clients);
      return result;
    },
    async preview(request) {
      ensure(!active && exactKeys(request,["items","publish"]) && typeof request.publish === "boolean");
      const {publish} = request;
      ensure(Array.isArray(request.items) && request.items.length >= 1 && request.items.length <= 20);
      const items=Object.freeze(request.items.map(item=>{
        ensure(exactKeys(item,["shipmentId","customerId"]) && identifier(item.shipmentId) && identifier(item.customerId));
        return Object.freeze({...item});
      }));
      ensure(new Set(items.map(x=>x.shipmentId.toLowerCase())).size === items.length &&
        new Set(items.map(x=>x.customerId)).size <= 8);
      const result=await api.preview({items,publish});
      const operation=publish?"PUBLISH":"SAVE_DRAFT";
      ensure(!active && result?.operation === operation && result.publish === publish && identifier(result.proof) &&
        Number.isFinite(result.expiresAt) && result.expiresAt>Date.now() &&
        Array.isArray(result.rows) && result.rows.length===items.length);
      const rows=Object.freeze(result.rows.map((row,i)=>{
        ensure(row.shipmentId===items[i].shipmentId && row.customerId===items[i].customerId &&
          row.username && row.referenceNo && (row.previous==="NEW" || (publish && row.previous==="DRAFT")));
        return Object.freeze({...row});
      }));
      active=Object.freeze({proof:result.proof,operation,publish,items,rows,expiresAt:result.expiresAt});
      return active;
    },
    cancel: preview => api.cancel({proof:take(preview).proof}),
    saveDraft: (preview,approved) => commit(preview,approved,"SAVE_DRAFT"),
    publish: (preview,approved) => commit(preview,approved,"PUBLISH")
  });
}
