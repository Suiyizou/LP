import { reportCargoColor } from "./packingReportModel.js";
import { accessMessage, placementRef as ref } from "../i18n/loadingAccessText.js";
import { accessSheetText } from "../i18n/packingAccessText.js";

const W = 1800,
  H = 2480,
  L = 76,
  R = W - L,
  span = R - L,
  pageSize = 16;
const ink = "#142f4a",
  muted = "#536b84",
  blue = "#175da9",
  orange = "#b45514",
  red = "#ad2f1e";
const statusColor = (key) => (key === "pass" ? blue : key === "review" ? orange : red);
const paperColor = (key) => (key === "pass" ? "#eaf3fe" : key === "review" ? "#fff4e6" : "#ffede8");
const num = (value) =>
  value == null || value === "" || !Number.isFinite(Number(value))
    ? "—"
    : Number(value).toLocaleString("en-US", { maximumFractionDigits: 3 });
export const accessCaption = (access, t) =>
  access.status === "review" && !access.steps.length ? t.noOrder : t[access.status];

function fill(ctx, x, y, w, h, c) {
  ctx.fillStyle = c;
  ctx.fillRect(x, y, w, h);
}
function label(ctx, value, x, y, size = 26, color = ink, weight = 500, width = span, align = "left") {
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.font = weight + " " + size + 'px "Microsoft YaHei", Arial, sans-serif';
  let text = String(value).replace(/\s+/g, " ");
  if (ctx.measureText(text).width > width) {
    const chars = Array.from(text);
    let lo = 0,
      hi = chars.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(chars.slice(0, mid).join("") + "…").width <= width) lo = mid;
      else hi = mid - 1;
    }
    text = chars.slice(0, lo).join("") + "…";
  }
  ctx.fillText(text, x, y);
}
const hasDoor = (access) => Boolean(access?.doorEnd && !access.issues.some((i) => i.code === "special"));
export function doorCaption(access, t) {
  if (!hasDoor(access)) return "";
  return access.doorEnd === "min" ? t.door + "   →   " + t.nose : t.nose + "   ←   " + t.door;
}
export function markDoor(ctx, access, x, y, w, h) {
  if (!hasDoor(access)) return;
  const doorLeft = access.doorEnd === "min";
  const edge = doorLeft ? x : x + w;
  const sign = doorLeft ? 1 : -1;
  const color = access.status === "blocked" ? red : "#ec731f";
  const opening = Number(access.doorWidthCm);
  const height = opening > 0 && access.widthCm > 0 ? Math.min(h, (h * opening) / access.widthCm) : h;
  const top = y + (h - height) / 2;
  fill(ctx, edge - 5, top, 10, height, color);
  for (const pct of [0, 1]) {
    const cy = top + height * pct;
    fill(ctx, edge - 5, cy - 4, sign * 30, 8, color);
  }
}

function loadMap(ctx, box, steps, t) {
  const a = box.access;
  const [l, w] = box.dimensions;
  if (!(l > 0 && w > 0) || !a.units.length || a.issues.some((i) => i.code === "special")) {
    label(ctx, t.noPath, W / 2, 670, 30, muted, 600, span, "center");
    return;
  }
  const scale = Math.min((span - 144) / l, 422 / w);
  const x = (W - l * scale) / 2,
    y = 678 - (w * scale) / 2;
  const shown = new Map(steps.map((s) => [s.index, s.order]));
  fill(ctx, x, y, l * scale, w * scale, "#edf3f9");
  const visible = (a.units || []).filter(
    (u) => [u.x, u.y, u.l, u.w, u.z].every(Number.isFinite) && u.l > 0 && u.w > 0
  );
  const blocked = !steps.length;
  const problems = new Set(
    a.issues.filter((i) => i.severity === "blocked").flatMap((i) => [i.index, i.otherIndex])
  );
  // Draw real footprints only. Do not use a computational envelope as a truck route.
  const stack = new Map();
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, l * scale, w * scale);
  ctx.clip();
  for (const u of visible.sort((a, b) => a.z - b.z)) {
    const left = x + u.x * scale,
      top = y + u.y * scale,
      width = u.l * scale,
      height = u.w * scale;
    const n = shown.get(u.index);
    const selected = blocked || n !== undefined;
    const color = blocked
      ? problems.has(u.index)
        ? "#ffc7b8"
        : "#d8e3ee"
      : selected
        ? reportCargoColor(box.rows[u.index])
        : "#dee7ef";
    fill(ctx, left, top, width, height, color);
    ctx.strokeStyle = "white";
    ctx.lineWidth = 2;
    ctx.strokeRect(left, top, width, height);
    if (!selected) continue;
    const cx = left + width / 2,
      cy = top + height / 2;
    const key = Math.round(cx) + "-" + Math.round(cy);
    if (!stack.has(key)) stack.set(key, { cx, cy, width, height, steps: [], alert: false });
    if (problems.has(u.index)) stack.get(key).alert = true;
    stack.get(key).steps.push(blocked ? ref(u.index) : n);
  }
  for (const cell of stack.values()) {
    const { cx, cy, width, height, steps } = cell;
    if (!blocked) steps.sort((a, b) => a - b);
    const msg = steps.join(" / ");
    const tagWidth = Math.min(width - 5, Math.max(56, msg.length * 16 + 24));
    if (tagWidth < 48 || height < 50) continue;
    fill(ctx, cx - tagWidth / 2, cy - 22, tagWidth, 44, cell.alert ? red : blocked ? muted : ink);
    label(ctx, msg, cx, cy + 1, 25, "#fff", 750, tagWidth - 6, "center");
  }
  ctx.restore();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, l * scale, w * scale);
  markDoor(ctx, a, x, y, l * scale, w * scale);
  const min = a.doorEnd === "min";
  label(ctx, (min ? t.door : t.nose) + " · X 0", x, y + w * scale + 34, 24, min ? orange : muted, 700, 400);
  label(
    ctx,
    (min ? t.nose : t.door) + " · X " + num(l),
    x + l * scale,
    y + w * scale + 34,
    24,
    min ? muted : orange,
    700,
    400,
    "right"
  );
}
function rowsTable(ctx, box, rows, t) {
  const x = [76, 178, 291, 610, 777, 1168, 1321, 1478, 1629, 1724];
  const headings = [t.step, t.ref, t.cargo, t.mass, t.position, t.distance, t.route, t.support, t.check];
  fill(ctx, L, 963, span, 71, ink);
  headings.forEach((s, i) => label(ctx, s, x[i] + 12, 999, 24, "#fff", 700, x[i + 1] - x[i] - 18));
  const unitByIndex = new Map(box.access.units.map((u) => [u.index, u]));
  const rowH = Math.min(95, Math.floor(1200 / rows.length));
  rows.forEach((step, i) => {
    const row = box.rows[step.index],
      u = unitByIndex.get(step.index);
    const y = 1034 + i * rowH,
      cy = y + rowH / 2;
    fill(ctx, L, y, span, rowH, i % 2 ? "#fff" : "#f0f5fa");
    fill(ctx, L, y + 8, 8, rowH - 16, reportCargoColor(row));
    const ids = step.supportIndices.map(ref);
    const support =
      ids.length > 2 ? ids[0] + " +" + (ids.length - 1) : ids[0] || (u?.z === 0 ? t.floor : "—");
    const coords = u ? [u.x, u.y, u.z].map(num).join(" / ") : "—";
    const fields = [
      step.order,
      row.reference,
      row.name || "—",
      num(row.weightKg),
      coords,
      num(step.distanceCm),
      num(box.access.settings.truckWidthCm ? step.truckYCm : null),
      support,
    ];
    fields.forEach((v, j) => {
      const hint =
        j === 1 && row.loadingOrder
          ? t.original + " " + num(row.loadingOrder)
          : j === 2 && row.quantity > 1
            ? "× " + num(row.quantity)
            : j === 6 && box.access.settings.truckWidthCm && Math.abs(step.sideShiftCm) > 0.0001
              ? t.offset + " " + (step.sideShiftCm > 0 ? "+" : "") + num(step.sideShiftCm)
              : j === 7 && ids.length === 2
                ? ids[1]
                : "";
      const left = x[j] + (j ? 12 : 20);
      label(
        ctx,
        v,
        left,
        cy - (hint ? 13 : 0),
        j ? 24 : 31,
        j ? ink : blue,
        [0, 1, 2].includes(j) ? 700 : 500,
        x[j + 1] - left - 6
      );
      if (hint)
        label(ctx, hint, left, cy + 17, j === 7 ? 24 : 20, j === 7 ? ink : muted, 500, x[j + 1] - left - 6);
    });
    ctx.strokeStyle = "#8093a7";
    ctx.lineWidth = 2;
    ctx.strokeRect(x[8] + 21, cy - 14, 28, 28);
  });
}

function title(ctx, box, t, diagnostics, page, pages) {
  const access = box.access;
  const s = access.settings || {};
  fill(ctx, 0, 0, W, H, "#fff");
  fill(ctx, 0, 0, W, 14, blue);
  fill(ctx, L, 53, 12, 30, "#ef8035");
  label(ctx, "LOGISTICS+   /   OCEAN FREIGHT", L + 30, 69, 24, blue, 700);
  label(
    ctx,
    t.box +
      " " +
      box.index +
      "   /   " +
      (box.container.name || box.container.id || "—") +
      "    ·    " +
      page +
      " / " +
      pages,
    R,
    69,
    28,
    blue,
    700,
    820,
    "right"
  );
  label(
    ctx,
    diagnostics ? (access.status === "blocked" ? t.diagnostics : t.reasons) : t.title,
    L,
    155,
    53,
    ink,
    800,
    785
  );
  label(ctx, doorCaption(access, t), R, 155, 39, ink, 750, 720, "right");
  fill(ctx, L, 219, span, 92, "#edf3fa");
  const source = [
    [t.clear, [access.doorWidthCm, access.doorHeightCm].map(num).join(" × ")],
    [t.truck, [s.truckWidthCm, s.truckHeightCm, s.truckLengthCm].map(num).join(" × ")],
    [t.rated, num(s.capacityKg) + " kg"],
    [t.lift, num(s.liftHeightCm)],
    [t.forks, num(s.forkLengthCm)],
    [t.shift, num(s.shiftCm)],
  ];
  const cols = [L, 399, 830, 1130, 1350, 1550, R];
  source.forEach(([caption, v], i) => {
    label(ctx, caption, cols[i] + 16, 246, 22, muted, 500, cols[i + 1] - cols[i] - 27);
    label(ctx, v, cols[i] + 16, 282, 26, ink, 700, cols[i + 1] - cols[i] - 27);
  });
  fill(ctx, L, 325, span, 108, paperColor(access.status));
  label(ctx, accessCaption(access, t), L + 20, 355, 27, statusColor(access.status), 750, 510);
  const values = [
    [t.gap, access.gapCm],
    [t.side, s.sideClearanceCm],
    [t.travel, s.travelLiftCm],
    [t.approach, s.approachCm],
    ...(s.doorReserveCm != null ? [[t.reserve, s.doorReserveCm]] : []),
  ];
  label(
    ctx,
    values.map(([k, v]) => k + " " + num(v)).join("   ·   ") + " cm",
    R - 20,
    355,
    21,
    muted,
    600,
    1090,
    "right"
  );
}
function lines(ctx, content, maxWidth) {
  ctx.font = '500 26px "Microsoft YaHei",Arial,sans-serif';
  const result = [];
  let line = "";
  for (const c of Array.from(content)) {
    if (ctx.measureText(line + c).width > maxWidth && line) {
      result.push(line);
      line = "";
    }
    line += c;
  }
  if (line) result.push(line);
  return result;
}

export function renderAccessSheets(options, box) {
  const a = box.access;
  const t = accessSheetText(options.locale);
  const blocked = a.status === "blocked";
  const steps = blocked ? [] : a.steps;
  const reasons = [...new Set(a.issues.map((issue) => accessMessage(issue, options.locale)))];
  for (const step of steps) {
    if (step.supportIndices.length > 2)
      reasons.push(ref(step.index) + " · " + t.support + "  " + step.supportIndices.map(ref).join(" / "));
  }
  if (!steps.length && !reasons.length) reasons.push(t.noPath);
  const make = () => {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    canvas.__reportPageBreaks = [0, H];
    canvas.__reportLocale = options.locale || "zh-CN";
    return canvas;
  };
  const visible = blocked ? 0 : Math.ceil(steps.length / pageSize);
  const measure = document.createElement("canvas").getContext("2d");
  const detailLines =
    !steps.length || reasons.length > 1 || lines(measure, reasons[0] || "", span - 90).length > 1
      ? reasons.flatMap((v, i) =>
          lines(measure, v, span - 164).map((part, n) => ({ number: n ? null : i + 1, part }))
        )
      : [];
  const perPage = 20;
  const diagnostics = Math.ceil(detailLines.length / perPage);
  const count = visible + diagnostics;
  const pages = [];
  for (let n = 0; n < count; n++) {
    const canvas = make(),
      ctx = canvas.getContext("2d");
    const notes = n >= visible;
    title(ctx, box, t, notes, n + 1, count);
    const msg = notes
      ? blocked
        ? t.blockedNote
        : steps.length
          ? t.reasons
          : t.noPath
      : reasons[0] || t.allClear;
    label(ctx, msg, L + 20, 400, 24, ink, 500, span - 40);
    const list = steps.slice(n * pageSize, n * pageSize + pageSize);
    loadMap(ctx, box, list, t);
    if (notes) {
      fill(ctx, L, 963, span, 71, ink);
      label(ctx, t.reasons + "   /   " + num(reasons.length), L + 24, 998, 26, "#fff", 700);
      const start = (n - visible) * perPage;
      detailLines.slice(start, start + perPage).forEach(({ number, part }, index) => {
        const y = 1034 + index * 60;
        fill(ctx, L, y, span, 60, index % 2 ? "#fff" : "#f0f5fa");
        if (number) label(ctx, String(number), L + 20, y + 30, 24, statusColor(a.status), 700, 105);
        label(ctx, part, L + 136, y + 30, 26, ink, 500, span - 150);
      });
    } else rowsTable(ctx, box, list, t);
    fill(ctx, L, 2260, span, 2, "#d7e3ec");
    label(ctx, notes ? t.details : t.mapNote, L, 2302, 23, muted, 500, span - 220);
    label(ctx, n + 1 + " / " + count, R, 2302, 23, blue, 600, 180, "right");
    label(ctx, t.read, L, 2350, 23, muted);
    label(ctx, t.cautions, L, 2398, 23, muted);
    pages.push(canvas);
  }
  return pages;
}
