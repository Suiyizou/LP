import { identityView } from "../../services/identityCenter.js";

// installIdentityCenter adds the session revision to this managed endpoint.
export async function requestAdminAccess({ update, signal } = {}) {
  if (identityView()?.role !== "ADMIN") throw new Error("Admin session required");
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, 15000);
  try {
    const response = await fetch("/oidc/manage/users", {
      cache: "no-store", signal: controller.signal,
      ...(update && { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(update) })
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw Object.assign(new Error(data?.message || ""), { status: response.status });
    if (!update && !Array.isArray(data?.users)) throw new Error("Incomplete account directory");
    return data;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}
