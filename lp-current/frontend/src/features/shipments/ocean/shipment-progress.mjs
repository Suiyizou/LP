import { resolvePort } from "./ocean-route.mjs";
import { samePlace } from "./shipment-milestones.mjs";

const copy = {
  zh: {
    scope: "本页进度", all: "全部", pending: "待确认", waiting: "待开船", sailing: "海运中",
    arrived: "已到港", picked: "已提货", returned: "已还空", partialReturn: "部分还空",
    returnReported: "有还空记录", pickupReported: "有提货记录", summary: "仅有汇总，箱数待核实",
    partialPickup: "部分提货", gate: "进场", depart: "离港", arrive: "到港", pickup: "提货",
    empty: "还空", boxes: "箱", details: "详情", activity: "动态", noEvent: "暂无动态",
    stale: "箱动态待刷新", noTime: "暂无时间", plan: "预计", actual: "实际",
    missing: "暂无记录", counts: "已记录箱数 / 总箱数", unknown: "待确认",
    transit: "中转", sea: "海运", rail: "铁路", truck: "卡车", inland: "内陆", barge: "驳船", intermodal: "联运",
    dates: "ATD / ATA 为实际离港 / 到港时间，ETD / ETA 为预计时间。横线表示船司暂未回报。"
  },
  en: {
    scope: "On this page", all: "All", pending: "Unconfirmed", waiting: "Pre-departure",
    sailing: "At sea", arrived: "Arrived", picked: "Picked up", returned: "Empty returned",
    returnReported: "Return reported", pickupReported: "Pickup reported", summary: "Box count unconfirmed",
    partialReturn: "Partly returned", partialPickup: "Partly picked up", gate: "Gate-in",
    depart: "Departure", arrive: "Arrival", pickup: "Pickup", empty: "Return", boxes: "ctrs",
    details: "Details", activity: "Activity", noEvent: "No event reported", stale: "Box update pending",
    noTime: "Time unavailable", plan: "Estimated", actual: "Actual", missing: "No record",
    counts: "Reported containers / total", unknown: "Unknown",
    transit: "Transit", sea: "Sea", rail: "Rail", truck: "Truck", inland: "Inland", barge: "Barge", intermodal: "Multimodal",
    dates: "ATD / ATA are actual departure / arrival dates. ETD / ETA are estimates. A dash means not yet reported by the carrier."
  }
};
export const progressLabels = language => copy[language] ?? copy.en;

const icons = {
  ship: '<path d="m3 13 9-4 9 4-3 6-6-2-6 2zM6 11V6h12v5M10 6V3h4v3M12 9v8M3 21l3 1 6-2 6 2 3-1"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  partial: '<circle cx="12" cy="12" r="8"/><path fill="currentColor" d="M12 4a8 8 0 0 0 0 16z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>'
};

function el(tag, className, text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function icon(key) {
  const node = el("span", "vp-icon");
  node.setAttribute("aria-hidden", "true");
  node.innerHTML = `<svg viewBox="0 0 24 24" focusable="false">${icons[key]}</svg>`;
  return node;
}

// Preserve the source's local port date even when the viewer is in another time zone.
function shortDate(time) {
  if (!time) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(time);
  if (match) return `${match[2]}/${match[3]}`;
  const date = new Date(time);
  return [date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, "0")).join("/");
}

function routePort(name, language) {
  const raw = String(name || "").trim();
  if (!raw) return "—";
  const point = resolvePort(raw);
  if (!point) return raw;
  const alias = language === "zh" && point.aliases?.find(value => /\p{Script=Han}/u.test(value));
  return (alias || point.label || raw) + " " + point.id;
}

function createRouteChain(p, labels, language) {
  const ports = el("div", "vp-ports");
  let nodes = Array.isArray(p.routeNodes) && p.routeNodes.length
    ? p.routeNodes.filter(node => node && String(node.name || "").trim())
    : [];
  if (!nodes.length) {
    if (p.origin) nodes.push({ name: p.origin, role: "origin", viaMode: "" });
    if (p.destination && (!p.origin || !samePlace(p.origin, p.destination))) {
      nodes.push({ name: p.destination, role: "destination", viaMode: p.finalDestination && !samePlace(p.finalDestination, p.destination) ? "inland" : "" });
    }
  }
  nodes.forEach((node, index) => {
    if (index > 0) {
      const mode = labels[node.viaMode] || (node.viaMode === "other" ? "" : "");
      if (mode) ports.append(el("span", "vp-via-mode", mode));
      ports.append(icon("arrow"));
    }
    const label = el("span", "vp-node vp-node-" + (node.role || "transit"), routePort(node.name, language));
    if (node.role === "transit") label.append(el("small", "vp-transit-tag", labels.transit));
    ports.append(label);
  });
  return ports;
}

function createRail(p, labels) {
  const rail = el("ol", "vp-rail");
  rail.title = labels.dates;
  const points = [
    { label: labels.gate, boxes: p.gate },
    { label: labels.depart, port: p.origin, times: p.departure, code: p.departure.actual ? "ATD" : "ETD" },
    { label: labels.arrive, port: p.destination, times: p.arrival, code: p.arrival.actual ? "ATA" : "ETA" },
    { label: labels.pickup, boxes: p.pickup },
    { label: labels.empty, boxes: p.returned }
  ];
  const reported = points.map(({ boxes, times }) => Boolean(boxes?.count || boxes?.reported || times?.actual));
  const current = reported.lastIndexOf(true);
  points.forEach(({ label, port, times, boxes, code }, index) => {
    const time = boxes?.time || times?.actual || times?.estimated;
    const state = reported[index] ? "actual" : time ? "plan" : "missing";
    const point = el("li", `vp-point vp-${state}`);
    if (reported[index] && reported[index - 1]) point.classList.add("vp-connected");
    const name = el("span", "vp-name", port ? "" : label);
    if (port) {
      const point = resolvePort(port);
      const alias = labels === copy.zh && point?.aliases.find(value => /\p{Script=Han}/u.test(value));
      const caption = point ? (alias ? alias + " · " + point.id : point.label.toUpperCase()) : port;
      name.append(el("span", "vp-port", caption), el("span", "vp-step", label));
    }
    name.title = port ? `${label} · ${port}` : label;
    const marker = el("span", "vp-marker");
    if (index === current) {
      point.classList.add("vp-current");
      point.setAttribute("aria-current", "step");
      const incomplete = boxes && (boxes.reported || boxes.count < p.total);
      marker.append(icon(incomplete ? "partial" : index === 1 ? "ship" : "check"));
    }
    const date = el("span", "vp-date");
    if (code && time) date.append(el("b", "", code));
    date.append(shortDate(time));
    const count = boxes?.count && p.total > 1 ? `${boxes.count}/${p.total}` : "";
    if (count) date.append(el("small", "vp-count", count));
    const description = [label, port, labels[state], time || labels.noTime, boxes?.reported && labels.summary, count && `${labels.counts} ${count}`]
      .filter(Boolean).join(" · ");
    date.title = description;
    point.setAttribute("aria-label", description);
    point.append(name, marker, date);
    rail.append(point);
  });
  return rail;
}

export function createProgressSummary({
  entry, progress, language, reference, type, business, tags = [], onOpen
}) {
  const labels = copy[language];
  const { snapshot } = entry;
  const head = el("div", "vp-head");
  const identity = el("div", "vp-identity");
  const ref = el("strong", "vp-ref", reference);
  const carrier = snapshot.tracking?.carrier || snapshot.provider?.code || entry.query.carrier;
  const meta = el("div", "vp-meta");
  meta.append(el("b", "", carrier), type);
  if (progress.total) {
    const unit = language === "en" && progress.total === 1 ? "ctr" : labels.boxes;
    meta.append(el("span", "", `${progress.total} ${unit}`));
  }
  for (const tag of tags) meta.append(el("span", "vp-tag", tag));
  identity.append(ref, meta);
  const vessel = [progress.vessel, progress.voyage].filter(Boolean).join(" · ");
  if (vessel) {
    const line = el("div", "vp-vessel");
    line.append(icon("ship"), el("span", "", vessel));
    identity.append(line);
  }
  if (business) identity.append(el("div", "vp-business", business));
  const route = el("div", "vp-route");
  const ports = createRouteChain(progress, labels, language);
  route.append(ports, createRail(progress, labels));
  const actions = el("div", "vp-actions");
  const badge = el("span", "vp-badge", labels[progress.stage]);
  badge.dataset.stage = progress.stage;
  const open = el("button", "vp-open", labels.details);
  open.type = "button";
  open.setAttribute("aria-label", `${labels.details} · ${reference}`);
  open.append(icon("arrow"));
  open.addEventListener("click", onOpen);
  actions.append(badge, open);
  head.append(identity, route, actions);

  const toggle = el("button", "vp-activity");
  toggle.type = "button";
  const summaryLatest = snapshot.summary?.latestEvent;
  const milestoneLatest = progress.latestEvent;
  const summaryWhen = summaryLatest && (summaryLatest.occurredAt || summaryLatest.reportedTime || summaryLatest.actualTime || summaryLatest.time);
  const useMilestone = milestoneLatest?.time && milestoneLatest?.name &&
    (!summaryLatest?.name || !summaryWhen || Date.parse(milestoneLatest.time) > Date.parse(summaryWhen));
  const latest = useMilestone
    ? { name: milestoneLatest.name, location: milestoneLatest.location, occurredAt: milestoneLatest.time }
    : summaryLatest;
  const activity = el("span", "vp-latest");
  const hasEvent = latest?.name && !/^PENDING_(MANUAL|UPDATE)$/.test(latest.name);
  const when = hasEvent && (latest.occurredAt || latest.reportedTime || latest.time);
  activity.append(icon("clock"));
  if (when) activity.append(el("time", "", String(when).replace(/(\d)T(\d)/, "$1 $2").slice(0, 16)));
  activity.append(el("span", "", hasEvent
    ? [latest.name, latest.location].filter(Boolean).join(" · ")
    : labels.noEvent));
  if (progress.stage.endsWith("Reported")) activity.append(el("span", "vp-stale", labels.summary));
  if (snapshot.supplementalDetails?.carriedForward || snapshot.supplementalDetails?.pendingRefresh) {
    activity.append(el("span", "vp-stale", labels.stale));
  }
  const expand = el("span", "vp-expand", labels.activity);
  expand.append(icon("down"));
  toggle.append(activity, expand);
  return { head, toggle };
}
