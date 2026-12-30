import { shipmentMilestones, recentMovements, samePlace } from "./shipment-milestones.mjs";
import { progressLabels } from "./shipment-progress.mjs";
import { buildOceanRoute, resolvePort } from "./ocean-route.mjs";
import { renderMap, portName, localTime } from "./ocean-map.mjs";

function el(tag, name, text) {
  const node = document.createElement(tag);
  if (name) node.className = "oc-" + name;
  if (text != null) node.textContent = text;
  return node;
}

function line(name, ...nodes) {
  const div = el("div", name);
  div.append(...nodes);
  return div;
}

const icons = {
  vessel: "M3 13l9-4 9 4-3 6-6-2-6 2zM6 11V6h12v5M10 6V3h4v3M12 9v8M3 21l3 1 6-2 6 2 3-1",
  back: "M20 12H4m6-6-6 6 6 6",
  progress: "M3 7h6v6H3zM15 11h6v6h-6zM9 10h3v4h3",
  box: "m3 7 9-4 9 4v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10M8 5l9 5v5",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2",
  route: "M7 4a3 3 0 1 1-6 0 3 3 0 1 1 6 0M7 4h9a4 4 0 0 1 0 8H8a4 4 0 0 0 0 8h9m6 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0"
};
function icon(id) {
  const node = el("span","icon");
  node.setAttribute("aria-hidden","true");
  node.innerHTML = '<svg viewBox="0 0 24 24"><path d="' + icons[id] + '"/></svg>';
  return node;
}

function timing(code, label, value) {
  return line("time", el("b", "", code), el("span","",label), el("time","",localTime(value)));
}

function modeName(mode, zh) {
  const names = {
    sea: ["海运", "Sea"], rail: ["铁路", "Rail"], truck: ["卡车", "Truck"],
    inland: ["内陆", "Inland"], barge: ["驳船", "Barge"], intermodal: ["联运", "Multimodal"], other: ["其他", "Other"]
  };
  return (names[mode] || names.other)[zh ? 0 : 1];
}

function portEndpoint(name, zh) {
  const point = resolvePort(name);
  if (!point) return { name, code: null, label: name, zh: "", latitude: null, longitude: null };
  return {
    name, code: point.id, label: point.label,
    zh: point.aliases.find(value => /\p{Script=Han}/u.test(value)) || "",
    latitude: point.latitude, longitude: point.longitude
  };
}

function routePortName(name, zh) {
  const endpoint = portEndpoint(name, zh);
  const display = portName(endpoint, zh);
  return endpoint.code && display !== endpoint.name ? display + " " + endpoint.code : display;
}

function viaSummary(p, seaSegments, last, finalDiffers, zh) {
  const nodes = Array.isArray(p.routeNodes) ? p.routeNodes : [];
  const seaDest = p.seaDestination || p.destination;
  const transits = nodes.filter(node => node.role === "transit" && !(seaDest && samePlace(node.name, seaDest)))
    .map(node => routePortName(node.name, zh));
  const items = [];
  if (transits.length) items.push([zh ? "中转港" : "Transit", transits.join(" → ")]);
  if (finalDiffers) {
    const seaPort = seaSegments.length ? seaSegments.at(-1).to : portEndpoint(seaDest, zh);
    items.push([zh ? "海运卸货港" : "Sea discharge", routePortName(seaPort?.name || seaDest, zh)]);
    if (last?.mode && last.mode !== "sea" && last.to) {
      items.push([zh ? "续程" : "Onward", modeName(last.mode, zh) + " → " + portName(last.to, zh)]);
    } else if (p.finalDestination) {
      items.push([zh ? "续程" : "Onward", (zh ? "内陆" : "Inland") + " → " + routePortName(p.finalDestination, zh)]);
    }
  }
  if (!items.length) return null;
  const row = el("div", "via");
  for (const [label, value] of items) {
    row.append(line("via-item", el("small", "", label), el("strong", "", value)));
  }
  return row;
}

function portBlock(port, times, start, zh, labelOverride = "") {
  const label = labelOverride || (start ? (zh ? "起运港" : "Origin") : (zh ? "目的港" : "Destination"));
  const name = portName(port, zh);
  const title = line("port-head", el("small","",label), el("strong","",name),
    el("span","", (name === port.label ? "" : port.label.toUpperCase() + "  ") + (port.code || "")));
  title.title = port.name;
  const code = start ? "D" : "A";
  return line("endpoint", title, timing("ET"+code, zh ? "预计" : "Est.", times.estimated),
    timing("AT"+code, zh ? "实际" : "Actual", times.actual));
}

function milestones(p, labels, zh) {
  const list = el("ol","steps");
  for (const [name, item, code] of [
    [labels.gate, p.gate], [labels.depart,p.departure,"D"], [labels.arrive,p.arrival,"A"],
    [labels.pickup,p.pickup], [labels.empty,p.returned]
  ]) {
    const active = item.count || item.reported || item.actual;
    const partial = item.reported || (item.count && item.count < p.total);
    const step = el("li",partial ? "partial" : active ? "done" : item.estimated ? "plan" : "unknown");
    const title = el("strong","",name);
    const time = item.time || item.actual || item.estimated;
    if (code && time) title.append(el("small","",(item.actual ? "AT" : "ET") + code));
    else if (item.count) title.append(el("small","",item.count + "/" + p.total));
    step.append(el("i","",partial ? "◐" : active ? "✓" : ""), title,
      el("time","",time ? localTime(time) : active ? (zh ? "时间待补" : "Time unavailable") : "—"));
    list.append(step);
  }
  return list;
}

function panel(kind, name, detail = "") {
  const card = line("panel", line("caption", icon(kind), el("strong","",name), el("span","",detail)));
  return card;
}

function activity(snapshot, segments, zh) {
  const depart = zh ? "实际离港" : "Departed", arrive = zh ? "实际到港" : "Arrived";
  const card = panel("clock", zh ? "运输动态" : "Movements", zh ? "最新在前" : "Latest first");
  const events = recentMovements(snapshot, {actualDeparture:depart, actualArrival:arrive}, 20);
  for (const leg of segments) {
    for (const [port, time, name] of [[leg.from,leg.departure.actual,depart],[leg.to,leg.arrival.actual,arrive]]) {
      if (!time || events.some(e => localTime(e.time) === localTime(time) &&
        (!e.location || e.location === port.name))) continue;
      events.push({name,time,location:portName(port,zh)});
    }
  }
  const latest = snapshot.summary?.latestEvent;
  if (latest?.name && !latest.occurredAt && !/^PENDING_/.test(latest.name)) {
    card.append(line("report", el("small","",zh ? "最近状态" : "Latest"), el("b","",latest.name),
      el("small","",latest.reportedTime ? localTime(latest.reportedTime) : "")));
  }
  for (const item of events.sort((a,b) => Date.parse(b.time)-Date.parse(a.time))) {
    card.append(line("event",el("span","",item.name),el("small","",item.location),el("time","",localTime(item.time))));
  }
  if (!card.children[1]) card.append(el("p","none",zh ? "暂无已确认动态" : "No confirmed events"));
  return card;
}

function boxes(snapshot, p, zh) {
  const containers = Array.isArray(snapshot.containers) ? snapshot.containers.filter(Boolean) : [];
  const count = p.total ? containers.length + " / " + p.total : "";
  const card = panel("box", zh ? "集装箱动态" : "Container updates", count);
  if (!containers.length) card.append(el("p","none",zh ? "暂无分箱明细" : "No container information"));
  for (const box of containers) {
    const latest = box.latestEvent;
    const name = typeof latest === "string" ? latest : latest?.name || box.currentMilestone?.name;
    const header = line("box-id",el("b","",box.number || "—"),el("small","",box.type || ""),
      el("time","",localTime(box.latestEventTime || latest?.occurredAt || latest?.reportedTime)));
    const row = line("box",header,el("span","",name || "—"),el("small","",box.currentLocation || latest?.location || ""));
    const history = Array.isArray(box.milestones) ? box.milestones.filter(Boolean) : [];
    if (history.length) {
      const details = el("details");
      details.append(el("summary","",zh ? "查看箱动态 (" + history.length + ")" : "History (" + history.length + ")"));
      for (const m of history) {
        const stamp = m.occurredAt || m.actualTime || m.estimatedAt || m.reportedTime;
        const estimated = m.estimated || m.timeType === "ESTIMATED" || (!m.occurredAt && !m.actualTime && m.estimatedAt);
        details.append(line("event", el("span","",m.name || m.eventName || "—"), el("small","",m.location || ""),
          el("time","",(estimated ? (zh ? "预计 " : "Est. ") : m.reportedTime && !m.occurredAt ? (zh ? "船司报告 " : "Reported ") : "") + localTime(stamp))));
      }
      row.append(details);
    }
    card.append(row);
  }
  return card;
}

function itinerary(segments, zh) {
  const card = panel("route",zh ? "运输航程" : "Itinerary",
    zh ? segments.length + " 段" : segments.length + (segments.length === 1 ? " leg" : " legs"));
  for (const [i, leg] of segments.entries()) {
    const mode = leg.mode || "sea";
    const info = mode === "sea"
      ? ([leg.vessel, leg.voyage].filter(Boolean).join(" / ") || modeName(mode, zh))
      : [modeName(mode, zh), leg.vessel, leg.voyage].filter(Boolean).join(" · ");
    card.append(line("leg",el("b","",String(i+1).padStart(2,"0")),
      line("ports",el("strong","",portName(leg.from,zh)+" → "+portName(leg.to,zh)),
        el("small","",info || "—")),
      line("pair",timing("ETD","",leg.departure.estimated),timing("ATD","",leg.departure.actual)),
      line("pair",timing("ETA","",leg.arrival.estimated),timing("ATA","",leg.arrival.actual))));
  }
  return card;
}

const disposers = new WeakMap();
export function clearOceanDetail(host) {
  disposers.get(host)?.();
  disposers.delete(host);
  host.replaceChildren();
}

export function mountOceanDetail(host, snapshot, {language = "zh", back} = {}) {
  clearOceanDetail(host);
  host.classList.add("oc-view");
  const zh = language === "zh";
  const labels = progressLabels(language);
  const p = shipmentMilestones(snapshot);
  const model = buildOceanRoute(snapshot);
  const seaSegments = model.segments || [];
  const segments = model.transportSegments?.length ? model.transportSegments : seaSegments;
  const first = segments[0], last = segments.at(-1);
  const finalDiffers = Boolean(p.finalDestination && p.seaDestination && !samePlace(p.finalDestination, p.seaDestination));
  const reference = snapshot.tracking?.originalNumber || snapshot.summary?.billOfLading ||
    snapshot.tracking?.number || "—";
  const title = line("title");
  if (back) {
    const button = el("button","back");
    button.type = "button";
    button.append(icon("back"),zh ? "返回列表" : "Back to list");
    button.onclick = back;
    title.append(button);
  }
  const carrier = snapshot.provider?.code || snapshot.tracking?.carrier || snapshot.carrier;
  if (carrier) title.append(el("b","carrier",carrier));
  title.append(el("strong","reference",reference),el("span","status",labels[p.stage]));
  if (snapshot.fetchedAt) title.append(el("span","stamp",(zh ? "采集于 " : "Captured ") + localTime(snapshot.fetchedAt)));
  const map = line("map");
  const vessel = line("vessel",icon("vessel"),line("vessel-info",el("small","",zh ? "船名 / 航次" : "Vessel / Voyage"),
    el("strong","",p.vessel || "—"),el("b","",p.voyage || "—")));
  const finalEndpoint = finalDiffers && (!last || last.mode === "sea")
    ? portEndpoint(p.finalDestination, zh) : last?.to;
  const finalTimes = finalDiffers && (!last || last.mode === "sea")
    ? { actual: null, estimated: null } : last?.arrival || { actual: null, estimated: null };
  const originLabel = first?.mode && first.mode !== "sea" ? (zh ? "起运地" : "Origin") : (zh ? "起运港" : "Origin");
  const destLabel = finalDiffers ? (zh ? "最终目的地" : "Final destination") : (zh ? "目的港" : "Destination");
  const facts = line("facts", vessel, portBlock(first?.from || portEndpoint(p.origin, zh), first?.departure || p.departure, true, zh, originLabel));
  const via = viaSummary(p, seaSegments, last, finalDiffers, zh);
  if (via) facts.append(via);
  facts.append(portBlock(finalEndpoint || portEndpoint(p.finalDestination || p.destination, zh), finalTimes, false, zh, destLabel));
  const progress = panel("progress",zh ? "货物进度" : "Shipment progress",
    zh ? "时间按来源显示，— 表示船司暂未回报" : "Source times shown. — means not yet reported by the carrier.");
  progress.append(milestones(p,labels,zh));
  host.append(title,line("hero",facts,map),progress);
  const hasInland = segments.some(leg => leg.mode && leg.mode !== "sea");
  if (segments.length > 1 || hasInland || finalDiffers) host.append(itinerary(segments, zh));
  host.append(line("activity",activity(snapshot,seaSegments,zh),boxes(snapshot,p,zh)));
  disposers.set(host,renderMap(map,segments,zh));
}
