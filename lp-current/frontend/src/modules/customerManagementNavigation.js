// The customer workspace owns CRUD; the administrator menu is another entry to it.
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

export function consolidateCustomerNavigation(groups) {
  // Customer profiles are the core of the business CRM section for every role,
  // including administrators. Keep the helper for callers that still normalize groups.
  return groups.every((group) => !group.items || group.items.length)
    ? groups
    : groups.filter((group) => !group.items || group.items.length);
}
