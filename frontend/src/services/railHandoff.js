import { isSessionExpired, storedToken, storedUser } from "./authSession.js";

// Keep the copy in this tab's JS context only. Never read or update the sea planner's saved draft.
let pending = null;

function identity(user) {
  if (!user?.id && !user?.username) return "";
  return JSON.stringify([user.id ?? "", user.memberId ?? "", user.username ?? "", user.role ?? ""]);
}

function matches(owner, token) {
  return Boolean(owner && token && !isSessionExpired() && token === storedToken() && owner === identity(storedUser()));
}

/** Navigate within the current tab and offer one independent copy of the active handling units. */
export async function openRailWithCargo(router, user, cargos, gapCm) {
  pending?.discard();
  const owner = identity(user);
  const token = storedToken();
  if (!matches(owner, token) || !Array.isArray(cargos) || !cargos.length) return false;

  // Vue's reactive proxies cannot be passed directly to structuredClone.
  const rows = JSON.parse(JSON.stringify(cargos));
  const transfer = { owner, token, rows, gapCm, discard };
  const unwatch = router.afterEach((to, from, failure) => {
    if (failure || to.name !== "planner-rail") discard();
  });
  const expires = setTimeout(discard, 60000);
  function discard() {
    if (pending !== transfer) return;
    pending = null;
    clearTimeout(expires);
    unwatch();
  }
  pending = transfer;
  try {
    const failure = await router.push({ name: "planner-rail" });
    if (!failure && router.currentRoute.value.name === "planner-rail") return true;
  } catch {
    // A failed lazy import must not carry this copy into a later visit.
  }
  discard();
  return false;
}

export function takeRailManifest() {
  const transfer = pending;
  if (!transfer) return null;
  transfer.discard();
  if (!matches(transfer.owner, transfer.token)) return null;
  const gapCm = Number(transfer.gapCm);
  return { rows: transfer.rows, gapCm: Number.isFinite(gapCm) && gapCm >= 0.1 ? gapCm : 1 };

}

export function takeRailHandoff() {
  return takeRailManifest()?.rows ?? [];
}
