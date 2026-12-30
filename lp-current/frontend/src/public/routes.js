export const bookingEntryPath = "/services/booking";

// Strip untrusted query strings and hashes before the same-origin login gate.
export function canonicalBookingLocation(path) {
  if (!/^\/(?:customer-workspace\/booking|admin\/booking-quote-audit)\/?$/.test(path)) return;
  return { path: bookingEntryPath, query: {}, hash: "" };
}

export function isPublicPath(path) {
  return (
    path === "/" || path === "/schedules" || path === "/schedules/" ||
    path === "/services" || path === "/services/" || path.startsWith("/services/")
  );
}

export function createPublicServiceRoutes() {
  return [
    {
      path: "/schedules",
      name: "public-schedules",
      component: () => import("../components/SailingSchedulesPage.vue"),
      meta: { surface: "public" }
    },
    {
      path: "/services/company",
      name: "public-company",
      component: () => import("../components/public/CompanyPage.vue"),
      meta: { surface: "public" }
    },
    {
      path: "/services",
      name: "public-services",
      component: () => import("../components/public/ServiceIndexPage.vue"),
      meta: { surface: "public" }
    },
    {
      path: "/services/:slug",
      name: "public-service-detail",
      component: () => import("../components/public/ServiceDetailPage.vue"),
      meta: { surface: "public" }
    },
    {
      path: "/services/:pathMatch(.*)*",
      name: "public-service-not-found",
      component: () => import("../components/public/ServiceDetailPage.vue"),
      meta: { surface: "public" }
    }
  ];
}
