// All routes are read-only destinations. The guide never invokes a business action.
export function toursFor(role, allowed) {
  if (role === "CUSTOMER") return allowed("business") ? ["mine", "journey"] : [];
  const manager = role === "ADMIN" || role === "BUSINESS";
  if (!manager && role !== "OVERSEA_AGENT") return [];
  const crm = allowed("business");
  const list = crm && allowed("tracking");
  return [
    ...(manager && list ? ["importList", "assign"] : []),
    ...(manager && crm ? ["agent"] : []),
    ...(list ? ["track", "voyage"] : []),
    ...(manager && allowed("packing") ? ["pack"] : [])
  ];
}

const shipments = "/customers/shipments";
export const flows = {
  importList: { group: "tracking", path: "/workspace/tracking/tasks", via: "/workspace/tracking/task-management",
    steps: ["recipient", "uploadList", "bindList", "batchResult"] },
  assign: { group: "tracking", path: shipments, steps: ["tickets", "open", "customer", "publish", "confirm", "receipt"] },
  agent: { group: "business", path: "/customers/directory", steps: ["search", "link", "agent", "transfer", "review"] },
  track: { group: "tracking", path: shipments, steps: ["filter", "details"] },
  voyage: { group: "tracking", path: "/workspace/tracking/overview", steps: ["oceanFind","viewRoute","ports","dates","boxes"] },
  journey: { path: "/customer-workspace/shipments", steps: ["expandTicket","ports","dates","boxes"] },
  pack: { group: "planning", path: "/planner/cargos", steps: ["cargo", "goal", "run", "summary"] },
  mine: { path: "/customer-workspace/shipments", steps: ["scope", "find", "matches", "export"] }
};

// Follow Vue state as dialogs open, the user changes their mind or the API rejects a submission.
// A stale notice from a previous assignment cannot finish a newly started tour.
export function followAction(flow, step, state) {
  if (flow === "voyage" || flow === "journey") {
    const opening = flow === "journey" ? "expandTicket" : "viewRoute";
    if (state.inDetail) return ["ports","dates","boxes"].includes(step) ? step : "ports";
    if (flow === "journey" || step !== "oceanFind") return opening;
  }
  if (flow === "importList") {
    if (state.boundResult) return "batchResult";
    if (state.previousBatch) return "freshBatch";
    if (!state.targetChosen) return "recipient";
    return state.readyToBind ? "bindList" : "uploadList";
  }
  if (flow === "assign") {
    if (state.assignment === "saving") return "confirm";
    if (state.assignment === "error") return "failure";
    if (state.assignment === "choose") return "customer";
    if (state.assignment === "selected") return step === "confirm" ? step : "publish";
    if (step === "receipt" || (state.receipt && ["confirm", "publish"].includes(step))) return "receipt";
    return state.selected ? "open" : "tickets";
  }
  if (flow === "agent") {
    if (state.agent === "saving" || state.agent === "selected") return "transfer";
    if (state.agent === "choose") return "agent";
    if (step === "agent" || step === "transfer") return state.submitting ? "review" : "link";
  }
  if (flow === "pack" && state.results) return "summary";
  return step;
}

export const targets = {
  freshBatch: ".task-toolbar-new",
  recipient: ".task-destination-select",
  uploadList: ".task-drop .task-primary",
  bindList: ".task-bind-start",
  batchResult: ".task-bind-result",
  tickets: ".shipment-list-table .el-table__body-wrapper td.el-table-column--selection .el-checkbox",
  open: ".guide-assign-selection",
  customer: '[data-guide="assign-target"]',
  publish: '[data-guide="assign-publish"]',
  confirm: '[data-guide="assign-confirm"]',
  failure: '.shipment-assign-dialog .el-alert--error',
  receipt: '[data-guide="assignment-receipt"]',
  search: ".customer-directory-search",
  link: ".customer-assign-agent-action",
  agent: ".customer-transfer-dialog .business-select",
  transfer: ".customer-transfer-dialog button[type=submit]",
  review: ".customer-directory-surface .customer-agent-name",
  filter: ".shipment-filter-bar",
  oceanFind: ".ocean-heading .el-input",
  viewRoute: ".ocean-summary .vp-open",
  expandTicket: ".customer-tracking-list .journey summary",
  ports: ".oc-view .oc-hero, .journey[open] .journey-body",
  dates: ".oc-view .oc-steps, .journey[open] .journey-body",
  boxes: ".oc-view .oc-activity, .journey[open] .journey-body",
  details: ".guide-view-shipment",
  cargo: ".planner-manifest-empty, .planner-manifest-toolbar, .cargo-overview-panel",
  goal: ".planner-manifest .packing-goal-controls",
  run: ".planner-manifest-head .page-head-cta",
  summary: ".planner-result-summary-band",
  scope: ".customer-shipment-toolbar .shipment-scope",
  find: ".customer-shipment-toolbar .shipment-search",
  matches: ".customer-shipment-results",
  export: ".customer-shipment-toolbar > .el-button"
};
