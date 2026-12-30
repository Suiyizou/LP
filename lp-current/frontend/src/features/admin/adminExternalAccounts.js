import {
  createBusinessCustomer, updateBusinessCustomer, resetBusinessCustomerPassword,
  createOverseaAgentEmployee, updateOverseaAgent, resetOverseaAgentPassword, deleteOverseaAgent
} from "../../services/businessCustomerApi.js";

// Keep the two external contracts separate. Neither accepts a system role
// change. Customer codes and relationships are not sent on a status toggle.
export const externalAccounts = {
  save(id, form) {
    const { username, displayName, password, status, partyRole } = form;
    if (form.role === "CUSTOMER") {
      const profile = partyRole ? { displayName, partyRole } : { displayName };
      return id === ""
        ? createBusinessCustomer({ ...profile, username, password })
        : updateBusinessCustomer(id, { ...profile, status });
    }
    return id === ""
      ? createOverseaAgentEmployee({ username, displayName, password })
      : updateOverseaAgent(id, { displayName, status });
  },
  toggle(user, status) {
    return user.role === "CUSTOMER"
      ? updateBusinessCustomer(user.id, { status })
      : updateOverseaAgent(user.id, { status });
  },
  async reset(id, role) {
    if (role === "OVERSEA_AGENT") return resetOverseaAgentPassword(id);
    // Customer resets require an explicit password. Keep it only in the
    // existing one-time result dialog, never in logs or the notification.
    const random = crypto.getRandomValues(new Uint8Array(16));
    const temporaryPassword = "Lp9!" + Array.from(random, b => b.toString(16).padStart(2, "0")).join("");
    await resetBusinessCustomerPassword(id, temporaryPassword);
    return { temporaryPassword };
  },
  deleteAgent: deleteOverseaAgent
};
