import { identityView, startIdentity } from "./identityCenter.js";
function view() {
  const current = identityView();
  return current?.kind === "customer" ? current : null;
}
export function storedCustomerToken() {return view()?.version || "";}
export function storedCustomerSession() {return view()?.session || null;}
export function saveCustomerSession() {}
export function clearCustomerSession() {}
export function isCustomerSessionExpired() {return !view();}
export async function loginCustomer() {startIdentity({ customerEntry: true });}
