import { accessCaption, doorCaption, markDoor, renderAccessSheets } from "./packingAccessSheet.js";
import { accessSheetText } from "../i18n/packingAccessText.js";
import { buildPackingReportModel, reportNumber, reportCargoColor as colorFor } from "./packingReportModel.js";
import { cargoConstraintFlags } from "../utils/cargoConstraints.js";
import { quickSheetText } from "../i18n/packingQuickSheetText.js";

const W = 1800,
  H = 2480,
  X = 76,
  R = W - X,
  span = R - X;
const ink = "#122f4a",
  muted = "#526c84",
  blue = "#205eb6",
  alert = "#ae4419";
const fmt = (v, digits = 2) =>
  reportNumber(v) === null ? "—" : Number(v).toLocaleString("en-US", { maximumFractionDigits: digits });
const withUnit = (v, unit, digits) => (reportNumber(v) === null ? "—" : fmt(v, digits) + " " + unit);
const size = (values) => values.map((v) => fmt(v, 3)).join(" × ");
const keyFor = (item) => (item.cargoNo ? "#" + item.cargoNo : "—");

function fill(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function label(ctx, value, x, y, fontSize, color = ink, weight = 500, align = "left", width = span) {
  ctx.font = `${weight} ${fontSize}px "Microsoft YaHei", Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  let text = String(value).replace(/\s+/g, " ");
  if (ctx.measureText(text).width > width) {
    const letters = Array.from(text);
    let lo = 0,
      hi = letters.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(letters.slice(0, mid).join("") + "…").width <= width) lo = mid;
      else hi = mid - 1;
    }
    text = letters.slice(0, lo).join("") + "…";
  }
  ctx.fillText(text, x, y);
}

// A group is a single placement with aggregate mass. Never invent locations for its pieces.
export function physicalProjection(row) {
  const real = row.physicalDimensions.every((n) => n > 0);
  const [l, w, h] = real ? row.physicalDimensions : row.placedDimensions;
  const [x0, y0, z0] = row.coordinates;
  if (![l, w, h].every((n) => n > 0) || !row.coordinates.every(Number.isFinite)) return null;
  const x = real ? (reportNumber(row.physicalXCm) ?? x0 + Math.max(0, row.lengthCm - l) / 2) : x0;
  const y = real ? (reportNumber(row.physicalYCm) ?? y0 + Math.max(0, row.widthCm - w) / 2) : y0;
  const z = real ? (reportNumber(row.physicalZCm) ?? z0) : z0;
  if (![x, y, z].every(Number.isFinite)) return null;
  return { x, y, z, l, w, h, real, color: colorFor(row), ref: keyFor(row) };
}

function range(values, divisor = 1) {
  let low = Infinity,
    high = -Infinity;
  for (const v of values) {
    if (v === null || v < 0) return "—";
    low = Math.min(low, v / divisor);
    high = Math.max(high, v / divisor);
  }
  return low <= high ? `${fmt(low, 4)}${high > low ? "–" + fmt(high, 4) : ""} cm` : "—";
}

function heading(ctx, options, box, remaining, t) {
  fill(ctx, 0, 0, W, H, "#fff");
  fill(ctx, 0, 0, W, 15, blue);
  fill(ctx, X, 61, 12, 29, "#eb7728");
  label(ctx, "LOGISTICS+   /   OCEAN FREIGHT", X + 29, 76, 24, blue, 700);
  label(
    ctx,
    `${t.task}  ${options.taskId || "—"}    /    ${(options.generatedAt || new Date()).toLocaleString(options.locale || "zh-CN")}`,
    R,
    77,
    24,
    muted,
    500,
    "right",
    1000
  );
  label(ctx, (options.example ? t.example + " · " : "") + t.title, X, 160, 59, ink, 800, "left", 870);
  label(
    ctx,
    `${t.box}  ${String(box.index).padStart(2, "0")}   /   ${box.container.name || box.container.id || "—"}`,
    R,
    147,
    40,
    blue,
    700,
    "right",
    740
  );
  label(ctx, `${t.size}   ${size(box.dimensions)} cm`, R, 204, 26, muted, 500, "right", 750);

  const severity = box.balanceValidation?.severity ??
    options.evaluation?.packedBoxes?.find(item=>Number(item.index)===Number(box.index))?.balanceValidation?.severity;
  if (severity==="yellow" || severity==="red") {
    label(ctx, severity==="red"?t.blocked:t.review, X, 219, 28, alert, 700, "left", 750);
  }
  const access = box.access;
  if (access) {
    const words=accessSheetText(options.locale);
    const accent = access.status==="pass" ? blue : alert;
    const caption = accessCaption(access, words);
    label(ctx, caption, X + (["yellow","red"].includes(severity) ? 385 : 0), 219, 27, accent, 750, "left", 590);
  }
  const gaps = box.rows.map((row) => reportNumber(row.horizontalGapCm) ?? reportNumber(options.globalGapCm));
  const needsGap = gaps.some((v) => v === 0);
  const metrics = [
    [
      t.pieces,
      fmt(box.quantity),
      `${box.inventory.length} ${t.count}` +
        (remaining === null ? "" : `    /    ${t.omitted} ${fmt(remaining)}`),
    ],
    [
      t.weight,
      withUnit(box.weightKg, "kg"),
      box.hasMissingWeight
        ? t.checkWeight
        : t.payload +
          " " +
          withUnit(box.payloadKg, "kg") +
          (box.weightPercent === null ? "" : " · " + fmt(box.weightPercent, 1) + "%"),
      box.hasMissingWeight,
    ],
    [t.volume, withUnit(box.volumeM3, "m³", 3), t.utilization + " " + withUnit(box.fillPercent, "%", 1)],
    [t.gap, range(gaps), needsGap ? t.checkGap : t.eachSide + " " + range(gaps, 2), needsGap],
  ];
  const col = span / 4;
  fill(ctx, X, 251, span, 170, "#f0f5fb");
  metrics.forEach(([title, value, info, warning], i) => {
    const x = X + i * col;
    if (i) fill(ctx, x, 277, 2, 116, "#d5e1ee");
    label(ctx, title, x + 27, 286, 26, muted, 500);
    label(ctx, value, x + 27, 342, 41, warning ? alert : ink, 800, "left", col - 40);
    label(ctx, info, x + 27, 393, 23, warning ? alert : muted, 500, "left", col - 34);
  });
}

function dot(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = "#f97316";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "white";
  ctx.stroke();
}

function drawViews(ctx, box, rows, t) {
  label(ctx, "01", X, 493, 26, blue, 700);
  label(ctx, t.layout, X + 65, 492, 36, ink, 800);
  label(ctx, t.key, R, 493, 25, muted, 500, "right");
  const [length, width, height] = box.dimensions;
  if (![length, width, height].every((n) => n > 0) || rows.some((row) => !row)) {
    label(ctx, t.noGeometry, W / 2, 970, 34, alert, 700, "center");
    return;
  }
  // A projection can make a rear stack appear to rest on a non-stackable front
  // pallet. Show two actual section cuts if each piece intersects exactly one.
  const cuts = [width / 4, (3 * width) / 4];
  const intersects = (row, cut) => row.y < cut && row.y + row.w > cut;
  const split =
    rows.some((row) => row.z > 0) &&
    cuts.every((cut) => rows.some((row) => intersects(row, cut))) &&
    rows.every((row) => intersects(row, cuts[0]) !== intersects(row, cuts[1]));
  const maxHeight = rows.reduce((h, row) => Math.max(h, row.z + row.h), height);
  const topScale = Math.min((span - 188) / length, split ? 481 / width : 825 / (width + maxHeight));
  const sideScale = split ? Math.min((span - 60) / (length * 2), 305 / maxHeight) : topScale;
  const y = 550 + ((split ? 764 : 825) - width * topScale - maxHeight * sideScale) / 2;
  const center = box.balance?.center;
  if (center) {
    dot(ctx, W / 2 - 140, 492, 14);
    label(ctx, t.mass, W / 2 - 112, 493, 25, muted, 500);
  }
  for (const view of split ? [0, 1, 2] : [0, 1]) {
    const side = view > 0;
    const section = split && side;
    const scale = side ? sideScale : topScale;
    const plotWidth = length * scale;
    const axis = section ? (view === 1 ? X + (span - 60) / 4 : R - (span - 60) / 4) : W / 2;
    const x = axis - plotWidth / 2;
    const h = (side ? maxHeight : width) * scale;
    const top = side ? y + width * topScale + (split ? 136 : 75) : y;
    const bottom = top + h;
    const frameTop = side ? bottom - height * scale : top;
    const markerX = center && x + center.xCm * scale;
    const markerY = center && (side ? bottom - center.zCm * scale : top + center.yCm * scale);
    if (section) label(ctx, t.side + " " + (view === 1 ? "A" : "B"), axis, top - 33, 26, blue, 700, "center");
    else label(ctx, side ? t.side : t.top, x - 21, top + h / 2, 26, blue, 700, "right");
    fill(ctx, x, top, plotWidth, h, "#f0f5fb");
    for (let i = 1; i < 10; i++) fill(ctx, x + (plotWidth * i) / 10, top, 1, h, "#d5e1ee");
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, top, plotWidth, h);
    ctx.clip();
    const sorted = (section ? rows.filter((row) => intersects(row, cuts[view - 1])) : [...rows]).sort(
      (a, b) => (side ? b.y - a.y : a.z - b.z)
    );
    for (const row of sorted) {
      const left = x + row.x * scale,
        ty = side ? bottom - (row.z + row.h) * scale : top + row.y * scale;
      const w = row.l * scale,
        depth = (side ? row.h : row.w) * scale;
      fill(ctx, left, ty, w, depth, row.color);
      ctx.lineWidth = Math.min(2, w / 5, depth / 5);
      ctx.strokeStyle = "#ffffff";
      ctx.strokeRect(left, ty, w, depth);
      const badge = 24 + row.ref.length * 16;
      if (w > badge + 8 && depth >= 48 && row.ref !== "—") {
        const cx = left + w / 2;
        let cy = ty + depth / 2;
        if (!section && center && Math.abs(markerX - cx) < badge / 2 + 20 && Math.abs(markerY - cy) < 38) {
          if (depth < 92) continue;
          cy = markerY < cy ? ty + depth - 23 : ty + 23;
        }
        fill(ctx, cx - badge / 2, cy - 18, badge, 36, "rgba(11,34,60,0.77)");
        label(ctx, row.ref, cx, cy + 1, 23, "#fff", 700, "center");
      }
    }
    ctx.setLineDash([14, 10]);
    ctx.strokeStyle = "rgba(20,46,79,0.62)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(axis, top);
    ctx.lineTo(axis, bottom);
    ctx.stroke();
    ctx.restore();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#345675";
    ctx.strokeRect(x, frameTop, plotWidth, bottom - frameTop);
    if (!section && center) dot(ctx, markerX, markerY, 14);
    if (!side && split) {
      cuts.forEach((cut, i) => {
        const yCut = top + cut * scale;
        const edge = x + plotWidth;
        fill(ctx, edge, yCut - 2, 22, 4, blue);
        label(ctx, i === 0 ? "A" : "B", edge + 32, yCut, 29, blue, 800);
      });
    }
    if (!side) {
      markDoor(ctx,box.access,x,top,plotWidth,h);
      const caption=doorCaption(box.access,accessSheetText(ctx.canvas.__reportLocale));
      label(ctx, t.origin + "   0", x, bottom + 37, 23, muted);
      label(ctx, caption||t.center, W / 2, bottom + 37, 26, caption ? blue : muted, 700, "center", Math.max(180,plotWidth-440));
      label(ctx, t.end + "   " + fmt(length, 3) + " cm", x + plotWidth, bottom + 37, 23, muted, 500, "right");
    }
  }
}

export function handlingLabels(cargo, locale) {
  const { noRotate, keepUpright, nonStack } = cargoConstraintFlags(cargo);
  const t = quickSheetText(locale);
  return [noRotate ? t.locked : keepUpright ? t.upright : "", nonStack ? t.noTop : ""].filter(Boolean);
}

function manifest(ctx, box, t) {
  label(ctx, "02", X, 1527, 26, blue, 700);
  label(ctx, t.stock, X + 65, 1526, 36, ink, 800);
  const rows = box.inventory.slice(0, 7);
  if (rows.length < box.inventory.length)
    label(ctx, `${t.more} ${rows.length} ${t.others}`, R, 1527, 25, muted, 500, "right");
  const labels = [t.part, t.name, t.netSize, t.qty, t.kg, t.rules];
  const x = [X + 22, X + 144, X + 568, X + 980, X + 1198, X + 1260];
  fill(ctx, X, 1573, span, 65, ink);
  labels.forEach((text, i) =>
    label(ctx, text, x[i], 1606, 25, "#fff", 600, i === 3 || i === 4 ? "right" : "left")
  );
  const rh = Math.min(140, Math.floor(598 / Math.max(1, rows.length)));
  rows.forEach((item, i) => {
    const y = 1638 + i * rh,
      cy = y + rh / 2;
    fill(ctx, X, y, span, rh, i % 2 ? "#fff" : "#f3f7fb");
    fill(ctx, X, y + 9, 10, rh - 18, colorFor(item));
    label(ctx, keyFor(item), x[0], cy, 28, ink, 800, "left", 112);
    label(ctx, item.name || "—", x[1], cy, 28, ink, 700, "left", 395);
    label(ctx, size(item.sourceDimensions), x[2], cy, 26, muted, 500, "left", 323);
    label(ctx, fmt(item.quantity), x[3], cy, 29, ink, 700, "right", 92);
    label(ctx, fmt(item.weightKg), x[4], cy, 29, ink, 700, "right", 190);
    const tags = handlingLabels(item, ctx.canvas.__reportLocale);
    if (!tags.length) label(ctx, "—", x[5], cy, 25, muted);
    tags.forEach((txt, j) => {
      const warn = txt === t.noTop,
        yy = cy + (j - (tags.length - 1) / 2) * 37;
      fill(ctx, x[5], yy - 16, 6, 32, warn ? "#e37932" : blue);
      label(ctx, txt, x[5] + 16, yy, 24, warn ? alert : blue, 700);
    });
  });
}

export function renderQuickSheet(options, box, remaining = null) {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.__reportPageBreaks = [0, H];
  canvas.__reportLocale = options.locale || "zh-CN";
  const ctx = canvas.getContext("2d"),
    t = quickSheetText(options.locale);
  const rows = box.rows.map(physicalProjection);
  heading(ctx, options, box, remaining, t);
  drawViews(ctx, box, rows, t);
  manifest(ctx, box, t);
  fill(ctx, X, 2265, span, 2, "#d5e1ee");
  label(ctx, t.note, X, 2317, 24, muted);
  label(ctx, t.safety + (rows.some((row) => !row?.real) ? "  " + t.fallback : ""), X, 2371, 24, muted);
  return canvas;
}

function boxModel(options) {
  const model = buildPackingReportModel(options, [
    { index: options.boxIndex || 1, container: options.container, placements: options.placements },
  ]);
  return model.boxes[0];
}

export function renderBoxQuickSheet(options) {
  return renderQuickSheet(options, boxModel(options));
}

export function renderBoxReportSheets(options) {
  const box = boxModel(options);
  return [renderQuickSheet(options,box), ...renderAccessSheets(options,box)];
}
