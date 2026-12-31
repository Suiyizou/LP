// The admin APIs page employees and customer relationships separately. Filter
// after joining, so searching by a related name works across server pages.
export async function completePages(first, total, size, fetchPage, current) {
  if (!Number.isSafeInteger(size) || size < 1 || !Array.isArray(first)) throw Error("Invalid directory page");
  const rows = [...first];
  for (let page = 1; page * size < total && current(); page++) {
    const data = await fetchPage({ page, size });
    if (!Array.isArray(data?.items) || !data.items.length) throw Error("Incomplete directory");
    rows.push(...data.items);
  }
  return rows;
}

export function directoryRows(employees, customers, agents, identities = []) {
  const staff = new Map();
  const clients = new Map();
  function addStaff(user) {
    const key = "internal:" + user.id;
    staff.set(String(user.id), { ...staff.get(String(user.id)), ...user, key, related: new Set() });
  }
  employees.forEach(addStaff);
  for (const agent of agents) addStaff({ ...agent, role: "OVERSEA_AGENT" });
  for (const row of customers) {
    const key = "customer:" + row.customerId;
    if (!clients.has(key)) clients.set(key, {
      key, id: row.customerId, username: row.customerUsername, displayName: row.customerDisplayName,
      status: row.customerStatus, role: "CUSTOMER", partyRole: row.partyRole, clientCode: row.clientCode,
      source: row, related: new Set()
    });
    const client = clients.get(key);
    for (const prefix of ["business", "agent"]) {
      const id = row[prefix + "UserId"];
      const name = row[prefix + "DisplayName"] || row[prefix + "Username"];
      if (name) client.related.add(name);
      if (id != null) staff.get(String(id))?.related.add(client.displayName || client.username);
    }
  }
  // Platform relationships exclude disabled customers. The OIDC account
  // list includes them, so they remain discoverable and can be re-enabled.
  for (const account of identities) {
    if (account.role === "employee") {
      const user = staff.get(account.subject?.split(":")[1]);
      if (user && Array.isArray(account.assignedCustomers)) {
        account.assignedCustomers.forEach(name => user.related.add(name));
      }
    }
    if (account.role !== "customer" || !/^customer:[a-z0-9_-]+$/i.test(account.subject)) continue;
    const key = account.subject;
    if (clients.has(key)) continue;
    const id = key.slice("customer:".length);
    const { username, displayName, status } = account;
    clients.set(key, {
      key, id, username, displayName, status, role: "CUSTOMER", related: new Set(),
      source: { customerId: id, customerUsername: username, customerDisplayName: displayName, customerStatus: status }
    });
  }
  return [...staff.values(), ...clients.values()].map(row => ({
    ...row, related: [...row.related].filter(Boolean).join("、")
  }));
}

// A focused link never falls back to all rows on an unknown or ambiguous ID.
export function accountRows(rows, tab, account) {
  const role = tab === "customers" ? "CUSTOMER" : tab === "agents" ? "OVERSEA_AGENT" : null;
  if (!role || typeof account !== "string") return [];
  const matches = rows.filter(row => row.key === account && row.role === role);
  return matches.length === 1 ? matches : [];
}

export function filterDirectory(rows, query, role, status) {
  const needle = query.trim().toLowerCase();
  const roles = role === "staff" ? ["ADMIN", "BUSINESS", "OVERSEA_AGENT"]
    : role === "internal" ? ["ADMIN", "BUSINESS"] : [role];
  return rows.filter(row =>
    (!role || roles.includes(row.role)) &&
    (!status || status === row.status) &&
    [row.displayName, row.username, row.clientCode, row.related].some(value =>
      String(value || "").toLowerCase().includes(needle)));
}
