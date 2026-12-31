import { computed } from "vue";
import { useRouter } from "vue-router";
import { useWorkspaceContext } from "./workspaceContext.js";

// Use the same identifier namespace as the admin directory. An employee and
// a customer can have identical numeric IDs and even identical display names.
export function useAccountLink(tab: "agents" | "customers") {
  const { user } = useWorkspaceContext();
  const router = useRouter();
  const canManageAccounts = computed(() =>
    user.value?.role === "ADMIN" && router.hasRoute("admin-users")
  );
  const accountLink = (id: number | string) => ({
    name: "admin-users",
    query: { tab, account: (tab === "agents" ? "internal:" : "customer:") + id }
  });
  return { canManageAccounts, accountLink };
}
