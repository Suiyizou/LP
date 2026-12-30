// @ts-check
/** @type {import("../../types/moduleRegistry").BusinessModuleRegistration} */
export const customerBookingRegistration = {
  module: {
    id: "customer-booking",
    mount: "booking",
    surface: "customer",
    labelKey: "bookingQuote.title",
    roles: ["CUSTOMER"],
    navigation: { group: "business", order: 1 },
    pages: [{ name: "customer-booking-quotes", path: "", view: "customerBookingQuotes" }]
  },
  views: { customerBookingQuotes: () => import("./CustomerBookingQuotesPage.vue") }
};

/** @type {import("../../types/moduleRegistry").BusinessModuleRegistration} */
export const adminBookingRegistration = {
  module: {
    id: "booking-quote-audit",
    mount: "booking-quote-audit",
    surface: "admin",
    labelKey: "bookingQuote.auditTitle",
    roles: ["ADMIN"],
    navigation: { group: "overview", order: 11 },
    pages: [{ name: "admin-booking-quote-audit", path: "", view: "adminBookingQuoteAudit" }]
  },
  views: { adminBookingQuoteAudit: () => import("./AdminBookingQuoteAuditPage.vue") }
};
