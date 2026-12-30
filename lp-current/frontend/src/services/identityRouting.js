// LP destinations stay local. The BFF separately validates the target for each
// login transaction and the API still checks every operation and resource.
const roles = { admin: "ADMIN", employee: "BUSINESS", customer: "CUSTOMER" };
export const capabilities = ["schedules","forecast","tracking","packing","rail","business","booking"];
export function roleScope(role) {
  return role === "customer" ? ["business","booking"] :
    ["admin","employee"].includes(role) ? capabilities : [];
}

// The server repeats authorization on the corresponding API and sub-app.
export function capabilityForPath(path) {
  if (/^\/workspace\/schedules(?:\/|$)/.test(path)) return "schedules";
  if (/^\/workspace\/tracking(?:\/|$)/.test(path) ||
      /^\/customers\/shipments\/(?:tasks|task-management)(?:\/|$)/.test(path)) return "tracking";
  if (/^\/planner\/rail(?:\/|$)/.test(path)) return "rail";
  if (/^\/(?:planner|home|containers|algorithm|smart-import|excel)(?:\/|$)/.test(path)) return "packing";
  if (/^\/(?:customers|customer-workspace\/shipments)(?:\/|$)/.test(path)) return "business";
  return null;
}

export function verifiedView(data) {
  const agent = data?.kind === "internal" && data.role === "employee" &&
    data.session?.user?.role === "OVERSEA_AGENT";
  const role = agent ? "OVERSEA_AGENT" : roles[data?.role];
  const customer = data?.kind === "customer";
  const profile = customer ? data.session?.customer : data?.session?.user;
  if (!Object.hasOwn(roles,data?.role) || !role || !profile?.id || !data.subject || typeof data.version !== "string" || !data.version ||
      data.session?.token !== data.version || (customer ? role !== "CUSTOMER" :
        data.kind !== "internal" || role === "CUSTOMER" || role !== profile.role)) {
    throw Error("Invalid LP session");
  }
  if (!Array.isArray(data.permissions)) throw Error("Missing LP permission set");
  const permissions = (agent ? ["business", "tracking"] : roleScope(data.role)).filter(item => data.permissions.includes(item));
  const bookingIntent = permissions.includes("booking") && typeof data.bookingIntent === "string"
    && data.bookingIntent.trim() ? data.bookingIntent : undefined;
  return { role, kind: data.kind, subject: data.subject, version: data.version,
    permissions, session: data.session, ...(bookingIntent ? { bookingIntent } : {}) };
}

export function identityHome(role) {
  if (role === "CUSTOMER") return "/customer-workspace/shipments";
  if (role === "OVERSEA_AGENT") return "/customers";
  return "/workbenches";
}

export function identityDestination(route, view) {
  const path = route.path;
  const limited = view.role === "CUSTOMER" && !view.permissions.includes("business");
  const home = limited ? "/customer-workspace/limited" :
    view.role === "OVERSEA_AGENT" && !view.permissions.includes("business")
      ? "/workspace/tracking/overview" : identityHome(view.role);
  if (view.role === "CUSTOMER" && ((limited && path !== home && !/^\/admin(?:\/|$)/.test(path)) ||
      (!limited && /^\/customer-workspace\/limited\/?$/.test(path)))) return { path: home };
  if (/^\/admin(?:\/|$)/.test(path) && view.role !== "ADMIN") return { status: 403 };
  if (path === "/workbenches" && path !== home) return { path: home };
  const customerPath = /^\/customer-workspace(?:\/|$)/.test(path);
  if (customerPath !== (view.role === "CUSTOMER")) return { path: home };
  if (route.matched.some(record => record.meta?.roles && !record.meta.roles.includes(view.role)))
    return { status: 403 };
  const permission = capabilityForPath(path);
  if (permission && !view.permissions.includes(permission)) return { status: 403 };
  return { allowed: true };
}

export function safeLoginTarget(route, { resuming = false } = {}) {
  // Do not forward arbitrary query fields, fragments, role hints or mutating
  // actions. Authentication restores a read-only route, never a form submission.
  const path = route.path || "";
  if (!/^\/(?:workbenches|operations|home|containers|algorithm|excel|smart-import|customers|customer-workspace|admin|workspace|planner)(?:\/[A-Za-z0-9_-]+)*\/?$/.test(path))
    return "/workbenches";
  const query = route.query || {};
  // Another account may sign in after expiry. Never carry a business identifier
  // or free-form search from a previous view into that account's workspace.
  if (resuming && (Object.keys(route.params || {}).length ||
      ["number", "taskId", "orderId", "id"].some(key => Object.hasOwn(query, key))))
    return "/workbenches";
  const params = new URLSearchParams();
  if (path === "/admin/booking-settings" && ["customers", "employees"].includes(query.bookingPanel))
    params.set("bookingPanel", query.bookingPanel);
  if (path === "/smart-import" && ["excel", "image", "text"].includes(query.source))
    params.set("source", query.source);
  if (path === "/customers/assistant" && ["mail", "business"].includes(query.tab))
    params.set("tab", query.tab);
  if (!resuming) {
    if (/^\/(?:workspace\/tracking|customers\/shipments)\/(?:tasks|task-management)$/.test(path) &&
        typeof query.taskId === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(query.taskId))
      params.set("taskId", query.taskId);
    const keys = path.startsWith("/workspace/tracking/") ? ["carrier", "type", "number"] : ["page", "tab"];
    for (const key of keys) {
      const value = query[key];
      if (typeof value === "string" && /^[A-Za-z0-9_. -]{1,80}$/.test(value)) params.set(key, value);
    }
  }
  return path + (params.size ? "?" + params : "");
}
