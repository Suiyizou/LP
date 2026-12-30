import { identityOrigin } from "./identityMode.js";
import { normalizeCustomerIdentity } from "./customerIdentity.js";
import { identityDestination, safeLoginTarget, verifiedView } from "./identityRouting.js";

// The auth service owns the HttpOnly session. Only the opaque, non-authorizing
// view revision is shared between tabs. User and role data stay in this page.
let identityIssue = null;
let notify;
export function observeIdentityIssue(listener) {
  notify = listener;
  listener(identityIssue);
  return () => { if (notify === listener) notify = undefined; };
}
const revisionKey = "lp-oidc-view";
const previousRealmKeys = ["cargo-planner-auth-token","cargo-planner-auth-user","cargo-planner-auth-expires-at",
                           "cargo-planner-customer-token","cargo-planner-customer-session"];
const attemptKey = "lp-oidc-started";
let active = null;
let pageVersion;
let checking;
let currentRoute;
let arrival = false;
let closed = false;
let checkingTimer;

function setIssue(status, detail = "") {
  if (closed) return;
  if (status === 409) closed = true;
  active = null;
  clearInterval(checkingTimer);
  identityIssue = { status, detail };
  notify?.(identityIssue);
  document.documentElement?.removeAttribute("data-session-paused");
}

function pageMatches() {
  if (closed || !pageVersion) return false;
  if (localStorage.getItem(revisionKey) !== pageVersion ||
      (history.state?.lpView && history.state.lpView !== pageVersion)) {
    setIssue(409);
    return false;
  }
  return !identityIssue && Boolean(active);
}

export function identityView() {
  return pageMatches() ? active : null;
}

// Never show shared legacy cargo drafts to a newly authenticated account.
// Capture this key at component setup so unmount handlers cannot write into
// a different user's workspace when the current session is invalidated.
export function draftKey(key) {
  const view = identityView();
  if (!view) throw Error("No verified LP session");
  return key + ":sso:" + view.kind + ":" + encodeURIComponent(view.subject);
}

export function canUse(key) {
  return identityView()?.permissions.includes(key) === true;
}

export function storeViewOnHistory() {
  if (pageMatches() && history.state && history.state.lpView !== active.version) {
    history.replaceState({ ...history.state, lpView: active.version }, "");
  }
}

function expired(status) {
  // An existing page must never silently take over an account from another
  // tab. A protected page can initiate only one fresh sign-in automatically.
  const startedAt = Number(sessionStorage.getItem(attemptKey) || 0);
  if (status === 401 && !active && !arrival && !history.state?.lpView &&
      Date.now() - startedAt > 60000 && !identityIssue) {
    startIdentity();
    return;
  }
  setIssue(status);
}

export function startIdentity({ customerEntry = false } = {}) {
  const previousView = pageVersion || history.state?.lpView;
  if (closed || (previousView && previousView !== localStorage.getItem(revisionKey))) {
    setIssue(409);
    return;
  }
  const target = customerEntry ? "/customer-workspace/shipments" : safeLoginTarget(currentRoute || {}, { resuming: Boolean(previousView) });
  sessionStorage.setItem(attemptKey, String(Date.now()));
  setIssue(401, "connecting");
  window.location.replace("/oidc/start?" + new URLSearchParams({ target }));
}

async function verify() {
  if (closed || (active && !pageMatches())) return;
  const initialVersion = localStorage.getItem(revisionKey);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch("/oidc/session", {
      cache: "no-store", credentials: "same-origin", redirect: "error",
      headers: { Accept: "application/json", ...(active ? {"X-LP-View":active.version} : {}) }, signal: controller.signal
    });
    if (!response.ok) {
      if ([401, 403, 409].includes(response.status)) expired(response.status);
      else setIssue(503);
      return;
    }
    const next = verifiedView(await response.json());
    if (closed || identityIssue) return;
    if ((active && (active.version !== next.version || active.subject !== next.subject ||
        active.role !== next.role)) || (history.state?.lpView && history.state.lpView !== next.version) ||
        (initialVersion !== localStorage.getItem(revisionKey) && localStorage.getItem(revisionKey) !== next.version)) {
      setIssue(409);
      return;
    }
    if (active && active.permissions.join(",") !== next.permissions.join(",")) {
      // Never retain state from a page that is no longer authorized. Do not
      // replay forms on automatic refresh or restore app data hidden by a grant.
      pausePage();
      closed = true;
      active = null;
      clearInterval(checkingTimer);
      window.location.replace("/workbenches");
      return;
    }
    if (next.kind === "customer") {
      next.session = normalizeCustomerIdentity(next.session);
      if (next.session.customer.passwordChangeRequired) {
        expired(401);
        return;
      }
    }
    if (!active) {
      // Never send legacy credentials into the new realm. Only clear them
      // after the server has confirmed this browser's current SSO session.
      for (const key of previousRealmKeys) localStorage.removeItem(key);
      document.cookie = "cargo_planner_auth_token=; Path=/; Max-Age=0; SameSite=Lax";
    }
    active = next;
    pageVersion = next.version;
    localStorage.setItem(revisionKey, next.version);
    sessionStorage.removeItem(attemptKey);
  } catch {
    setIssue(503);
  } finally {
    clearTimeout(timer);
  }
}

function recheck() {
  if (!checking) checking = verify().finally(() => { checking = undefined; });
  return checking;
}

export async function guardIdentity(route) {
  if (closed || identityIssue) return true;
  currentRoute = route;
  arrival = route.query.lpArrival === "1";
  await recheck();
  const view = identityView();
  if (Object.hasOwn(route.query, "lpArrival")) {
    const query = { ...route.query };
    delete query.lpArrival;
    return { path: route.path, query, hash: route.hash, replace: true };
  }
  if (!view) return true; // ApplicationEntry renders only the recovery UI.
  const destination = identityDestination(route, view);
  if (destination.status) {
    setIssue(destination.status, destination.detail);
    return true;
  }
  if (destination.path) return { path: destination.path, replace: true };
  return true;
}

function pausePage() {
  if (active) document.documentElement?.setAttribute("data-session-paused", "");
}

async function checkVisible() {
  if (!active) return;
  if (document.hidden) return pausePage();
  await recheck();
  if (!document.hidden) document.documentElement?.removeAttribute("data-session-paused");
}

export async function identityAction(action) {
  pageMatches();
  if (closed || !["switch", "logout", "profile"].includes(action)) return;
  if (action === "profile" && !active) return;
  if (active) {
    await recheck();
    if (!pageMatches()) return;
  }
  // The profile, account change and global logout pages belong to the issuer.
  window.location.assign(new URL("/identity/" + action + "?app=lp", identityOrigin).href);
}

export function installIdentityCenter() {
  // Ignore legacy browser sessions when this deployment uses the new identity
  // service. In particular no standalone password form may resume those tokens.
  const send = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), document.baseURI);
    const managed = ["/oidc/manage/users","/oidc/userinfo","/oidc/profile/email"].includes(url.pathname);
    if (url.origin !== location.origin || (!url.pathname.startsWith("/api/") && !managed))
      return send(input, init);
    const view = identityView();
    if (!view) throw new DOMException("Session unavailable", "AbortError");
    // Keep regular bodies (JSON, file and FormData uploads) intact. Passing
    // a Request as RequestInit would turn the body into a streaming upload,
    // which fails over HTTP/1.1. Rebuild only callers using Request objects.
    const source = input instanceof Request ? new Request(input, init) : null;
    const headers = new Headers(source?.headers || init?.headers);
    for (const key of ["X-Auth-Token", "X-Customer-Token"]) {
      const stamp = headers.get(key);
      if (stamp && (stamp !== view.version || (key === "X-Auth-Token") !== (view.kind === "internal")))
        throw new DOMException("Session changed", "AbortError");
      headers.delete(key);
    }
    headers.set("X-LP-View", view.version);
    const destination = managed ? url : new URL("/oidc" + url.pathname + url.search, location.origin);
    const options = source ? {
      method: source.method, signal: source.signal, cache: source.cache,
      keepalive: source.keepalive, mode: source.mode, referrerPolicy: source.referrerPolicy,
      body: source.body ? await source.blob() : undefined
    } : init;
    const response = await send(destination, {...options, headers, redirect:"error", credentials:"same-origin"});
    if (!pageMatches() || active.version !== view.version) throw new DOMException("Session changed", "AbortError");
    const status = response.headers.get("X-LP-Session-Status");
    if (status === "changed") setIssue(409);
    else if (status === "unavailable") setIssue(503);
    else if (status === "invalid" || response.status === 401) setIssue(response.status === 403 ? 403 : 401);
    else if ([403,409,503].includes(response.status)) void recheck();
    return response;
  };
  window.addEventListener("storage", (event) => {
    if (active && previousRealmKeys.includes(event.key) && event.newValue) {
      setIssue(409);
      return;
    }
    pageMatches();
  });
  for (const event of ["auth-expired", "customer-auth-expired"]) {
    window.addEventListener(event, () => {
      if (active && !identityIssue) setIssue(401);
    });
  }
  window.addEventListener("popstate", pageMatches, true);
  window.addEventListener("pagehide", pausePage);
  window.addEventListener("pageshow", checkVisible);
  window.addEventListener("focus", checkVisible);
  document.addEventListener("visibilitychange", checkVisible);
  checkingTimer = window.setInterval(checkVisible, 30000);
}
