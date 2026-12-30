// Publication belongs to a customer binding. Never infer it from tracking status.
const text = (items) => [...new Set(items.filter(Boolean))].join(" / ");

export function shipmentOwnership(row) {
  const bindings = Array.isArray(row?.boundCustomers) ? row.boundCustomers.filter(Boolean) : [];
  const participants = row?.participants ?? row?.boundUsers ?? [];
  const agents = Array.isArray(participants)
    ? participants.filter((p) => (p?.bindingRole || p?.accountRole) === "OVERSEA_AGENT")
    : [];
  const names = text(bindings.map((b) => b.displayName || b.username || b.clientCode));
  const knownOwnership = Array.isArray(row?.boundCustomers) || (row?.customerCount != null &&
    Number.isInteger(Number(row.customerCount)) && Number(row.customerCount) >= 0);
  const customer = knownOwnership ? names : row?.customerDisplayName || row?.customerName ||
    row?.customer?.displayName || row?.customerLabel || row?.clientName || "";
  const states = new Set(bindings.map((b) => b.publicationStatus));
  const status = states.size === 1 ? bindings[0]?.publicationStatus : null;
  return {
    customer,
    knownOwnership,
    bound: Boolean(bindings.length || Number(row?.customerCount) > 0 || customer),
    publication: ["PUBLISHED", "DRAFT"].includes(status) ? status :
      states.has("PUBLISHED") && states.has("DRAFT") ? "MIXED" : "",
    customerClientCode: text(bindings.map((b) => b.clientCode)) ||
      row?.customerClientCode || row?.clientCode || row?.clientNo || "",
    customerAgent: text(agents.map((agent) => agent.displayName || agent.username)) ||
      row?.customerAgentDisplayName || row?.overseaAgentDisplayName || row?.agentDisplayName || "",
    accountNames: text(bindings.map((b) => b.username))
  };
}

export function overseasAgent(row) {
  return {
    agent: row?.overseaAgentDisplayName || row?.overseaAgentUsername || "",
    hasAgent: Boolean(row?.overseaAgentUserId || row?.overseaAgentDisplayName || row?.overseaAgentUsername)
  };
}

