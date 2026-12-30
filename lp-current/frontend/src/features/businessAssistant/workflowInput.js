export { workflowAction, allocationInput, ticketInput, editInput } from "../../i18n/workflowRules.js";

export function reusableTickets(draft,rows=[]) {
  return draft.canReuse && draft.total===rows.length && rows.length<=20 &&
    rows.every(x=>x?.shipmentId) && new Set(rows.map(x=>x.shipmentId)).size===rows.length ? rows.slice() : [];
}

// Only an explicit equal-split instruction can supply a missing group size.
export function suggestedEach(draft,rows,tickets) {
  if (draft.inconsistent || draft.repeat) return "";
  if (draft.each) return draft.each;
  if (!draft.equal || !draft.customers || !rows.length || !tickets.length || tickets.length%rows.length ||
      (draft.total && draft.total!==tickets.length) || (draft.customers && draft.customers!==rows.length)) return "";
  return tickets.length/rows.length;
}

export function allocationProblem(draft,rows,tickets,each) {
  if (draft.issue) return draft.issue;
  if (!rows.length || rows.length>8) return "customerLimit";
  if (draft.customers && draft.customers!==rows.length) return "problem";
  const ids=rows.map(r=>r.id).filter(Boolean);
  if (ids.length!==new Set(ids).size) return "duplicate";
  if (rows.some(x=>!x.id&&!x.displayName?.trim())) return "needCustomers";
  if (!tickets.length) return "noAuto";
  if (draft.total && draft.total!==tickets.length) return "totalMismatch";
  if (!Number.isInteger(each) || each<1 || each>20) return "needEach";
  if (draft.each && draft.each!==each) return "eachMismatch";
  if (each*rows.length!==tickets.length) return "count";
  return "";
}

export function groupTickets(rows,tickets,each) {
  if (!rows.length || rows.length>8 || !tickets.length || tickets.length>20 ||
      !Number.isInteger(each) || each<1 || each*rows.length!==tickets.length) return null;
  const size=each;
  if (tickets.some(x=>!x?.shipmentId) || new Set(tickets.map(x=>x.shipmentId)).size!==tickets.length) return null;
  return rows.map((row,i)=>({
    ...(row.id ? {id:row.id} : {displayName:row.displayName.trim(), username:row.username.trim(),
        partyRole:row.partyRole,clientCode:row.clientCode.trim().toUpperCase()}),
    shipmentIds:tickets.slice(i*size,(i+1)*size).map(x=>x.shipmentId)
  }));
}


