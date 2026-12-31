import { modulesForRole } from "./registry.js";
import { modulesForSurface } from "./moduleCatalog.js";
import { adminNavigation } from "../features/admin/adminNavigation.js";

// Preserve existing directory links and the role restrictions of the registered pages.
export function customerDirectoryEntry(modules) {
  const module = modules.find(
    (item) =>
      item.id === "customers" &&
      item.enabled !== false &&
      (item.surface || "business") === "business" &&
      item.roles.includes("ADMIN")
  );
  const page = module?.pages.find((item) => item.path === "" && !item.selection);
  return page ? { name: page.name, path: `/customers/${module.mount}` } : null;
}

// Group destinations after applying each surface's own access policy. A menu
// heading never grants access to the other destinations within that area.
export function informationAreas({ role, businessEnabled, modules, copy, locale, translate, adminItems }) {
  const pages = new Map();
  if (businessEnabled) {
    for (const module of modulesForRole(role, modules)) {
      if (!["customers", "agents", "handover"].includes(module.id)) continue;
      pages.set(module.id, { key: module.id, to: `/customers/${module.mount}`, label: copy[module.id] });
    }
  }
  if (role === "ADMIN") {
    const enabled = modulesForSurface(modules, "admin", role);
    const supplied = adminItems && new Map(adminItems.map(item => [item.key, item]));
    for (const page of adminNavigation(locale, translate, modules).pages) {
      const module = enabled.find(m => m.id === page.moduleId);
      const key = page.key;
      // Booking audit is already linked in the top-level workspace navigation.
      if (!module || key === "booking-quote-audit" || (supplied && !supplied.has(key))) continue;
      pages.set(key, {
        ...supplied?.get(key), key, to: `/admin/${module.mount}`,
        label: Object.hasOwn(copy, key) ? copy[key] : page.label
      });
    }
    if (pages.has("users")) {
      pages.set("permissions", { key: "permissions", to: "/admin/permissions", label: copy.permissions });
    }
  }
  const areas = [];
  function add(icon, label, keys) {
    const tabs = keys.map(key => pages.get(key)).filter(Boolean);
    if (!tabs.length) return;
    for (const tab of tabs) pages.delete(tab.key);
    areas.push({ ...tabs[0], icon, label: tabs.length > 1 ? label : tabs[0].label, tabs });
  }
  const people = pages.has("users")
    ? (pages.has("customers") ? copy.people : copy.access)
    : copy.relationships;
  add("customers", people, ["customers", "agents", "users", "permissions"]);
  add("handover", copy.transfers, ["handover", "handovers"]);
  add("shipments", copy.documents, ["tickets", "files"]);
  add("overview", copy.activity, ["overview", "audit", "devices"]);
  add("settings", copy.settings, ["announcements", "system"]);
  // Keep separately registered admin extensions available.
  for (const page of pages.values()) add("grid", page.label, [page.key]);
  return areas;
}

export function matchesInformationPage(page, path) {
  return path === page.to || path.startsWith(page.to + "/");
}
