import { createRouter, createWebHistory } from "vue-router";

const PageStub = { render: () => null };

if (window.location.hash?.startsWith("#/")) {
  window.history.replaceState(null, "", window.location.hash.slice(1));
} else if (window.location.hash === "#admin") {
  window.history.replaceState(null, "", "/admin");
}

export const router = createRouter({
  history: createWebHistory("/"),
  routes: [
    { path: "/", name: "landing", component: PageStub },
    { path: "/workbenches", name: "workbenches", component: PageStub },
    { path: "/schedules", name: "sailing-schedules", component: PageStub },
    { path: "/workspace/schedules", name: "workspace-schedules", component: PageStub },
    { path: "/carrier-agent", redirect: "/customers?section=carrier-agent" },
    { path: "/customers", name: "customers", component: PageStub },
    { path: "/home", name: "home", component: PageStub },
    { path: "/planner", redirect: "/planner/config" },
    { path: "/planner/config", name: "planner-config", component: PageStub },
    { path: "/planner/cargos", name: "planner-cargos", component: PageStub },
    { path: "/planner/rail", name: "planner-rail", component: PageStub },
    { path: "/planner/results", name: "planner-results", component: PageStub },
    { path: "/planner/schedules", name: "planner-schedules", component: PageStub },
    { path: "/containers", name: "containers", component: PageStub },
    { path: "/algorithm", name: "algorithm", component: PageStub },
    { path: "/excel", redirect: "/planner/cargos" },
    { path: "/smart-import", redirect: "/planner/cargos" },
    { path: "/admin", name: "admin", component: PageStub },
    { path: "/:pathMatch(.*)*", redirect: "/workbenches" }
  ]
});
