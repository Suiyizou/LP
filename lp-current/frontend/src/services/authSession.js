import { identityView } from "./identityCenter.js";
// Only the app view revision is available to the UI. BFF credentials stay on the server.
function view() {
  const current = identityView();
  return current?.kind === "internal" ? current : null;
}
export function storedToken() {return view()?.version || "";}
export function storedUser() {return view()?.session.user || null;}
export function storedExpiresAt() {return view()?.session.expiresAt || "";}
export function saveSession() {}
export function saveStoredUser() {}
export function clearSession() {}
export function isSessionExpired() {return !view();}
export function authHeaders() {
  const token = storedToken();
  return token ? { "X-Auth-Token": token } : {};
}
export function getDeviceId() {return "";}
export function getDeviceName() {return "LP";}
