// @ts-check

// A separate entry keeps this workflow out of overseas agents' shipment pages.
/** @type {import("../../types/moduleRegistry").BusinessModuleRegistration} */
export const assistantRegistration = {
  module: {
    id: "assistant",
    mount: "assistant",
    icon: "ChatDotRound",
    labelKey: "customers.businessAssistant",
    roles: ["ADMIN", "BUSINESS"],
    pages: [{ name: "business-assistant", path: "", view: "businessAssistant" }]
  },
  views: {
    businessAssistant: () => import("./pages/BusinessAssistantPage.vue")
  }
};
