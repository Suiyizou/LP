import { chartSegments } from "./geo/ocean-path.mjs";

function svg(tag, attributes) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [attr, value] of Object.entries(attributes)) node.setAttribute(attr, value);
  return node;
}

export function portName(port, zh) {
  return (zh && port.zh) || port.label || "—";
}

export function localTime(value) {
  return value ? String(value).replace(/(\d)T(\d)/, "$1 $2").slice(0, 16) : "—";
}

function curve(points) {
  let d = "M" + points[0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], prev = points[i - 2] || a, next = points[i + 1] || b;
    const control = (p, from, to) => p.map((n, j) => n + (to[j] - from[j]) / 7);
    d += " C" + control(a, prev, b) + " " + control(b, next, a) + " " + b;
  }
  return d;
}

function portCalls(segments, chart) {
  const calls = [];
  segments.forEach((leg, i) => {
    const { start, finish } = chart[i];
    const last = calls.at(-1);
    if (last && leg.from.code && last.port.code === leg.from.code) {
      last.departure = leg.departure;
      last.outboundMode = leg.mode || "sea";
    } else calls.push({ port: leg.from, departure: leg.departure, point: start, mode: leg.mode || "sea" });
    calls.push({ port: leg.to, arrival: leg.arrival, point: finish, mode: leg.mode || "sea" });
  });
  return calls;
}

const MODE_STYLES = {
  sea: { color: "#1864b7", dash: "6 6", rest: "none", width: 3 },
  rail: { color: "#a06216", dash: "4 4", rest: "4 4", width: 2.8 },
  truck: { color: "#176b73", dash: "2 5", rest: "2 5", width: 2.6 },
  barge: { color: "#0e7490", dash: "7 4", rest: "7 4", width: 2.8 },
  inland: { color: "#176944", dash: "3 4", rest: "3 4", width: 2.6 },
  intermodal: { color: "#6d28d9", dash: "6 3", rest: "6 3", width: 2.8 },
  other: { color: "#64748b", dash: "4 4", rest: "4 4", width: 2.6 }
};

const controls = {
  plus: "M5 12h14M12 5v14", minus: "M5 12h14",
  fit: "M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M9 12h6m-3-3v6",
  expand: "M4 10V4h6M4 4l6 6m4 4 6 6m-6 0h6v-6",
  close: "M5 5l14 14m0-14L5 19"
};

function mapButton(action, label, click) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.action = action;
  button.title = label;
  button.setAttribute("aria-label", label);
  const icon = svg("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" });
  icon.append(svg("path", { d: controls[action] }));
  button.append(icon);
  button.onclick = click;
  return button;
}

export function renderMap(host, segments, zh) {
  const t = (a, b) => zh ? a : b;
  const chart = chartSegments(segments);
  const calls = portCalls(segments, chart);
  const available = calls.filter(c => c.point);
  const bounds = chart.flatMap(c => c.points).concat(available.map(c => c.point));
  const note = document.createElement("div");
  note.className = "oc-map-note";
  const missing = calls.length - available.length;
  const hasNonSea = segments.some((segment) => segment.mode && segment.mode !== "sea");
  note.textContent = t("航线示意 · 非实时船位", "Illustration · No live positions");
  if (hasNonSea) note.textContent += t(" · 铁路/公路段为示意连线", " · Rail/road legs are schematic");
  if (missing) note.textContent += t(" · 部分港口缺少坐标", " · Some ports unlocated");
  const legend = document.createElement("div");
  legend.className = "oc-map-legend";
  const modeLabels = {
    sea: t("海运", "Sea"), rail: t("铁路", "Rail"), truck: t("卡车", "Truck"),
    barge: t("驳船", "Barge"), inland: t("内陆", "Inland"), intermodal: t("联运", "Multimodal"), other: t("其他", "Other")
  };
  const shownModes = new Set(segments.map((segment) => segment.mode || "sea"));
  for (const mode of ["sea", "rail", "truck", "barge", "inland", "intermodal", "other"]) {
    if (!shownModes.has(mode)) continue;
    const item = document.createElement("span");
    const swatch = document.createElement("i");
    const style = MODE_STYLES[mode] || MODE_STYLES.other;
    swatch.style.borderTopColor = style.color;
    swatch.style.borderTopStyle = mode === "sea" ? "solid" : "dashed";
    item.append(swatch, modeLabels[mode]);
    legend.append(item);
  }
  if (!bounds.length) {
    host.classList.add("oc-unmapped");
    host.textContent = t("暂无可定位港口，已保留原始航程信息", "Port coordinates unavailable. See itinerary.");
    return () => {};
  }
  let zoom = 1, dx = 0, dy = 0, drag;
  const xs = bounds.map(p => p[0]), ys = bounds.map(p => p[1]);
  const left = Math.min(...xs), top = Math.min(...ys);
  const span = Math.max(...xs) - left, height = Math.max(...ys) - top;
  const cx = left + span / 2, cy = top + height / 2;
  const screen = document.createElement("div");
  screen.className = "oc-screen";
  screen.tabIndex = 0;
  screen.setAttribute("aria-label", t("航线地图，方向键移动，加减号缩放", "Route map, arrow keys to pan and +/- to zoom"));
  const drawing = svg("svg", { "aria-hidden": "true", class: "oc-drawing" });
  const toolbar = document.createElement("div");
  toolbar.className = "oc-toolbar";
  const modal = document.createElement("dialog");
  modal.className = "oc-modal";
  const expand = mapButton("expand", t("放大地图", "Expand map"), () => {
    modal.append(screen);
    modal.showModal();
    reset();
    close.focus();
  });
  const close = mapButton("close", t("关闭大图", "Close map"), () => modal.close());
  modal.onclose = () => {
    host.prepend(screen);
    reset();
    expand.focus({ preventScroll: true });
  };
  const plus = mapButton("plus", t("放大", "Zoom in"), () => scale(1.35));
  const minus = mapButton("minus", t("缩小", "Zoom out"), () => scale(1 / 1.35));
  toolbar.append(plus, minus, mapButton("fit", t("复位", "Fit route"), reset), expand, close);
  screen.append(drawing, toolbar, note, legend);
  host.append(screen, modal);
  const labels = available.map(call => {
    const i = calls.indexOf(call);
    const label = document.createElement("button");
    label.className = "oc-port";
    label.type = "button";
    label.dataset.kind = i === 0 ? "from" : i === calls.length - 1 ? "to" : "via";
    label.dataset.mode = call.mode || "sea";
    const title = document.createElement("strong");
    title.textContent = portName(call.port, zh);
    const code = document.createElement("span");
    code.textContent = call.port.code;
    label.append(title, code);
    const times = [];
    for (const [kind, pair] of [["A", call.arrival], ["D", call.departure]]) {
      if (!pair) continue;
      for (const [prefix, value] of [["ET", pair.estimated], ["AT", pair.actual]]) {
        if (value) times.push(prefix + kind + "  " + localTime(value));
      }
    }
    label.title = [call.port.name, ...times].join("\n");
    label.setAttribute("aria-label", label.title);
    label.onclick = () => {
      const selected = label.getAttribute("aria-pressed") === "true";
      for (const other of labels) other.setAttribute("aria-pressed", "false");
      label.setAttribute("aria-pressed", String(!selected));
      draw();
    };
    const popup = document.createElement("span");
    popup.className = "oc-tip";
    popup.textContent = [call.port.label, ...times].join("\n");
    label.append(popup);
    screen.append(label);
    return label;
  });
  function reset() { zoom = 1; dx = dy = 0; draw(); }
  function scale(factor) {
    const changed = Math.min(8, Math.max(.6, zoom * factor));
    dx *= changed / zoom; dy *= changed / zoom; zoom = changed;
    draw();
  }
  function draw() {
    const w = screen.clientWidth, h = screen.clientHeight;
    if (!w || !h) return;
    const k = Math.min((w - (w < 510 ? 116 : 194)) / Math.max(span, 15),
      (h - 136) / Math.max(height, 15)) * zoom;
    const originX = w / 2 - 13 + dx, originY = h / 2 + 9 + dy;
    const at = ([x,y]) => [originX + (x - cx) * k, originY + (y - cy) * k];
    const group = svg("g", {});
    const [x0, y0] = at([-180,-90]);
    const width = k * 360;
    if (width <= 0) return;
    for (let x = x0 + Math.floor(-x0 / width) * width; x < w; x += width) {
      group.append(svg("image", {href: new URL("./geo/world-land.svg", import.meta.url).href, x, y: y0, width, height: k * 180}));
    }
    const spacing = k * (k > 14 ? 5 : k > 5 ? 10 : 20);
    let grid = "";
    for (let x = x0 % spacing; x < w; x += spacing) grid += "M" + x + " 0v" + h;
    for (let y = at([0,0])[1] % spacing; y < h; y += spacing) grid += "M0 " + y + "h" + w;
    group.append(svg("path", {d:grid, stroke:"#489daa", opacity:.18, "stroke-width":.75, fill:"none"}));
    const regions = [
      [101,48,"亚 洲","ASIA"],[-104,48,"北 美 洲","NORTH AMERICA"],[-61,-12,"南 美 洲","SOUTH AMERICA"],
      [22,52,"欧 洲","EUROPE"],[20,12,"非 洲","AFRICA"],[134,-25,"澳 大 利 亚","AUSTRALIA"],
      [-164,16,"太 平 洋","PACIFIC OCEAN"],[-37,17,"大 西 洋","ATLANTIC OCEAN"],[75,-12,"印 度 洋","INDIAN OCEAN"]
    ];
    for (const [lon, lat, chinese, english] of regions) {
      const [x,y] = at([lon + 360 * Math.round((cx - lon) / 360), -lat]);
      if (x < 55 || x > w-55 || y < 35 || y > h-40 ||
        available.some(call => {
          const [px,py] = at(call.point);
          return Math.abs(px-x)<91 && Math.abs(py-y)<78;
        })) continue;
      const text = svg("text", {x,y,"text-anchor":"middle"});
      text.textContent = t(chinese, english);
      group.append(text);
    }
    chart.forEach(({points}, i) => {
      if (points.length < 2) return;
      const d = curve(points.map(at));
      const mode = segments[i].mode || "sea";
      const line = MODE_STYLES[mode] || MODE_STYLES.other;
      const style = {d, fill:"none", "stroke-linecap":"round"};
      group.append(svg("path", {...style, stroke:"#fff", "stroke-width":6, opacity:.78}));
      const started = segments[i].departure.actual || segments[i].arrival.actual;
      group.append(svg("path", {...style, stroke:line.color, "stroke-width":line.width,
        "stroke-dasharray":started ? line.rest : line.dash}));
    });
    const occupied = [];
    available.forEach(({point}, index) => {
      const [x,y] = at(point);
      const label = labels[index];
      const color = label.dataset.kind === "to" ? "#067e78" : "#174e87";
      group.append(svg("circle", {cx:x, cy:y, r:13, fill:color, opacity:.16}),
        svg("circle", {cx:x,cy:y,r:6,fill:color,stroke:"white","stroke-width":2.5}));
      const lw = label.offsetWidth, lh = label.offsetHeight;
      const clampX = a => Math.min(w - lw - (y < 220 ? 50 : 7), Math.max(6, a));
      const locations = [[x-lw/2,y-lh-19],[x-lw/2,y+19],[x-lw-20,y-lh/2],[x+20,y-lh/2],
        [x-lw/2,y-lh-77],[x-lw/2,y+77]].map(([a,b]) => [clampX(a),b]);
      const free = ([l,r]) => r >= 6 && r+lh <= h-28 &&
        !occupied.some(([l2,r2,w2]) => l+lw+6 > l2 && l < l2+w2+6 && Math.abs(r2-r)<lh+6);
      const [a,b] = locations.find(([l,r]) => free([l,r]) && !available.some(call => {
        const [px,py] = at(call.point);
        return px > l-10 && px < l+lw+10 && py > r-10 && py < r+lh+10;
      })) || locations.find(free) || locations[0];
      occupied.push([a,b,lw]);
      group.append(svg("line", {x1:x,y1:y,x2:a+lw/2,y2:b+lh/2,stroke:color,"stroke-width":1.25}));
      label.style.left = a + "px"; label.style.top = b + "px";
      label.style.visibility = x < 0 || x>w || y<0 || y>h ? "hidden" : "";
      label.classList.toggle("oc-tip-up", b > h/2);
      label.classList.toggle("oc-tip-right", a > w/2);
    });
    drawing.replaceChildren(group);
    plus.disabled = zoom >= 8;
    minus.disabled = zoom <= .6;
  }
  screen.onpointerdown = e => {
    if (e.target.closest("button") || e.button !== 0) return;
    for (const l of labels) l.setAttribute("aria-pressed","false");
    drag = [e.clientX - dx, e.clientY - dy];
    screen.setPointerCapture(e.pointerId);
  };
  screen.onpointermove = e => {
    if (!drag) return;
    dx = e.clientX - drag[0]; dy = e.clientY - drag[1]; draw();
  };
  screen.onlostpointercapture = () => { drag = null; };
  screen.onkeydown = e => {
    if (!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","+","-","=","0"].includes(e.key)) return;
    e.preventDefault();
    if (e.key === "0") return reset();
    if (e.key.length === 1) return scale(e.key === "-" ? 1/1.35 : 1.35);
    dx += e.key === "ArrowLeft" ? 40 : e.key === "ArrowRight" ? -40 : 0;
    dy += e.key === "ArrowUp" ? 40 : e.key === "ArrowDown" ? -40 : 0;
    draw();
  };
  const observer = new ResizeObserver(draw);
  observer.observe(screen);
  draw();
  return () => { observer.disconnect(); modal.onclose = null; modal.close(); };
}
