import { noteInput } from "../../i18n/copilotChange.js";

export class ChangeError extends Error {}
function requireCondition(valid, code = "stale") {
  if (!valid) throw new ChangeError(code);
}

const actions = ["note", "publish", "unpublish", "handover"];
const roles = ["SHIPPER", "CONSIGNEE"];
const userId = value => Number.isSafeInteger(Number(value)) && Number(value) > 0;
export function canManageCustomers(view) {
  const user = view?.session?.user;
  return Boolean(view?.kind === "internal" && view.subject && view.version && userId(user?.id) &&
    user.role === view.role && ["BUSINESS", "ADMIN"].includes(user.role) &&
    user.status === "ACTIVE" && view.permissions?.includes("business"));
}
export function canChange(view, action) {
  return canManageCustomers(view) && actions.includes(action) &&
    (action !== "handover" || view.role === "BUSINESS");
}

export function eligibleCustomers(view, rows) {
  return rows.filter(c => c?.id && c.status === "ACTIVE" && roles.includes(c.partyRole) &&
    (view.role === "ADMIN" || String(c.responsibleAgentId) === String(view.session.user.id)));
}

export function candidateRows(job, bound) {
  const rows = job.rows || [];
  // Ordinals only refer to an actual list. Without one the user must choose a bound ticket.
  if (!rows.length) return bound;
  const fixed = job.index != null;
  if (fixed && (!Number.isInteger(job.index) || !rows[job.index]?.shipmentId)) return [];
  const byId = new Map(bound.map(x => [x.shipmentId, x]));
  return (fixed ? [rows[job.index]] : rows).flatMap(ticket => {
    const match = byId.get(ticket.shipmentId);
    return match && (!ticket.referenceNo || match.referenceNo === ticket.referenceNo) &&
      (!ticket.carrier || match.carrier === ticket.carrier) ? [match] : [];
  });
}

export function noteDraft(command) {
  const { text, replace } = noteInput(String(command || ""));
  return { text, append: !replace };
}

export function eligibleAgents(view, rows) {
  return rows.filter(agent => agent.status === "ACTIVE" && agent.current === false &&
    userId(agent.id) && Number(view.session.user.id) !== Number(agent.id));
}

export function checkPending(page, id) {
  // A direct handover supersedes any pending request containing this customer.
  // Do not accidentally close a separate multi-customer decision.
  requireCondition(Array.isArray(page?.items) && page.total === page.items.length &&
    page.items.every(r => Array.isArray(r.customerIds) && r.customerIds.length &&
      !r.customerIds.includes(id)), "pending");
}

export function createChange(view, job, data, form) {
  const { action } = job;
  requireCondition(canChange(view, action), "denied");
  const customer = eligibleCustomers(view, data.clients).find(x => x.id === form.customerId);
  requireCondition(customer && (!job.customer || job.customer.id === customer.id), "pickCustomer");
  const plan = {
    action, customerId: customer.id, name: customer.displayName, username: customer.username,
    code: customer.clientCode, ownerId: customer.responsibleAgentId, role: customer.partyRole,
    owner: customer.responsibleAgentDisplayName || view.session.user.displayName
  };
  if (action === "handover") {
    checkPending(data.pending, customer.id);
    const agent = eligibleAgents(view, data.agents).find(x => String(x.id) === String(form.agentId));
    requireCondition(agent && Number(agent.id) !== Number(plan.ownerId), "pickAgent");
    const reason = form.reason.trim();
    requireCondition(reason && reason.length <= 500, "reasonRequired");
    const ids = data.bound.map(x => x.shipmentId).sort();
    requireCondition(ids.every(Boolean) && ids.length === new Set(ids).size && ids.length === customer.shipmentCount);
    return { ...plan, agentId: Number(agent.id), agent: agent.displayName, agentLogin: agent.username, reason, ids };
  }
  const row = candidateRows(job, data.bound).find(x => x.shipmentId && x.shipmentId === form.shipmentId);
  requireCondition(row, "pickTicket");
  requireCondition(["DRAFT", "PUBLISHED"].includes(row.publicationStatus));
  const target = {
    ...plan, shipmentId: row.shipmentId, referenceNo: row.referenceNo, carrier: row.carrier,
    assignedAt: row.assignedAt, updatedAt: row.updatedAt, publishedAt: row.publishedAt,
    previous: row.publicationStatus
  };
  if (action === "note") {
    const before = row.note ?? "";
    const text = form.text.trim();
    requireCondition(text.length, "noteRequired");
    const note = form.append && before.trim() ? before.trim() + "\n" + text : text;
    requireCondition(note.length <= 2000, "tooLong");
    requireCondition(before.trim() !== note, "unchanged");
    return { ...target, before, note, append: form.append };
  }
  const published = action === "publish";
  requireCondition((row.publicationStatus === "PUBLISHED") !== published, "unchanged");
  return { ...target, published };
}

function assertHandover(result,plan) {
  requireCondition(result?.status === "APPROVED" && result.requestId &&
    result.customerCount === 1 && result.customerIds?.length === 1 &&
    result.customerIds[0] === plan.customerId && result.shipmentCount === plan.ids.length &&
    String(result.sourceBusinessUserId) === String(plan.ownerId) &&
    Number(result.targetBusinessUserId) === plan.agentId, "unknown");
}
async function write(api, plan) {
  const { action, customerId, shipmentId } = plan;
  if (action === "note") {
    const result = await api.updateBusinessShipmentNote(shipmentId, plan.note);
    requireCondition(result?.shipmentId === shipmentId && result.note === plan.note, "unknown");
  } else if (action === "handover") {
    const result = await api.handoverBusinessCustomers({
      customerIds: [customerId], targetBusinessUserId: plan.agentId, reason: plan.reason
    });
    assertHandover(result,plan);
    return result.requestId;
  } else {
    const result = await api.setBusinessShipmentPublication(customerId, shipmentId, plan.published);
    requireCondition(result?.shipmentId === shipmentId &&
      result.publicationStatus === (plan.published ? "PUBLISHED" : "DRAFT"), "unknown");
  }
}

// Do not treat an echoed request as verification. Read the new binding through
// the ordinary scoped API, or the immutable decision if ownership transferred.
async function readBack(api,plan,requestId) {
  if (plan.action === "handover") {
    const saved=await api.fetchBusinessHandoverRequest(requestId);
    assertHandover(saved,plan);
    requireCondition(saved.requestId===requestId && saved.reason===plan.reason,"unknown");
    return {requestId,shipmentCount:saved.shipmentCount};
  }
  const page=await api.fetchBusinessCustomerShipments(plan.customerId);
  const matches=page?.items?.filter(row=>row.shipmentId===plan.shipmentId);
  requireCondition(matches?.length===1 && page.items.length===page.total,"unknown");
  const saved=matches[0];
  requireCondition(saved.referenceNo===plan.referenceNo && saved.carrier===plan.carrier,"unknown");
  if (plan.action==="note") {
    requireCondition(saved.note===plan.note && saved.publicationStatus===plan.previous,"unknown");
    return {updatedAt:saved.updatedAt};
  }
  requireCondition(saved.publicationStatus===(plan.published?"PUBLISHED":"DRAFT"),"unknown");
  const access=await api.visibility(plan.customerId);
  const entry=access?.items?.filter(item=>item.shipmentId===plan.shipmentId);
  requireCondition(access?.customerId===plan.customerId && entry?.length===1 &&
    entry[0].publicationStatus===saved.publicationStatus &&
    entry[0].visible===Boolean(plan.published&&access.active&&access.trackingMenu),"unknown");
  return {visible:entry[0].visible,updatedAt:saved.publishedAt};
}

const pendingWrites = new Set();

// The review belongs to one live card. A failed acknowledgement never enables blind retry.
// The existing endpoints do not support ETags, so compare fresh data immediately before writing.
export async function commitChange({ plan, checked, current, refresh, state, api }) {
  const keys = ["customer:" + plan.customerId];
  if (plan.shipmentId) keys.push("shipment:" + plan.shipmentId);
  requireCondition(checked && current(), "denied");
  requireCondition(!state.attempted && !keys.some(key => pendingWrites.has(key)), "busy");
  keys.forEach(key => pendingWrites.add(key));
  try {
    const latest = await refresh();
    requireCondition(current() && !state.attempted && JSON.stringify(plan) === JSON.stringify(latest));
    state.attempted = true;
    const requestId=await write(api, latest);
    state.acknowledged=true;
    requireCondition(current(),"unknown");
    const receipt=await readBack(api,latest,requestId);
    requireCondition(current(),"unknown");
    state.receipt=receipt;
    state.done = true;
  } finally {
    keys.forEach(key => pendingWrites.delete(key));
  }
}

