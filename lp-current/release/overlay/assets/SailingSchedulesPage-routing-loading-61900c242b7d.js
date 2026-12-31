// Shared by the rendered summary and workbook summary. Never infer port calls.
function lpRouting(row) {
  const nodes = Array.isArray(row.routeNodes) ? row.routeNodes : [];
  return nodes
    .map((node) => {
      const name =
        node.portName ||
        node.port?.name ||
        node.portCode ||
        node.port?.code ||
        "";
      if (name === node.portCode && node.type === "origin")
        return row.originPort || name;
      if (name === node.portCode && node.type === "destination")
        return row.destinationPort || name;
      return name;
    })
    .filter(Boolean)
    .join(" → ");
}
function lpSummaryRows(rows) {
  return [...rows].sort(
    (a, b) =>
      ia(a).localeCompare(ia(b)) ||
      String(a.serviceName || a.routeName || "").localeCompare(
        String(b.serviceName || b.routeName || ""),
      ) ||
      String(a.originPortCode || "").localeCompare(
        String(b.originPortCode || ""),
      ) ||
      String(a.destinationPortCode || "").localeCompare(
        String(b.destinationPortCode || ""),
      ) ||
      String(a.etd || "9999").localeCompare(String(b.etd || "9999")) ||
      String(a.eta || "9999").localeCompare(String(b.eta || "9999")) ||
      String(a.id).localeCompare(String(b.id)),
  );
}
function lpSummaryCells(row) {
  return [
    ia(row),
    row.serviceName || row.routeName || "—",
    Ia(row) || "—",
    fa(row.etd, row.etdTimeKnown !== false),
    Ma(row.originPort, row.originPortCode) +
      " → " +
      Ma(row.destinationPort, row.destinationPortCode),
    lpRouting(row) || "未提供",
    Number.isFinite(row.transitDays) ? row.transitDays : "未提供",
  ];
}
function lpWorkbookTable(headers, rows, required = 12) {
  const columns = headers.map((_, index) => index).filter(index =>
    index < required || rows.some(row => row[index] != null && row[index] !== ""));
  return { headers: columns.map(index => headers[index]),
    rows: rows.map(row => columns.map(index => row[index] == null || row[index] === "" ? "—" : row[index])) };
}
const lpSummaryHeaders = [
  "船司",
  "航线",
  "船名 / 航次",
  "开航日期",
  "起运地 → 目的地",
  "ROUTING（已公布节点）",
  "航程（天）",
];
function lpRenderSummary(rows, onDetails) {
  const groups = new Map();
  for (const row of lpSummaryRows(rows)) {
    const key = JSON.stringify([
      ia(row),
      row.serviceName || row.routeName || "",
      row.originPortCode,
      row.destinationPortCode,
    ]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return (
    m(),
    $(
      "section",
      { class: "lp-routing-summary" },
      [
        i("h3", null, "船司与航线汇总"),
        ...[...groups].map(([key, sailings]) =>
          i("details", { key, open: true, class: "lp-route-group" }, [
            i(
              "summary",
              null,
              `${ia(sailings[0])} · ${sailings[0].serviceName || sailings[0].routeName || "未提供航线名称"} · ${sailings[0].originPortCode || sailings[0].originPort} → ${sailings[0].destinationPortCode || sailings[0].destinationPort}（${sailings.length} 班）`,
            ),
            i("div", { class: "lp-route-scroll", tabindex: 0 }, [
              i("table", null, [
                i("thead", null, [
                  i(
                    "tr",
                    null,
                    lpSummaryHeaders
                      .slice(2)
                      .map((label) => i("th", null, label))
                      .concat([i("th", null, "详情")]),
                  ),
                ]),
                i(
                  "tbody",
                  null,
                  sailings.map((row) =>
                    i(
                      "tr",
                      { key: row.id },
                      lpSummaryCells(row)
                        .slice(2)
                        .map((value) => i("td", null, String(value)))
                        .concat([
                          i("td", null, [
                            i(
                              "button",
                              {
                                type: "button",
                                onClick: () => onDetails("details", row),
                              },
                              "查看",
                            ),
                          ]),
                        ]),
                    ),
                  ),
                ),
              ]),
            ]),
          ]),
        ),
      ],
      -2,
    )
  );
}

import { c as Jl, a as vl, b as $t, d as Ql, e as Xl, f as wa, g as Aa, h as Ca, i as Da, r as ml, l as pl, s as hl, j as yt, k as kt, m as gl, n as bl, o as nn, p as sn, q as rn, t as ft, u as on, v as un, w as Kt } from "./index-BjiLamX-.js"; import { i as cl, d as de, b as Be, a as Ce, u as Ze, E as Pe, c as en, g as an, e as fl, f as ba, h as ya, j as et, w as Mt, a7 as tn, a6 as ln } from "./base-CXsyfx0l.js";
import { E as dn } from "./el-config-provider-DyeduJS_.js";
import { E as ga } from "./el-button-Bj0KnWiY.js";
import { C as _t, E as Vt, a as Tt } from "./el-select-SR9Y4qUK.js";
import { o as cn, E as yl } from "./el-checkbox-BHqITvre.js";
import {
  E as vn,
  u as jt,
  a as fn,
  U as Ba,
  b as kl,
  C as at,
  o as mn,
  c as pn,
  g as Ot,
  d as ze,
  e as hn,
  f as gn,
  r as bn,
  h as ra,
  i as yn,
  j as Ya,
  l as mt,
  H as kn,
  J as _n,
} from "./el-popper-bYj_WUUR.js";
import {
  C as Ae,
  D as Wt,
  E as x,
  r as j,
  G as Xe,
  H as Nt,
  o as m,
  c as $,
  I as we,
  f as i,
  J as Sa,
  u as e,
  K as tt,
  n as F,
  L as Rt,
  M as Ge,
  N as Za,
  O as Ee,
  P as Yt,
  a as ye,
  w as z,
  Q as ua,
  d as Va,
  m as G,
  g as h,
  R as Qe,
  S as Ta,
  U as Ht,
  k as Cn,
  F as me,
  V as be,
  W as fe,
  X as qe,
  b as S,
  T as _l,
  Y as wn,
  Z as va,
  $ as ot,
  a0 as ca,
  a1 as da,
  a2 as Ct,
  a3 as Cl,
  a4 as Dn,
  a5 as wl,
  p as Sn,
  a6 as Et,
  l as Dl,
  j as ta,
  a7 as lt,
  a8 as Sl,
  _ as Pn,
  a9 as $n,
} from "./index-ieqFpRQH.js";
import {
  u as Mn,
  a as Vn,
  b as la,
  i as Pl,
  c as $l,
  d as Tn,
  e as On,
  f as Ka,
  g as Nn,
  k as Rn,
} from "./use-global-config-DH95RiGn.js";
import { u as Yn, E as ha } from "./el-input-BkiTPj9N.js";
import { v as qt } from "./index-BS-WmfV_.js";
import { d as En, E as xn, a as Fn } from "./el-table-column-CTJDj7mQ.js";
/* empty css               */ import { _ as In } from "./LanguageSwitcher-BwFkNcdX.js";
import { B as An } from "./BrandLockup-DliWwIVn.js";
import { u as Bn } from "./useWorkspaceTitle-D1z-7BNO.js";
import { s as Ml } from "./sailingScheduleMessages-D9oRGZeo.js";
import { a as Ln } from "./apiClient-B2DjW4NS.js";
import { _ as ja } from "./_plugin-vue_export-helper-DlAUqK2U.js";
import { E as Vl } from "./index-Cv64ETPQ.js";
import { E as Un } from "./index-VT1uACXs.js";
import { d as zn, a as Kn, u as jn } from "./use-dialog-BU14Zkg3.js";
import { E as Wn, a as Hn } from "./el-radio-group-WfTL7MeG.js";
import { E as qn } from "./index-CZZbeiQq.js";
import "./config-provider-BCobmFRu.js";
/* icon dependencies in use-global-config */
import "./vnode-BsLLqczJ.js";
import "./scroll-Df4AleQl.js";
import "./_baseIteratee-f21J9LC_.js";
import "./_baseClone-B89BDzPJ.js";
const Zn = [
  "year",
  "years",
  "month",
  "months",
  "date",
  "dates",
  "week",
  "datetime",
  "datetimerange",
  "daterange",
  "monthrange",
  "yearrange",
];
const Zt = ["hours", "minutes", "seconds"],
  ma = "EP_PICKER_BASE",
  Tl = "ElPopperOptions",
  Ol = Symbol("commonPickerContextKey"),
  Gt = "HH:mm:ss",
  Ea = "YYYY-MM-DD",
  Gn = {
    date: Ea,
    dates: Ea,
    week: "gggg[w]ww",
    year: "YYYY",
    years: "YYYY",
    month: "YYYY-MM",
    months: "YYYY-MM",
    datetime: `${Ea} ${Gt}`,
    monthrange: "YYYY-MM",
    yearrange: "YYYY",
    daterange: Ea,
    datetimerange: `${Ea} ${Gt}`,
  },
  pt = (a, r) => [a > 0 ? a - 1 : void 0, a, a < r ? a + 1 : void 0],
  Nl = (a) => Array.from(Array.from({ length: a }).keys()),
  Rl = (a) =>
    a
      .replace(/\W?m{1,2}|\W?ZZ/g, "")
      .replace(/\W?h{1,2}|\W?s{1,3}|\W?a/gi, "")
      .trim(),
  Yl = (a) =>
    a.replace(/\W?D{1,2}|\W?Do|\W?d{1,4}|\W?M{1,4}|\W?Y{2,4}/g, "").trim(),
  Jt = function (a, r) {
    const t = Wt(a),
      l = Wt(r);
    return t && l ? a.getTime() === r.getTime() : !t && !l ? a === r : !1;
  },
  El = function (a, r) {
    const t = Ae(a),
      l = Ae(r);
    return t && l
      ? a.length !== r.length
        ? !1
        : a.every((s, n) => Jt(s, r[n]))
      : !t && !l
        ? Jt(a, r)
        : !1;
  },
  Qt = function (a, r, t) {
    const l = cl(r) || r === "x" ? de(a).locale(t) : de(a, r).locale(t);
    return l.isValid() ? l : void 0;
  },
  Xt = function (a, r, t) {
    return cl(r) ? a : r === "x" ? +a : de(a).locale(t).format(r);
  },
  ht = (a, r) => {
    const t = [],
      l = r == null ? void 0 : r();
    for (let s = 0; s < a; s++)
      t.push((l == null ? void 0 : l.includes(s)) ?? !1);
    return t;
  },
  Xa = (a) => (Ae(a) ? a.map((r) => r.toDate()) : a.toDate()),
  xt = Be({
    disabledHours: { type: Ce(Function) },
    disabledMinutes: { type: Ce(Function) },
    disabledSeconds: { type: Ce(Function) },
  }),
  Jn = Be({
    visible: Boolean,
    actualVisible: { type: Boolean, default: void 0 },
    format: { type: String, default: "" },
  }),
  xl = Be({
    automaticDropdown: { type: Boolean, default: !0 },
    id: { type: Ce([Array, String]) },
    name: { type: Ce([Array, String]) },
    popperClass: jt.popperClass,
    popperStyle: jt.popperStyle,
    format: String,
    valueFormat: String,
    dateFormat: String,
    timeFormat: String,
    type: { type: String, default: "" },
    clearable: { type: Boolean, default: !0 },
    clearIcon: { type: Ce([String, Object]), default: Jl },
    editable: { type: Boolean, default: !0 },
    saveOnBlur: { type: Boolean, default: !0 },
    prefixIcon: { type: Ce([String, Object]), default: "" },
    size: Vn,
    readonly: Boolean,
    disabled: { type: Boolean, default: void 0 },
    placeholder: { type: String, default: "" },
    popperOptions: { type: Ce(Object), default: () => ({}) },
    modelValue: { type: Ce([Date, Array, String, Number]), default: "" },
    rangeSeparator: { type: String, default: "-" },
    startPlaceholder: String,
    endPlaceholder: String,
    defaultValue: { type: Ce([Date, Array]) },
    defaultTime: { type: Ce([Date, Array]) },
    isRange: Boolean,
    ...xt,
    disabledDate: { type: Function },
    cellClassName: { type: Function },
    shortcuts: { type: Array, default: () => [] },
    arrowControl: Boolean,
    tabindex: { type: Ce([String, Number]), default: 0 },
    validateEvent: { type: Boolean, default: !0 },
    unlinkPanels: Boolean,
    singlePanel: Boolean,
    placement: { type: Ce(String), values: vn, default: "bottom" },
    fallbackPlacements: {
      type: Ce(Array),
      default: ["bottom", "top", "right", "left"],
    },
    ...Mn,
    ...fn(["ariaLabel"]),
    showNow: { type: Boolean, default: !0 },
    showConfirm: { type: Boolean, default: !0 },
    showFooter: { type: Boolean, default: !0 },
    showWeekNumber: Boolean,
  }),
  Qn = Be({
    id: { type: Ce(Array) },
    name: { type: Ce(Array) },
    modelValue: { type: Ce([Array, String]) },
    startPlaceholder: String,
    endPlaceholder: String,
    disabled: Boolean,
  }),
  Fl = (a, r) => {
    const { lang: t } = la(),
      l = j(!1),
      s = j(!1),
      n = j(null),
      v = x(() => {
        const { modelValue: o } = a;
        return !o || (Ae(o) && !o.filter(Boolean).length);
      }),
      y = (o) => {
        if (!El(a.modelValue, o)) {
          let M;
          (Ae(o)
            ? (M = o.map((d) => Xt(d, a.valueFormat, t.value)))
            : o && (M = Xt(o, a.valueFormat, t.value)),
            r(Ba, o && M, t.value));
        }
      },
      T = x(() => {
        let o;
        if (
          (v.value
            ? b.value.getDefaultValue && (o = b.value.getDefaultValue())
            : Ae(a.modelValue)
              ? (o = a.modelValue.map((M) => Qt(M, a.valueFormat, t.value)))
              : (o = Qt(a.modelValue ?? "", a.valueFormat, t.value)),
          b.value.getRangeAvailableTime)
        ) {
          const M = b.value.getRangeAvailableTime(o);
          Pl(M, o) || ((o = M), v.value || y(Xa(o)));
        }
        return (Ae(o) && o.some((M) => !M) && (o = []), o);
      }),
      b = j({});
    return {
      parsedValue: T,
      pickerActualVisible: s,
      pickerOptions: b,
      pickerVisible: l,
      userInput: n,
      valueIsEmpty: v,
      emitInput: y,
      onCalendarChange: (o) => {
        r("calendar-change", o);
      },
      onPanelChange: (o, M, d) => {
        r("panel-change", o, M, d);
      },
      onPick: (o = "", M = !1) => {
        l.value = M;
        let d;
        (Ae(o) ? (d = o.map((k) => k.toDate())) : (d = o && o.toDate()),
          (n.value = null),
          y(d));
      },
      onSetPickerOption: (o) => {
        ((b.value[o[0]] = o[1]), (b.value.panelReady = !0));
      },
    };
  },
  Xn = ["id", "name", "placeholder", "value", "disabled"],
  es = ["id", "name", "placeholder", "value", "disabled"];
var as = Xe({
    name: "PickerRangeTrigger",
    inheritAttrs: !1,
    __name: "picker-range-trigger",
    props: Qn,
    emits: [
      "mouseenter",
      "mouseleave",
      "click",
      "touchstart",
      "focus",
      "blur",
      "startInput",
      "endInput",
      "startChange",
      "endChange",
    ],
    setup(a, { expose: r, emit: t }) {
      const l = a,
        s = t,
        { formItem: n } = $l(),
        { inputId: v } = Tn(
          Nt({
            id: x(() => {
              var c;
              return (c = l.id) == null ? void 0 : c[0];
            }),
          }),
          { formItemContext: n },
        ),
        y = Yn(),
        T = Ze("date"),
        b = Ze("range"),
        p = j(),
        R = j(),
        { wrapperRef: O, isFocused: P } = kl(p, {
          disabled: x(() => l.disabled),
        }),
        o = (c) => {
          s("click", c);
        },
        M = (c) => {
          s("mouseenter", c);
        },
        d = (c) => {
          s("mouseleave", c);
        },
        k = (c) => {
          s("touchstart", c);
        },
        g = (c) => {
          s("startInput", c);
        },
        u = (c) => {
          s("endInput", c);
        },
        _ = (c) => {
          s("startChange", c);
        },
        f = (c) => {
          s("endChange", c);
        };
      return (
        r({
          focus: () => {
            var c;
            (c = p.value) == null || c.focus();
          },
          blur: () => {
            var c, I;
            ((c = p.value) == null || c.blur(),
              (I = R.value) == null || I.blur());
          },
        }),
        (c, I) => (
          m(),
          $(
            "div",
            {
              ref_key: "wrapperRef",
              ref: O,
              class: F([e(T).is("active", e(P)), c.$attrs.class]),
              style: tt(c.$attrs.style),
              onClick: o,
              onMouseenter: M,
              onMouseleave: d,
              onTouchstartPassive: k,
            },
            [
              we(c.$slots, "prefix"),
              i(
                "input",
                Sa(e(y), {
                  id: e(v),
                  ref_key: "inputRef",
                  ref: p,
                  name: c.name && c.name[0],
                  placeholder: c.startPlaceholder,
                  value: c.modelValue && c.modelValue[0],
                  class: e(b).b("input"),
                  disabled: c.disabled,
                  onInput: g,
                  onChange: _,
                }),
                null,
                16,
                Xn,
              ),
              we(c.$slots, "range-separator"),
              i(
                "input",
                Sa(e(y), {
                  id: c.id && c.id[1],
                  ref_key: "endInputRef",
                  ref: R,
                  name: c.name && c.name[1],
                  placeholder: c.endPlaceholder,
                  value: c.modelValue && c.modelValue[1],
                  class: e(b).b("input"),
                  disabled: c.disabled,
                  onInput: u,
                  onChange: f,
                }),
                null,
                16,
                es,
              ),
              we(c.$slots, "suffix"),
            ],
            38,
          )
        )
      );
    },
  }),
  ts = as,
  ls = Xe({
    name: "Picker",
    __name: "picker",
    props: xl,
    emits: [
      Ba,
      at,
      "focus",
      "blur",
      "clear",
      "calendar-change",
      "panel-change",
      "visible-change",
      "keydown",
    ],
    setup(a, { expose: r, emit: t }) {
      const l = a,
        s = t,
        n = Rt(),
        v = Ze("date"),
        y = Ze("input"),
        T = Ze("range"),
        { formItem: b } = $l(),
        p = Ge(Tl, {}),
        R = On(l, null),
        O = j(),
        P = j(),
        o = j(null);
      let M = !1;
      const d = Ka(),
        k = Fl(l, s),
        {
          parsedValue: g,
          pickerActualVisible: u,
          userInput: _,
          pickerVisible: f,
          pickerOptions: D,
          valueIsEmpty: B,
          emitInput: c,
          onPick: I,
          onSetPickerOption: U,
          onCalendarChange: te,
          onPanelChange: J,
        } = k,
        {
          isFocused: Q,
          handleFocus: X,
          handleBlur: ue,
        } = kl(P, {
          disabled: d,
          beforeFocus() {
            return l.readonly;
          },
          afterFocus() {
            l.automaticDropdown && (f.value = !0);
          },
          beforeBlur(C) {
            var q;
            return (
              !M && ((q = O.value) == null ? void 0 : q.isFocusInsideContent(C))
            );
          },
          afterBlur() {
            var C, q;
            (De.value && !l.saveOnBlur
              ? B.value || (q = (C = D.value).handleCancel) == null || q.call(C)
              : $e(),
              (f.value = !1),
              (M = !1),
              l.validateEvent && (b == null || b.validate("blur").catch(Za)));
          },
        }),
        ve = j(!1),
        ke = x(() => [
          v.b("editor"),
          v.bm("editor", l.type),
          y.e("wrapper"),
          v.is("disabled", d.value),
          v.is("active", f.value),
          T.b("editor"),
          Oe ? T.bm("editor", Oe.value) : "",
          n.class,
        ]),
        ee = x(() => [
          y.e("icon"),
          T.e("close-icon"),
          Z.value ? "" : T.em("close-icon", "hidden"),
        ]);
      Ee(f, (C) => {
        C
          ? Qe(() => {
              C && (o.value = l.modelValue);
            })
          : ((_.value = null),
            Qe(() => {
              Y(l.modelValue);
            }));
      });
      const Y = (C, q) => {
          (q || !El(C, o.value)) &&
            (s(at, C),
            q && (o.value = C),
            l.validateEvent && (b == null || b.validate("change").catch(Za)));
        },
        le = (C) => {
          s("keydown", C);
        },
        V = x(() =>
          P.value ? Array.from(P.value.$el.querySelectorAll("input")) : [],
        ),
        L = (C, q, _e) => {
          const Ie = V.value;
          Ie.length &&
            (!_e || _e === "min"
              ? (Ie[0].setSelectionRange(C, q), Ie[0].focus())
              : _e === "max" && (Ie[1].setSelectionRange(C, q), Ie[1].focus()));
        },
        E = () => {
          u.value = !0;
        },
        W = () => {
          s("visible-change", !0);
        },
        ne = () => {
          ((u.value = !1), (f.value = !1), s("visible-change", !1));
        },
        pe = () => {
          f.value = !0;
        },
        re = () => {
          f.value = !1;
        },
        he = x(() => {
          const C = Re(g.value);
          return Ae(_.value)
            ? [_.value[0] ?? (C && C[0]) ?? "", _.value[1] ?? (C && C[1]) ?? ""]
            : _.value !== null
              ? _.value
              : (De.value && B.value && !l.saveOnBlur) ||
                  (!De.value && B.value) ||
                  (!f.value && B.value)
                ? ""
                : C
                  ? xe.value || ea.value || Je.value
                    ? C.join(", ")
                    : C
                  : "";
        }),
        ge = x(() => l.type.includes("time")),
        De = x(() => l.type.startsWith("time")),
        xe = x(() => l.type === "dates"),
        ea = x(() => l.type === "months"),
        Je = x(() => l.type === "years"),
        We = x(() => l.prefixIcon || (ge.value ? vl : $t)),
        Z = x(
          () =>
            l.clearable &&
            !d.value &&
            !l.readonly &&
            !B.value &&
            (ve.value || Q.value),
        ),
        K = (C) => {
          l.readonly ||
            d.value ||
            (Z.value &&
              (C == null || C.stopPropagation(),
              D.value.handleClear
                ? D.value.handleClear()
                : c(R.valueOnClear.value),
              Y(R.valueOnClear.value, !0),
              ne()),
            s("clear"));
        },
        Se = async (C) => {
          var q;
          l.readonly ||
            d.value ||
            ((((q = C.target) == null ? void 0 : q.tagName) !== "INPUT" ||
              Q.value ||
              !l.automaticDropdown) &&
              (f.value = !0));
        },
        Ke = () => {
          l.readonly || d.value || (!B.value && l.clearable && (ve.value = !0));
        },
        je = () => {
          ve.value = !1;
        },
        Fe = (C) => {
          var q;
          l.readonly ||
            d.value ||
            ((((q = C.touches[0].target) == null ? void 0 : q.tagName) !==
              "INPUT" ||
              Q.value ||
              !l.automaticDropdown) &&
              (f.value = !0));
        },
        aa = x(() => l.type.includes("range")),
        Oe = Nn(),
        ae = x(() => {
          var C, q;
          return (q = (C = e(O)) == null ? void 0 : C.popperRef) == null
            ? void 0
            : q.contentRef;
        }),
        ce = mn(P, (C) => {
          const q = e(ae),
            _e = hn(P);
          (q && (C.target === q || C.composedPath().includes(q))) ||
            C.target === _e ||
            (_e && C.composedPath().includes(_e)) ||
            (f.value = !1);
        });
      Yt(() => {
        ce == null || ce();
      });
      const $e = () => {
          if (De.value && !l.saveOnBlur) return;
          const C = Ae(_.value) && _.value.every((q) => q === "");
          if (_.value && !C) {
            const q = Te(he.value);
            q && (w(q) && c(Xa(q)), (_.value = null));
          }
          (_.value === "" || C) &&
            (c(R.valueOnClear.value),
            Y(R.valueOnClear.value, !0),
            (_.value = null));
        },
        Te = (C) => (C ? D.value.parseUserInput(C) : null),
        Re = (C) =>
          C
            ? Ae(C)
              ? C.map((q) => q.format(l.format))
              : C.format(l.format)
            : null,
        w = (C) => D.value.isValidValue(C),
        ie = async (C) => {
          if (l.readonly || d.value) return;
          const q = Ot(C);
          if ((le(C), q === ze.esc)) {
            f.value === !0 &&
              ((f.value = !1), C.preventDefault(), C.stopPropagation());
            return;
          }
          if (
            q === ze.down &&
            (D.value.handleFocusPicker &&
              (C.preventDefault(), C.stopPropagation()),
            f.value === !1 && ((f.value = !0), await Qe()),
            D.value.handleFocusPicker)
          ) {
            D.value.handleFocusPicker();
            return;
          }
          if (q === ze.tab) {
            M = !0;
            return;
          }
          if (q === ze.enter || q === ze.numpadEnter) {
            (f.value
              ? (_.value === null || _.value === "" || w(Te(he.value))) &&
                ($e(), (f.value = !1))
              : (f.value = !0),
              C.preventDefault(),
              C.stopPropagation());
            return;
          }
          if (_.value) {
            C.stopPropagation();
            return;
          }
          D.value.handleKeydownInput && D.value.handleKeydownInput(C);
        },
        Ne = (C) => {
          ((_.value = C), f.value || (f.value = !0));
        },
        Ve = (C) => {
          const q = C.target;
          _.value
            ? (_.value = [q.value, _.value[1]])
            : (_.value = [q.value, null]);
        },
        He = (C) => {
          const q = C.target;
          _.value
            ? (_.value = [_.value[0], q.value])
            : (_.value = [null, q.value]);
        },
        na = () => {
          var Ie;
          const C = _.value,
            q = Te(C && C[0]),
            _e = e(g);
          if (q && q.isValid()) {
            _.value = [
              Re(q),
              ((Ie = he.value) == null ? void 0 : Ie[1]) || null,
            ];
            const sa = [q, _e && (_e[1] || null)];
            w(sa) && (c(Xa(sa)), (_.value = null));
          }
        },
        Le = () => {
          var Ie;
          const C = e(_),
            q = Te(C && C[1]),
            _e = e(g);
          if (q && q.isValid()) {
            _.value = [((Ie = e(he)) == null ? void 0 : Ie[0]) || null, Re(q)];
            const sa = [_e && _e[0], q];
            w(sa) && (c(Xa(sa)), (_.value = null));
          }
        },
        N = () => {
          var C;
          (C = P.value) == null || C.focus();
        },
        A = () => {
          var C;
          (C = P.value) == null || C.blur();
        };
      return (
        Ta(ma, { props: l, emptyValues: R }),
        Ta(Ol, k),
        r({ focus: N, blur: A, handleOpen: pe, handleClose: re, onPick: I }),
        (C, q) => (
          m(),
          ye(
            e(pn),
            Sa(
              {
                ref_key: "refPopper",
                ref: O,
                visible: e(f),
                effect: "light",
                pure: "",
                trigger: "click",
              },
              C.$attrs,
              {
                role: "dialog",
                teleported: "",
                transition: `${e(v).namespace.value}-zoom-in-top`,
                "popper-class": [
                  `${e(v).namespace.value}-picker__popper`,
                  C.popperClass,
                ],
                "popper-style": C.popperStyle,
                "popper-options": e(p),
                "fallback-placements": C.fallbackPlacements,
                "gpu-acceleration": !1,
                placement: C.placement,
                "stop-popper-mouse-event": !1,
                "hide-after": 0,
                persistent: "",
                onBeforeShow: E,
                onShow: W,
                onHide: ne,
              },
            ),
            {
              default: z(() => [
                aa.value
                  ? (m(),
                    ye(
                      ts,
                      {
                        key: 1,
                        id: C.id,
                        ref_key: "inputRef",
                        ref: P,
                        "model-value": he.value,
                        name: C.name,
                        disabled: e(d),
                        readonly: !C.editable || C.readonly,
                        "start-placeholder": C.startPlaceholder,
                        "end-placeholder": C.endPlaceholder,
                        class: F(ke.value),
                        style: tt(C.$attrs.style),
                        "aria-label": C.ariaLabel,
                        tabindex: C.tabindex,
                        autocomplete: "off",
                        role: "combobox",
                        onClick: Se,
                        onFocus: e(X),
                        onBlur: e(ue),
                        onStartInput: Ve,
                        onStartChange: na,
                        onEndInput: He,
                        onEndChange: Le,
                        onMousedown: Se,
                        onMouseenter: Ke,
                        onMouseleave: je,
                        onTouchstartPassive: Fe,
                        onKeydown: ie,
                      },
                      {
                        prefix: z(() => [
                          We.value
                            ? (m(),
                              ye(
                                e(Pe),
                                {
                                  key: 0,
                                  class: F([e(y).e("icon"), e(T).e("icon")]),
                                },
                                {
                                  default: z(() => [(m(), ye(Va(We.value)))]),
                                  _: 1,
                                },
                                8,
                                ["class"],
                              ))
                            : G("v-if", !0),
                        ]),
                        "range-separator": z(() => [
                          we(C.$slots, "range-separator", {}, () => [
                            i(
                              "span",
                              { class: F(e(T).b("separator")) },
                              h(C.rangeSeparator),
                              3,
                            ),
                          ]),
                        ]),
                        suffix: z(() => [
                          C.clearIcon
                            ? (m(),
                              ye(
                                e(Pe),
                                {
                                  key: 0,
                                  class: F(ee.value),
                                  onMousedown: ua(e(Za), ["prevent"]),
                                  onClick: K,
                                },
                                {
                                  default: z(() => [
                                    (m(), ye(Va(C.clearIcon))),
                                  ]),
                                  _: 1,
                                },
                                8,
                                ["class", "onMousedown"],
                              ))
                            : G("v-if", !0),
                        ]),
                        _: 3,
                      },
                      8,
                      [
                        "id",
                        "model-value",
                        "name",
                        "disabled",
                        "readonly",
                        "start-placeholder",
                        "end-placeholder",
                        "class",
                        "style",
                        "aria-label",
                        "tabindex",
                        "onFocus",
                        "onBlur",
                      ],
                    ))
                  : (m(),
                    ye(
                      e(ha),
                      {
                        key: 0,
                        id: C.id,
                        ref_key: "inputRef",
                        ref: P,
                        "container-role": "combobox",
                        "model-value": he.value,
                        name: C.name,
                        size: e(Oe),
                        disabled: e(d),
                        placeholder: C.placeholder,
                        class: F([
                          e(v).b("editor"),
                          e(v).bm("editor", C.type),
                          e(v).is("focus", e(f)),
                          C.$attrs.class,
                        ]),
                        style: tt(C.$attrs.style),
                        readonly:
                          !C.editable ||
                          C.readonly ||
                          xe.value ||
                          ea.value ||
                          Je.value ||
                          C.type === "week",
                        "aria-label": C.ariaLabel,
                        tabindex: C.tabindex,
                        "validate-event": !1,
                        onInput: Ne,
                        onFocus: e(X),
                        onBlur: e(ue),
                        onKeydown: ie,
                        onChange: $e,
                        onMousedown: Se,
                        onMouseenter: Ke,
                        onMouseleave: je,
                        onTouchstartPassive: Fe,
                        onClick: q[0] || (q[0] = ua(() => {}, ["stop"])),
                      },
                      {
                        prefix: z(() => [
                          We.value
                            ? (m(),
                              ye(
                                e(Pe),
                                {
                                  key: 0,
                                  class: F(e(y).e("icon")),
                                  onMousedown: ua(Se, ["prevent"]),
                                  onTouchstartPassive: Fe,
                                },
                                {
                                  default: z(() => [(m(), ye(Va(We.value)))]),
                                  _: 1,
                                },
                                8,
                                ["class"],
                              ))
                            : G("v-if", !0),
                        ]),
                        suffix: z(() => [
                          Z.value && C.clearIcon
                            ? (m(),
                              ye(
                                e(Pe),
                                {
                                  key: 0,
                                  class: F(`${e(y).e("icon")} clear-icon`),
                                  onMousedown: ua(e(Za), ["prevent"]),
                                  onClick: K,
                                },
                                {
                                  default: z(() => [
                                    (m(), ye(Va(C.clearIcon))),
                                  ]),
                                  _: 1,
                                },
                                8,
                                ["class", "onMousedown"],
                              ))
                            : G("v-if", !0),
                        ]),
                        _: 1,
                      },
                      8,
                      [
                        "id",
                        "model-value",
                        "name",
                        "size",
                        "disabled",
                        "placeholder",
                        "class",
                        "style",
                        "readonly",
                        "aria-label",
                        "tabindex",
                        "onFocus",
                        "onBlur",
                      ],
                    )),
              ]),
              content: z(() => [
                we(C.$slots, "default", {
                  visible: e(f),
                  actualVisible: e(u),
                  parsedValue: e(g),
                  format: C.format,
                  dateFormat: C.dateFormat,
                  timeFormat: C.timeFormat,
                  unlinkPanels: C.unlinkPanels,
                  type: C.type,
                  defaultValue: C.defaultValue,
                  showNow: C.showNow,
                  showConfirm: C.showConfirm,
                  showFooter: C.showFooter,
                  showWeekNumber: C.showWeekNumber,
                  singlePanel: C.singlePanel,
                  onPick: q[1] || (q[1] = (..._e) => e(I) && e(I)(..._e)),
                  onSelectRange: L,
                  onSetPickerOption:
                    q[2] || (q[2] = (..._e) => e(U) && e(U)(..._e)),
                  onCalendarChange:
                    q[3] || (q[3] = (..._e) => e(te) && e(te)(..._e)),
                  onClear: K,
                  onPanelChange:
                    q[4] || (q[4] = (..._e) => e(J) && e(J)(..._e)),
                  onMousedown: q[5] || (q[5] = ua(() => {}, ["stop"])),
                }),
              ]),
              _: 3,
            },
            16,
            [
              "visible",
              "transition",
              "popper-class",
              "popper-style",
              "popper-options",
              "fallback-placements",
              "placement",
            ],
          )
        )
      );
    },
  }),
  ns = ls;
const ss = Be({
    ...Jn,
    datetimeRole: String,
    parsedValue: { type: Ce(Object) },
  }),
  rs = ({
    getAvailableHours: a,
    getAvailableMinutes: r,
    getAvailableSeconds: t,
  }) => {
    const l = (v, y, T, b) => {
        const p = { hour: a, minute: r, second: t };
        let R = v;
        return (
          ["hour", "minute", "second"].forEach((O) => {
            if (p[O]) {
              let P;
              const o = p[O];
              switch (O) {
                case "minute":
                  P = o(R.hour(), y, b);
                  break;
                case "second":
                  P = o(R.hour(), R.minute(), y, b);
                  break;
                default:
                  P = o(y, b);
                  break;
              }
              if (P != null && P.length && !P.includes(R[O]())) {
                const M = T ? 0 : P.length - 1;
                R = R[O](P[M]);
              }
            }
          }),
          R
        );
      },
      s = {};
    return {
      timePickerOptions: s,
      getAvailableTime: l,
      onSetOption: ([v, y]) => {
        s[v] = y;
      },
    };
  },
  gt = (a) => {
    const r = (l, s) => l || s,
      t = (l) => l !== !0;
    return a.map(r).filter(t);
  },
  Il = (a, r, t) => ({
    getHoursList: (v, y) => ht(24, a && (() => (a == null ? void 0 : a(v, y)))),
    getMinutesList: (v, y, T) =>
      ht(60, r && (() => (r == null ? void 0 : r(v, y, T)))),
    getSecondsList: (v, y, T, b) =>
      ht(60, t && (() => (t == null ? void 0 : t(v, y, T, b)))),
  }),
  os = (a, r, t) => {
    const {
      getHoursList: l,
      getMinutesList: s,
      getSecondsList: n,
    } = Il(a, r, t);
    return {
      getAvailableHours: (b, p) => gt(l(b, p)),
      getAvailableMinutes: (b, p, R) => gt(s(b, p, R)),
      getAvailableSeconds: (b, p, R, O) => gt(n(b, p, R, O)),
    };
  },
  is = (a, r) => {
    const t = j(a.parsedValue);
    return (
      Ee(
        () => a.visible,
        (l) => {
          const s = Ht(r.modelValue),
            n = Ht(r.valueOnClear);
          if (l && s === n) {
            t.value = n;
            return;
          }
          l || (t.value = a.parsedValue);
        },
      ),
      t
    );
  },
  us = Be({
    role: { type: String, required: !0 },
    spinnerDate: { type: Ce(Object), required: !0 },
    showSeconds: { type: Boolean, default: !0 },
    arrowControl: Boolean,
    amPmMode: { type: Ce(String), default: "" },
    ...xt,
  }),
  ds = ["onClick"],
  cs = ["onMouseenter"];
var vs = Xe({
    __name: "basic-time-spinner",
    props: us,
    emits: [at, "select-range", "set-option"],
    setup(a, { emit: r }) {
      const t = a,
        { isRange: l, format: s, saveOnBlur: n } = Ge(ma).props,
        v = r,
        y = Ze("time"),
        {
          getHoursList: T,
          getMinutesList: b,
          getSecondsList: p,
        } = Il(t.disabledHours, t.disabledMinutes, t.disabledSeconds);
      let R = !1;
      const O = { hours: !1, minutes: !1, seconds: !1 },
        P = j(),
        o = { hours: j(), minutes: j(), seconds: j() },
        M = x(() => (t.showSeconds ? Zt : Zt.slice(0, 2))),
        d = x(() => {
          const { spinnerDate: V } = t;
          return { hours: V.hour(), minutes: V.minute(), seconds: V.second() };
        }),
        k = x(() => {
          const { hours: V, minutes: L } = e(d),
            { role: E, spinnerDate: W } = t,
            ne = l ? void 0 : W;
          return {
            hours: T(E, ne),
            minutes: b(V, E, ne),
            seconds: p(V, L, E, ne),
          };
        }),
        g = x(() => {
          const { hours: V, minutes: L, seconds: E } = e(d);
          return { hours: pt(V, 23), minutes: pt(L, 59), seconds: pt(E, 59) };
        }),
        u = En((V) => {
          ((R = !1), D(V));
        }, 200),
        _ = (V) => {
          if (!t.amPmMode) return "";
          const L = t.amPmMode === "A";
          let E = V < 12 ? " am" : " pm";
          return (L && (E = E.toUpperCase()), E);
        },
        f = (V) => {
          let L = [0, 0];
          const E = s || "HH:mm:ss",
            W = E.indexOf("HH"),
            ne = E.indexOf("mm"),
            pe = E.indexOf("ss");
          switch (V) {
            case "hours":
              W !== -1 && (L = [W, W + 2]);
              break;
            case "minutes":
              ne !== -1 && (L = [ne, ne + 2]);
              break;
            case "seconds":
              pe !== -1 && (L = [pe, pe + 2]);
              break;
          }
          const [re, he] = L;
          (v("select-range", re, he), (P.value = V));
        },
        D = (V) => {
          I(V, e(d)[V]);
        },
        B = () => {
          (D("hours"), D("minutes"), D("seconds"));
        },
        c = (V) => V.querySelector(`.${y.namespace.value}-scrollbar__wrap`),
        I = (V, L) => {
          if (t.arrowControl) return;
          const E = e(o[V]);
          E &&
            E.$el &&
            (n ||
              ((O[V] = !0),
              bn(() => {
                O[V] = !1;
              })),
            (c(E.$el).scrollTop = Math.max(0, L * U(V))));
        },
        U = (V) => {
          var E;
          const L = (E = e(o[V])) == null ? void 0 : E.$el.querySelector("li");
          return (L && Number.parseFloat(an(L, "height"))) || 0;
        },
        te = () => {
          Q(1);
        },
        J = () => {
          Q(-1);
        },
        Q = (V) => {
          P.value || f("hours");
          const L = P.value,
            E = e(d)[L],
            W = X(L, E, V, P.value === "hours" ? 24 : 60);
          (ue(L, W), I(L, W), Qe(() => f(L)));
        },
        X = (V, L, E, W) => {
          let ne = (L + E + W) % W;
          const pe = e(k)[V];
          for (; pe[ne] && ne !== L; ) ne = (ne + E + W) % W;
          return ne;
        },
        ue = (V, L) => {
          if (e(k)[V][L]) return;
          const { hours: E, minutes: W, seconds: ne } = e(d);
          let pe;
          switch (V) {
            case "hours":
              pe = t.spinnerDate.hour(L).minute(W).second(ne);
              break;
            case "minutes":
              pe = t.spinnerDate.hour(E).minute(L).second(ne);
              break;
            case "seconds":
              pe = t.spinnerDate.hour(E).minute(W).second(L);
              break;
          }
          v(at, pe);
        },
        ve = (V, { value: L, disabled: E }) => {
          E || (ue(V, L), f(V), I(V, L));
        },
        ke = (V) => {
          if (!n && O[V]) return;
          const L = e(o[V]);
          L &&
            ((R = !0),
            u(V),
            ue(
              V,
              Math.min(
                Math.round(
                  (c(L.$el).scrollTop - (ee(V) * 0.5 - 10) / U(V) + 3) / U(V),
                ),
                V === "hours" ? 23 : 59,
              ),
            ));
        },
        ee = (V) => e(o[V]).$el.offsetHeight,
        Y = () => {
          const V = (L) => {
            const E = e(o[L]);
            E &&
              E.$el &&
              (c(E.$el).onscroll = () => {
                ke(L);
              });
          };
          (V("hours"), V("minutes"), V("seconds"));
        };
      Cn(() => {
        Qe(() => {
          (!t.arrowControl && Y(), B(), t.role === "start" && f("hours"));
        });
      });
      const le = (V, L) => {
        o[L].value = V ?? void 0;
      };
      return (
        v("set-option", [`${t.role}_scrollDown`, Q]),
        v("set-option", [`${t.role}_emitSelectRange`, f]),
        Ee(
          () => t.spinnerDate,
          () => {
            R || B();
          },
        ),
        (V, L) => (
          m(),
          $(
            "div",
            { class: F([e(y).b("spinner"), { "has-seconds": V.showSeconds }]) },
            [
              V.arrowControl
                ? G("v-if", !0)
                : (m(!0),
                  $(
                    me,
                    { key: 0 },
                    be(
                      M.value,
                      (E) => (
                        m(),
                        ye(
                          e(gn),
                          {
                            key: E,
                            ref_for: !0,
                            ref: (W) => le(W, E),
                            class: F(e(y).be("spinner", "wrapper")),
                            "wrap-style": "max-height: inherit;",
                            "view-class": e(y).be("spinner", "list"),
                            noresize: "",
                            tag: "ul",
                            onMouseenter: (W) => f(E),
                            onMousemove: (W) => D(E),
                          },
                          {
                            default: z(() => [
                              (m(!0),
                              $(
                                me,
                                null,
                                be(
                                  k.value[E],
                                  (W, ne) => (
                                    m(),
                                    $(
                                      "li",
                                      {
                                        key: ne,
                                        class: F([
                                          e(y).be("spinner", "item"),
                                          e(y).is("active", ne === d.value[E]),
                                          e(y).is("disabled", W),
                                        ]),
                                        onClick: (pe) =>
                                          ve(E, { value: ne, disabled: W }),
                                      },
                                      [
                                        E === "hours"
                                          ? (m(),
                                            $(
                                              me,
                                              { key: 0 },
                                              [
                                                fe(
                                                  h(
                                                    (
                                                      "0" +
                                                      (V.amPmMode
                                                        ? ne % 12 || 12
                                                        : ne)
                                                    ).slice(-2),
                                                  ) + h(_(ne)),
                                                  1,
                                                ),
                                              ],
                                              64,
                                            ))
                                          : (m(),
                                            $(
                                              me,
                                              { key: 1 },
                                              [fe(h(("0" + ne).slice(-2)), 1)],
                                              64,
                                            )),
                                      ],
                                      10,
                                      ds,
                                    )
                                  ),
                                ),
                                128,
                              )),
                            ]),
                            _: 2,
                          },
                          1032,
                          [
                            "class",
                            "view-class",
                            "onMouseenter",
                            "onMousemove",
                          ],
                        )
                      ),
                    ),
                    128,
                  )),
              V.arrowControl
                ? (m(!0),
                  $(
                    me,
                    { key: 1 },
                    be(
                      M.value,
                      (E) => (
                        m(),
                        $(
                          "div",
                          {
                            key: E,
                            class: F([
                              e(y).be("spinner", "wrapper"),
                              e(y).is("arrow"),
                            ]),
                            onMouseenter: (W) => f(E),
                          },
                          [
                            qe(
                              (m(),
                              ye(
                                e(Pe),
                                {
                                  class: F([
                                    "arrow-up",
                                    e(y).be("spinner", "arrow"),
                                  ]),
                                },
                                { default: z(() => [S(e(Ql))]), _: 1 },
                                8,
                                ["class"],
                              )),
                              [[e(qt), J]],
                            ),
                            qe(
                              (m(),
                              ye(
                                e(Pe),
                                {
                                  class: F([
                                    "arrow-down",
                                    e(y).be("spinner", "arrow"),
                                  ]),
                                },
                                { default: z(() => [S(e(Xl))]), _: 1 },
                                8,
                                ["class"],
                              )),
                              [[e(qt), te]],
                            ),
                            i(
                              "ul",
                              { class: F(e(y).be("spinner", "list")) },
                              [
                                (m(!0),
                                $(
                                  me,
                                  null,
                                  be(
                                    g.value[E],
                                    (W, ne) => (
                                      m(),
                                      $(
                                        "li",
                                        {
                                          key: ne,
                                          class: F([
                                            e(y).be("spinner", "item"),
                                            e(y).is("active", W === d.value[E]),
                                            e(y).is("disabled", k.value[E][W]),
                                          ]),
                                        },
                                        [
                                          e(en)(W)
                                            ? (m(),
                                              $(
                                                me,
                                                { key: 0 },
                                                [
                                                  E === "hours"
                                                    ? (m(),
                                                      $(
                                                        me,
                                                        { key: 0 },
                                                        [
                                                          fe(
                                                            h(
                                                              (
                                                                "0" +
                                                                (V.amPmMode
                                                                  ? W % 12 || 12
                                                                  : W)
                                                              ).slice(-2),
                                                            ) + h(_(W)),
                                                            1,
                                                          ),
                                                        ],
                                                        64,
                                                      ))
                                                    : (m(),
                                                      $(
                                                        me,
                                                        { key: 1 },
                                                        [
                                                          fe(
                                                            h(
                                                              ("0" + W).slice(
                                                                -2,
                                                              ),
                                                            ),
                                                            1,
                                                          ),
                                                        ],
                                                        64,
                                                      )),
                                                ],
                                                64,
                                              ))
                                            : G("v-if", !0),
                                        ],
                                        2,
                                      )
                                    ),
                                  ),
                                  128,
                                )),
                              ],
                              2,
                            ),
                          ],
                          42,
                          cs,
                        )
                      ),
                    ),
                    128,
                  ))
                : G("v-if", !0),
            ],
            2,
          )
        )
      );
    },
  }),
  fs = vs,
  ms = Xe({
    __name: "panel-time-pick",
    props: ss,
    emits: ["pick", "select-range", "set-picker-option"],
    setup(a, { emit: r }) {
      const t = a,
        l = r,
        s = Ge(ma),
        {
          arrowControl: n,
          disabledHours: v,
          disabledMinutes: y,
          disabledSeconds: T,
          defaultValue: b,
        } = s.props,
        {
          getAvailableHours: p,
          getAvailableMinutes: R,
          getAvailableSeconds: O,
        } = os(v, y, T),
        P = Ze("time"),
        { t: o, lang: M } = la(),
        d = j([0, 2]),
        k = is(t, {
          modelValue: x(() => s.props.modelValue),
          valueOnClear: x(() =>
            s != null && s.emptyValues
              ? s.emptyValues.valueOnClear.value
              : null,
          ),
        }),
        g = x(() =>
          fl(t.actualVisible) ? `${P.namespace.value}-zoom-in-top` : "",
        ),
        u = x(() => t.format.includes("ss")),
        _ = x(() =>
          t.format.includes("A") ? "A" : t.format.includes("a") ? "a" : "",
        ),
        f = (ee) => {
          const Y = de(ee).locale(M.value),
            le = ue(Y);
          return Y.isSame(le);
        },
        D = () => {
          const ee = k.value;
          (l("pick", ee, !1),
            Qe(() => {
              k.value = ee;
            }));
        },
        B = (ee = !1, Y = !1) => {
          Y || l("pick", t.parsedValue, ee);
        },
        c = (ee) => {
          t.visible && l("pick", ue(ee).millisecond(0), !0);
        },
        I = (ee, Y) => {
          (l("select-range", ee, Y), (d.value = [ee, Y]));
        },
        U = (ee) => {
          const Y = t.format,
            le = Y.indexOf("HH"),
            V = Y.indexOf("mm"),
            L = Y.indexOf("ss"),
            E = [],
            W = [];
          (le !== -1 && (E.push(le), W.push("hours")),
            V !== -1 && (E.push(V), W.push("minutes")),
            L !== -1 && u.value && (E.push(L), W.push("seconds")));
          const ne = (E.indexOf(d.value[0]) + ee + E.length) % E.length;
          J.start_emitSelectRange(W[ne]);
        },
        te = (ee) => {
          const Y = Ot(ee),
            { left: le, right: V, up: L, down: E } = ze;
          if ([le, V].includes(Y)) {
            (U(Y === le ? -1 : 1), ee.preventDefault());
            return;
          }
          if ([L, E].includes(Y)) {
            const W = Y === L ? -1 : 1;
            (J.start_scrollDown(W), ee.preventDefault());
            return;
          }
        },
        {
          timePickerOptions: J,
          onSetOption: Q,
          getAvailableTime: X,
        } = rs({
          getAvailableHours: p,
          getAvailableMinutes: R,
          getAvailableSeconds: O,
        }),
        ue = (ee) => X(ee, t.datetimeRole || "", !0),
        ve = (ee) => (ee ? de(ee, t.format).locale(M.value) : null),
        ke = () => de(b).locale(M.value);
      return (
        l("set-picker-option", ["isValidValue", f]),
        l("set-picker-option", ["parseUserInput", ve]),
        l("set-picker-option", ["handleKeydownInput", te]),
        l("set-picker-option", ["getRangeAvailableTime", ue]),
        l("set-picker-option", ["getDefaultValue", ke]),
        l("set-picker-option", ["handleCancel", D]),
        (ee, Y) => (
          m(),
          ye(
            _l,
            { name: g.value },
            {
              default: z(() => [
                ee.actualVisible || ee.visible
                  ? (m(),
                    $(
                      "div",
                      { key: 0, class: F(e(P).b("panel")) },
                      [
                        i(
                          "div",
                          {
                            class: F([
                              e(P).be("panel", "content"),
                              { "has-seconds": u.value },
                            ]),
                          },
                          [
                            S(
                              fs,
                              {
                                ref: "spinner",
                                role: ee.datetimeRole || "start",
                                "arrow-control": e(n),
                                "show-seconds": u.value,
                                "am-pm-mode": _.value,
                                "spinner-date": ee.parsedValue,
                                "disabled-hours": e(v),
                                "disabled-minutes": e(y),
                                "disabled-seconds": e(T),
                                onChange: c,
                                onSetOption: e(Q),
                                onSelectRange: I,
                              },
                              null,
                              8,
                              [
                                "role",
                                "arrow-control",
                                "show-seconds",
                                "am-pm-mode",
                                "spinner-date",
                                "disabled-hours",
                                "disabled-minutes",
                                "disabled-seconds",
                                "onSetOption",
                              ],
                            ),
                          ],
                          2,
                        ),
                        i(
                          "div",
                          { class: F(e(P).be("panel", "footer")) },
                          [
                            i(
                              "button",
                              {
                                type: "button",
                                class: F([e(P).be("panel", "btn"), "cancel"]),
                                onClick: D,
                              },
                              h(e(o)("el.datepicker.cancel")),
                              3,
                            ),
                            i(
                              "button",
                              {
                                type: "button",
                                class: F([e(P).be("panel", "btn"), "confirm"]),
                                onClick: Y[0] || (Y[0] = (le) => B()),
                              },
                              h(e(o)("el.datepicker.confirm")),
                              3,
                            ),
                          ],
                          2,
                        ),
                      ],
                      2,
                    ))
                  : G("v-if", !0),
              ]),
              _: 1,
            },
            8,
            ["name"],
          )
        )
      );
    },
  }),
  wt = ms,
  Al = { exports: {} };
(function (a, r) {
  (function (t, l) {
    a.exports = l();
  })(ba, function () {
    var t = {
        LTS: "h:mm:ss A",
        LT: "h:mm A",
        L: "MM/DD/YYYY",
        LL: "MMMM D, YYYY",
        LLL: "MMMM D, YYYY h:mm A",
        LLLL: "dddd, MMMM D, YYYY h:mm A",
      },
      l =
        /(\[[^[]*\])|([-_:/.,()\s]+)|(A|a|Q|YYYY|YY?|ww?|MM?M?M?|Do|DD?|hh?|HH?|mm?|ss?|S{1,3}|z|ZZ?)/g,
      s = /\d/,
      n = /\d\d/,
      v = /\d\d?/,
      y = /\d*[^-_:/,()\s\d]+/,
      T = {},
      b = function (d) {
        return (d = +d) + (d > 68 ? 1900 : 2e3);
      },
      p = function (d) {
        return function (k) {
          this[d] = +k;
        };
      },
      R = [
        /[+-]\d\d:?(\d\d)?|Z/,
        function (d) {
          (this.zone || (this.zone = {})).offset = (function (k) {
            if (!k || k === "Z") return 0;
            var g = k.match(/([+-]|\d\d)/g),
              u = 60 * g[1] + (+g[2] || 0);
            return u === 0 ? 0 : g[0] === "+" ? -u : u;
          })(d);
        },
      ],
      O = function (d) {
        var k = T[d];
        return k && (k.indexOf ? k : k.s.concat(k.f));
      },
      P = function (d, k) {
        var g,
          u = T.meridiem;
        if (u) {
          for (var _ = 1; _ <= 24; _ += 1)
            if (d.indexOf(u(_, 0, k)) > -1) {
              g = _ > 12;
              break;
            }
        } else g = d === (k ? "pm" : "PM");
        return g;
      },
      o = {
        A: [
          y,
          function (d) {
            this.afternoon = P(d, !1);
          },
        ],
        a: [
          y,
          function (d) {
            this.afternoon = P(d, !0);
          },
        ],
        Q: [
          s,
          function (d) {
            this.month = 3 * (d - 1) + 1;
          },
        ],
        S: [
          s,
          function (d) {
            this.milliseconds = 100 * +d;
          },
        ],
        SS: [
          n,
          function (d) {
            this.milliseconds = 10 * +d;
          },
        ],
        SSS: [
          /\d{3}/,
          function (d) {
            this.milliseconds = +d;
          },
        ],
        s: [v, p("seconds")],
        ss: [v, p("seconds")],
        m: [v, p("minutes")],
        mm: [v, p("minutes")],
        H: [v, p("hours")],
        h: [v, p("hours")],
        HH: [v, p("hours")],
        hh: [v, p("hours")],
        D: [v, p("day")],
        DD: [n, p("day")],
        Do: [
          y,
          function (d) {
            var k = T.ordinal,
              g = d.match(/\d+/);
            if (((this.day = g[0]), k))
              for (var u = 1; u <= 31; u += 1)
                k(u).replace(/\[|\]/g, "") === d && (this.day = u);
          },
        ],
        w: [v, p("week")],
        ww: [n, p("week")],
        M: [v, p("month")],
        MM: [n, p("month")],
        MMM: [
          y,
          function (d) {
            var k = O("months"),
              g =
                (
                  O("monthsShort") ||
                  k.map(function (u) {
                    return u.slice(0, 3);
                  })
                ).indexOf(d) + 1;
            if (g < 1) throw new Error();
            this.month = g % 12 || g;
          },
        ],
        MMMM: [
          y,
          function (d) {
            var k = O("months").indexOf(d) + 1;
            if (k < 1) throw new Error();
            this.month = k % 12 || k;
          },
        ],
        Y: [/[+-]?\d+/, p("year")],
        YY: [
          n,
          function (d) {
            this.year = b(d);
          },
        ],
        YYYY: [/\d{4}/, p("year")],
        Z: R,
        ZZ: R,
      };
    function M(d) {
      var k, g;
      ((k = d), (g = T && T.formats));
      for (
        var u = (d = k.replace(
            /(\[[^\]]+])|(LTS?|l{1,4}|L{1,4})/g,
            function (U, te, J) {
              var Q = J && J.toUpperCase();
              return (
                te ||
                g[J] ||
                t[J] ||
                g[Q].replace(
                  /(\[[^\]]+])|(MMMM|MM|DD|dddd)/g,
                  function (X, ue, ve) {
                    return ue || ve.slice(1);
                  },
                )
              );
            },
          )).match(l),
          _ = u.length,
          f = 0;
        f < _;
        f += 1
      ) {
        var D = u[f],
          B = o[D],
          c = B && B[0],
          I = B && B[1];
        u[f] = I ? { regex: c, parser: I } : D.replace(/^\[|\]$/g, "");
      }
      return function (U) {
        for (var te = {}, J = 0, Q = 0; J < _; J += 1) {
          var X = u[J];
          if (typeof X == "string") Q += X.length;
          else {
            var ue = X.regex,
              ve = X.parser,
              ke = U.slice(Q),
              ee = ue.exec(ke)[0];
            (ve.call(te, ee), (U = U.replace(ee, "")));
          }
        }
        return (
          (function (Y) {
            var le = Y.afternoon;
            if (le !== void 0) {
              var V = Y.hours;
              (le ? V < 12 && (Y.hours += 12) : V === 12 && (Y.hours = 0),
                delete Y.afternoon);
            }
          })(te),
          te
        );
      };
    }
    return function (d, k, g) {
      ((g.p.customParseFormat = !0),
        d && d.parseTwoDigitYear && (b = d.parseTwoDigitYear));
      var u = k.prototype,
        _ = u.parse;
      u.parse = function (f) {
        var D = f.date,
          B = f.utc,
          c = f.args;
        this.$u = B;
        var I = c[1];
        if (typeof I == "string") {
          var U = c[2] === !0,
            te = c[3] === !0,
            J = U || te,
            Q = c[2];
          (te && (Q = c[2]),
            (T = this.$locale()),
            !U && Q && (T = g.Ls[Q]),
            (this.$d = (function (ke, ee, Y, le) {
              try {
                if (["x", "X"].indexOf(ee) > -1)
                  return new Date((ee === "X" ? 1e3 : 1) * ke);
                var V = M(ee)(ke),
                  L = V.year,
                  E = V.month,
                  W = V.day,
                  ne = V.hours,
                  pe = V.minutes,
                  re = V.seconds,
                  he = V.milliseconds,
                  ge = V.zone,
                  De = V.week,
                  xe = new Date(),
                  ea = W || (L || E ? 1 : xe.getDate()),
                  Je = L || xe.getFullYear(),
                  We = 0;
                (L && !E) || (We = E > 0 ? E - 1 : xe.getMonth());
                var Z,
                  K = ne || 0,
                  Se = pe || 0,
                  Ke = re || 0,
                  je = he || 0;
                return ge
                  ? new Date(
                      Date.UTC(
                        Je,
                        We,
                        ea,
                        K,
                        Se,
                        Ke,
                        je + 60 * ge.offset * 1e3,
                      ),
                    )
                  : Y
                    ? new Date(Date.UTC(Je, We, ea, K, Se, Ke, je))
                    : ((Z = new Date(Je, We, ea, K, Se, Ke, je)),
                      De && (Z = le(Z).week(De).toDate()),
                      Z);
              } catch {
                return new Date("");
              }
            })(D, I, B, g)),
            this.init(),
            Q && Q !== !0 && (this.$L = this.locale(Q).$L),
            J && D != this.format(I) && (this.$d = new Date("")),
            (T = {}));
        } else if (I instanceof Array)
          for (var X = I.length, ue = 1; ue <= X; ue += 1) {
            c[1] = I[ue - 1];
            var ve = g.apply(this, c);
            if (ve.isValid()) {
              ((this.$d = ve.$d), (this.$L = ve.$L), this.init());
              break;
            }
            ue === X && (this.$d = new Date(""));
          }
        else _.call(this, f);
      };
    };
  });
})(Al);
var ps = Al.exports;
const hs = ya(ps);
var Bl = { exports: {} };
(function (a, r) {
  (function (t, l) {
    a.exports = l();
  })(ba, function () {
    return function (t, l, s) {
      var n = l.prototype,
        v = function (R) {
          return R && (R.indexOf ? R : R.s);
        },
        y = function (R, O, P, o, M) {
          var d = R.name ? R : R.$locale(),
            k = v(d[O]),
            g = v(d[P]),
            u =
              k ||
              g.map(function (f) {
                return f.slice(0, o);
              });
          if (!M) return u;
          var _ = d.weekStart;
          return u.map(function (f, D) {
            return u[(D + (_ || 0)) % 7];
          });
        },
        T = function () {
          return s.Ls[s.locale()];
        },
        b = function (R, O) {
          return (
            R.formats[O] ||
            (function (P) {
              return P.replace(
                /(\[[^\]]+])|(MMMM|MM|DD|dddd)/g,
                function (o, M, d) {
                  return M || d.slice(1);
                },
              );
            })(R.formats[O.toUpperCase()])
          );
        },
        p = function () {
          var R = this;
          return {
            months: function (O) {
              return O ? O.format("MMMM") : y(R, "months");
            },
            monthsShort: function (O) {
              return O ? O.format("MMM") : y(R, "monthsShort", "months", 3);
            },
            firstDayOfWeek: function () {
              return R.$locale().weekStart || 0;
            },
            weekdays: function (O) {
              return O ? O.format("dddd") : y(R, "weekdays");
            },
            weekdaysMin: function (O) {
              return O ? O.format("dd") : y(R, "weekdaysMin", "weekdays", 2);
            },
            weekdaysShort: function (O) {
              return O ? O.format("ddd") : y(R, "weekdaysShort", "weekdays", 3);
            },
            longDateFormat: function (O) {
              return b(R.$locale(), O);
            },
            meridiem: this.$locale().meridiem,
            ordinal: this.$locale().ordinal,
          };
        };
      ((n.localeData = function () {
        return p.bind(this)();
      }),
        (s.localeData = function () {
          var R = T();
          return {
            firstDayOfWeek: function () {
              return R.weekStart || 0;
            },
            weekdays: function () {
              return s.weekdays();
            },
            weekdaysShort: function () {
              return s.weekdaysShort();
            },
            weekdaysMin: function () {
              return s.weekdaysMin();
            },
            months: function () {
              return s.months();
            },
            monthsShort: function () {
              return s.monthsShort();
            },
            longDateFormat: function (O) {
              return b(R, O);
            },
            meridiem: R.meridiem,
            ordinal: R.ordinal,
          };
        }),
        (s.months = function () {
          return y(T(), "months");
        }),
        (s.monthsShort = function () {
          return y(T(), "monthsShort", "months", 3);
        }),
        (s.weekdays = function (R) {
          return y(T(), "weekdays", null, null, R);
        }),
        (s.weekdaysShort = function (R) {
          return y(T(), "weekdaysShort", "weekdays", 3, R);
        }),
        (s.weekdaysMin = function (R) {
          return y(T(), "weekdaysMin", "weekdays", 2, R);
        }));
    };
  });
})(Bl);
var gs = Bl.exports;
const bs = ya(gs),
  ys = Be({
    valueFormat: String,
    dateFormat: String,
    timeFormat: String,
    disabled: { type: Boolean, default: void 0 },
    modelValue: { type: Ce([Date, Array, String, Number]), default: "" },
    defaultValue: { type: Ce([Date, Array]) },
    defaultTime: { type: Ce([Date, Array]) },
    isRange: Boolean,
    ...xt,
    disabledDate: { type: Function },
    cellClassName: { type: Function },
    shortcuts: { type: Array, default: () => [] },
    arrowControl: Boolean,
    unlinkPanels: Boolean,
    showNow: { type: Boolean, default: !0 },
    showConfirm: Boolean,
    showFooter: Boolean,
    showWeekNumber: Boolean,
    type: { type: Ce(String), default: "date" },
    clearable: { type: Boolean, default: !0 },
    border: { type: Boolean, default: !0 },
    editable: { type: Boolean, default: !0 },
  }),
  Ft = Symbol("rootPickerContextKey"),
  Wa = "ElIsDefaultFormat",
  ks = ["date", "dates", "year", "years", "month", "months", "week", "range"],
  It = Be({
    cellClassName: { type: Ce(Function) },
    disabledDate: { type: Ce(Function) },
    date: { type: Ce(Object), required: !0 },
    minDate: { type: Ce(Object) },
    maxDate: { type: Ce(Object) },
    parsedValue: { type: Ce([Object, Array]) },
    rangeState: {
      type: Ce(Object),
      default: () => ({ endDate: null, selecting: !1 }),
    },
    disabled: Boolean,
  }),
  Ll = Be({
    type: { type: Ce(String), required: !0, values: Zn },
    dateFormat: String,
    timeFormat: String,
    showNow: { type: Boolean, default: !0 },
    showConfirm: Boolean,
    showFooter: { type: Boolean, default: !0 },
    showWeekNumber: Boolean,
    border: Boolean,
    disabled: Boolean,
    editable: { type: Boolean, default: !0 },
  }),
  At = Be({
    unlinkPanels: Boolean,
    visible: { type: Boolean, default: !0 },
    showConfirm: Boolean,
    showFooter: { type: Boolean, default: !0 },
    border: Boolean,
    disabled: Boolean,
    parsedValue: { type: Ce(Array) },
    singlePanel: Boolean,
  }),
  Bt = (a) => ({ type: String, values: ks, default: a }),
  _s = Be({
    ...Ll,
    parsedValue: { type: Ce([Object, Array]) },
    visible: { type: Boolean, default: !0 },
    format: { type: String, default: "" },
  }),
  La = (a) => {
    if (!Ae(a)) return !1;
    const [r, t] = a;
    return (
      de.isDayjs(r) &&
      de.isDayjs(t) &&
      de(r).isValid() &&
      de(t).isValid() &&
      r.isSameOrBefore(t)
    );
  },
  it = (a, { lang: r, step: t = 1, unit: l, unlinkPanels: s }) => {
    let n;
    if (Ae(a)) {
      let [v, y] = a.map((T) => de(T).locale(r));
      return (s || (y = v.add(t, l)), [v, y]);
    } else a ? (n = de(a)) : (n = de());
    return ((n = n.locale(r)), [n, n.add(t, l)]);
  },
  Cs = (
    a,
    r,
    {
      columnIndexOffset: t,
      startDate: l,
      nextEndDate: s,
      now: n,
      unit: v,
      relativeDateGetter: y,
      setCellMetadata: T,
      setRowMetadata: b,
    },
  ) => {
    for (let p = 0; p < a.row; p++) {
      const R = r[p];
      for (let O = 0; O < a.column; O++) {
        let P = R[O + t];
        P ||
          (P = {
            row: p,
            column: O,
            type: "normal",
            inRange: !1,
            start: !1,
            end: !1,
          });
        const o = y(p * a.column + O);
        ((P.dayjs = o),
          (P.date = o.toDate()),
          (P.timestamp = o.valueOf()),
          (P.type = "normal"),
          (P.inRange =
            !!(l && o.isSameOrAfter(l, v) && s && o.isSameOrBefore(s, v)) ||
            !!(l && o.isSameOrBefore(l, v) && s && o.isSameOrAfter(s, v))),
          l != null && l.isSameOrAfter(s)
            ? ((P.start = !!s && o.isSame(s, v)), (P.end = l && o.isSame(l, v)))
            : ((P.start = !!l && o.isSame(l, v)),
              (P.end = !!s && o.isSame(s, v))),
          o.isSame(n, v) && (P.type = "today"),
          T == null || T(P, { rowIndex: p, columnIndex: O }),
          (R[O + t] = P));
      }
      b == null || b(R);
    }
  },
  nt = (a, r, t, l) => {
    const s = de()
      .locale(l)
      .startOf("month")
      .month(t)
      .year(r)
      .hour(a.hour())
      .minute(a.minute())
      .second(a.second());
    return Nl(s.daysInMonth()).map((n) => s.add(n, "day").toDate());
  },
  Oa = (a, r, t, l, s) => {
    const n = de()
        .year(r)
        .month(t)
        .startOf("month")
        .hour(a.hour())
        .minute(a.minute())
        .second(a.second()),
      v = nt(a, r, t, l).find((y) => !(s != null && s(y)));
    return v ? de(v).locale(l) : n.locale(l);
  },
  st = (a, r, t) => {
    const l = a.year();
    if (!(t != null && t(a.toDate()))) return a.locale(r);
    const s = a.month();
    if (!nt(a, l, s, r).every(t)) return Oa(a, l, s, r, t);
    for (let n = 0; n < 12; n++)
      if (!nt(a, l, n, r).every(t)) return Oa(a, l, n, r, t);
    return a;
  },
  Na = (a, r, t, l) => {
    if (Ae(a)) return a.map((s) => Na(s, r, t, l));
    if (wn(a)) {
      const s = l != null && l.value ? de(a) : de(a, r);
      if (!s.isValid()) return s;
    }
    return de(a, r).locale(t);
  },
  ws = Be({ ...It, showWeekNumber: Boolean, selectionMode: Bt("date") }),
  Ds = ["changerange", "pick", "select"],
  rt = (a = "") => ["normal", "today"].includes(a),
  Ss = (a, r) => {
    const { lang: t } = la(),
      l = j(),
      s = j(),
      n = j(),
      v = j(),
      y = j([[], [], [], [], [], []]);
    let T = !1;
    const b = a.date.$locale().weekStart || 7,
      p = a.date
        .locale("en")
        .localeData()
        .weekdaysShort()
        .map((Y) => Y.toLowerCase()),
      R = x(() => (b > 3 ? 7 - b : -b)),
      O = x(() => {
        const Y = a.date.startOf("month");
        return Y.subtract(Y.day() || 7, "day");
      }),
      P = x(() => p.concat(p).slice(b, b + 7)),
      o = x(() => yn(e(_)).some((Y) => Y.isCurrent)),
      M = x(() => {
        const Y = a.date.startOf("month");
        return {
          startOfMonthDay: Y.day() || 7,
          dateCountOfMonth: Y.daysInMonth(),
          dateCountOfLastMonth: Y.subtract(1, "month").daysInMonth(),
        };
      }),
      d = x(() => (a.selectionMode === "dates" ? ra(a.parsedValue) : [])),
      k = (Y, { count: le, rowIndex: V, columnIndex: L }) => {
        const {
            startOfMonthDay: E,
            dateCountOfMonth: W,
            dateCountOfLastMonth: ne,
          } = e(M),
          pe = e(R);
        if (V >= 0 && V <= 1) {
          const re = E + pe < 0 ? 7 + E + pe : E + pe;
          if (L + V * 7 >= re) return ((Y.text = le), !0);
          ((Y.text = ne - (re - (L % 7)) + 1 + V * 7), (Y.type = "prev-month"));
        } else
          return (
            le <= W
              ? (Y.text = le)
              : ((Y.text = le - W), (Y.type = "next-month")),
            !0
          );
        return !1;
      },
      g = (Y, { columnIndex: le, rowIndex: V }, L) => {
        const { disabledDate: E, cellClassName: W } = a,
          ne = e(d),
          pe = k(Y, { count: L, rowIndex: V, columnIndex: le }),
          re = Y.dayjs.toDate();
        return (
          (Y.selected = ne.find((he) => he.isSame(Y.dayjs, "day"))),
          (Y.isSelected = !!Y.selected),
          (Y.isCurrent = D(Y)),
          (Y.disabled = E == null ? void 0 : E(re)),
          (Y.customClass = W == null ? void 0 : W(re)),
          pe
        );
      },
      u = (Y) => {
        if (a.selectionMode === "week") {
          const [le, V] = a.showWeekNumber ? [1, 7] : [0, 6],
            L = ee(Y[le + 1]);
          ((Y[le].inRange = L),
            (Y[le].start = L),
            (Y[V].inRange = L),
            (Y[V].end = L));
        }
      },
      _ = x(() => {
        const { minDate: Y, maxDate: le, rangeState: V, showWeekNumber: L } = a,
          E = e(R),
          W = e(y),
          ne = "day";
        let pe = 1;
        if (
          (Cs({ row: 6, column: 7 }, W, {
            startDate: Y,
            columnIndexOffset: L ? 1 : 0,
            nextEndDate: V.endDate || le || (V.selecting && Y) || null,
            now: de().locale(e(t)).startOf(ne),
            unit: ne,
            relativeDateGetter: (re) => e(O).add(re - E, ne),
            setCellMetadata: (...re) => {
              g(...re, pe) && (pe += 1);
            },
            setRowMetadata: u,
          }),
          L)
        )
          for (let re = 0; re < 6; re++)
            W[re][1].dayjs &&
              (W[re][0] = { type: "week", text: W[re][1].dayjs.week() });
        return W;
      });
    Ee(
      () => a.date,
      async () => {
        var Y;
        (Y = e(l)) != null &&
          Y.contains(document.activeElement) &&
          (await Qe(), await f());
      },
    );
    const f = async () => {
        var Y;
        return (Y = e(s)) == null ? void 0 : Y.focus();
      },
      D = (Y) =>
        a.selectionMode === "date" && rt(Y.type) && B(Y, a.parsedValue),
      B = (Y, le) =>
        le
          ? de(le)
              .locale(e(t))
              .isSame(a.date.date(Number(Y.text)), "day")
          : !1,
      c = (Y, le) => {
        const V = e(M).startOfMonthDay,
          L = e(R),
          E = V + L < 0 ? 7 + V + L : V + L,
          W = Y * 7 + (le - (a.showWeekNumber ? 1 : 0));
        return a.date.startOf("month").subtract(E, "day").add(W, "day");
      },
      I = (Y) => {
        var E;
        if (!a.rangeState.selecting) return;
        let le = Y.target;
        if (
          (le.tagName === "SPAN" &&
            (le = (E = le.parentNode) == null ? void 0 : E.parentNode),
          le.tagName === "DIV" && (le = le.parentNode),
          le.tagName !== "TD")
        )
          return;
        const V = le.parentNode.rowIndex - 1,
          L = le.cellIndex;
        e(_)[V][L].disabled ||
          ((V !== e(n) || L !== e(v)) &&
            ((n.value = V),
            (v.value = L),
            r("changerange", { selecting: !0, endDate: c(V, L) })));
      },
      U = (Y) =>
        (!e(o) && (Y == null ? void 0 : Y.text) === 1 && rt(Y.type)) ||
        Y.isCurrent,
      te = (Y) => {
        T || e(o) || a.selectionMode !== "date" || ke(Y, !0);
      },
      J = (Y) => {
        Y.target.closest("td") && (T = !0);
      },
      Q = (Y) => {
        Y.target.closest("td") && (T = !1);
      },
      X = (Y) => {
        !a.rangeState.selecting || !a.minDate
          ? (r("pick", { minDate: Y, maxDate: null }), r("select", !0))
          : (Y >= a.minDate
              ? r("pick", { minDate: a.minDate, maxDate: Y })
              : r("pick", { minDate: Y, maxDate: a.minDate }),
            r("select", !1));
      },
      ue = (Y) => {
        const le = Y.week(),
          V = `${Y.year()}w${le}`;
        r("pick", {
          year: Y.year(),
          week: le,
          value: V,
          date: Y.startOf("week"),
        });
      },
      ve = (Y, le) => {
        r(
          "pick",
          le
            ? ra(a.parsedValue).filter(
                (V) => (V == null ? void 0 : V.valueOf()) !== Y.valueOf(),
              )
            : ra(a.parsedValue).concat([Y]),
        );
      },
      ke = (Y, le = !1) => {
        if (a.disabled) return;
        const V = Y.target.closest("td");
        if (!V) return;
        const L = V.parentNode.rowIndex - 1,
          E = V.cellIndex,
          W = e(_)[L][E];
        if (W.disabled || W.type === "week") return;
        const ne = c(L, E);
        switch (a.selectionMode) {
          case "range":
            X(ne);
            break;
          case "date":
            r("pick", ne, le);
            break;
          case "week":
            ue(ne);
            break;
          case "dates":
            ve(ne, !!W.selected);
            break;
        }
      },
      ee = (Y) => {
        if (a.selectionMode !== "week") return !1;
        let le = a.date.startOf("day");
        if (
          (Y.type === "prev-month" && (le = le.subtract(1, "month")),
          Y.type === "next-month" && (le = le.add(1, "month")),
          (le = le.date(Number.parseInt(Y.text, 10))),
          a.parsedValue && !Ae(a.parsedValue))
        ) {
          const V = ((a.parsedValue.day() - b + 7) % 7) - 1;
          return a.parsedValue.subtract(V, "day").isSame(le, "day");
        }
        return !1;
      };
    return {
      WEEKS: P,
      rows: _,
      tbodyRef: l,
      currentCellRef: s,
      focus: f,
      isCurrent: D,
      isWeekActive: ee,
      isSelectedCell: U,
      handlePickDate: ke,
      handleMouseUp: Q,
      handleMouseDown: J,
      handleMouseMove: I,
      handleFocus: te,
    };
  },
  Ps = (a, { isCurrent: r, isWeekActive: t }) => {
    const l = Ze("date-table"),
      { t: s } = la(),
      n = x(() => [
        l.b(),
        l.is("week-mode", a.selectionMode === "week" && !a.disabled),
      ]),
      v = x(() => s("el.datepicker.dateTablePrompt")),
      y = (b) => {
        const p = [];
        return (
          rt(b.type) && !b.disabled
            ? (p.push("available"), b.type === "today" && p.push("today"))
            : p.push(b.type),
          r(b) && p.push("current"),
          b.inRange &&
            (rt(b.type) || a.selectionMode === "week") &&
            (p.push("in-range"),
            b.start && p.push("start-date"),
            b.end && p.push("end-date")),
          (b.disabled || a.disabled) && p.push("disabled"),
          b.selected && p.push("selected"),
          b.customClass && p.push(b.customClass),
          p.join(" ")
        );
      },
      T = (b) => [l.e("row"), { current: t(b) }];
    return {
      tableKls: n,
      tableLabel: v,
      weekHeaderClass: l.e("week-header"),
      getCellClasses: y,
      getRowKls: T,
      t: s,
    };
  },
  $s = Be({ cell: { type: Ce(Object) } });
var Lt = Xe({
  name: "ElDatePickerCell",
  props: $s,
  setup(a) {
    const r = Ze("date-table-cell"),
      { slots: t } = Ge(Ft);
    return () => {
      const { cell: l } = a;
      return we(t, "default", { ...l }, () => [
        S("div", { class: r.b() }, [
          S("span", { class: r.e("text") }, [
            (l == null ? void 0 : l.renderText) ??
              (l == null ? void 0 : l.text),
          ]),
        ]),
      ]);
    };
  },
});
const Ms = ["aria-label"],
  Vs = ["aria-label"],
  Ts = ["aria-current", "aria-selected", "tabindex", "aria-disabled"];
var Os = Xe({
    __name: "basic-date-table",
    props: ws,
    emits: Ds,
    setup(a, { expose: r, emit: t }) {
      const l = a,
        {
          WEEKS: s,
          rows: n,
          tbodyRef: v,
          currentCellRef: y,
          focus: T,
          isCurrent: b,
          isWeekActive: p,
          isSelectedCell: R,
          handlePickDate: O,
          handleMouseUp: P,
          handleMouseDown: o,
          handleMouseMove: M,
          handleFocus: d,
        } = Ss(l, t),
        {
          tableLabel: k,
          tableKls: g,
          getCellClasses: u,
          getRowKls: _,
          weekHeaderClass: f,
          t: D,
        } = Ps(l, { isCurrent: b, isWeekActive: p });
      let B = !1;
      return (
        Yt(() => {
          B = !0;
        }),
        r({ focus: T }),
        (c, I) => (
          m(),
          $(
            "table",
            {
              "aria-label": e(k),
              class: F(e(g)),
              cellspacing: "0",
              cellpadding: "0",
              role: "grid",
              onClick: I[1] || (I[1] = (...U) => e(O) && e(O)(...U)),
              onMousemove: I[2] || (I[2] = (...U) => e(M) && e(M)(...U)),
              onMousedown: I[3] || (I[3] = (...U) => e(o) && e(o)(...U)),
              onMouseup: I[4] || (I[4] = (...U) => e(P) && e(P)(...U)),
            },
            [
              i(
                "tbody",
                { ref_key: "tbodyRef", ref: v },
                [
                  i("tr", null, [
                    c.showWeekNumber
                      ? (m(),
                        $(
                          "th",
                          { key: 0, scope: "col", class: F(e(f)) },
                          null,
                          2,
                        ))
                      : G("v-if", !0),
                    (m(!0),
                    $(
                      me,
                      null,
                      be(
                        e(s),
                        (U, te) => (
                          m(),
                          $(
                            "th",
                            {
                              key: te,
                              "aria-label": e(D)(
                                "el.datepicker.weeksFull." + U,
                              ),
                              scope: "col",
                            },
                            h(e(D)("el.datepicker.weeks." + U)),
                            9,
                            Vs,
                          )
                        ),
                      ),
                      128,
                    )),
                  ]),
                  (m(!0),
                  $(
                    me,
                    null,
                    be(
                      e(n),
                      (U, te) => (
                        m(),
                        $(
                          "tr",
                          {
                            key: te,
                            class: F(e(_)(c.showWeekNumber ? U[2] : U[1])),
                          },
                          [
                            (m(!0),
                            $(
                              me,
                              null,
                              be(
                                U,
                                (J, Q) => (
                                  m(),
                                  $(
                                    "td",
                                    {
                                      key: `${te}.${Q}`,
                                      ref_for: !0,
                                      ref: (X) =>
                                        !e(B) && e(R)(J) && (y.value = X),
                                      class: F(e(u)(J)),
                                      "aria-current": J.isCurrent
                                        ? "date"
                                        : void 0,
                                      "aria-selected": J.isCurrent,
                                      tabindex: c.disabled
                                        ? void 0
                                        : e(R)(J)
                                          ? 0
                                          : -1,
                                      "aria-disabled": c.disabled,
                                      onFocus:
                                        I[0] ||
                                        (I[0] = (...X) => e(d) && e(d)(...X)),
                                    },
                                    [S(e(Lt), { cell: J }, null, 8, ["cell"])],
                                    42,
                                    Ts,
                                  )
                                ),
                              ),
                              128,
                            )),
                          ],
                          2,
                        )
                      ),
                    ),
                    128,
                  )),
                ],
                512,
              ),
            ],
            42,
            Ms,
          )
        )
      );
    },
  }),
  Dt = Os;
const Ns = Be({ ...It, selectionMode: Bt("month") }),
  Rs = ["aria-label"],
  Ys = ["aria-selected", "aria-label", "tabindex", "onKeydown"];
var Es = Xe({
    __name: "basic-month-table",
    props: Ns,
    emits: ["changerange", "pick", "select"],
    setup(a, { expose: r, emit: t }) {
      const l = a,
        s = t,
        n = Ze("month-table"),
        { t: v, lang: y } = la(),
        T = j(),
        b = j(),
        p = j(
          l.date
            .locale("en")
            .localeData()
            .monthsShort()
            .map((_) => _.toLowerCase()),
        ),
        R = j([[], [], []]),
        O = j(),
        P = j(),
        o = x(() => {
          var D, B, c;
          const _ = R.value,
            f = de().locale(y.value).startOf("month");
          for (let I = 0; I < 3; I++) {
            const U = _[I];
            for (let te = 0; te < 4; te++) {
              const J =
                U[te] ||
                (U[te] = {
                  row: I,
                  column: te,
                  type: "normal",
                  inRange: !1,
                  start: !1,
                  end: !1,
                  text: -1,
                  disabled: !1,
                  isSelected: !1,
                  customClass: void 0,
                  date: void 0,
                  dayjs: void 0,
                  isCurrent: void 0,
                  selected: void 0,
                  renderText: void 0,
                  timestamp: void 0,
                });
              J.type = "normal";
              const Q = I * 4 + te,
                X = l.date.startOf("year").month(Q),
                ue =
                  l.rangeState.endDate ||
                  l.maxDate ||
                  (l.rangeState.selecting && l.minDate) ||
                  null;
              ((J.inRange =
                !!(
                  l.minDate &&
                  X.isSameOrAfter(l.minDate, "month") &&
                  ue &&
                  X.isSameOrBefore(ue, "month")
                ) ||
                !!(
                  l.minDate &&
                  X.isSameOrBefore(l.minDate, "month") &&
                  ue &&
                  X.isSameOrAfter(ue, "month")
                )),
                (D = l.minDate) != null && D.isSameOrAfter(ue)
                  ? ((J.start = !!(ue && X.isSame(ue, "month"))),
                    (J.end = l.minDate && X.isSame(l.minDate, "month")))
                  : ((J.start = !!(l.minDate && X.isSame(l.minDate, "month"))),
                    (J.end = !!(ue && X.isSame(ue, "month")))),
                f.isSame(X) && (J.type = "today"));
              const ve = X.toDate();
              ((J.text = Q),
                (J.disabled =
                  ((B = l.disabledDate) == null ? void 0 : B.call(l, ve)) ||
                  !1),
                (J.date = ve),
                (J.customClass =
                  (c = l.cellClassName) == null ? void 0 : c.call(l, ve)),
                (J.dayjs = X),
                (J.timestamp = X.valueOf()),
                (J.isSelected = k(J)));
            }
          }
          return _;
        }),
        M = () => {
          var _;
          (_ = b.value) == null || _.focus();
        },
        d = (_) => {
          const f = {},
            D = l.date.year(),
            B = new Date(),
            c = _.text;
          return (
            (f.disabled =
              l.disabled ||
              (l.disabledDate
                ? nt(l.date, D, c, y.value).every(l.disabledDate)
                : !1)),
            (f.current = ra(l.parsedValue).some(
              (I) => de.isDayjs(I) && I.year() === D && I.month() === c,
            )),
            (f.today = B.getFullYear() === D && B.getMonth() === c),
            _.customClass && (f[_.customClass] = !0),
            _.inRange &&
              ((f["in-range"] = !0),
              _.start && (f["start-date"] = !0),
              _.end && (f["end-date"] = !0)),
            f
          );
        },
        k = (_) => {
          const f = l.date.year(),
            D = _.text;
          return ra(l.date).some((B) => B.year() === f && B.month() === D);
        },
        g = (_) => {
          var c;
          if (!l.rangeState.selecting) return;
          let f = _.target;
          if (
            (f.tagName === "SPAN" &&
              (f = (c = f.parentNode) == null ? void 0 : c.parentNode),
            f.tagName === "DIV" && (f = f.parentNode),
            f.tagName !== "TD")
          )
            return;
          const D = f.parentNode.rowIndex,
            B = f.cellIndex;
          o.value[D][B].disabled ||
            ((D !== O.value || B !== P.value) &&
              ((O.value = D),
              (P.value = B),
              s("changerange", {
                selecting: !0,
                endDate: l.date.startOf("year").month(D * 4 + B),
              })));
        },
        u = (_) => {
          var I;
          if (l.disabled) return;
          const f = (I = _.target) == null ? void 0 : I.closest("td");
          if ((f == null ? void 0 : f.tagName) !== "TD" || et(f, "disabled"))
            return;
          const D = f.cellIndex,
            B = f.parentNode.rowIndex * 4 + D,
            c = l.date.startOf("year").month(B);
          if (l.selectionMode === "months") {
            if (_.type === "keydown") {
              s("pick", ra(l.parsedValue), !1);
              return;
            }
            const U = Oa(l.date, l.date.year(), B, y.value, l.disabledDate);
            s(
              "pick",
              et(f, "current")
                ? ra(l.parsedValue).filter(
                    (te) =>
                      (te == null ? void 0 : te.year()) !== U.year() ||
                      (te == null ? void 0 : te.month()) !== U.month(),
                  )
                : ra(l.parsedValue).concat([de(U)]),
            );
          } else
            l.selectionMode === "range"
              ? l.rangeState.selecting
                ? (l.minDate && c >= l.minDate
                    ? s("pick", { minDate: l.minDate, maxDate: c })
                    : s("pick", { minDate: c, maxDate: l.minDate }),
                  s("select", !1))
                : (s("pick", { minDate: c, maxDate: null }), s("select", !0))
              : s("pick", B);
        };
      return (
        Ee(
          () => l.date,
          async () => {
            var _, f;
            (_ = T.value) != null &&
              _.contains(document.activeElement) &&
              (await Qe(), (f = b.value) == null || f.focus());
          },
        ),
        r({ focus: M }),
        (_, f) => (
          m(),
          $(
            "table",
            {
              role: "grid",
              "aria-label": e(v)("el.datepicker.monthTablePrompt"),
              class: F(e(n).b()),
              onClick: u,
              onMousemove: g,
            },
            [
              i(
                "tbody",
                { ref_key: "tbodyRef", ref: T },
                [
                  (m(!0),
                  $(
                    me,
                    null,
                    be(
                      o.value,
                      (D, B) => (
                        m(),
                        $("tr", { key: B }, [
                          (m(!0),
                          $(
                            me,
                            null,
                            be(
                              D,
                              (c, I) => (
                                m(),
                                $(
                                  "td",
                                  {
                                    key: I,
                                    ref_for: !0,
                                    ref: (U) => c.isSelected && (b.value = U),
                                    class: F(d(c)),
                                    "aria-selected": !!c.isSelected,
                                    "aria-label": e(v)(
                                      `el.datepicker.month${+c.text + 1}`,
                                    ),
                                    tabindex: c.isSelected ? 0 : -1,
                                    onKeydown: [
                                      va(ua(u, ["prevent", "stop"]), ["space"]),
                                      va(ua(u, ["prevent", "stop"]), ["enter"]),
                                    ],
                                  },
                                  [
                                    S(
                                      e(Lt),
                                      {
                                        cell: {
                                          ...c,
                                          renderText: e(v)(
                                            "el.datepicker.months." +
                                              p.value[c.text],
                                          ),
                                        },
                                      },
                                      null,
                                      8,
                                      ["cell"],
                                    ),
                                  ],
                                  42,
                                  Ys,
                                )
                              ),
                            ),
                            128,
                          )),
                        ])
                      ),
                    ),
                    128,
                  )),
                ],
                512,
              ),
            ],
            42,
            Rs,
          )
        )
      );
    },
  }),
  Ua = Es;
const xs = Be({ ...It, selectionMode: Bt("year") }),
  Fs = ["aria-label"],
  Is = ["aria-selected", "aria-label", "tabindex", "onKeydown"];
var As = Xe({
    __name: "basic-year-table",
    props: xs,
    emits: ["changerange", "pick", "select"],
    setup(a, { expose: r, emit: t }) {
      const l = (f, D) => {
          const B = de(String(f)).locale(D).startOf("year");
          return Nl(B.endOf("year").dayOfYear()).map((c) =>
            B.add(c, "day").toDate(),
          );
        },
        s = a,
        n = t,
        v = Ze("year-table"),
        { t: y, lang: T } = la(),
        b = j(),
        p = j(),
        R = x(() => Math.floor(s.date.year() / 10) * 10),
        O = j([[], [], []]),
        P = j(),
        o = j(),
        M = x(() => {
          var B, c, I;
          const f = O.value,
            D = de().locale(T.value).startOf("year");
          for (let U = 0; U < 3; U++) {
            const te = f[U];
            for (let J = 0; J < 4 && !(U * 4 + J >= 10); J++) {
              let Q = te[J];
              (Q ||
                (Q = {
                  row: U,
                  column: J,
                  type: "normal",
                  inRange: !1,
                  start: !1,
                  end: !1,
                  text: -1,
                  disabled: !1,
                  isSelected: !1,
                  customClass: void 0,
                  date: void 0,
                  dayjs: void 0,
                  isCurrent: void 0,
                  selected: void 0,
                  renderText: void 0,
                  timestamp: void 0,
                }),
                (Q.type = "normal"));
              const X = U * 4 + J + R.value,
                ue = de().year(X),
                ve =
                  s.rangeState.endDate ||
                  s.maxDate ||
                  (s.rangeState.selecting && s.minDate) ||
                  null;
              ((Q.inRange =
                !!(
                  s.minDate &&
                  ue.isSameOrAfter(s.minDate, "year") &&
                  ve &&
                  ue.isSameOrBefore(ve, "year")
                ) ||
                !!(
                  s.minDate &&
                  ue.isSameOrBefore(s.minDate, "year") &&
                  ve &&
                  ue.isSameOrAfter(ve, "year")
                )),
                (B = s.minDate) != null && B.isSameOrAfter(ve)
                  ? ((Q.start = !!(ve && ue.isSame(ve, "year"))),
                    (Q.end = !!(s.minDate && ue.isSame(s.minDate, "year"))))
                  : ((Q.start = !!(s.minDate && ue.isSame(s.minDate, "year"))),
                    (Q.end = !!(ve && ue.isSame(ve, "year")))),
                D.isSame(ue) && (Q.type = "today"),
                (Q.text = X));
              const ke = ue.toDate();
              ((Q.disabled =
                ((c = s.disabledDate) == null ? void 0 : c.call(s, ke)) || !1),
                (Q.date = ke),
                (Q.customClass =
                  (I = s.cellClassName) == null ? void 0 : I.call(s, ke)),
                (Q.dayjs = ue),
                (Q.timestamp = ue.valueOf()),
                (Q.isSelected = g(Q)),
                (te[J] = Q));
            }
          }
          return f;
        }),
        d = () => {
          var f;
          (f = p.value) == null || f.focus();
        },
        k = (f) => {
          const D = {},
            B = de().locale(T.value),
            c = f.text;
          return (
            (D.disabled =
              s.disabled ||
              (s.disabledDate ? l(c, T.value).every(s.disabledDate) : !1)),
            (D.today = B.year() === c),
            (D.current = ra(s.parsedValue).some((I) => I.year() === c)),
            f.customClass && (D[f.customClass] = !0),
            f.inRange &&
              ((D["in-range"] = !0),
              f.start && (D["start-date"] = !0),
              f.end && (D["end-date"] = !0)),
            D
          );
        },
        g = (f) => {
          const D = f.text;
          return ra(s.date).some((B) => B.year() === D);
        },
        u = (f) => {
          var U;
          if (s.disabled) return;
          const D = (U = f.target) == null ? void 0 : U.closest("td");
          if (!D || !D.textContent || et(D, "disabled")) return;
          const B = D.cellIndex,
            c = D.parentNode.rowIndex * 4 + B + R.value,
            I = de().year(c);
          if (s.selectionMode === "range")
            s.rangeState.selecting
              ? (s.minDate && I >= s.minDate
                  ? n("pick", { minDate: s.minDate, maxDate: I })
                  : n("pick", { minDate: I, maxDate: s.minDate }),
                n("select", !1))
              : (n("pick", { minDate: I, maxDate: null }), n("select", !0));
          else if (s.selectionMode === "years") {
            if (f.type === "keydown") {
              n("pick", ra(s.parsedValue), !1);
              return;
            }
            const te = st(I.startOf("year"), T.value, s.disabledDate);
            n(
              "pick",
              et(D, "current")
                ? ra(s.parsedValue).filter(
                    (J) => (J == null ? void 0 : J.year()) !== c,
                  )
                : ra(s.parsedValue).concat([te]),
            );
          } else n("pick", c);
        },
        _ = (f) => {
          var I;
          if (!s.rangeState.selecting) return;
          const D = (I = f.target) == null ? void 0 : I.closest("td");
          if (!D) return;
          const B = D.parentNode.rowIndex,
            c = D.cellIndex;
          M.value[B][c].disabled ||
            ((B !== P.value || c !== o.value) &&
              ((P.value = B),
              (o.value = c),
              n("changerange", {
                selecting: !0,
                endDate: de()
                  .year(R.value)
                  .add(B * 4 + c, "year"),
              })));
        };
      return (
        Ee(
          () => s.date,
          async () => {
            var f, D;
            (f = b.value) != null &&
              f.contains(document.activeElement) &&
              (await Qe(), (D = p.value) == null || D.focus());
          },
        ),
        r({ focus: d }),
        (f, D) => (
          m(),
          $(
            "table",
            {
              role: "grid",
              "aria-label": e(y)("el.datepicker.yearTablePrompt"),
              class: F(e(v).b()),
              onClick: u,
              onMousemove: _,
            },
            [
              i(
                "tbody",
                { ref_key: "tbodyRef", ref: b },
                [
                  (m(!0),
                  $(
                    me,
                    null,
                    be(
                      M.value,
                      (B, c) => (
                        m(),
                        $("tr", { key: c }, [
                          (m(!0),
                          $(
                            me,
                            null,
                            be(
                              B,
                              (I, U) => (
                                m(),
                                $(
                                  "td",
                                  {
                                    key: `${c}_${U}`,
                                    ref_for: !0,
                                    ref: (te) => I.isSelected && (p.value = te),
                                    class: F(["available", k(I)]),
                                    "aria-selected": I.isSelected,
                                    "aria-label": String(I.text),
                                    tabindex: I.isSelected ? 0 : -1,
                                    onKeydown: [
                                      va(ua(u, ["prevent", "stop"]), ["space"]),
                                      va(ua(u, ["prevent", "stop"]), ["enter"]),
                                    ],
                                  },
                                  [S(e(Lt), { cell: I }, null, 8, ["cell"])],
                                  42,
                                  Is,
                                )
                              ),
                            ),
                            128,
                          )),
                        ])
                      ),
                    ),
                    128,
                  )),
                ],
                512,
              ),
            ],
            42,
            Fs,
          )
        )
      );
    },
  }),
  za = As;
const Bs = ["disabled", "onClick"],
  Ls = ["aria-label", "disabled"],
  Us = ["aria-label", "disabled"],
  zs = ["tabindex", "aria-disabled"],
  Ks = ["tabindex", "aria-disabled"],
  js = ["aria-label", "disabled"],
  Ws = ["aria-label", "disabled"];
var Hs = Xe({
    __name: "panel-date-pick",
    props: _s,
    emits: ["pick", "set-picker-option", "panel-change"],
    setup(a, { emit: r }) {
      const t = (N, A, C) => !0,
        l = a,
        s = r,
        n = Ze("picker-panel"),
        v = Ze("date-picker"),
        y = Rt(),
        T = ot(),
        { t: b, lang: p } = la(),
        R = Ge(ma),
        O = Ge(Wa, void 0),
        {
          shortcuts: P,
          disabledDate: o,
          cellClassName: M,
          defaultTime: d,
        } = R.props,
        k = ca(R.props, "defaultValue"),
        g = j(),
        u = j(de().locale(p.value)),
        _ = j(!1);
      let f = !1;
      const D = x(() => de(d).locale(p.value)),
        B = x(() => u.value.month()),
        c = x(() => u.value.year()),
        I = j([]),
        U = j(null),
        te = j(null),
        J = (N) =>
          I.value.length > 0 ? t(N, I.value, l.format || "HH:mm:ss") : !0,
        Q = (N) =>
          d && !Ke.value && !_.value && !f
            ? D.value.year(N.year()).month(N.month()).date(N.date())
            : ge.value
              ? N.millisecond(0)
              : N.startOf("day"),
        X = (N, ...A) => {
          (N
            ? Ae(N)
              ? s("pick", N.map(Q), ...A)
              : s("pick", Q(N), ...A)
            : s("pick", N, ...A),
            (U.value = null),
            (te.value = null),
            (_.value = !1),
            (f = !1));
        },
        ue = async (N, A) => {
          if (V.value === "date" && de.isDayjs(N)) {
            const C = Ya(l.parsedValue);
            let q = C ? C.year(N.year()).month(N.month()).date(N.date()) : N;
            (J(q), (u.value = q), X(q, ge.value || A));
          } else
            V.value === "week" ? X(N.date) : V.value === "dates" && X(N, !0);
        },
        ve = (N) => {
          const A = N ? "add" : "subtract";
          ((u.value = u.value[A](1, "month")), Le("month"));
        },
        ke = (N) => {
          const A = u.value,
            C = N ? "add" : "subtract";
          ((u.value = ee.value === "year" ? A[C](10, "year") : A[C](1, "year")),
            Le("year"));
        },
        ee = j("date"),
        Y = x(() => {
          const N = b("el.datepicker.year");
          if (ee.value === "year") {
            const A = Math.floor(c.value / 10) * 10;
            return N ? `${A} ${N} - ${A + 9} ${N}` : `${A} - ${A + 9}`;
          }
          return `${c.value} ${N}`;
        }),
        le = (N) => {
          const A = Ct(N.value) ? N.value() : N.value;
          if (A) {
            ((f = !0), X(de(A).locale(p.value)));
            return;
          }
          N.onClick && N.onClick({ attrs: y, slots: T, emit: s });
        },
        V = x(() => {
          const { type: N } = l;
          return ["week", "month", "months", "year", "years", "dates"].includes(
            N,
          )
            ? N
            : "date";
        }),
        L = x(
          () =>
            V.value === "dates" || V.value === "months" || V.value === "years",
        ),
        E = x(() => (V.value === "date" ? ee.value : V.value)),
        W = x(() => !!P.length),
        ne = async (N, A) => {
          (V.value === "month"
            ? ((u.value = Oa(u.value, u.value.year(), N, p.value, o)),
              X(u.value, !1))
            : V.value === "months"
              ? X(N, A ?? !0)
              : ((u.value = Oa(u.value, u.value.year(), N, p.value, o)),
                (ee.value = "date"),
                ["month", "year", "date", "week"].includes(V.value) &&
                  (X(u.value, !0), await Qe(), Ne())),
            Le("month"));
        },
        pe = async (N, A) => {
          (V.value === "year"
            ? ((u.value = st(u.value.startOf("year").year(N), p.value, o)),
              X(u.value, !1))
            : V.value === "years"
              ? X(N, A ?? !0)
              : ((u.value = st(u.value.year(N), p.value, o)),
                (ee.value = "month"),
                ["month", "year", "date", "week"].includes(V.value) &&
                  (X(u.value, !0), await Qe(), Ne())),
            Le("year"));
        },
        re = Ka(),
        he = async (N) => {
          re.value || ((ee.value = N), await Qe(), Ne());
        },
        ge = x(() => l.type === "datetime" || l.type === "datetimerange"),
        De = x(() => {
          const N = ge.value || V.value === "dates",
            A = V.value === "years",
            C = V.value === "months",
            q = ee.value === "date",
            _e = ee.value === "year",
            Ie = ee.value === "month";
          return (N && q) || (A && _e) || (C && Ie);
        }),
        xe = x(() => (!L.value && l.showNow) || l.showConfirm),
        ea = x(() =>
          o
            ? l.parsedValue
              ? Ae(l.parsedValue)
                ? o(l.parsedValue[0].toDate())
                : o(l.parsedValue.toDate())
              : !0
            : !1,
        ),
        Je = () => {
          if (L.value) X(l.parsedValue);
          else {
            let N = Ya(l.parsedValue);
            if (!N) {
              const A = de(d).locale(p.value),
                C = ie();
              N = A.year(C.year()).month(C.month()).date(C.date());
            }
            ((u.value = N), X(N));
          }
        },
        We = x(() => (o ? o(de().locale(p.value).toDate()) : !1)),
        Z = () => {
          const N = de().locale(p.value).toDate();
          ((_.value = !0),
            (!o || !o(N)) &&
              J(N) &&
              ((u.value = de().locale(p.value)), X(u.value)));
        },
        K = x(() => l.timeFormat || Yl(l.format) || "HH:mm:ss"),
        Se = x(() => l.dateFormat || Rl(l.format) || "YYYY-MM-DD"),
        Ke = x(() => {
          if (te.value) return te.value;
          if (!(!l.parsedValue && !k.value))
            return (Ya(l.parsedValue) || u.value).format(K.value);
        }),
        je = x(() => {
          if (U.value) return U.value;
          if (!(!l.parsedValue && !k.value))
            return (Ya(l.parsedValue) || u.value).format(Se.value);
        }),
        Fe = j(!1),
        aa = () => {
          Fe.value = !0;
        },
        Oe = () => {
          Fe.value = !1;
        },
        ae = (N) => ({
          hour: N.hour(),
          minute: N.minute(),
          second: N.second(),
          year: N.year(),
          month: N.month(),
          date: N.date(),
        }),
        ce = (N, A, C) => {
          const { hour: q, minute: _e, second: Ie } = ae(N),
            sa = Ya(l.parsedValue);
          ((u.value = sa ? sa.hour(q).minute(_e).second(Ie) : N),
            X(u.value, !0),
            C || (Fe.value = A));
        },
        $e = (N) => {
          const A = de(N, K.value).locale(p.value);
          if (A.isValid() && J(A)) {
            const { year: C, month: q, date: _e } = ae(u.value);
            ((u.value = A.year(C).month(q).date(_e)),
              (te.value = null),
              (Fe.value = !1),
              X(u.value, !0));
          }
        },
        Te = (N) => {
          const A = Na(N, Se.value, p.value, O);
          if (A.isValid()) {
            if (o && o(A.toDate())) return;
            const { hour: C, minute: q, second: _e } = ae(u.value);
            ((u.value = A.hour(C).minute(q).second(_e)),
              (U.value = null),
              X(u.value, !0));
          }
        },
        Re = (N) => de.isDayjs(N) && N.isValid() && (o ? !o(N.toDate()) : !0),
        w = (N) => Na(N, l.format, p.value, O),
        ie = () => {
          const N = de(k.value).locale(p.value);
          if (!k.value) {
            const A = D.value;
            return de()
              .hour(A.hour())
              .minute(A.minute())
              .second(A.second())
              .locale(p.value);
          }
          return N;
        },
        Ne = () => {
          var N;
          ["week", "month", "year", "date"].includes(V.value) &&
            ((N = g.value) == null || N.focus());
        },
        Ve = () => {
          (Ne(), V.value === "week" && na(ze.down));
        },
        He = (N) => {
          const A = Ot(N);
          ([
            ze.up,
            ze.down,
            ze.left,
            ze.right,
            ze.home,
            ze.end,
            ze.pageUp,
            ze.pageDown,
          ].includes(A) && (na(A), N.stopPropagation(), N.preventDefault()),
            [ze.enter, ze.space, ze.numpadEnter].includes(A) &&
              U.value === null &&
              te.value === null &&
              (N.preventDefault(), X(u.value, !1)));
        },
        na = (N) => {
          const {
              up: A,
              down: C,
              left: q,
              right: _e,
              home: Ie,
              end: sa,
              pageUp: qa,
              pageDown: dt,
            } = ze,
            ct = {
              year: {
                [A]: -4,
                [C]: 4,
                [q]: -1,
                [_e]: 1,
                offset: (Me, oa) => Me.setFullYear(Me.getFullYear() + oa),
              },
              month: {
                [A]: -4,
                [C]: 4,
                [q]: -1,
                [_e]: 1,
                offset: (Me, oa) => Me.setMonth(Me.getMonth() + oa),
              },
              week: {
                [A]: -1,
                [C]: 1,
                [q]: -1,
                [_e]: 1,
                offset: (Me, oa) => Me.setDate(Me.getDate() + oa * 7),
              },
              date: {
                [A]: -7,
                [C]: 7,
                [q]: -1,
                [_e]: 1,
                [Ie]: (Me) => -Me.getDay(),
                [sa]: (Me) => -Me.getDay() + 6,
                [qa]: (Me) =>
                  -new Date(Me.getFullYear(), Me.getMonth(), 0).getDate(),
                [dt]: (Me) =>
                  new Date(Me.getFullYear(), Me.getMonth() + 1, 0).getDate(),
                offset: (Me, oa) => Me.setDate(Me.getDate() + oa),
              },
            },
            ka = u.value.toDate();
          for (; Math.abs(u.value.diff(ka, "year", !0)) < 1; ) {
            const Me = ct[E.value];
            if (!Me) return;
            if (
              (Me.offset(ka, Ct(Me[N]) ? Me[N](ka) : (Me[N] ?? 0)), o && o(ka))
            )
              break;
            const oa = de(ka).locale(p.value);
            ((u.value = oa), s("pick", oa, !0));
            break;
          }
        },
        Le = (N) => {
          s("panel-change", u.value.toDate(), N, ee.value);
        };
      return (
        Ee(
          () => V.value,
          (N) => {
            if (["month", "year"].includes(N)) {
              ee.value = N;
              return;
            } else if (N === "years") {
              ee.value = "year";
              return;
            } else if (N === "months") {
              ee.value = "month";
              return;
            }
            ee.value = "date";
          },
          { immediate: !0 },
        ),
        Ee(
          () => k.value,
          (N) => {
            N && (u.value = ie());
          },
          { immediate: !0 },
        ),
        Ee(
          () => l.parsedValue,
          (N) => {
            if (N) {
              if (L.value || Ae(N)) return;
              u.value = N;
            } else u.value = ie();
          },
          { immediate: !0 },
        ),
        s("set-picker-option", ["isValidValue", Re]),
        s("set-picker-option", ["parseUserInput", w]),
        s("set-picker-option", ["handleFocusPicker", Ve]),
        (N, A) => (
          m(),
          $(
            "div",
            {
              class: F([
                e(n).b(),
                e(v).b(),
                e(n).is("border", N.border),
                e(n).is("disabled", e(re)),
                {
                  "has-sidebar": N.$slots.sidebar || W.value,
                  "has-time": ge.value,
                },
              ]),
            },
            [
              i(
                "div",
                { class: F(e(n).e("body-wrapper")) },
                [
                  we(N.$slots, "sidebar", { class: F(e(n).e("sidebar")) }),
                  W.value
                    ? (m(),
                      $(
                        "div",
                        { key: 0, class: F(e(n).e("sidebar")) },
                        [
                          (m(!0),
                          $(
                            me,
                            null,
                            be(
                              e(P),
                              (C, q) => (
                                m(),
                                $(
                                  "button",
                                  {
                                    key: q,
                                    type: "button",
                                    disabled: e(re),
                                    class: F(e(n).e("shortcut")),
                                    onClick: (_e) => le(C),
                                  },
                                  h(C.text),
                                  11,
                                  Bs,
                                )
                              ),
                            ),
                            128,
                          )),
                        ],
                        2,
                      ))
                    : G("v-if", !0),
                  i(
                    "div",
                    { class: F(e(n).e("body")) },
                    [
                      ge.value
                        ? (m(),
                          $(
                            "div",
                            { key: 0, class: F(e(v).e("time-header")) },
                            [
                              i(
                                "span",
                                { class: F(e(v).e("editor-wrap")) },
                                [
                                  S(
                                    e(ha),
                                    {
                                      placeholder: e(b)(
                                        "el.datepicker.selectDate",
                                      ),
                                      "model-value": je.value,
                                      size: "small",
                                      "validate-event": !1,
                                      disabled: e(re),
                                      readonly: !N.editable,
                                      onInput:
                                        A[0] || (A[0] = (C) => (U.value = C)),
                                      onChange: Te,
                                    },
                                    null,
                                    8,
                                    [
                                      "placeholder",
                                      "model-value",
                                      "disabled",
                                      "readonly",
                                    ],
                                  ),
                                ],
                                2,
                              ),
                              qe(
                                (m(),
                                $(
                                  "span",
                                  { class: F(e(v).e("editor-wrap")) },
                                  [
                                    S(
                                      e(ha),
                                      {
                                        placeholder: e(b)(
                                          "el.datepicker.selectTime",
                                        ),
                                        "model-value": Ke.value,
                                        size: "small",
                                        "validate-event": !1,
                                        disabled: e(re),
                                        readonly: !N.editable,
                                        onFocus: aa,
                                        onInput:
                                          A[1] ||
                                          (A[1] = (C) => (te.value = C)),
                                        onChange: $e,
                                      },
                                      null,
                                      8,
                                      [
                                        "placeholder",
                                        "model-value",
                                        "disabled",
                                        "readonly",
                                      ],
                                    ),
                                    S(
                                      e(wt),
                                      {
                                        visible: Fe.value,
                                        format: K.value,
                                        "parsed-value": u.value,
                                        onPick: ce,
                                      },
                                      null,
                                      8,
                                      ["visible", "format", "parsed-value"],
                                    ),
                                  ],
                                  2,
                                )),
                                [[e(_t), Oe]],
                              ),
                            ],
                            2,
                          ))
                        : G("v-if", !0),
                      qe(
                        i(
                          "div",
                          {
                            class: F([
                              e(v).e("header"),
                              (ee.value === "year" || ee.value === "month") &&
                                e(v).em("header", "bordered"),
                            ]),
                          },
                          [
                            i(
                              "span",
                              { class: F(e(v).e("prev-btn")) },
                              [
                                i(
                                  "button",
                                  {
                                    type: "button",
                                    "aria-label": e(b)(
                                      "el.datepicker.prevYear",
                                    ),
                                    class: F([
                                      "d-arrow-left",
                                      e(n).e("icon-btn"),
                                    ]),
                                    disabled: e(re),
                                    onClick: A[2] || (A[2] = (C) => ke(!1)),
                                  },
                                  [
                                    we(N.$slots, "prev-year", {}, () => [
                                      S(e(Pe), null, {
                                        default: z(() => [S(e(wa))]),
                                        _: 1,
                                      }),
                                    ]),
                                  ],
                                  10,
                                  Ls,
                                ),
                                qe(
                                  i(
                                    "button",
                                    {
                                      type: "button",
                                      "aria-label": e(b)(
                                        "el.datepicker.prevMonth",
                                      ),
                                      class: F([
                                        e(n).e("icon-btn"),
                                        "arrow-left",
                                      ]),
                                      disabled: e(re),
                                      onClick: A[3] || (A[3] = (C) => ve(!1)),
                                    },
                                    [
                                      we(N.$slots, "prev-month", {}, () => [
                                        S(e(Pe), null, {
                                          default: z(() => [S(e(Aa))]),
                                          _: 1,
                                        }),
                                      ]),
                                    ],
                                    10,
                                    Us,
                                  ),
                                  [[da, ee.value === "date"]],
                                ),
                              ],
                              2,
                            ),
                            i(
                              "span",
                              {
                                role: "button",
                                class: F(e(v).e("header-label")),
                                "aria-live": "polite",
                                tabindex: N.disabled ? void 0 : 0,
                                "aria-disabled": N.disabled,
                                onKeydown:
                                  A[4] ||
                                  (A[4] = va((C) => he("year"), ["enter"])),
                                onClick: A[5] || (A[5] = (C) => he("year")),
                              },
                              h(Y.value),
                              43,
                              zs,
                            ),
                            qe(
                              i(
                                "span",
                                {
                                  role: "button",
                                  "aria-live": "polite",
                                  tabindex: N.disabled ? void 0 : 0,
                                  "aria-disabled": N.disabled,
                                  class: F([
                                    e(v).e("header-label"),
                                    { active: ee.value === "month" },
                                  ]),
                                  onKeydown:
                                    A[6] ||
                                    (A[6] = va((C) => he("month"), ["enter"])),
                                  onClick: A[7] || (A[7] = (C) => he("month")),
                                },
                                h(e(b)(`el.datepicker.month${B.value + 1}`)),
                                43,
                                Ks,
                              ),
                              [[da, ee.value === "date"]],
                            ),
                            i(
                              "span",
                              { class: F(e(v).e("next-btn")) },
                              [
                                qe(
                                  i(
                                    "button",
                                    {
                                      type: "button",
                                      "aria-label": e(b)(
                                        "el.datepicker.nextMonth",
                                      ),
                                      class: F([
                                        e(n).e("icon-btn"),
                                        "arrow-right",
                                      ]),
                                      disabled: e(re),
                                      onClick: A[8] || (A[8] = (C) => ve(!0)),
                                    },
                                    [
                                      we(N.$slots, "next-month", {}, () => [
                                        S(e(Pe), null, {
                                          default: z(() => [S(e(Ca))]),
                                          _: 1,
                                        }),
                                      ]),
                                    ],
                                    10,
                                    js,
                                  ),
                                  [[da, ee.value === "date"]],
                                ),
                                i(
                                  "button",
                                  {
                                    type: "button",
                                    "aria-label": e(b)(
                                      "el.datepicker.nextYear",
                                    ),
                                    class: F([
                                      e(n).e("icon-btn"),
                                      "d-arrow-right",
                                    ]),
                                    disabled: e(re),
                                    onClick: A[9] || (A[9] = (C) => ke(!0)),
                                  },
                                  [
                                    we(N.$slots, "next-year", {}, () => [
                                      S(e(Pe), null, {
                                        default: z(() => [S(e(Da))]),
                                        _: 1,
                                      }),
                                    ]),
                                  ],
                                  10,
                                  Ws,
                                ),
                              ],
                              2,
                            ),
                          ],
                          2,
                        ),
                        [[da, ee.value !== "time"]],
                      ),
                      i(
                        "div",
                        { class: F(e(n).e("content")), onKeydown: He },
                        [
                          ee.value === "date"
                            ? (m(),
                              ye(
                                Dt,
                                {
                                  key: 0,
                                  ref_key: "currentViewRef",
                                  ref: g,
                                  "selection-mode": V.value,
                                  date: u.value,
                                  "parsed-value": N.parsedValue,
                                  "disabled-date": e(o),
                                  disabled: e(re),
                                  "cell-class-name": e(M),
                                  "show-week-number": N.showWeekNumber,
                                  onPick: ue,
                                },
                                null,
                                8,
                                [
                                  "selection-mode",
                                  "date",
                                  "parsed-value",
                                  "disabled-date",
                                  "disabled",
                                  "cell-class-name",
                                  "show-week-number",
                                ],
                              ))
                            : G("v-if", !0),
                          ee.value === "year"
                            ? (m(),
                              ye(
                                za,
                                {
                                  key: 1,
                                  ref_key: "currentViewRef",
                                  ref: g,
                                  "selection-mode": V.value,
                                  date: u.value,
                                  "disabled-date": e(o),
                                  disabled: e(re),
                                  "parsed-value": N.parsedValue,
                                  "cell-class-name": e(M),
                                  onPick: pe,
                                },
                                null,
                                8,
                                [
                                  "selection-mode",
                                  "date",
                                  "disabled-date",
                                  "disabled",
                                  "parsed-value",
                                  "cell-class-name",
                                ],
                              ))
                            : G("v-if", !0),
                          ee.value === "month"
                            ? (m(),
                              ye(
                                Ua,
                                {
                                  key: 2,
                                  ref_key: "currentViewRef",
                                  ref: g,
                                  "selection-mode": V.value,
                                  date: u.value,
                                  "parsed-value": N.parsedValue,
                                  "disabled-date": e(o),
                                  disabled: e(re),
                                  "cell-class-name": e(M),
                                  onPick: ne,
                                },
                                null,
                                8,
                                [
                                  "selection-mode",
                                  "date",
                                  "parsed-value",
                                  "disabled-date",
                                  "disabled",
                                  "cell-class-name",
                                ],
                              ))
                            : G("v-if", !0),
                        ],
                        34,
                      ),
                    ],
                    2,
                  ),
                ],
                2,
              ),
              N.showFooter && De.value && xe.value
                ? (m(),
                  $(
                    "div",
                    { key: 0, class: F(e(n).e("footer")) },
                    [
                      qe(
                        S(
                          e(ga),
                          {
                            text: "",
                            size: "small",
                            class: F(e(n).e("link-btn")),
                            disabled: We.value,
                            onClick: Z,
                          },
                          {
                            default: z(() => [
                              fe(h(e(b)("el.datepicker.now")), 1),
                            ]),
                            _: 1,
                          },
                          8,
                          ["class", "disabled"],
                        ),
                        [[da, !L.value && N.showNow]],
                      ),
                      N.showConfirm
                        ? (m(),
                          ye(
                            e(ga),
                            {
                              key: 0,
                              plain: "",
                              size: "small",
                              class: F(e(n).e("link-btn")),
                              disabled: ea.value,
                              onClick: Je,
                            },
                            {
                              default: z(() => [
                                fe(h(e(b)("el.datepicker.confirm")), 1),
                              ]),
                              _: 1,
                            },
                            8,
                            ["class", "disabled"],
                          ))
                        : G("v-if", !0),
                    ],
                    2,
                  ))
                : G("v-if", !0),
            ],
            2,
          )
        )
      );
    },
  }),
  qs = Hs;
const Zs = Be({ ...Ll, ...At }),
  Gs = (a) => {
    const { emit: r } = Cl(),
      t = Rt(),
      l = ot();
    return (n) => {
      const v = Ct(n.value) ? n.value() : n.value;
      if (v) {
        r("pick", [de(v[0]).locale(a.value), de(v[1]).locale(a.value)]);
        return;
      }
      n.onClick && n.onClick({ attrs: t, slots: l, emit: r });
    };
  },
  Ut = (
    a,
    {
      defaultValue: r,
      defaultTime: t,
      leftDate: l,
      rightDate: s,
      step: n,
      unit: v,
      sortDates: y,
    },
  ) => {
    const { emit: T } = Cl(),
      { pickerNs: b } = Ge(Ft),
      p = Ze("date-range-picker"),
      { t: R, lang: O } = la(),
      P = Gs(O),
      o = j(),
      M = j(),
      d = j({ endDate: null, selecting: !1 }),
      k = (D) => {
        d.value = D;
      },
      g = (D = !1) => {
        const B = e(o),
          c = e(M);
        La([B, c]) && T("pick", [B, c], D);
      },
      u = (D) => {
        ((d.value.selecting = D), D || (d.value.endDate = null));
      },
      _ = (D) => {
        if (Ae(D) && D.length === 2) {
          const [B, c] = D;
          ((o.value = B), (l.value = B), (M.value = c), y(e(o), e(M)));
        } else f();
      },
      f = () => {
        let [D, B] = it(e(r), {
          lang: e(O),
          step: n,
          unit: v,
          unlinkPanels: a.unlinkPanels,
        });
        const c = (U) => U.diff(U.startOf("d"), "ms"),
          I = e(t);
        if (I) {
          let U = 0,
            te = 0;
          if (Ae(I)) {
            const [J, Q] = I.map(de);
            ((U = c(J)), (te = c(Q)));
          } else {
            const J = c(de(I));
            ((U = J), (te = J));
          }
          ((D = D.startOf("d").add(U, "ms")),
            (B = B.startOf("d").add(te, "ms")));
        }
        ((o.value = void 0), (M.value = void 0), (l.value = D), (s.value = B));
      };
    return (
      Ee(
        r,
        (D) => {
          D && f();
        },
        { immediate: !0 },
      ),
      Ee(
        () => a.parsedValue,
        (D) => {
          (!(D != null && D.length) || !Pl(D, [o.value, M.value])) && _(D);
        },
        { immediate: !0 },
      ),
      Ee(
        () => a.visible,
        () => {
          a.visible && _(a.parsedValue);
        },
        { immediate: !0 },
      ),
      {
        minDate: o,
        maxDate: M,
        rangeState: d,
        lang: O,
        ppNs: b,
        drpNs: p,
        handleChangeRange: k,
        handleRangeConfirm: g,
        handleShortcutClick: P,
        onSelect: u,
        parseValue: _,
        t: R,
      }
    );
  },
  Js = (a, r, t, l) => {
    const s = j("date"),
      n = j(),
      v = j("date"),
      y = j(),
      { disabledDate: T } = Ge(ma).props,
      { t: b, lang: p } = la(),
      R = x(() => t.value.year()),
      O = x(() => t.value.month()),
      P = x(() => l.value.year()),
      o = x(() => l.value.month());
    function M(f, D) {
      const B = b("el.datepicker.year");
      if (f.value === "year") {
        const c = Math.floor(D.value / 10) * 10;
        return B ? `${c} ${B} - ${c + 9} ${B}` : `${c} - ${c + 9}`;
      }
      return `${D.value} ${B}`;
    }
    function d(f) {
      f == null || f.focus();
    }
    async function k(f, D) {
      if (a.disabled) return;
      const B = f === "left" ? s : v,
        c = f === "left" ? n : y;
      ((B.value = D), await Qe(), d(c.value));
    }
    async function g(f, D, B) {
      if (a.disabled) return;
      const c = D === "left",
        I = c ? t : l,
        U = c ? l : t,
        te = c ? s : v,
        J = c ? n : y;
      (f === "year" && (I.value = st(I.value.year(B), p.value, T)),
        f === "month" && (I.value = Oa(I.value, I.value.year(), B, p.value, T)),
        a.unlinkPanels ||
          (U.value =
            D === "left"
              ? I.value.add(1, "month")
              : I.value.subtract(1, "month")),
        (te.value = f === "year" ? "month" : "date"),
        await Qe(),
        d(J.value),
        u(f));
    }
    function u(f) {
      r("panel-change", [t.value.toDate(), l.value.toDate()], f);
    }
    function _(f, D, B) {
      const c = B ? "add" : "subtract";
      return f === "year" ? D[c](10, "year") : D[c](1, "year");
    }
    return {
      leftCurrentView: s,
      rightCurrentView: v,
      leftCurrentViewRef: n,
      rightCurrentViewRef: y,
      leftYear: R,
      rightYear: P,
      leftMonth: O,
      rightMonth: o,
      leftYearLabel: x(() => M(s, R)),
      rightYearLabel: x(() => M(v, P)),
      showLeftPicker: (f) => k("left", f),
      showRightPicker: (f) => k("right", f),
      handleLeftYearPick: (f) => g("year", "left", f),
      handleRightYearPick: (f) => g("year", "right", f),
      handleLeftMonthPick: (f) => g("month", "left", f),
      handleRightMonthPick: (f) => g("month", "right", f),
      handlePanelChange: u,
      adjustDateByView: _,
    };
  },
  Qs = ["disabled", "onClick"],
  Xs = ["aria-label", "disabled"],
  er = ["aria-label", "disabled"],
  ar = ["disabled", "aria-label"],
  tr = ["disabled", "aria-label"],
  lr = ["tabindex", "aria-disabled"],
  nr = ["tabindex", "aria-disabled"],
  sr = ["disabled", "aria-label"],
  rr = ["disabled", "aria-label"],
  or = ["aria-label", "disabled"],
  ir = ["disabled", "aria-label"],
  ur = ["tabindex", "aria-disabled"],
  dr = ["tabindex", "aria-disabled"],
  Ga = "month";
var cr = Xe({
    __name: "panel-date-range",
    props: Zs,
    emits: [
      "pick",
      "set-picker-option",
      "calendar-change",
      "panel-change",
      "clear",
    ],
    setup(a, { emit: r }) {
      const t = a,
        l = r,
        s = Ge(ma),
        n = Ge(Wa, void 0),
        {
          disabledDate: v,
          cellClassName: y,
          defaultTime: T,
          clearable: b,
        } = s.props,
        p = ca(s.props, "format"),
        R = ca(s.props, "shortcuts"),
        O = ca(s.props, "defaultValue"),
        { lang: P } = la(),
        o = j(de().locale(P.value)),
        M = j(de().locale(P.value).add(1, Ga)),
        {
          minDate: d,
          maxDate: k,
          rangeState: g,
          ppNs: u,
          drpNs: _,
          handleChangeRange: f,
          handleRangeConfirm: D,
          handleShortcutClick: B,
          onSelect: c,
          parseValue: I,
          t: U,
        } = Ut(t, {
          defaultValue: O,
          defaultTime: T,
          leftDate: o,
          rightDate: M,
          unit: Ga,
          sortDates: vt,
        });
      Ee(
        () => t.visible,
        (H) => {
          !H && g.value.selecting && (I(t.parsedValue), c(!1));
        },
      );
      const te = j({ min: null, max: null }),
        J = j({ min: null, max: null }),
        {
          leftCurrentView: Q,
          rightCurrentView: X,
          leftCurrentViewRef: ue,
          rightCurrentViewRef: ve,
          leftYear: ke,
          rightYear: ee,
          leftMonth: Y,
          rightMonth: le,
          leftYearLabel: V,
          rightYearLabel: L,
          showLeftPicker: E,
          showRightPicker: W,
          handleLeftYearPick: ne,
          handleRightYearPick: pe,
          handleLeftMonthPick: re,
          handleRightMonthPick: he,
          handlePanelChange: ge,
          adjustDateByView: De,
        } = Js(t, l, o, M),
        xe = x(() => !!R.value.length),
        ea = x(() =>
          te.value.min !== null
            ? te.value.min
            : d.value
              ? d.value.format(Se.value)
              : "",
        ),
        Je = x(() =>
          te.value.max !== null
            ? te.value.max
            : k.value || d.value
              ? (k.value || d.value).format(Se.value)
              : "",
        ),
        We = x(() =>
          J.value.min !== null
            ? J.value.min
            : d.value
              ? d.value.format(K.value)
              : "",
        ),
        Z = x(() =>
          J.value.max !== null
            ? J.value.max
            : k.value || d.value
              ? (k.value || d.value).format(K.value)
              : "",
        ),
        K = x(() => t.timeFormat || Yl(p.value || "") || "HH:mm:ss"),
        Se = x(() => t.dateFormat || Rl(p.value || "") || "YYYY-MM-DD"),
        Ke = (H) => La(H) && (v ? !v(H[0].toDate()) && !v(H[1].toDate()) : !0),
        je = () => {
          ((o.value = De(Q.value, o.value, !1)),
            t.unlinkPanels || (M.value = o.value.add(1, "month")),
            ge("year"));
        },
        Fe = () => {
          ((o.value = o.value.subtract(1, "month")),
            t.unlinkPanels || (M.value = o.value.add(1, "month")),
            ge("month"));
        },
        aa = () => {
          (t.unlinkPanels
            ? (M.value = De(X.value, M.value, !0))
            : ((o.value = De(X.value, o.value, !0)),
              (M.value = o.value.add(1, "month"))),
            ge("year"));
        },
        Oe = () => {
          (t.unlinkPanels
            ? (M.value = M.value.add(1, "month"))
            : ((o.value = o.value.add(1, "month")),
              (M.value = o.value.add(1, "month"))),
            ge("month"));
        },
        ae = () => {
          ((o.value = De(Q.value, o.value, !0)), ge("year"));
        },
        ce = () => {
          ((o.value = o.value.add(1, "month")), ge("month"));
        },
        $e = () => {
          ((M.value = De(X.value, M.value, !1)), ge("year"));
        },
        Te = () => {
          ((M.value = M.value.subtract(1, "month")), ge("month"));
        },
        Re = x(() => {
          const H = (Y.value + 1) % 12,
            se = Y.value + 1 >= 12 ? 1 : 0;
          return (
            t.singlePanel ||
            (t.unlinkPanels &&
              new Date(ke.value + se, H) < new Date(ee.value, le.value))
          );
        }),
        w = x(
          () =>
            t.singlePanel ||
            (t.unlinkPanels &&
              ee.value * 12 + le.value - (ke.value * 12 + Y.value + 1) >= 12),
        ),
        ie = Ka(),
        Ne = x(
          () =>
            !(
              d.value &&
              k.value &&
              !g.value.selecting &&
              La([d.value, k.value]) &&
              !ie.value
            ),
        ),
        Ve = x(() => t.type === "datetime" || t.type === "datetimerange"),
        He = (H, se) => {
          if (H)
            return T
              ? de(T[se] || T)
                  .locale(P.value)
                  .year(H.year())
                  .month(H.month())
                  .date(H.date())
              : H;
        },
        na = (H, se = !0) => {
          const oe = H.minDate,
            Ye = H.maxDate,
            Pa = He(oe, 0),
            Ra = He(Ye, 1);
          (k.value === Ra && d.value === Pa) ||
            (l("calendar-change", [oe.toDate(), Ye && Ye.toDate()]),
            (k.value = Ra),
            (d.value = Pa),
            !Ve.value && se && (se = !Pa || !Ra),
            D(se));
        },
        Le = j(!1),
        N = j(!1),
        A = () => {
          Le.value = !1;
        },
        C = () => {
          N.value = !1;
        },
        q = (H, se) => {
          if (!v || !v(H.toDate())) return H;
          const oe = H.isBefore(se);
          let Ye = H;
          for (; oe ? Ye.isBefore(se) : Ye.isAfter(se); )
            if (
              ((Ye = oe ? Ye.add(1, "day") : Ye.subtract(1, "day")),
              !v(Ye.toDate()))
            )
              return Ye;
          return H;
        },
        _e = (H, se) => {
          te.value[se] = H;
          const oe = de(H, Se.value).locale(P.value);
          if (oe.isValid()) {
            if (v && v(oe.toDate())) return;
            if (se === "min") {
              if (
                ((o.value = oe),
                (d.value = (d.value || o.value)
                  .year(oe.year())
                  .month(oe.month())
                  .date(oe.date())),
                !t.unlinkPanels && !k.value)
              ) {
                const Ye = q(d.value.add(1, "month"), d.value);
                ((M.value = Ye), (k.value = Ye));
              }
            } else if (
              ((M.value = oe),
              (k.value = (k.value || M.value)
                .year(oe.year())
                .month(oe.month())
                .date(oe.date())),
              !t.unlinkPanels && !d.value)
            ) {
              const Ye = q(k.value.subtract(1, "month"), k.value);
              ((o.value = Ye), (d.value = Ye));
            }
            (vt(d.value, k.value), D(!0));
          }
        },
        Ie = (H, se) => {
          if (((te.value[se] = null), se === "min")) {
            if (
              !t.unlinkPanels &&
              k.value &&
              d.value &&
              k.value.isBefore(d.value)
            ) {
              const oe = q(d.value.add(1, "month"), d.value);
              ((M.value = oe), (k.value = oe));
            }
          } else if (
            !t.unlinkPanels &&
            d.value &&
            k.value &&
            d.value.isAfter(k.value)
          ) {
            const oe = q(k.value.subtract(1, "month"), k.value);
            ((o.value = oe), (d.value = oe));
          }
          (vt(d.value, k.value), D(!0));
        },
        sa = (H, se) => {
          J.value[se] = H;
          const oe = de(H, K.value).locale(P.value);
          oe.isValid() &&
            (se === "min"
              ? ((Le.value = !0),
                (d.value = (d.value || o.value)
                  .hour(oe.hour())
                  .minute(oe.minute())
                  .second(oe.second())),
                (o.value = d.value))
              : ((N.value = !0),
                (k.value = (k.value || M.value)
                  .hour(oe.hour())
                  .minute(oe.minute())
                  .second(oe.second())),
                (M.value = k.value)));
        },
        qa = (H, se) => {
          ((J.value[se] = null),
            se === "min"
              ? ((o.value = d.value),
                (Le.value = !1),
                (!k.value || k.value.isBefore(d.value)) && (k.value = d.value))
              : ((M.value = k.value),
                (N.value = !1),
                k.value && k.value.isBefore(d.value) && (d.value = k.value)),
            D(!0));
        },
        dt = (H, se, oe) => {
          J.value.min ||
            (H &&
              (d.value = (d.value || o.value)
                .hour(H.hour())
                .minute(H.minute())
                .second(H.second())),
            oe || (Le.value = se),
            (!k.value || k.value.isBefore(d.value)) &&
              ((k.value = d.value),
              (M.value = H),
              Qe(() => {
                I(t.parsedValue);
              })),
            D(!0));
        },
        ct = (H, se, oe) => {
          J.value.max ||
            (H &&
              (k.value = (k.value || M.value)
                .hour(H.hour())
                .minute(H.minute())
                .second(H.second())),
            oe || (N.value = se),
            k.value && k.value.isBefore(d.value) && (d.value = k.value),
            D(!0));
        },
        ka = () => {
          (Me(), l("clear"));
        },
        Me = () => {
          let H = null;
          (s != null && s.emptyValues && (H = s.emptyValues.valueOnClear.value),
            (o.value = it(e(O), {
              lang: e(P),
              unit: "month",
              unlinkPanels: t.unlinkPanels,
            })[0]),
            (M.value = o.value.add(1, "month")),
            (k.value = void 0),
            (d.value = void 0),
            D(!0),
            l("pick", H));
        },
        oa = (H) => Na(H, p.value || "", P.value, n);
      function vt(H, se) {
        if (t.unlinkPanels && se) {
          const oe = (H == null ? void 0 : H.year()) || 0,
            Ye = (H == null ? void 0 : H.month()) || 0,
            Pa = se.year(),
            Ra = se.month();
          M.value = oe === Pa && Ye === Ra ? se.add(1, Ga) : se;
        } else
          ((M.value = o.value.add(1, Ga)),
            se &&
              (M.value = M.value
                .hour(se.hour())
                .minute(se.minute())
                .second(se.second())));
      }
      return (
        l("set-picker-option", ["isValidValue", Ke]),
        l("set-picker-option", ["parseUserInput", oa]),
        l("set-picker-option", ["handleClear", Me]),
        (H, se) => (
          m(),
          $(
            "div",
            {
              class: F([
                e(u).b(),
                e(_).b(),
                e(u).is("border", H.border),
                e(u).is("disabled", e(ie)),
                {
                  "has-sidebar": H.$slots.sidebar || xe.value,
                  "has-time": Ve.value,
                  "single-panel": H.singlePanel,
                },
              ]),
            },
            [
              i(
                "div",
                { class: F(e(u).e("body-wrapper")) },
                [
                  we(H.$slots, "sidebar", { class: F(e(u).e("sidebar")) }),
                  xe.value
                    ? (m(),
                      $(
                        "div",
                        { key: 0, class: F(e(u).e("sidebar")) },
                        [
                          (m(!0),
                          $(
                            me,
                            null,
                            be(
                              R.value,
                              (oe, Ye) => (
                                m(),
                                $(
                                  "button",
                                  {
                                    key: Ye,
                                    type: "button",
                                    disabled: e(ie),
                                    class: F(e(u).e("shortcut")),
                                    onClick: (Pa) => e(B)(oe),
                                  },
                                  h(oe.text),
                                  11,
                                  Qs,
                                )
                              ),
                            ),
                            128,
                          )),
                        ],
                        2,
                      ))
                    : G("v-if", !0),
                  i(
                    "div",
                    { class: F(e(u).e("body")) },
                    [
                      Ve.value
                        ? (m(),
                          $(
                            "div",
                            { key: 0, class: F(e(_).e("time-header")) },
                            [
                              i(
                                "span",
                                { class: F(e(_).e("editors-wrap")) },
                                [
                                  i(
                                    "span",
                                    { class: F(e(_).e("time-picker-wrap")) },
                                    [
                                      S(
                                        e(ha),
                                        {
                                          size: "small",
                                          disabled: e(g).selecting || e(ie),
                                          placeholder: e(U)(
                                            "el.datepicker.startDate",
                                          ),
                                          class: F(e(_).e("editor")),
                                          "model-value": ea.value,
                                          "validate-event": !1,
                                          readonly: !H.editable,
                                          onInput:
                                            se[0] ||
                                            (se[0] = (oe) => _e(oe, "min")),
                                          onChange:
                                            se[1] ||
                                            (se[1] = (oe) => Ie(oe, "min")),
                                        },
                                        null,
                                        8,
                                        [
                                          "disabled",
                                          "placeholder",
                                          "class",
                                          "model-value",
                                          "readonly",
                                        ],
                                      ),
                                    ],
                                    2,
                                  ),
                                  qe(
                                    (m(),
                                    $(
                                      "span",
                                      { class: F(e(_).e("time-picker-wrap")) },
                                      [
                                        S(
                                          e(ha),
                                          {
                                            size: "small",
                                            class: F(e(_).e("editor")),
                                            disabled: e(g).selecting || e(ie),
                                            placeholder: e(U)(
                                              "el.datepicker.startTime",
                                            ),
                                            "model-value": We.value,
                                            "validate-event": !1,
                                            readonly: !H.editable,
                                            onFocus:
                                              se[2] ||
                                              (se[2] = (oe) => (Le.value = !0)),
                                            onInput:
                                              se[3] ||
                                              (se[3] = (oe) => sa(oe, "min")),
                                            onChange:
                                              se[4] ||
                                              (se[4] = (oe) => qa(oe, "min")),
                                          },
                                          null,
                                          8,
                                          [
                                            "class",
                                            "disabled",
                                            "placeholder",
                                            "model-value",
                                            "readonly",
                                          ],
                                        ),
                                        S(
                                          e(wt),
                                          {
                                            visible: Le.value,
                                            format: K.value,
                                            "datetime-role": "start",
                                            "parsed-value": e(d) || o.value,
                                            onPick: dt,
                                          },
                                          null,
                                          8,
                                          ["visible", "format", "parsed-value"],
                                        ),
                                      ],
                                      2,
                                    )),
                                    [[e(_t), A]],
                                  ),
                                ],
                                2,
                              ),
                              i("span", null, [
                                S(e(Pe), null, {
                                  default: z(() => [S(e(Ca))]),
                                  _: 1,
                                }),
                              ]),
                              i(
                                "span",
                                {
                                  class: F([
                                    e(_).e("editors-wrap"),
                                    "is-right",
                                  ]),
                                },
                                [
                                  i(
                                    "span",
                                    { class: F(e(_).e("time-picker-wrap")) },
                                    [
                                      S(
                                        e(ha),
                                        {
                                          size: "small",
                                          class: F(e(_).e("editor")),
                                          disabled: e(g).selecting || e(ie),
                                          placeholder: e(U)(
                                            "el.datepicker.endDate",
                                          ),
                                          "model-value": Je.value,
                                          readonly: !e(d) || !H.editable,
                                          "validate-event": !1,
                                          onInput:
                                            se[5] ||
                                            (se[5] = (oe) => _e(oe, "max")),
                                          onChange:
                                            se[6] ||
                                            (se[6] = (oe) => Ie(oe, "max")),
                                        },
                                        null,
                                        8,
                                        [
                                          "class",
                                          "disabled",
                                          "placeholder",
                                          "model-value",
                                          "readonly",
                                        ],
                                      ),
                                    ],
                                    2,
                                  ),
                                  qe(
                                    (m(),
                                    $(
                                      "span",
                                      { class: F(e(_).e("time-picker-wrap")) },
                                      [
                                        S(
                                          e(ha),
                                          {
                                            size: "small",
                                            class: F(e(_).e("editor")),
                                            disabled: e(g).selecting || e(ie),
                                            placeholder: e(U)(
                                              "el.datepicker.endTime",
                                            ),
                                            "model-value": Z.value,
                                            readonly: !e(d) || !H.editable,
                                            "validate-event": !1,
                                            onFocus:
                                              se[7] ||
                                              (se[7] = (oe) =>
                                                e(d) && (N.value = !0)),
                                            onInput:
                                              se[8] ||
                                              (se[8] = (oe) => sa(oe, "max")),
                                            onChange:
                                              se[9] ||
                                              (se[9] = (oe) => qa(oe, "max")),
                                          },
                                          null,
                                          8,
                                          [
                                            "class",
                                            "disabled",
                                            "placeholder",
                                            "model-value",
                                            "readonly",
                                          ],
                                        ),
                                        S(
                                          e(wt),
                                          {
                                            "datetime-role": "end",
                                            visible: N.value,
                                            format: K.value,
                                            "parsed-value": e(k) || M.value,
                                            onPick: ct,
                                          },
                                          null,
                                          8,
                                          ["visible", "format", "parsed-value"],
                                        ),
                                      ],
                                      2,
                                    )),
                                    [[e(_t), C]],
                                  ),
                                ],
                                2,
                              ),
                            ],
                            2,
                          ))
                        : G("v-if", !0),
                      i(
                        "div",
                        {
                          class: F([
                            e(u).e("content"),
                            e(_).e("content"),
                            e(_).is("left", !H.singlePanel),
                          ]),
                        },
                        [
                          i(
                            "div",
                            { class: F(e(_).e("header")) },
                            [
                              i(
                                "button",
                                {
                                  type: "button",
                                  class: F([
                                    e(u).e("icon-btn"),
                                    "d-arrow-left",
                                  ]),
                                  "aria-label": e(U)("el.datepicker.prevYear"),
                                  disabled: e(ie),
                                  onClick: je,
                                },
                                [
                                  we(H.$slots, "prev-year", {}, () => [
                                    S(e(Pe), null, {
                                      default: z(() => [S(e(wa))]),
                                      _: 1,
                                    }),
                                  ]),
                                ],
                                10,
                                Xs,
                              ),
                              qe(
                                i(
                                  "button",
                                  {
                                    type: "button",
                                    class: F([
                                      e(u).e("icon-btn"),
                                      "arrow-left",
                                    ]),
                                    "aria-label": e(U)(
                                      "el.datepicker.prevMonth",
                                    ),
                                    disabled: e(ie),
                                    onClick: Fe,
                                  },
                                  [
                                    we(H.$slots, "prev-month", {}, () => [
                                      S(e(Pe), null, {
                                        default: z(() => [S(e(Aa))]),
                                        _: 1,
                                      }),
                                    ]),
                                  ],
                                  10,
                                  er,
                                ),
                                [[da, e(Q) === "date"]],
                              ),
                              H.unlinkPanels || H.singlePanel
                                ? (m(),
                                  $(
                                    "button",
                                    {
                                      key: 0,
                                      type: "button",
                                      disabled: !w.value || e(ie),
                                      class: F([
                                        [
                                          e(u).e("icon-btn"),
                                          e(u).is(
                                            "disabled",
                                            !w.value || e(ie),
                                          ),
                                        ],
                                        "d-arrow-right",
                                      ]),
                                      "aria-label": e(U)(
                                        "el.datepicker.nextYear",
                                      ),
                                      onClick: ae,
                                    },
                                    [
                                      we(H.$slots, "next-year", {}, () => [
                                        S(e(Pe), null, {
                                          default: z(() => [S(e(Da))]),
                                          _: 1,
                                        }),
                                      ]),
                                    ],
                                    10,
                                    ar,
                                  ))
                                : G("v-if", !0),
                              (H.unlinkPanels && e(Q) === "date") ||
                              H.singlePanel
                                ? (m(),
                                  $(
                                    "button",
                                    {
                                      key: 1,
                                      type: "button",
                                      disabled: !Re.value || e(ie),
                                      class: F([
                                        [
                                          e(u).e("icon-btn"),
                                          e(u).is(
                                            "disabled",
                                            !Re.value || e(ie),
                                          ),
                                        ],
                                        "arrow-right",
                                      ]),
                                      "aria-label": e(U)(
                                        "el.datepicker.nextMonth",
                                      ),
                                      onClick: ce,
                                    },
                                    [
                                      we(H.$slots, "next-month", {}, () => [
                                        S(e(Pe), null, {
                                          default: z(() => [S(e(Ca))]),
                                          _: 1,
                                        }),
                                      ]),
                                    ],
                                    10,
                                    tr,
                                  ))
                                : G("v-if", !0),
                              i("div", null, [
                                i(
                                  "span",
                                  {
                                    role: "button",
                                    class: F(e(_).e("header-label")),
                                    "aria-live": "polite",
                                    tabindex: H.disabled ? void 0 : 0,
                                    "aria-disabled": H.disabled,
                                    onKeydown:
                                      se[10] ||
                                      (se[10] = va(
                                        (oe) => e(E)("year"),
                                        ["enter"],
                                      )),
                                    onClick:
                                      se[11] || (se[11] = (oe) => e(E)("year")),
                                  },
                                  h(e(V)),
                                  43,
                                  lr,
                                ),
                                qe(
                                  i(
                                    "span",
                                    {
                                      role: "button",
                                      "aria-live": "polite",
                                      tabindex: H.disabled ? void 0 : 0,
                                      "aria-disabled": H.disabled,
                                      class: F([
                                        e(_).e("header-label"),
                                        { active: e(Q) === "month" },
                                      ]),
                                      onKeydown:
                                        se[12] ||
                                        (se[12] = va(
                                          (oe) => e(E)("month"),
                                          ["enter"],
                                        )),
                                      onClick:
                                        se[13] ||
                                        (se[13] = (oe) => e(E)("month")),
                                    },
                                    h(
                                      e(U)(
                                        `el.datepicker.month${o.value.month() + 1}`,
                                      ),
                                    ),
                                    43,
                                    nr,
                                  ),
                                  [[da, e(Q) === "date"]],
                                ),
                              ]),
                            ],
                            2,
                          ),
                          e(Q) === "date"
                            ? (m(),
                              ye(
                                Dt,
                                {
                                  key: 0,
                                  ref_key: "leftCurrentViewRef",
                                  ref: ue,
                                  "selection-mode": "range",
                                  date: o.value,
                                  "min-date": e(d),
                                  "max-date": e(k),
                                  "range-state": e(g),
                                  "disabled-date": e(v),
                                  "cell-class-name": e(y),
                                  "show-week-number": H.showWeekNumber,
                                  disabled: e(ie),
                                  onChangerange: e(f),
                                  onPick: na,
                                  onSelect: e(c),
                                },
                                null,
                                8,
                                [
                                  "date",
                                  "min-date",
                                  "max-date",
                                  "range-state",
                                  "disabled-date",
                                  "cell-class-name",
                                  "show-week-number",
                                  "disabled",
                                  "onChangerange",
                                  "onSelect",
                                ],
                              ))
                            : G("v-if", !0),
                          e(Q) === "year"
                            ? (m(),
                              ye(
                                za,
                                {
                                  key: 1,
                                  ref_key: "leftCurrentViewRef",
                                  ref: ue,
                                  "selection-mode": "year",
                                  date: o.value,
                                  "disabled-date": e(v),
                                  "parsed-value": H.parsedValue,
                                  disabled: e(ie),
                                  onPick: e(ne),
                                },
                                null,
                                8,
                                [
                                  "date",
                                  "disabled-date",
                                  "parsed-value",
                                  "disabled",
                                  "onPick",
                                ],
                              ))
                            : G("v-if", !0),
                          e(Q) === "month"
                            ? (m(),
                              ye(
                                Ua,
                                {
                                  key: 2,
                                  ref_key: "leftCurrentViewRef",
                                  ref: ue,
                                  "selection-mode": "month",
                                  date: o.value,
                                  "parsed-value": H.parsedValue,
                                  "disabled-date": e(v),
                                  disabled: e(ie),
                                  onPick: e(re),
                                },
                                null,
                                8,
                                [
                                  "date",
                                  "parsed-value",
                                  "disabled-date",
                                  "disabled",
                                  "onPick",
                                ],
                              ))
                            : G("v-if", !0),
                        ],
                        2,
                      ),
                      H.singlePanel
                        ? G("v-if", !0)
                        : (m(),
                          $(
                            "div",
                            {
                              key: 1,
                              class: F([
                                [e(u).e("content"), e(_).e("content")],
                                "is-right",
                              ]),
                            },
                            [
                              i(
                                "div",
                                { class: F(e(_).e("header")) },
                                [
                                  H.unlinkPanels
                                    ? (m(),
                                      $(
                                        "button",
                                        {
                                          key: 0,
                                          type: "button",
                                          disabled: !w.value || e(ie),
                                          class: F([
                                            [
                                              e(u).e("icon-btn"),
                                              e(u).is(
                                                "disabled",
                                                !w.value || e(ie),
                                              ),
                                            ],
                                            "d-arrow-left",
                                          ]),
                                          "aria-label": e(U)(
                                            "el.datepicker.prevYear",
                                          ),
                                          onClick: $e,
                                        },
                                        [
                                          we(H.$slots, "prev-year", {}, () => [
                                            S(e(Pe), null, {
                                              default: z(() => [S(e(wa))]),
                                              _: 1,
                                            }),
                                          ]),
                                        ],
                                        10,
                                        sr,
                                      ))
                                    : G("v-if", !0),
                                  H.unlinkPanels && e(X) === "date"
                                    ? (m(),
                                      $(
                                        "button",
                                        {
                                          key: 1,
                                          type: "button",
                                          disabled: !Re.value || e(ie),
                                          class: F([
                                            [
                                              e(u).e("icon-btn"),
                                              e(u).is(
                                                "disabled",
                                                !Re.value || e(ie),
                                              ),
                                            ],
                                            "arrow-left",
                                          ]),
                                          "aria-label": e(U)(
                                            "el.datepicker.prevMonth",
                                          ),
                                          onClick: Te,
                                        },
                                        [
                                          we(H.$slots, "prev-month", {}, () => [
                                            S(e(Pe), null, {
                                              default: z(() => [S(e(Aa))]),
                                              _: 1,
                                            }),
                                          ]),
                                        ],
                                        10,
                                        rr,
                                      ))
                                    : G("v-if", !0),
                                  i(
                                    "button",
                                    {
                                      type: "button",
                                      "aria-label": e(U)(
                                        "el.datepicker.nextYear",
                                      ),
                                      class: F([
                                        e(u).e("icon-btn"),
                                        "d-arrow-right",
                                      ]),
                                      disabled: e(ie),
                                      onClick: aa,
                                    },
                                    [
                                      we(H.$slots, "next-year", {}, () => [
                                        S(e(Pe), null, {
                                          default: z(() => [S(e(Da))]),
                                          _: 1,
                                        }),
                                      ]),
                                    ],
                                    10,
                                    or,
                                  ),
                                  qe(
                                    i(
                                      "button",
                                      {
                                        type: "button",
                                        class: F([
                                          e(u).e("icon-btn"),
                                          "arrow-right",
                                        ]),
                                        disabled: e(ie),
                                        "aria-label": e(U)(
                                          "el.datepicker.nextMonth",
                                        ),
                                        onClick: Oe,
                                      },
                                      [
                                        we(H.$slots, "next-month", {}, () => [
                                          S(e(Pe), null, {
                                            default: z(() => [S(e(Ca))]),
                                            _: 1,
                                          }),
                                        ]),
                                      ],
                                      10,
                                      ir,
                                    ),
                                    [[da, e(X) === "date"]],
                                  ),
                                  i("div", null, [
                                    i(
                                      "span",
                                      {
                                        role: "button",
                                        class: F(e(_).e("header-label")),
                                        "aria-live": "polite",
                                        tabindex: H.disabled ? void 0 : 0,
                                        "aria-disabled": H.disabled,
                                        onKeydown:
                                          se[14] ||
                                          (se[14] = va(
                                            (oe) => e(W)("year"),
                                            ["enter"],
                                          )),
                                        onClick:
                                          se[15] ||
                                          (se[15] = (oe) => e(W)("year")),
                                      },
                                      h(e(L)),
                                      43,
                                      ur,
                                    ),
                                    qe(
                                      i(
                                        "span",
                                        {
                                          role: "button",
                                          "aria-live": "polite",
                                          tabindex: H.disabled ? void 0 : 0,
                                          "aria-disabled": H.disabled,
                                          class: F([
                                            e(_).e("header-label"),
                                            { active: e(X) === "month" },
                                          ]),
                                          onKeydown:
                                            se[16] ||
                                            (se[16] = va(
                                              (oe) => e(W)("month"),
                                              ["enter"],
                                            )),
                                          onClick:
                                            se[17] ||
                                            (se[17] = (oe) => e(W)("month")),
                                        },
                                        h(
                                          e(U)(
                                            `el.datepicker.month${M.value.month() + 1}`,
                                          ),
                                        ),
                                        43,
                                        dr,
                                      ),
                                      [[da, e(X) === "date"]],
                                    ),
                                  ]),
                                ],
                                2,
                              ),
                              e(X) === "date"
                                ? (m(),
                                  ye(
                                    Dt,
                                    {
                                      key: 0,
                                      ref_key: "rightCurrentViewRef",
                                      ref: ve,
                                      "selection-mode": "range",
                                      date: M.value,
                                      "min-date": e(d),
                                      "max-date": e(k),
                                      "range-state": e(g),
                                      "disabled-date": e(v),
                                      "cell-class-name": e(y),
                                      "show-week-number": H.showWeekNumber,
                                      disabled: e(ie),
                                      onChangerange: e(f),
                                      onPick: na,
                                      onSelect: e(c),
                                    },
                                    null,
                                    8,
                                    [
                                      "date",
                                      "min-date",
                                      "max-date",
                                      "range-state",
                                      "disabled-date",
                                      "cell-class-name",
                                      "show-week-number",
                                      "disabled",
                                      "onChangerange",
                                      "onSelect",
                                    ],
                                  ))
                                : G("v-if", !0),
                              e(X) === "year"
                                ? (m(),
                                  ye(
                                    za,
                                    {
                                      key: 1,
                                      ref_key: "rightCurrentViewRef",
                                      ref: ve,
                                      "selection-mode": "year",
                                      date: M.value,
                                      "disabled-date": e(v),
                                      "parsed-value": H.parsedValue,
                                      disabled: e(ie),
                                      onPick: e(pe),
                                    },
                                    null,
                                    8,
                                    [
                                      "date",
                                      "disabled-date",
                                      "parsed-value",
                                      "disabled",
                                      "onPick",
                                    ],
                                  ))
                                : G("v-if", !0),
                              e(X) === "month"
                                ? (m(),
                                  ye(
                                    Ua,
                                    {
                                      key: 2,
                                      ref_key: "rightCurrentViewRef",
                                      ref: ve,
                                      "selection-mode": "month",
                                      date: M.value,
                                      "parsed-value": H.parsedValue,
                                      "disabled-date": e(v),
                                      disabled: e(ie),
                                      onPick: e(he),
                                    },
                                    null,
                                    8,
                                    [
                                      "date",
                                      "parsed-value",
                                      "disabled-date",
                                      "disabled",
                                      "onPick",
                                    ],
                                  ))
                                : G("v-if", !0),
                            ],
                            2,
                          )),
                    ],
                    2,
                  ),
                ],
                2,
              ),
              H.showFooter && Ve.value && (H.showConfirm || e(b))
                ? (m(),
                  $(
                    "div",
                    { key: 0, class: F(e(u).e("footer")) },
                    [
                      e(b)
                        ? (m(),
                          ye(
                            e(ga),
                            {
                              key: 0,
                              text: "",
                              size: "small",
                              class: F(e(u).e("link-btn")),
                              onClick: ka,
                            },
                            {
                              default: z(() => [
                                fe(h(e(U)("el.datepicker.clear")), 1),
                              ]),
                              _: 1,
                            },
                            8,
                            ["class"],
                          ))
                        : G("v-if", !0),
                      H.showConfirm
                        ? (m(),
                          ye(
                            e(ga),
                            {
                              key: 1,
                              plain: "",
                              size: "small",
                              class: F(e(u).e("link-btn")),
                              disabled: Ne.value,
                              onClick: se[18] || (se[18] = (oe) => e(D)(!1)),
                            },
                            {
                              default: z(() => [
                                fe(h(e(U)("el.datepicker.confirm")), 1),
                              ]),
                              _: 1,
                            },
                            8,
                            ["class", "disabled"],
                          ))
                        : G("v-if", !0),
                    ],
                    2,
                  ))
                : G("v-if", !0),
            ],
            2,
          )
        )
      );
    },
  }),
  vr = cr;
const fr = Be({ ...At }),
  mr = ["pick", "set-picker-option", "calendar-change"],
  pr = ({ unlinkPanels: a, leftDate: r, rightDate: t }) => {
    const { t: l } = la();
    return {
      leftPrevYear: () => {
        ((r.value = r.value.subtract(1, "year")),
          a.value || (t.value = t.value.subtract(1, "year")));
      },
      rightNextYear: () => {
        (a.value || (r.value = r.value.add(1, "year")),
          (t.value = t.value.add(1, "year")));
      },
      leftNextYear: () => {
        r.value = r.value.add(1, "year");
      },
      rightPrevYear: () => {
        t.value = t.value.subtract(1, "year");
      },
      leftLabel: x(() => `${r.value.year()} ${l("el.datepicker.year")}`),
      rightLabel: x(() => `${t.value.year()} ${l("el.datepicker.year")}`),
      leftYear: x(() => r.value.year()),
      rightYear: x(() =>
        t.value.year() === r.value.year() ? r.value.year() + 1 : t.value.year(),
      ),
    };
  },
  hr = ["disabled", "onClick"],
  gr = ["disabled"],
  br = ["disabled"],
  yr = ["disabled"],
  kr = ["disabled"],
  Ja = "year";
var _r = Xe({
    name: "DatePickerMonthRange",
    __name: "panel-month-range",
    props: fr,
    emits: mr,
    setup(a, { emit: r }) {
      const t = a,
        l = r,
        { lang: s } = la(),
        n = Ge(ma),
        v = Ge(Wa, void 0),
        { shortcuts: y, disabledDate: T, cellClassName: b } = n.props,
        p = ca(n.props, "format"),
        R = ca(n.props, "defaultValue"),
        O = j(de().locale(s.value)),
        P = j(de().locale(s.value).add(1, Ja)),
        {
          minDate: o,
          maxDate: M,
          rangeState: d,
          ppNs: k,
          drpNs: g,
          handleChangeRange: u,
          handleRangeConfirm: _,
          handleShortcutClick: f,
          onSelect: D,
          parseValue: B,
        } = Ut(t, {
          defaultValue: R,
          leftDate: O,
          rightDate: P,
          unit: Ja,
          sortDates: V,
        }),
        c = x(() => !!y.length),
        {
          leftPrevYear: I,
          rightNextYear: U,
          leftNextYear: te,
          rightPrevYear: J,
          leftLabel: Q,
          rightLabel: X,
          leftYear: ue,
          rightYear: ve,
        } = pr({
          unlinkPanels: ca(t, "unlinkPanels"),
          leftDate: O,
          rightDate: P,
        }),
        ke = x(
          () => t.singlePanel || (t.unlinkPanels && ve.value > ue.value + 1),
        ),
        ee = (E, W = !0) => {
          const ne = E.minDate,
            pe = E.maxDate;
          (M.value === pe && o.value === ne) ||
            (l("calendar-change", [ne.toDate(), pe && pe.toDate()]),
            (M.value = pe),
            (o.value = ne),
            W && _());
        },
        Y = () => {
          let E = null;
          (n != null && n.emptyValues && (E = n.emptyValues.valueOnClear.value),
            (O.value = it(e(R), {
              lang: e(s),
              unit: "year",
              unlinkPanels: t.unlinkPanels,
            })[0]),
            (P.value = O.value.add(1, "year")),
            l("pick", E));
        },
        le = (E) => Na(E, p.value, s.value, v);
      function V(E, W) {
        t.unlinkPanels && W
          ? (P.value =
              ((E == null ? void 0 : E.year()) || 0) === W.year()
                ? W.add(1, Ja)
                : W)
          : (P.value = O.value.add(1, Ja));
      }
      const L = Ka();
      return (
        Ee(
          () => t.visible,
          (E) => {
            !E && d.value.selecting && (B(t.parsedValue), D(!1));
          },
        ),
        l("set-picker-option", ["isValidValue", La]),
        l("set-picker-option", ["parseUserInput", le]),
        l("set-picker-option", ["handleClear", Y]),
        (E, W) => (
          m(),
          $(
            "div",
            {
              class: F([
                e(k).b(),
                e(g).b(),
                e(k).is("border", E.border),
                e(k).is("disabled", e(L)),
                {
                  "has-sidebar": !!E.$slots.sidebar || c.value,
                  "single-panel": E.singlePanel,
                },
              ]),
            },
            [
              i(
                "div",
                { class: F(e(k).e("body-wrapper")) },
                [
                  we(E.$slots, "sidebar", { class: F(e(k).e("sidebar")) }),
                  c.value
                    ? (m(),
                      $(
                        "div",
                        { key: 0, class: F(e(k).e("sidebar")) },
                        [
                          (m(!0),
                          $(
                            me,
                            null,
                            be(
                              e(y),
                              (ne, pe) => (
                                m(),
                                $(
                                  "button",
                                  {
                                    key: pe,
                                    type: "button",
                                    class: F(e(k).e("shortcut")),
                                    disabled: e(L),
                                    onClick: (re) => e(f)(ne),
                                  },
                                  h(ne.text),
                                  11,
                                  hr,
                                )
                              ),
                            ),
                            128,
                          )),
                        ],
                        2,
                      ))
                    : G("v-if", !0),
                  i(
                    "div",
                    { class: F(e(k).e("body")) },
                    [
                      i(
                        "div",
                        {
                          class: F([
                            e(k).e("content"),
                            e(g).e("content"),
                            e(g).is("left", !E.singlePanel),
                          ]),
                        },
                        [
                          i(
                            "div",
                            { class: F(e(g).e("header")) },
                            [
                              i(
                                "button",
                                {
                                  type: "button",
                                  class: F([
                                    e(k).e("icon-btn"),
                                    "d-arrow-left",
                                  ]),
                                  disabled: e(L),
                                  onClick:
                                    W[0] ||
                                    (W[0] = (...ne) => e(I) && e(I)(...ne)),
                                },
                                [
                                  we(E.$slots, "prev-year", {}, () => [
                                    S(e(Pe), null, {
                                      default: z(() => [S(e(wa))]),
                                      _: 1,
                                    }),
                                  ]),
                                ],
                                10,
                                gr,
                              ),
                              E.unlinkPanels || E.singlePanel
                                ? (m(),
                                  $(
                                    "button",
                                    {
                                      key: 0,
                                      type: "button",
                                      disabled: !ke.value || e(L),
                                      class: F([
                                        [
                                          e(k).e("icon-btn"),
                                          e(k).is(
                                            "disabled",
                                            !ke.value || e(L),
                                          ),
                                        ],
                                        "d-arrow-right",
                                      ]),
                                      onClick:
                                        W[1] ||
                                        (W[1] = (...ne) =>
                                          e(te) && e(te)(...ne)),
                                    },
                                    [
                                      we(E.$slots, "next-year", {}, () => [
                                        S(e(Pe), null, {
                                          default: z(() => [S(e(Da))]),
                                          _: 1,
                                        }),
                                      ]),
                                    ],
                                    10,
                                    br,
                                  ))
                                : G("v-if", !0),
                              i("div", null, h(e(Q)), 1),
                            ],
                            2,
                          ),
                          S(
                            Ua,
                            {
                              "selection-mode": "range",
                              date: O.value,
                              "min-date": e(o),
                              "max-date": e(M),
                              "range-state": e(d),
                              "disabled-date": e(T),
                              disabled: e(L),
                              "cell-class-name": e(b),
                              onChangerange: e(u),
                              onPick: ee,
                              onSelect: e(D),
                            },
                            null,
                            8,
                            [
                              "date",
                              "min-date",
                              "max-date",
                              "range-state",
                              "disabled-date",
                              "disabled",
                              "cell-class-name",
                              "onChangerange",
                              "onSelect",
                            ],
                          ),
                        ],
                        2,
                      ),
                      E.singlePanel
                        ? G("v-if", !0)
                        : (m(),
                          $(
                            "div",
                            {
                              key: 0,
                              class: F([
                                [e(k).e("content"), e(g).e("content")],
                                "is-right",
                              ]),
                            },
                            [
                              i(
                                "div",
                                { class: F(e(g).e("header")) },
                                [
                                  E.unlinkPanels
                                    ? (m(),
                                      $(
                                        "button",
                                        {
                                          key: 0,
                                          type: "button",
                                          disabled: !ke.value || e(L),
                                          class: F([
                                            [
                                              e(k).e("icon-btn"),
                                              e(k).is(
                                                "disabled",
                                                !ke.value || e(L),
                                              ),
                                            ],
                                            "d-arrow-left",
                                          ]),
                                          onClick:
                                            W[2] ||
                                            (W[2] = (...ne) =>
                                              e(J) && e(J)(...ne)),
                                        },
                                        [
                                          we(E.$slots, "prev-year", {}, () => [
                                            S(e(Pe), null, {
                                              default: z(() => [S(e(wa))]),
                                              _: 1,
                                            }),
                                          ]),
                                        ],
                                        10,
                                        yr,
                                      ))
                                    : G("v-if", !0),
                                  i(
                                    "button",
                                    {
                                      type: "button",
                                      class: F([
                                        e(k).e("icon-btn"),
                                        "d-arrow-right",
                                      ]),
                                      disabled: e(L),
                                      onClick:
                                        W[3] ||
                                        (W[3] = (...ne) => e(U) && e(U)(...ne)),
                                    },
                                    [
                                      we(E.$slots, "next-year", {}, () => [
                                        S(e(Pe), null, {
                                          default: z(() => [S(e(Da))]),
                                          _: 1,
                                        }),
                                      ]),
                                    ],
                                    10,
                                    kr,
                                  ),
                                  i("div", null, h(e(X)), 1),
                                ],
                                2,
                              ),
                              S(
                                Ua,
                                {
                                  "selection-mode": "range",
                                  date: P.value,
                                  "min-date": e(o),
                                  "max-date": e(M),
                                  "range-state": e(d),
                                  "disabled-date": e(T),
                                  disabled: e(L),
                                  "cell-class-name": e(b),
                                  onChangerange: e(u),
                                  onPick: ee,
                                  onSelect: e(D),
                                },
                                null,
                                8,
                                [
                                  "date",
                                  "min-date",
                                  "max-date",
                                  "range-state",
                                  "disabled-date",
                                  "disabled",
                                  "cell-class-name",
                                  "onChangerange",
                                  "onSelect",
                                ],
                              ),
                            ],
                            2,
                          )),
                    ],
                    2,
                  ),
                ],
                2,
              ),
            ],
            2,
          )
        )
      );
    },
  }),
  Cr = _r;
const wr = Be({ ...At }),
  Dr = ["pick", "set-picker-option", "calendar-change"],
  Sr = ({ unlinkPanels: a, leftDate: r, rightDate: t }) => ({
    leftPrevYear: () => {
      ((r.value = r.value.subtract(10, "year")),
        a.value || (t.value = t.value.subtract(10, "year")));
    },
    rightNextYear: () => {
      (a.value || (r.value = r.value.add(10, "year")),
        (t.value = t.value.add(10, "year")));
    },
    leftNextYear: () => {
      r.value = r.value.add(10, "year");
    },
    rightPrevYear: () => {
      t.value = t.value.subtract(10, "year");
    },
    leftLabel: x(() => {
      const y = Math.floor(r.value.year() / 10) * 10;
      return `${y}-${y + 9}`;
    }),
    rightLabel: x(() => {
      const y = Math.floor(t.value.year() / 10) * 10;
      return `${y}-${y + 9}`;
    }),
    leftYear: x(() => Math.floor(r.value.year() / 10) * 10 + 9),
    rightYear: x(() => Math.floor(t.value.year() / 10) * 10),
  }),
  Pr = ["disabled", "onClick"],
  $r = ["disabled"],
  Mr = ["disabled"],
  Vr = ["disabled"],
  Tr = ["disabled"],
  $a = 10,
  xa = "year";
var Or = Xe({
    name: "DatePickerYearRange",
    __name: "panel-year-range",
    props: wr,
    emits: Dr,
    setup(a, { emit: r }) {
      const t = a,
        l = r,
        { lang: s } = la(),
        n = j(de().locale(s.value)),
        v = j(de().locale(s.value).add($a, xa)),
        y = Ge(Wa, void 0),
        T = Ge(ma),
        { shortcuts: b, disabledDate: p, cellClassName: R } = T.props,
        O = ca(T.props, "format"),
        P = ca(T.props, "defaultValue"),
        {
          minDate: o,
          maxDate: M,
          rangeState: d,
          ppNs: k,
          drpNs: g,
          handleChangeRange: u,
          handleRangeConfirm: _,
          handleShortcutClick: f,
          onSelect: D,
          parseValue: B,
        } = Ut(t, {
          defaultValue: P,
          leftDate: n,
          rightDate: v,
          step: $a,
          unit: xa,
          sortDates: pe,
        }),
        {
          leftPrevYear: c,
          rightNextYear: I,
          leftNextYear: U,
          rightPrevYear: te,
          leftLabel: J,
          rightLabel: Q,
          leftYear: X,
          rightYear: ue,
        } = Sr({
          unlinkPanels: ca(t, "unlinkPanels"),
          leftDate: n,
          rightDate: v,
        }),
        ve = Ka(),
        ke = x(() => !!b.length),
        ee = x(() => [
          k.b(),
          g.b(),
          k.is("border", t.border),
          k.is("disabled", ve.value),
          {
            "has-sidebar": !!ot().sidebar || ke.value,
            "single-panel": t.singlePanel,
          },
        ]),
        Y = x(() => ({
          content: [
            k.e("content"),
            g.e("content"),
            g.is("left", !t.singlePanel),
          ],
          arrowLeftBtn: [k.e("icon-btn"), "d-arrow-left"],
          arrowRightBtn: [
            k.e("icon-btn"),
            k.is("disabled", !V.value || ve.value),
            "d-arrow-right",
          ],
        })),
        le = x(() => ({
          content: [k.e("content"), g.e("content"), "is-right"],
          arrowLeftBtn: [
            k.e("icon-btn"),
            k.is("disabled", !V.value || ve.value),
            "d-arrow-left",
          ],
          arrowRightBtn: [k.e("icon-btn"), "d-arrow-right"],
        })),
        V = x(
          () => t.singlePanel || (t.unlinkPanels && ue.value > X.value + 1),
        ),
        L = (re, he = !0) => {
          const ge = re.minDate,
            De = re.maxDate;
          (M.value === De && o.value === ge) ||
            (l("calendar-change", [ge.toDate(), De && De.toDate()]),
            (M.value = De),
            (o.value = ge),
            he && _());
        },
        E = (re) => Na(re, O.value, s.value, y),
        W = (re) =>
          La(re) && (p ? !p(re[0].toDate()) && !p(re[1].toDate()) : !0),
        ne = () => {
          let re = null;
          T != null && T.emptyValues && (re = T.emptyValues.valueOnClear.value);
          const he = it(e(P), {
            lang: e(s),
            step: $a,
            unit: xa,
            unlinkPanels: t.unlinkPanels,
          });
          ((n.value = he[0]), (v.value = he[1]), l("pick", re));
        };
      function pe(re, he) {
        if (t.unlinkPanels && he) {
          const ge = (re == null ? void 0 : re.year()) || 0,
            De = he.year();
          v.value = ge + $a > De ? he.add($a, xa) : he;
        } else v.value = n.value.add($a, xa);
      }
      return (
        Ee(
          () => t.visible,
          (re) => {
            !re && d.value.selecting && (B(t.parsedValue), D(!1));
          },
        ),
        l("set-picker-option", ["isValidValue", W]),
        l("set-picker-option", ["parseUserInput", E]),
        l("set-picker-option", ["handleClear", ne]),
        (re, he) => (
          m(),
          $(
            "div",
            { class: F(ee.value) },
            [
              i(
                "div",
                { class: F(e(k).e("body-wrapper")) },
                [
                  we(re.$slots, "sidebar", { class: F(e(k).e("sidebar")) }),
                  ke.value
                    ? (m(),
                      $(
                        "div",
                        { key: 0, class: F(e(k).e("sidebar")) },
                        [
                          (m(!0),
                          $(
                            me,
                            null,
                            be(
                              e(b),
                              (ge, De) => (
                                m(),
                                $(
                                  "button",
                                  {
                                    key: De,
                                    type: "button",
                                    class: F(e(k).e("shortcut")),
                                    disabled: e(ve),
                                    onClick: (xe) => e(f)(ge),
                                  },
                                  h(ge.text),
                                  11,
                                  Pr,
                                )
                              ),
                            ),
                            128,
                          )),
                        ],
                        2,
                      ))
                    : G("v-if", !0),
                  i(
                    "div",
                    { class: F(e(k).e("body")) },
                    [
                      i(
                        "div",
                        { class: F(Y.value.content) },
                        [
                          i(
                            "div",
                            { class: F(e(g).e("header")) },
                            [
                              i(
                                "button",
                                {
                                  type: "button",
                                  class: F(Y.value.arrowLeftBtn),
                                  disabled: e(ve),
                                  onClick:
                                    he[0] ||
                                    (he[0] = (...ge) => e(c) && e(c)(...ge)),
                                },
                                [
                                  we(re.$slots, "prev-year", {}, () => [
                                    S(e(Pe), null, {
                                      default: z(() => [S(e(wa))]),
                                      _: 1,
                                    }),
                                  ]),
                                ],
                                10,
                                $r,
                              ),
                              re.unlinkPanels || re.singlePanel
                                ? (m(),
                                  $(
                                    "button",
                                    {
                                      key: 0,
                                      type: "button",
                                      disabled: !V.value || e(ve),
                                      class: F(Y.value.arrowRightBtn),
                                      onClick:
                                        he[1] ||
                                        (he[1] = (...ge) =>
                                          e(U) && e(U)(...ge)),
                                    },
                                    [
                                      we(re.$slots, "next-year", {}, () => [
                                        S(e(Pe), null, {
                                          default: z(() => [S(e(Da))]),
                                          _: 1,
                                        }),
                                      ]),
                                    ],
                                    10,
                                    Mr,
                                  ))
                                : G("v-if", !0),
                              i("div", null, h(e(J)), 1),
                            ],
                            2,
                          ),
                          S(
                            za,
                            {
                              "selection-mode": "range",
                              date: n.value,
                              "min-date": e(o),
                              "max-date": e(M),
                              "range-state": e(d),
                              "disabled-date": e(p),
                              disabled: e(ve),
                              "cell-class-name": e(R),
                              onChangerange: e(u),
                              onPick: L,
                              onSelect: e(D),
                            },
                            null,
                            8,
                            [
                              "date",
                              "min-date",
                              "max-date",
                              "range-state",
                              "disabled-date",
                              "disabled",
                              "cell-class-name",
                              "onChangerange",
                              "onSelect",
                            ],
                          ),
                        ],
                        2,
                      ),
                      re.singlePanel
                        ? G("v-if", !0)
                        : (m(),
                          $(
                            "div",
                            { key: 0, class: F(le.value.content) },
                            [
                              i(
                                "div",
                                { class: F(e(g).e("header")) },
                                [
                                  re.unlinkPanels
                                    ? (m(),
                                      $(
                                        "button",
                                        {
                                          key: 0,
                                          type: "button",
                                          disabled: !V.value || e(ve),
                                          class: F(le.value.arrowLeftBtn),
                                          onClick:
                                            he[2] ||
                                            (he[2] = (...ge) =>
                                              e(te) && e(te)(...ge)),
                                        },
                                        [
                                          we(re.$slots, "prev-year", {}, () => [
                                            S(e(Pe), null, {
                                              default: z(() => [S(e(wa))]),
                                              _: 1,
                                            }),
                                          ]),
                                        ],
                                        10,
                                        Vr,
                                      ))
                                    : G("v-if", !0),
                                  i(
                                    "button",
                                    {
                                      type: "button",
                                      class: F(le.value.arrowRightBtn),
                                      disabled: e(ve),
                                      onClick:
                                        he[3] ||
                                        (he[3] = (...ge) =>
                                          e(I) && e(I)(...ge)),
                                    },
                                    [
                                      we(re.$slots, "next-year", {}, () => [
                                        S(e(Pe), null, {
                                          default: z(() => [S(e(Da))]),
                                          _: 1,
                                        }),
                                      ]),
                                    ],
                                    10,
                                    Tr,
                                  ),
                                  i("div", null, h(e(Q)), 1),
                                ],
                                2,
                              ),
                              S(
                                za,
                                {
                                  "selection-mode": "range",
                                  date: v.value,
                                  "min-date": e(o),
                                  "max-date": e(M),
                                  "range-state": e(d),
                                  "disabled-date": e(p),
                                  disabled: e(ve),
                                  "cell-class-name": e(R),
                                  onChangerange: e(u),
                                  onPick: L,
                                  onSelect: e(D),
                                },
                                null,
                                8,
                                [
                                  "date",
                                  "min-date",
                                  "max-date",
                                  "range-state",
                                  "disabled-date",
                                  "disabled",
                                  "cell-class-name",
                                  "onChangerange",
                                  "onSelect",
                                ],
                              ),
                            ],
                            2,
                          )),
                    ],
                    2,
                  ),
                ],
                2,
              ),
            ],
            2,
          )
        )
      );
    },
  }),
  Nr = Or;
const Rr = function (a) {
  switch (a) {
    case "daterange":
    case "datetimerange":
      return vr;
    case "monthrange":
      return Cr;
    case "yearrange":
      return Nr;
    default:
      return qs;
  }
};
var Ul = { exports: {} };
(function (a, r) {
  (function (t, l) {
    a.exports = l();
  })(ba, function () {
    return function (t, l) {
      var s = l.prototype,
        n = s.format;
      s.format = function (v) {
        var y = this,
          T = this.$locale();
        if (!this.isValid()) return n.bind(this)(v);
        var b = this.$utils(),
          p = (v || "YYYY-MM-DDTHH:mm:ssZ").replace(
            /\[([^\]]+)]|Q|wo|ww|w|WW|W|zzz|z|gggg|GGGG|Do|X|x|k{1,2}|S/g,
            function (R) {
              switch (R) {
                case "Q":
                  return Math.ceil((y.$M + 1) / 3);
                case "Do":
                  return T.ordinal(y.$D);
                case "gggg":
                  return y.weekYear();
                case "GGGG":
                  return y.isoWeekYear();
                case "wo":
                  return T.ordinal(y.week(), "W");
                case "w":
                case "ww":
                  return b.s(y.week(), R === "w" ? 1 : 2, "0");
                case "W":
                case "WW":
                  return b.s(y.isoWeek(), R === "W" ? 1 : 2, "0");
                case "k":
                case "kk":
                  return b.s(
                    String(y.$H === 0 ? 24 : y.$H),
                    R === "k" ? 1 : 2,
                    "0",
                  );
                case "X":
                  return Math.floor(y.$d.getTime() / 1e3);
                case "x":
                  return y.$d.getTime();
                case "z":
                  return "[" + y.offsetName() + "]";
                case "zzz":
                  return "[" + y.offsetName("long") + "]";
                default:
                  return R;
              }
            },
          );
        return n.bind(this)(p);
      };
    };
  });
})(Ul);
var Yr = Ul.exports;
const Er = ya(Yr);
var zl = { exports: {} };
(function (a, r) {
  (function (t, l) {
    a.exports = l();
  })(ba, function () {
    var t = "week",
      l = "year";
    return function (s, n, v) {
      var y = n.prototype;
      ((y.week = function (T) {
        if ((T === void 0 && (T = null), T !== null))
          return this.add(7 * (T - this.week()), "day");
        var b = this.$locale().yearStart || 1;
        if (this.month() === 11 && this.date() > 25) {
          var p = v(this).startOf(l).add(1, l).date(b),
            R = v(this).endOf(t);
          if (p.isBefore(R)) return 1;
        }
        var O = v(this)
            .startOf(l)
            .date(b)
            .startOf(t)
            .subtract(1, "millisecond"),
          P = this.diff(O, t, !0);
        return P < 0 ? v(this).startOf("week").week() : Math.ceil(P);
      }),
        (y.weeks = function (T) {
          return (T === void 0 && (T = null), this.week(T));
        }));
    };
  });
})(zl);
var xr = zl.exports;
const Fr = ya(xr);
var Kl = { exports: {} };
(function (a, r) {
  (function (t, l) {
    a.exports = l();
  })(ba, function () {
    return function (t, l) {
      l.prototype.weekYear = function () {
        var s = this.month(),
          n = this.week(),
          v = this.year();
        return n === 1 && s === 11 ? v + 1 : s === 0 && n >= 52 ? v - 1 : v;
      };
    };
  });
})(Kl);
var Ir = Kl.exports;
const Ar = ya(Ir);
var jl = { exports: {} };
(function (a, r) {
  (function (t, l) {
    a.exports = l();
  })(ba, function () {
    return function (t, l, s) {
      l.prototype.dayOfYear = function (n) {
        var v =
          Math.round(
            (s(this).startOf("day") - s(this).startOf("year")) / 864e5,
          ) + 1;
        return n == null ? v : this.add(n - v, "day");
      };
    };
  });
})(jl);
var Br = jl.exports;
const Lr = ya(Br);
var Wl = { exports: {} };
(function (a, r) {
  (function (t, l) {
    a.exports = l();
  })(ba, function () {
    return function (t, l) {
      l.prototype.isSameOrAfter = function (s, n) {
        return this.isSame(s, n) || this.isAfter(s, n);
      };
    };
  });
})(Wl);
var Ur = Wl.exports;
const zr = ya(Ur);
var Hl = { exports: {} };
(function (a, r) {
  (function (t, l) {
    a.exports = l();
  })(ba, function () {
    return function (t, l) {
      l.prototype.isSameOrBefore = function (s, n) {
        return this.isSame(s, n) || this.isBefore(s, n);
      };
    };
  });
})(Hl);
var Kr = Hl.exports;
const jr = ya(Kr);
function Wr(a) {
  return (
    typeof a == "function" ||
    (Object.prototype.toString.call(a) === "[object Object]" && !wl(a))
  );
}
de.extend(bs);
de.extend(Er);
de.extend(hs);
de.extend(Fr);
de.extend(Ar);
de.extend(Lr);
de.extend(zr);
de.extend(jr);
var Hr = Xe({
  name: "ElDatePickerPanel",
  install: null,
  inheritAttrs: !1,
  props: ys,
  emits: [Ba, "calendar-change", "panel-change", "visible-change", "clear"],
  setup(a, { slots: r, emit: t, attrs: l }) {
    const s = Ze("picker-panel");
    (fl(Ge("EP_PICKER_BASE", void 0)) && Ta(ma, { props: Nt({ ...Dn(a) }) }),
      Ta(Ft, { slots: r, pickerNs: s }));
    const {
      parsedValue: n,
      onCalendarChange: v,
      onPanelChange: y,
      onSetPickerOption: T,
      onPick: b,
    } = Ge(Ol, () => Fl(a, t), !0);
    return () =>
      S(
        Rr(a.type),
        Sa(cn(l, "onPick"), a, {
          parsedValue: n.value,
          "onSet-picker-option": T,
          "onCalendar-change": v,
          "onPanel-change": y,
          onClear: () => t("clear"),
          onPick: b,
        }),
        Wr(r) ? r : { default: () => [r] },
      );
  },
});
const qr = Mt(Hr),
  Zr = Be({ ...xl, type: { type: Ce(String), default: "date" } });
function Gr(a) {
  return (
    typeof a == "function" ||
    (Object.prototype.toString.call(a) === "[object Object]" && !wl(a))
  );
}
var Jr = Xe({
  name: "ElDatePicker",
  install: null,
  props: Zr,
  emits: [Ba],
  setup(a, { expose: r, emit: t, slots: l }) {
    (Ta(
      Wa,
      x(() => !a.format),
    ),
      Ta(Tl, Nt(ca(a, "popperOptions"))));
    const s = j();
    r({
      focus: () => {
        var v;
        (v = s.value) == null || v.focus();
      },
      blur: () => {
        var v;
        (v = s.value) == null || v.blur();
      },
      handleOpen: () => {
        var v;
        (v = s.value) == null || v.handleOpen();
      },
      handleClose: () => {
        var v;
        (v = s.value) == null || v.handleClose();
      },
    });
    const n = (v) => {
      t(Ba, v);
    };
    return () =>
      S(
        ns,
        Sa(a, {
          format: a.format ?? (Gn[a.type] || "YYYY-MM-DD"),
          type: a.type,
          ref: s,
          "onUpdate:modelValue": n,
        }),
        {
          default: (v) =>
            S(
              qr,
              Sa({ disabled: a.disabled, editable: a.editable, border: !1 }, v),
              Gr(l) ? l : { default: () => [l] },
            ),
          "range-separator": l["range-separator"],
        },
      );
  },
});
const ql = Mt(Jr),
  Qr = Be({
    ...Kn,
    direction: {
      type: String,
      default: "rtl",
      values: ["ltr", "rtl", "ttb", "btt"],
    },
    resizable: Boolean,
    size: { type: [String, Number], default: "30%" },
    withHeader: { type: Boolean, default: !0 },
    modalFade: { type: Boolean, default: !0 },
    headerAriaLevel: { type: String, default: "2" },
  }),
  Xr = {
    ...zn,
    "resize-start": (a, r) => a instanceof MouseEvent && typeof r == "number",
    resize: (a, r) => a instanceof MouseEvent && typeof r == "number",
    "resize-end": (a, r) => a instanceof MouseEvent && typeof r == "number",
  };
function eo(a, r, t) {
  const { width: l, height: s } = kn(),
    n = x(() => ["ltr", "rtl"].includes(a.direction)),
    v = x(() => (["ltr", "ttb"].includes(a.direction) ? 1 : -1)),
    y = x(() => (n.value ? l.value : s.value)),
    T = x(() => tn(b.value + v.value * p.value, 4, y.value)),
    b = j(0),
    p = j(0),
    R = j(!1),
    O = j(!1);
  let P = [],
    o = [];
  const M = () => {
    var f;
    const _ = (f = r.value) == null ? void 0 : f.closest('[aria-modal="true"]');
    return _ ? (n.value ? _.offsetWidth : _.offsetHeight) : 100;
  };
  Ee(
    () => [a.size, a.resizable],
    () => {
      ((O.value = !1), (b.value = 0), (p.value = 0), g());
    },
  );
  const d = (_) => {
      a.resizable &&
        (O.value || ((b.value = M()), (O.value = !0)),
        (P = [_.pageX, _.pageY]),
        (R.value = !0),
        t("resize-start", _, b.value),
        o.push(mt(window, "mouseup", g), mt(window, "mousemove", k)));
    },
    k = (_) => {
      const { pageX: f, pageY: D } = _,
        B = f - P[0],
        c = D - P[1];
      ((p.value = n.value ? B : c), t("resize", _, T.value));
    },
    g = (_) => {
      R.value &&
        ((P = []),
        (b.value = T.value),
        (p.value = 0),
        (R.value = !1),
        o.forEach((f) => (f == null ? void 0 : f())),
        (o = []),
        _ && t("resize-end", _, b.value));
    },
    u = mt(r, "mousedown", d);
  return (
    Yt(() => {
      (u(), g());
    }),
    {
      size: x(() => (O.value ? `${T.value}px` : ln(a.size))),
      isResizing: R,
      isHorizontal: n,
    }
  );
}
const ao = ["aria-label", "aria-labelledby", "aria-describedby"],
  to = ["id", "aria-level"],
  lo = ["aria-label"],
  no = ["id"];
var so = Xe({
    name: "ElDrawer",
    inheritAttrs: !1,
    __name: "drawer",
    props: Qr,
    emits: Xr,
    setup(a, { expose: r, emit: t }) {
      const l = a,
        s = t,
        n = ot();
      Rn(
        {
          scope: "el-drawer",
          from: "the title slot",
          replacement: "the header slot",
          version: "3.0.0",
          ref: "https://element-plus.org/en-US/component/drawer.html#slots",
        },
        x(() => !!n.title),
      );
      const v = j(),
        y = j(),
        T = j(),
        b = Ze("drawer"),
        { t: p } = la(),
        {
          afterEnter: R,
          afterLeave: O,
          beforeLeave: P,
          visible: o,
          rendered: M,
          titleId: d,
          bodyId: k,
          zIndex: g,
          onModalClick: u,
          onOpenAutoFocus: _,
          onCloseAutoFocus: f,
          onFocusoutPrevented: D,
          onCloseRequested: B,
          handleClose: c,
        } = jn(l, v),
        { isHorizontal: I, size: U, isResizing: te } = eo(l, T, s),
        J = x(() => l.modalPenetrable && !l.modal);
      return (
        r({ handleClose: c }),
        (Q, X) => (
          m(),
          ye(
            Sn,
            {
              to: a.appendTo,
              disabled: a.appendTo !== "body" ? !1 : !a.appendToBody,
            },
            [
              S(
                _l,
                {
                  name: e(b).b("fade"),
                  onAfterEnter: e(R),
                  onAfterLeave: e(O),
                  onBeforeLeave: e(P),
                  persisted: "",
                },
                {
                  default: z(() => [
                    qe(
                      S(
                        e(Un),
                        {
                          mask: a.modal,
                          "overlay-class": [
                            e(b).is("drawer"),
                            a.modalClass ?? "",
                            `${e(b).namespace.value}-modal-drawer`,
                            e(b).is("penetrable", J.value),
                          ],
                          "z-index": e(g),
                          onClick: e(u),
                        },
                        {
                          default: z(() => [
                            S(
                              e(_n),
                              {
                                loop: "",
                                trapped: e(o),
                                "focus-trap-el": v.value,
                                "focus-start-el": y.value,
                                onFocusAfterTrapped: e(_),
                                onFocusAfterReleased: e(f),
                                onFocusoutPrevented: e(D),
                                onReleaseRequested: e(B),
                              },
                              {
                                default: z(() => [
                                  i(
                                    "div",
                                    Sa(
                                      {
                                        ref_key: "drawerRef",
                                        ref: v,
                                        "aria-modal": "true",
                                        "aria-label": a.title || void 0,
                                        "aria-labelledby": a.title
                                          ? void 0
                                          : e(d),
                                        "aria-describedby": e(k),
                                      },
                                      Q.$attrs,
                                      {
                                        class: [
                                          e(b).b(),
                                          a.direction,
                                          e(o) && "open",
                                          e(b).is("dragging", e(te)),
                                        ],
                                        style: {
                                          [e(I) ? "width" : "height"]: e(U),
                                        },
                                        role: "dialog",
                                        onClick:
                                          X[1] ||
                                          (X[1] = ua(() => {}, ["stop"])),
                                      },
                                    ),
                                    [
                                      i(
                                        "span",
                                        {
                                          ref_key: "focusStartRef",
                                          ref: y,
                                          class: F(e(b).e("sr-focus")),
                                          tabindex: "-1",
                                        },
                                        null,
                                        2,
                                      ),
                                      a.withHeader
                                        ? (m(),
                                          $(
                                            "header",
                                            {
                                              key: 0,
                                              class: F([
                                                e(b).e("header"),
                                                a.headerClass,
                                              ]),
                                            },
                                            [
                                              Q.$slots.title
                                                ? we(
                                                    Q.$slots,
                                                    "title",
                                                    { key: 1 },
                                                    () => [
                                                      G(" DEPRECATED SLOT "),
                                                    ],
                                                  )
                                                : we(
                                                    Q.$slots,
                                                    "header",
                                                    {
                                                      key: 0,
                                                      close: e(c),
                                                      titleId: e(d),
                                                      titleClass:
                                                        e(b).e("title"),
                                                    },
                                                    () => [
                                                      i(
                                                        "span",
                                                        {
                                                          id: e(d),
                                                          role: "heading",
                                                          "aria-level":
                                                            a.headerAriaLevel,
                                                          class: F(
                                                            e(b).e("title"),
                                                          ),
                                                        },
                                                        h(a.title),
                                                        11,
                                                        to,
                                                      ),
                                                    ],
                                                  ),
                                              a.showClose
                                                ? (m(),
                                                  $(
                                                    "button",
                                                    {
                                                      key: 2,
                                                      "aria-label":
                                                        e(p)("el.drawer.close"),
                                                      class: F(
                                                        e(b).e("close-btn"),
                                                      ),
                                                      type: "button",
                                                      onClick:
                                                        X[0] ||
                                                        (X[0] = (...ue) =>
                                                          e(c) && e(c)(...ue)),
                                                    },
                                                    [
                                                      S(
                                                        e(Pe),
                                                        {
                                                          class: F(
                                                            e(b).e("close"),
                                                          ),
                                                        },
                                                        {
                                                          default: z(() => [
                                                            S(e(ml)),
                                                          ]),
                                                          _: 1,
                                                        },
                                                        8,
                                                        ["class"],
                                                      ),
                                                    ],
                                                    10,
                                                    lo,
                                                  ))
                                                : G("v-if", !0),
                                            ],
                                            2,
                                          ))
                                        : G("v-if", !0),
                                      e(M)
                                        ? (m(),
                                          $(
                                            "div",
                                            {
                                              key: 1,
                                              id: e(k),
                                              class: F([
                                                e(b).e("body"),
                                                a.bodyClass,
                                              ]),
                                            },
                                            [we(Q.$slots, "default")],
                                            10,
                                            no,
                                          ))
                                        : G("v-if", !0),
                                      Q.$slots.footer
                                        ? (m(),
                                          $(
                                            "div",
                                            {
                                              key: 2,
                                              class: F([
                                                e(b).e("footer"),
                                                a.footerClass,
                                              ]),
                                            },
                                            [we(Q.$slots, "footer")],
                                            2,
                                          ))
                                        : G("v-if", !0),
                                      a.resizable
                                        ? (m(),
                                          $(
                                            "div",
                                            {
                                              key: 3,
                                              ref_key: "draggerRef",
                                              ref: T,
                                              style: tt({ zIndex: e(g) }),
                                              class: F(e(b).e("dragger")),
                                            },
                                            null,
                                            6,
                                          ))
                                        : G("v-if", !0),
                                    ],
                                    16,
                                    ao,
                                  ),
                                ]),
                                _: 3,
                              },
                              8,
                              [
                                "trapped",
                                "focus-trap-el",
                                "focus-start-el",
                                "onFocusAfterTrapped",
                                "onFocusAfterReleased",
                                "onFocusoutPrevented",
                                "onReleaseRequested",
                              ],
                            ),
                          ]),
                          _: 3,
                        },
                        8,
                        ["mask", "overlay-class", "z-index", "onClick"],
                      ),
                      [[da, e(o)]],
                    ),
                  ]),
                  _: 3,
                },
                8,
                ["name", "onAfterEnter", "onAfterLeave", "onBeforeLeave"],
              ),
            ],
            8,
            ["to", "disabled"],
          )
        )
      );
    },
  }),
  ro = so;
const Zl = Mt(ro),
  [oo] = Ln(void 0),
  io = `${oo}/public/sailing-schedules`,
  uo = /^[A-Z]{2}[A-Z0-9]{3}$/;
function co(a, r) {
  return zt("/ports", { q: a, pageSize: 20 }, r);
}
function vo(a, r) {
  return zt("/ports", { q: a, source: "cosco" }, r);
}
function _a(a) {
  return String(
    (a == null ? void 0 : a.locode) ||
      (a == null ? void 0 : a.code) ||
      (a == null ? void 0 : a.id) ||
      "",
  ).toUpperCase();
}
function St(a, r) {
  const t = (r === "zh-CN" && (a.nameZh || a.localName)) || a.name,
    l = a.code || a.locode;
  return l && t !== l ? `${t} (${l})` : t;
}
function el(a, r, t, l) {
  const s = { dateFrom: a.dateFrom, dateTo: a.dateTo, page: r, pageSize: 100 };
  for (const n of ["origin", "destination"]) {
    const v = a[n],
      y = v.coscoCity,
      T = _a(v);
    ((s[n] = uo.test(T) ? T : (y == null ? void 0 : y.name) || v.id),
      !y && !v.id.startsWith("cosco:") && (s[n] = v.id),
      y && ((s[`${n}City`] = y.fullName), (s[`${n}CityUuid`] = y.uuid)));
  }
  return (
    a.directOnly && (s.direct = "true"),
    (l === "refresh" || l === "retry") && (s[l] = "true"),
    zt("/search", s, t)
  );
}
async function zt(a, r, t) {
  const l = await fetch(`${io}${a}?${new URLSearchParams(r)}`, {
    headers: { Accept: "application/json" },
    credentials: "omit",
    signal: t,
  });
  if (!l.ok)
    throw Object.assign(new Error(`Schedule API ${l.status}`), {
      status: l.status,
    });
  const s = await l.json();
  if (!Array.isArray(s == null ? void 0 : s.data))
    throw new Error("Invalid schedule response");
  return s;
}
const fo = { class: "sailing-port-field" },
  mo = ["for"],
  po = { class: "sailing-port-option" },
  ho = { key: 0 },
  go = { class: "sailing-port-empty" },
  bo = {
    __name: "SailingPortField",
    props: lt(
      {
        id: { type: String, required: !0 },
        label: { type: String, required: !0 },
      },
      { modelValue: { default: null }, modelModifiers: {} },
    ),
    emits: ["update:modelValue"],
    setup(a) {
      const r = Et(a, "modelValue"),
        t = x(() => Ml[ta.value]),
        l = j(""),
        s = j(!1),
        n = j(!1),
        v = j([]),
        y = j([]);
      let T;
      const b = x(() => {
        var M;
        if (!l.value) return (M = r.value) != null && M.id ? [r.value] : [];
        const O = new Map();
        for (const d of v.value) O.set(_a(d), d);
        for (const d of y.value) {
          const k = _a(d),
            g = O.get(k);
          O.set(k, g ? { ...g, coscoCity: d.coscoCity } : d);
        }
        const P = l.value.toLowerCase(),
          o = (d) => {
            var g;
            const k = [
              d.name,
              d.localName,
              d.code,
              (g = d.coscoCity) == null ? void 0 : g.fullName,
            ]
              .filter(Boolean)
              .map((u) => u.toLowerCase());
            return k.includes(P) ? 0 : k.some((u) => u.startsWith(P)) ? 1 : 2;
          };
        return [...O.values()].sort((d, k) => o(d) - o(k)).slice(0, 15);
      });
      Dl(() => (T == null ? void 0 : T.abort()));
      function p() {
        (T == null || T.abort(),
          (l.value = ""),
          (s.value = !1),
          (n.value = !1),
          (v.value = []),
          (y.value = []));
      }
      Ee([r, ta], p);
      async function R(O) {
        if ((p(), (l.value = O.trim()), (s.value = !!l.value), !l.value))
          return;
        const P = new AbortController();
        T = P;
        const o = await Promise.allSettled([
          co(l.value, P.signal).then(({ data: M }) => {
            P.signal.aborted ||
              (v.value = M.filter(
                (d) => (d == null ? void 0 : d.id) && d.name,
              ));
          }),
          vo(l.value, P.signal).then(({ data: M }) => {
            P.signal.aborted ||
              (y.value = M.filter(
                (d) => (d == null ? void 0 : d.uuid) && d.name && d.fullName,
              ).map((d) => ({
                id: `cosco:${d.uuid}`,
                name: d.name,
                localName: d.fullName.split(",")[0].trim(),
                country: d.country,
                code: d.locode || d.cityCode,
                locode: d.locode,
                coscoCity: d,
              })));
          }),
        ]);
        P.signal.aborted ||
          ((n.value =
            !v.value.length &&
            !y.value.length &&
            o.some((M) => M.status === "rejected")),
          (s.value = !1));
      }
      return (O, P) => {
        const o = Pe,
          M = Vt,
          d = Tt;
        return (
          m(),
          $("div", fo, [
            i("label", { for: a.id }, h(a.label), 9, mo),
            (m(),
            ye(
              d,
              {
                key: e(ta),
                id: a.id,
                modelValue: r.value,
                "onUpdate:modelValue": P[0] || (P[0] = (k) => (r.value = k)),
                "value-key": "id",
                filterable: "",
                remote: "",
                clearable: "",
                size: "large",
                placeholder: t.value.portPlaceholder,
                loading: s.value && !b.value.length,
                "remote-method": R,
              },
              {
                prefix: z(() => [
                  S(o, null, { default: z(() => [S(e(pl))]), _: 1 }),
                ]),
                empty: z(() => [
                  i(
                    "p",
                    go,
                    h(
                      n.value
                        ? t.value.portError
                        : l.value
                          ? t.value.portEmpty
                          : t.value.portPrompt,
                    ),
                    1,
                  ),
                ]),
                default: z(() => [
                  (m(!0),
                  $(
                    me,
                    null,
                    be(
                      b.value,
                      (k) => (
                        m(),
                        ye(
                          M,
                          { key: k.id, label: e(St)(k, e(ta)), value: k },
                          {
                            default: z(() => [
                              i("span", po, h(e(St)(k, e(ta))), 1),
                              k.country
                                ? (m(), $("small", ho, h(k.country), 1))
                                : G("", !0),
                            ]),
                            _: 2,
                          },
                          1032,
                          ["label", "value"],
                        )
                      ),
                    ),
                    128,
                  )),
                ]),
                _: 1,
              },
              8,
              ["id", "modelValue", "placeholder", "loading"],
            )),
          ])
        );
      };
    },
  },
  al = ja(bo, [["__scopeId", "data-v-45cfb8c7"]]),
  yo = {
    "zh-CN": {
      scheduleDetails: "船期详情",
      itinerary: "航程节点",
      itineraryTime: "离港、到港和业务时限按相关港口当地时间显示。",
      scheduleInfo: "航次信息",
      deadlines: "船期时限",
      routeName: "航线名称",
      cargoType: "货物类型",
      origin: "起运港",
      destination: "目的港",
      departure: "预计离港",
      arrival: "预计到港",
      terminal: "起运码头",
      destinationTerminal: "目的码头",
      terminalName: "中转码头",
      nextVesselVoyage: "接驳船名 / 航次",
      direct: "直达",
      transfer: "中转",
      transferArrival: "中转到港",
      transferDeparture: "中转离港",
      routingUnknown: "运输方式待确认",
      stops: (a) => `${a} 次中转`,
      duration: "航程",
      days: (a) => `${a} 天`,
      reportedWholeDays: "船司公布的整天数",
      waitingTime: "中转等待",
      hours: (a) => `${a} 小时`,
      source: "数据来源",
      carrierSite: (a) => `${a} 官网`,
      manualSource: "人工录入",
      seedSource: "演示数据",
      acquiredAt: "数据获取时间（北京时间）",
      dateOnly: "船司仅公布日期",
      originalDeparture: "原始离港时间",
      originalArrival: "原始到港时间",
      cutoff: "截载时间",
      siCutoff: "SI 截单时间",
      availableTime: "可提货时间",
      terminalRemark: "码头备注",
      portMap: "港口地图",
      portMapAria: (a) => `在 OpenStreetMap 查找 ${a}（新窗口）`,
      addFavorite: "收藏",
      removeFavorite: "取消收藏",
      addCompare: "加入对比",
      removeCompare: "移出对比",
      exportJson: "导出 JSON",
    },
    "en-US": {
      scheduleDetails: "Sailing details",
      itinerary: "Voyage itinerary",
      itineraryTime:
        "Departure, arrival, and cutoff times are shown in local port time.",
      scheduleInfo: "Voyage information",
      deadlines: "Schedule deadlines",
      routeName: "Route name",
      cargoType: "Cargo type",
      origin: "Port of loading",
      destination: "Port of discharge",
      departure: "Est. departure",
      arrival: "Est. arrival",
      terminal: "Loading terminal",
      destinationTerminal: "Discharge terminal",
      terminalName: "Transfer terminal",
      nextVesselVoyage: "Connecting vessel / voyage",
      direct: "Direct",
      transfer: "Transshipment",
      transferArrival: "Transfer arrival",
      transferDeparture: "Transfer departure",
      routingUnknown: "Routing unconfirmed",
      stops: (a) => `${a} ${a === 1 ? "transfer" : "transfers"}`,
      duration: "Transit time",
      days: (a) => `${a} ${a === 1 ? "day" : "days"}`,
      reportedWholeDays: "Whole days as published by the carrier",
      waitingTime: "Transfer wait",
      hours: (a) => `${a} ${a === 1 ? "hour" : "hours"}`,
      source: "Source",
      carrierSite: (a) => `${a} official site`,
      manualSource: "Manual entry",
      seedSource: "Demo data",
      acquiredAt: "Data retrieved (China Standard Time)",
      dateOnly: "Date published without a time",
      originalDeparture: "Original departure",
      originalArrival: "Original arrival",
      cutoff: "Cargo cutoff",
      siCutoff: "SI cutoff",
      availableTime: "Cargo available",
      terminalRemark: "Terminal note",
      portMap: "Port map",
      portMapAria: (a) => `Find ${a} on OpenStreetMap (opens in a new tab)`,
      addFavorite: "Favorite",
      removeFavorite: "Remove favorite",
      addCompare: "Add to comparison",
      removeCompare: "Remove from comparison",
      exportJson: "Export JSON",
    },
  },
  ko = { key: 0, class: "sailing-detail", "data-i18n-ignore": "" },
  _o = { class: "sailing-detail-overview" },
  Co = { class: "sailing-detail-carrier" },
  wo = { key: 0 },
  Do = { class: "sailing-detail-section" },
  So = { class: "sailing-detail-hint" },
  Po = { class: "sailing-detail-itinerary" },
  $o = { class: "sailing-detail-marker", "aria-hidden": "true" },
  Mo = { class: "sailing-detail-stop-heading" },
  Vo = { class: "sailing-detail-stop-role" },
  To = ["href", "aria-label"],
  Oo = { key: 0, class: "sailing-detail-grid" },
  No = { key: 0 },
  Ro = { class: "sailing-detail-section" },
  Yo = { class: "sailing-detail-grid" },
  Eo = { key: 0 },
  xo = { key: 0, class: "sailing-detail-section" },
  Fo = { class: "sailing-detail-grid" },
  Io = { key: 0, class: "sailing-detail-actions", "data-i18n-ignore": "" },
  Fa = "—",
  Ao = {
    __name: "SailingScheduleDetails",
    props: lt(
      {
        schedule: { type: Object, default: null },
        favorite: Boolean,
        comparing: Boolean,
      },
      { modelValue: { type: Boolean, default: !1 }, modelModifiers: {} },
    ),
    emits: lt(["toggle-favorite", "toggle-compare"], ["update:modelValue"]),
    setup(a, { emit: r }) {
      const t = Et(a, "modelValue"),
        l = a,
        s = r,
        n = x(() => yo[ta.value]),
        v = x(() => {
          const g = l.schedule,
            u = n.value;
          return (g == null ? void 0 : g.direct) === !0
            ? u.direct
            : (g == null ? void 0 : g.direct) === !1
              ? Number.isFinite(g.stopCount)
                ? u.stops(g.stopCount)
                : u.transfer
              : u.routingUnknown;
        }),
        y = x(() => {
          const g = l.schedule;
          if (!g) return [];
          const u = n.value,
            _ = Array.isArray(g.routeNodes) ? g.routeNodes : [],
            f = _.find((c) => (c == null ? void 0 : c.type) === "origin"),
            D = _.find((c) => (c == null ? void 0 : c.type) === "destination"),
            B =
              Array.isArray(g.transitPorts) && g.transitPorts.length
                ? g.transitPorts
                : _.filter((c) => (c == null ? void 0 : c.type) === "transit");
          return [
            {
              role: u.origin,
              name: g.originPort || (f == null ? void 0 : f.portName),
              code: g.originPortCode || (f == null ? void 0 : f.portCode),
              fields: [
                p(u.departure, g.etd || R(f), g.etdTimeKnown),
                {
                  label: u.terminal,
                  value: g.terminal || (f == null ? void 0 : f.terminal),
                },
              ],
            },
            ...B.map((c) => ({
              role: u.transfer,
              name: c.portName,
              code: c.portCode,
              fields: [
                p(u.transferArrival, c.arrivalTime || R(c)),
                p(u.transferDeparture, c.departureTime),
                { label: u.terminalName, value: c.terminal },
                {
                  label: u.waitingTime,
                  value: Number.isFinite(c.waitingHours)
                    ? u.hours(c.waitingHours)
                    : "",
                },
                {
                  label: u.nextVesselVoyage,
                  value: O(c.nextVesselName, c.nextVoyageNumber),
                },
              ].filter(({ value: I }) => I),
            })),
            {
              role: u.destination,
              name: g.destinationPort || (D == null ? void 0 : D.portName),
              code: g.destinationPortCode || (D == null ? void 0 : D.portCode),
              fields: [
                p(u.arrival, g.eta || R(D), g.etaTimeKnown),
                {
                  label: u.destinationTerminal,
                  value:
                    g.destinationTerminal || (D == null ? void 0 : D.terminal),
                },
              ],
            },
          ];
        }),
        T = x(() => {
          const g = l.schedule,
            u = n.value;
          if (!g) return [];
          const _ = g.source
            ? g.source !== "OOCL_LIVE_QUERY"
            : g.carrierCode !== "OOCL";
          return [
            p(u.siCutoff, g.siCutOffTime),
            p(u.cutoff, g.cutOffTime, _),
            p(u.availableTime, g.availableTime),
          ];
        }),
        b = x(() => {
          const g = l.schedule;
          if (!g) return [];
          const u = n.value,
            _ = p(u.departure, g.etd, g.etdTimeKnown).value,
            f = p(u.arrival, g.eta, g.etaTimeKnown).value,
            D = p(u.originalDeparture, g.originalEtd, g.etdTimeKnown).value,
            B = p(u.originalArrival, g.originalEta, g.etaTimeKnown).value,
            c = Number.isFinite(g.transitDays)
              ? [
                  u.days(g.transitDays),
                  g.transitDaysBasis ||
                    (g.transitDays === 0 ? u.reportedWholeDays : ""),
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "";
          return [
            { label: u.routeName, value: g.routeName },
            { label: u.cargoType, value: g.cargoNature },
            { label: u.duration, value: c },
            { label: u.source, value: g.sourceDescription || M(g, u) },
            { label: u.acquiredAt, value: d(g.lastUpdated) },
            { label: u.originalDeparture, value: D !== _ ? D : "" },
            { label: u.originalArrival, value: B !== f ? B : "" },
            { label: u.terminalRemark, value: g.terminalRemark },
          ].filter(({ value: I }) => I);
        });
      function p(g, u, _ = !0) {
        if (typeof u != "string" || !/^\d{4}-\d{2}-\d{2}/.test(u))
          return { label: g, value: "" };
        const f = _ === !1 || !/[T ]\d{2}:\d{2}/.test(u);
        return {
          label: g,
          value: u.slice(0, f ? 10 : 16).replace("T", " "),
          dateOnly: f,
        };
      }
      function R(g) {
        return g != null && g.date
          ? g.time
            ? `${g.date}T${g.time}`
            : g.date
          : "";
      }
      function O(g, u) {
        return [g, u].filter(Boolean).join(" / ");
      }
      function P(g, u) {
        return g && u && g !== u ? `${g} (${u})` : g || u;
      }
      function o(g) {
        return `https://www.openstreetmap.org/search?${new URLSearchParams({ query: g })}`;
      }
      function M(g, u) {
        var f;
        if (g.source === "MANUAL") return u.manualSource;
        if (g.source === "SEED") return u.seedSource;
        const _ = g.carrier || g.carrierCode;
        return _ && (f = g.source) != null && f.endsWith("_LIVE_QUERY")
          ? u.carrierSite(_)
          : "";
      }
      function d(g) {
        const u = Date.parse(g);
        return Number.isFinite(u)
          ? new Intl.DateTimeFormat(ta.value, {
              timeZone: "Asia/Shanghai",
              dateStyle: "medium",
              timeStyle: "medium",
              hourCycle: "h23",
            }).format(u)
          : "";
      }
      function k() {
        const g = l.schedule;
        if (!g) return;
        const u = URL.createObjectURL(
            new Blob([JSON.stringify(g, null, 2)], {
              type: "application/json",
            }),
          ),
          _ = document.createElement("a"),
          f = String(g.id || "sailing").replace(/[^\w-]/g, "_");
        ((_.download = `${f}-schedule.json`),
          (_.href = u),
          document.body.appendChild(_),
          _.click(),
          _.remove(),
          window.setTimeout(() => URL.revokeObjectURL(u), 500));
      }
      return (g, u) => {
        const _ = Pe,
          f = Vl,
          D = ga,
          B = Zl;
        return (
          m(),
          ye(
            B,
            {
              modelValue: t.value,
              "onUpdate:modelValue": u[2] || (u[2] = (c) => (t.value = c)),
              title: n.value.scheduleDetails,
              size: "min(100vw, 560px)",
              "append-to-body": "",
              "header-class": "sailing-drawer-header",
              "body-class": "sailing-drawer-body",
              "footer-class": "sailing-drawer-footer",
            },
            {
              footer: z(() => [
                a.schedule
                  ? (m(),
                    $("div", Io, [
                      S(
                        D,
                        {
                          icon: a.favorite ? e(yt) : e(kt),
                          "aria-pressed": a.favorite,
                          onClick:
                            u[0] ||
                            (u[0] = (c) => s("toggle-favorite", a.schedule)),
                        },
                        {
                          default: z(() => [
                            fe(
                              h(
                                a.favorite
                                  ? n.value.removeFavorite
                                  : n.value.addFavorite,
                              ),
                              1,
                            ),
                          ]),
                          _: 1,
                        },
                        8,
                        ["icon", "aria-pressed"],
                      ),
                      S(
                        D,
                        {
                          icon: e(gl),
                          "aria-pressed": a.comparing,
                          onClick:
                            u[1] ||
                            (u[1] = (c) => s("toggle-compare", a.schedule)),
                        },
                        {
                          default: z(() => [
                            fe(
                              h(
                                a.comparing
                                  ? n.value.removeCompare
                                  : n.value.addCompare,
                              ),
                              1,
                            ),
                          ]),
                          _: 1,
                        },
                        8,
                        ["icon", "aria-pressed"],
                      ),
                      S(
                        D,
                        { type: "primary", icon: e(bl), onClick: k },
                        {
                          default: z(() => [fe(h(n.value.exportJson), 1)]),
                          _: 1,
                        },
                        8,
                        ["icon"],
                      ),
                    ]))
                  : G("", !0),
              ]),
              default: z(() => [
                a.schedule
                  ? (m(),
                    $("article", ko, [
                      i("header", _o, [
                        i("div", Co, [
                          S(
                            _,
                            { "aria-hidden": "true" },
                            { default: z(() => [S(e(hl))]), _: 1 },
                          ),
                          i(
                            "span",
                            null,
                            h(
                              a.schedule.carrier ||
                                a.schedule.carrierCode ||
                                Fa,
                            ),
                            1,
                          ),
                          S(
                            f,
                            {
                              type:
                                a.schedule.direct === !0 ? "success" : "info",
                              effect: "plain",
                              round: "",
                            },
                            { default: z(() => [fe(h(v.value), 1)]), _: 1 },
                            8,
                            ["type"],
                          ),
                        ]),
                        i(
                          "h3",
                          null,
                          h(
                            O(a.schedule.vesselName, a.schedule.voyageNumber) ||
                              Fa,
                          ),
                          1,
                        ),
                        a.schedule.serviceName
                          ? (m(), $("p", wo, h(a.schedule.serviceName), 1))
                          : G("", !0),
                      ]),
                      i("section", Do, [
                        i("h3", null, h(n.value.itinerary), 1),
                        i("p", So, h(n.value.itineraryTime), 1),
                        i("ol", Po, [
                          (m(!0),
                          $(
                            me,
                            null,
                            be(
                              y.value,
                              (c, I) => (
                                m(),
                                $(
                                  "li",
                                  { key: I, class: "sailing-detail-stop" },
                                  [
                                    i("span", $o, [
                                      S(_, null, {
                                        default: z(() => [S(e(pl))]),
                                        _: 1,
                                      }),
                                    ]),
                                    i("div", Mo, [
                                      i("div", null, [
                                        i("span", Vo, h(c.role), 1),
                                        i(
                                          "h4",
                                          null,
                                          h(P(c.name, c.code) || Fa),
                                          1,
                                        ),
                                      ]),
                                      c.name || c.code
                                        ? (m(),
                                          $(
                                            "a",
                                            {
                                              key: 0,
                                              class: "sailing-detail-map",
                                              href: o(c.name || c.code),
                                              "aria-label": n.value.portMapAria(
                                                P(c.name, c.code),
                                              ),
                                              target: "_blank",
                                              rel: "noopener noreferrer",
                                            },
                                            h(n.value.portMap),
                                            9,
                                            To,
                                          ))
                                        : G("", !0),
                                    ]),
                                    c.fields.length
                                      ? (m(),
                                        $("dl", Oo, [
                                          (m(!0),
                                          $(
                                            me,
                                            null,
                                            be(
                                              c.fields,
                                              (U) => (
                                                m(),
                                                $("div", { key: U.label }, [
                                                  i("dt", null, h(U.label), 1),
                                                  i("dd", null, [
                                                    fe(
                                                      h(U.value || Fa) + " ",
                                                      1,
                                                    ),
                                                    U.dateOnly && U.value
                                                      ? (m(),
                                                        $(
                                                          "small",
                                                          No,
                                                          h(n.value.dateOnly),
                                                          1,
                                                        ))
                                                      : G("", !0),
                                                  ]),
                                                ])
                                              ),
                                            ),
                                            128,
                                          )),
                                        ]))
                                      : G("", !0),
                                  ],
                                )
                              ),
                            ),
                            128,
                          )),
                        ]),
                      ]),
                      i("section", Ro, [
                        i("h3", null, h(n.value.deadlines), 1),
                        i("dl", Yo, [
                          (m(!0),
                          $(
                            me,
                            null,
                            be(
                              T.value,
                              (c) => (
                                m(),
                                $("div", { key: c.label }, [
                                  i("dt", null, h(c.label), 1),
                                  i("dd", null, [
                                    fe(h(c.value || Fa) + " ", 1),
                                    c.dateOnly && c.value
                                      ? (m(),
                                        $("small", Eo, h(n.value.dateOnly), 1))
                                      : G("", !0),
                                  ]),
                                ])
                              ),
                            ),
                            128,
                          )),
                        ]),
                      ]),
                      b.value.length
                        ? (m(),
                          $("section", xo, [
                            i("h3", null, h(n.value.scheduleInfo), 1),
                            i("dl", Fo, [
                              (m(!0),
                              $(
                                me,
                                null,
                                be(
                                  b.value,
                                  (c) => (
                                    m(),
                                    $("div", { key: c.label }, [
                                      i("dt", null, h(c.label), 1),
                                      i("dd", null, h(c.value), 1),
                                    ])
                                  ),
                                ),
                                128,
                              )),
                            ]),
                          ]))
                        : G("", !0),
                    ]))
                  : G("", !0),
              ]),
              _: 1,
            },
            8,
            ["modelValue", "title"],
          )
        );
      };
    },
  },
  Bo = ja(Ao, [["__scopeId", "data-v-c3553290"]]),
  Gl = {
    "zh-CN": {
      carrier: "船司",
      vesselVoyage: "船名 / 航次",
      route: "航线",
      service: "航线服务",
      origin: "起运港",
      destination: "目的港",
      departure: "预计离港",
      arrival: "预计到港",
      details: "详情",
      localTime: "船期按各港口当地时间显示。",
      direct: "直达",
      transfer: "中转",
      transferCount: (a) => `${a} 次中转`,
      loadingTerminal: "起运码头",
      destinationTerminal: "目的码头",
      cutoff: "截载时间",
      siCutoff: "截单时间",
      transferPorts: "中转港",
      transferArrival: "中转到港时间",
      transferDeparture: "中转离港时间",
      nextVesselVoyage: "接驳船名 / 航次",
      page: (a, r) => `第 ${a} 页，共 ${r} 页`,
      previous: "上一页",
      next: "下一页",
      resultCount: (a) => `${a} 条船期`,
      overviewTotal: "符合条件",
      overviewDirect: "直达航次",
      overviewFastest: "最短航程",
      summary: "航线汇总",
      weeklyDepartures: "每周开航汇总",
      departures: "已公布开航日期",
      weekday: "开航日",
      scheduleCount: "船期数",
      routing: "运输方式",
      unknownRouting: "待确认",
      unknownDate: "日期待确认",
      minDays: "最短航程（天）",
      maxDays: "最长航程（天）",
      days: (a) => `${a} 天`,
      dates: "日期",
      exportExcel: (a) => `导出 Excel（${a} 条）`,
      exportError: "导出失败，请重试。",
      views: ["表格", "卡片", "日历"],
      viewMode: "结果视图",
      sortBy: "排序",
      sortOptions: ["推荐排序", "最早离港", "最早到港", "最短航程", "最少中转"],
      filters: "筛选",
      clearFilters: "清除筛选",
      any: "不限",
      stops: "中转次数",
      stopOptions: ["0 次", "1 次", "2 次及以上"],
      earliestDeparture: "离港日不早于",
      transitDays: "航程",
      transitOptions: ["0–15 天", "16–25 天", "26–35 天", "超过 35 天"],
      terminal: "码头",
      favoritesOnly: "只看收藏",
      noFiltered: "没有符合筛选条件的船期。",
      previousMonth: "上个月",
      nextMonth: "下个月",
      returnMonth: "查询起始月",
      calendarRange: (a, r) => `${a} 至 ${r}`,
      daySailings: (a, r) => `${a} · ${r} 条船期`,
      noDayResults: "这一天没有符合条件的船期。",
      addFavorite: "收藏",
      removeFavorite: "取消收藏",
      addCompare: "加入对比",
      removeCompare: "移除对比",
      compareSelection: (a) => `已选 ${a}/3 条`,
      compareLimit: "最多可对比 3 条船期。",
      compare: "对比船期",
      clearCompare: "清空",
      field: "项目",
      actions: "操作",
      cargoNature: "货物类型",
      availableTime: "可提货时间",
      source: "数据来源",
      dataTime: "数据获取时间（北京时间）",
      transitBasis: "航程依据",
      originCode: "起运港代码",
      destinationCode: "目的港代码",
      vessel: "船名",
      voyage: "航次",
      rowNumber: "船期序号",
      transferOrder: "中转顺序",
      transferPort: "中转港",
      portCode: "港口代码",
      nextVessel: "接驳船名",
      nextVoyage: "接驳航次",
      sheets: ["船期明细", "中转明细", "航线汇总", "每周开航汇总"],
      weekdays: ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
    },
    "en-US": {
      carrier: "Carrier",
      vesselVoyage: "Vessel / Voyage",
      route: "Route",
      service: "Service",
      origin: "Port of loading",
      destination: "Port of discharge",
      departure: "Est. departure",
      arrival: "Est. arrival",
      details: "Details",
      localTime: "Schedule times are local to each port.",
      direct: "Direct",
      transfer: "Transshipment",
      transferCount: (a) =>
        `${a} ${String(a) === "1" ? "transfer" : "transfers"}`,
      loadingTerminal: "Loading terminal",
      destinationTerminal: "Discharge terminal",
      cutoff: "Cargo cutoff",
      siCutoff: "Shipping instructions cutoff",
      transferPorts: "Transshipment ports",
      transferArrival: "Transfer arrival",
      transferDeparture: "Transfer departure",
      nextVesselVoyage: "Connecting vessel / voyage",
      page: (a, r) => `Page ${a} of ${r}`,
      previous: "Previous",
      next: "Next",
      resultCount: (a) => `${a} ${a === 1 ? "sailing" : "sailings"}`,
      overviewTotal: "Matching sailings",
      overviewDirect: "Direct sailings",
      overviewFastest: "Shortest transit",
      summary: "Route summary",
      weeklyDepartures: "Weekly departures",
      departures: "Published departure dates",
      weekday: "Departure day",
      scheduleCount: "Sailings",
      routing: "Routing",
      unknownRouting: "Unconfirmed",
      unknownDate: "Unconfirmed date",
      minDays: "Shortest transit (days)",
      maxDays: "Longest transit (days)",
      days: (a) => `${a} ${String(a) === "1" ? "day" : "days"}`,
      dates: "Dates",
      exportExcel: (a) => `Export Excel (${a})`,
      exportError: "Export failed. Try again.",
      views: ["Table", "Cards", "Calendar"],
      viewMode: "Results view",
      sortBy: "Sort by",
      sortOptions: [
        "Recommended",
        "Earliest departure",
        "Earliest arrival",
        "Shortest transit",
        "Fewest transfers",
      ],
      filters: "Filters",
      clearFilters: "Clear filters",
      any: "Any",
      stops: "Transfers",
      stopOptions: ["0", "1", "2 or more"],
      earliestDeparture: "Departing on or after",
      transitDays: "Transit time",
      transitOptions: [
        "0–15 days",
        "16–25 days",
        "26–35 days",
        "More than 35 days",
      ],
      terminal: "Terminal",
      favoritesOnly: "Favorites only",
      noFiltered: "No sailings match the selected filters.",
      previousMonth: "Previous month",
      nextMonth: "Next month",
      returnMonth: "First search month",
      calendarRange: (a, r) => `${a} to ${r}`,
      daySailings: (a, r) => `${a} · ${r} ${r === 1 ? "sailing" : "sailings"}`,
      noDayResults: "No matching sailings on this date.",
      addFavorite: "Save",
      removeFavorite: "Remove favorite",
      addCompare: "Add to comparison",
      removeCompare: "Remove from comparison",
      compareSelection: (a) => `${a}/3 selected`,
      compareLimit: "Select up to 3 sailings to compare.",
      compare: "Compare sailings",
      clearCompare: "Clear",
      field: "Field",
      actions: "Actions",
      cargoNature: "Cargo type",
      availableTime: "Pickup availability",
      source: "Data source",
      dataTime: "Retrieved (Beijing time)",
      transitBasis: "Transit time basis",
      originCode: "Loading port code",
      destinationCode: "Discharge port code",
      vessel: "Vessel",
      voyage: "Voyage",
      rowNumber: "Sailing number",
      transferOrder: "Transfer sequence",
      transferPort: "Transfer port",
      portCode: "Port code",
      nextVessel: "Connecting vessel",
      nextVoyage: "Connecting voyage",
      sheets: ["Sailings", "Transfers", "Routes", "Weekly departures"],
      weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    },
  },
  Ue = "—";
function Ha(a) {
  if (typeof a != "string" || !/^\d{4}-\d{2}-\d{2}/.test(a)) return "";
  const r = a.slice(0, 10),
    t = new Date(`${r}T00:00:00Z`);
  return Number.isFinite(t.getTime()) && t.toISOString().startsWith(r) ? r : "";
}
function fa(a, r = !0) {
  const t = Ha(a);
  return t
    ? r && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(a)
      ? `${t} ${a.slice(11, 16)}`
      : t
    : "";
}
function ia(a) {
  return a.carrier || a.carrierCode || "";
}
function Ia(a) {
  return [a.vesselName, a.voyageNumber].filter(Boolean).join(" / ");
}
function Ma(a, r) {
  return !a || a === r ? r || a || "" : r ? `${a} (${r})` : a;
}
function ut(a) {
  return a.direct === !0 ? "direct" : a.direct === !1 ? "transfer" : "unknown";
}
function tl() {
  return {
    carriers: [],
    routing: "",
    stops: "",
    departure: "",
    transitDays: "",
    service: "",
    vessel: "",
    terminal: "",
    favorites: !1,
  };
}
function bt(a, r) {
  return !r || (a ?? "").toLowerCase().includes(r);
}
function Lo(a, r, t) {
  const l = r.service.trim().toLowerCase(),
    s = r.vessel.trim().toLowerCase(),
    n = r.terminal.trim().toLowerCase(),
    v = (r.transitDays || "").split("-").map(Number);
  return a.filter((y) =>
    (r.carriers.length && !r.carriers.includes(ia(y))) ||
    (r.routing && ut(y) !== r.routing) ||
    (r.stops &&
      (!Number.isFinite(y.stopCount) ||
        String(Math.min(y.stopCount, 2)) !== r.stops)) ||
    (r.departure && Ha(y.etd) < r.departure) ||
    (r.transitDays &&
      (!Number.isFinite(y.transitDays) ||
        y.transitDays < v[0] ||
        y.transitDays > v[1])) ||
    !bt(y.serviceName || y.routeName, l) ||
    !bt(y.vesselName, s) ||
    (n &&
      ![
        y.terminal,
        y.destinationTerminal,
        ...(y.transitPorts || []).map((b) => b.terminal),
      ].some((b) => bt(b, n)))
      ? !1
      : !r.favorites || t.has(y.id),
  );
}
function Uo(a, r) {
  const t = "9999",
    l = Number.MAX_SAFE_INTEGER,
    s = (b, p) => (b.etd || t).localeCompare(p.etd || t),
    n = (b, p) => (b.eta || t).localeCompare(p.eta || t),
    v = (b, p) => (b.transitDays ?? l) - (p.transitDays ?? l),
    y = (b, p) => (b.stopCount ?? l) - (p.stopCount ?? l),
    T = { arrival: n, transit: v, stops: (b, p) => y(b, p) || v(b, p) };
  return [...a].sort((b, p) => {
    var R;
    return (
      (((R = T[r]) == null ? void 0 : R.call(T, b, p)) ?? 0) ||
      s(b, p) ||
      n(b, p) ||
      ia(b).localeCompare(ia(p)) ||
      String(b.id).localeCompare(String(p.id))
    );
  });
}
function Pt(a, r = !1) {
  const t = new Map();
  for (const l of a) {
    const s = Ha(l.etd),
      n = r && s ? (new Date(`${s}T00:00:00Z`).getUTCDay() + 6) % 7 : -1,
      v = ia(l),
      y = l.serviceName || l.routeName || "",
      T = ut(l),
      b = JSON.stringify([T, n, v, y]),
      p = t.get(b) || {
        key: b,
        routing: T,
        weekday: n,
        carrier: v,
        service: y,
        dates: new Set(),
        count: 0,
        min: null,
        max: null,
      };
    (s && p.dates.add(s),
      (p.count += 1),
      Number.isFinite(l.transitDays) &&
        ((p.min = Math.min(p.min ?? l.transitDays, l.transitDays)),
        (p.max = Math.max(p.max ?? l.transitDays, l.transitDays))),
      t.set(b, p));
  }
  return [...t.values()]
    .map((l) => ({ ...l, dates: [...l.dates].sort() }))
    .sort(
      (l, s) =>
        ll(l.routing) - ll(s.routing) ||
        nl(l.weekday) - nl(s.weekday) ||
        l.carrier.localeCompare(s.carrier) ||
        l.service.localeCompare(s.service),
    );
}
function ll(a) {
  return ["direct", "transfer", "unknown"].indexOf(a);
}
function nl(a) {
  return a === -1 ? 7 : a;
}
const zo = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
function pa(a, r = !0) {
  const t = fa(a, r);
  if (!t) return null;
  const l = t.length > 10,
    s =
      l && /:\d{2}$/.test(a.slice(0, 19)) && a.length >= 19
        ? a.slice(17, 19)
        : "00",
    n = l ? `${t.replace(" ", "T")}:${s}Z` : `${t}T00:00:00Z`,
    v = Date.parse(n) / 864e5 + 25569;
  return Number.isFinite(v)
    ? { t: "n", v, z: l ? "yyyy-mm-dd hh:mm" : "yyyy-mm-dd" }
    : null;
}
function Ko(a) {
  if (!a || !Number.isFinite(Date.parse(a))) return null;
  const r = pa(zo.format(new Date(a)));
  return (r && (r.z = "yyyy-mm-dd hh:mm:ss"), r);
}
function sl(a, r) {
  return { direct: r.direct, transfer: r.transfer, unknown: r.unknownRouting }[
    a
  ];
}
function rl(a) {
  const r = a && typeof a == "object" ? "yyyy-mm-dd hh:mm:ss" : String(a ?? "");
  return Math.max(
    ...r
      .split(
        `
`,
      )
      .map((t) =>
        [...t].reduce((l, s) => l + (s.charCodeAt(0) > 255 ? 2 : 1), 0),
      ),
  );
}
function Qa(a, r, t, l, s) {
  const n = a.utils.aoa_to_sheet([l, ...s]);
  ((n["!cols"] = l.map((v, y) => ({
    wch: Math.min(
      36,
      s.reduce((T, b) => Math.max(T, rl(b[y]) + 2), Math.max(10, rl(v) + 2)),
    ),
  }))),
    (n["!autofilter"] = {
      ref: a.utils.encode_range({
        s: { r: 0, c: 0 },
        e: { r: s.length, c: l.length - 1 },
      }),
    }),
    a.utils.book_append_sheet(r, n, t));
}
function jo(a, r, t) {
  const l = a.utils.book_new(),
    s = [
      t.carrier,
      t.origin,
      t.originCode,
      t.destination,
      t.destinationCode,
      t.vessel,
      t.voyage,
      t.service,
      t.departure,
      t.arrival,
      t.transitDays,
      t.routing,
      t.stops,
      t.loadingTerminal,
      t.destinationTerminal,
      t.cutoff,
      t.siCutoff,
      t.cargoNature,
      t.availableTime,
      t.dataTime,
      t.source,
      t.transferPorts,
      t.transferArrival,
      t.transferDeparture,
      t.nextVesselVoyage,
      t.transitBasis,
    ],
    n = [],
    v = [];
  for (const [b, p] of r.entries()) {
    const R = p.transitPorts || [],
      O = (P) =>
        R.map((o) => fa(o[P])).join(`
`);
    n.push([
      ia(p),
      p.originPort,
      p.originPortCode,
      p.destinationPort,
      p.destinationPortCode,
      p.vesselName,
      p.voyageNumber,
      p.serviceName || p.routeName,
      pa(p.etd, p.etdTimeKnown !== !1),
      pa(p.eta, p.etaTimeKnown !== !1),
      p.transitDays ?? "未提供",
      sl(ut(p), t),
      p.stopCount,
      p.terminal,
      p.destinationTerminal,
      pa(p.cutOffTime, p.source !== "OOCL_LIVE_QUERY"),
      pa(p.siCutOffTime),
      p.cargoNature,
      pa(p.availableTime),
      Ko(p.lastUpdated),
      p.sourceDescription || p.source,
      R.map((P) => Ma(P.portName, P.portCode)).join(" → "),
      O("arrivalTime"),
      O("departureTime"),
      R.map((P) =>
        Ia({ vesselName: P.nextVesselName, voyageNumber: P.nextVoyageNumber }),
      ).join(`
`),
      p.transitDays == null ? null : p.transitDaysBasis,
    ]);
    for (const [P, o] of R.entries())
      v.push([
        b + 1,
        ia(p),
        p.vesselName,
        p.voyageNumber,
        P + 1,
        o.portName,
        o.portCode,
        pa(o.arrivalTime),
        pa(o.departureTime),
        o.nextVesselName,
        o.nextVoyageNumber,
        o.terminal,
      ]);
  }
  (((table) => Qa(a, l, t.sheets[0], table.headers, table.rows))(lpWorkbookTable(s, n)),
    Qa(
      a,
      l,
      t.sheets[1],
      [
        t.rowNumber,
        t.carrier,
        t.vessel,
        t.voyage,
        t.transferOrder,
        t.transferPort,
        t.portCode,
        t.transferArrival,
        t.transferDeparture,
        t.nextVessel,
        t.nextVoyage,
        t.terminal,
      ],
      v,
    ));
  const y = [
      t.routing,
      t.carrier,
      t.service,
      t.scheduleCount,
      t.departures,
      t.minDays,
      t.maxDays,
    ],
    T = (b) => [
      sl(b.routing, t),
      b.carrier,
      b.service,
      b.count,
      b.dates.join(", "),
      b.min,
      b.max,
    ];
  return (
    Qa(a, l, t.sheets[2], lpSummaryHeaders, lpSummaryRows(r).map(lpSummaryCells)),
    Qa(
      a,
      l,
      t.sheets[3],
      [t.weekday, ...y],
      Pt(r, !0).map((b) => [t.weekdays[b.weekday] || t.unknownDate, ...T(b)]),
    ),
    l
  );
}
const Wo = ["aria-label"],
  Ho = { class: "calendar-top" },
  qo = { class: "calendar-navigation" },
  Zo = { class: "calendar-grid" },
  Go = ["disabled", "aria-label", "aria-pressed", "onClick"],
  Jo = { key: 0, class: "day-count" },
  Qo = {
    __name: "SailingScheduleCalendar",
    props: lt(
      {
        rows: { type: Array, required: !0 },
        departureDate: { type: String, required: !0 },
        dateTo: { type: String, required: !0 },
      },
      { modelValue: { type: String, required: !0 }, modelModifiers: {} },
    ),
    emits: ["update:modelValue"],
    setup(a) {
      const r = a,
        t = Et(a, "modelValue"),
        l = x(() => Gl[ta.value]),
        s = x(() => (t.value || r.departureDate).slice(0, 7)),
        n = x(() => new Date(`${s.value}-01T00:00:00Z`)),
        v = x(() =>
          new Intl.DateTimeFormat(ta.value, {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          }).format(n.value),
        ),
        y = x(() => s.value > r.departureDate.slice(0, 7)),
        T = x(() => s.value < r.dateTo.slice(0, 7)),
        b = x(() => {
          const O = new Map();
          for (const P of r.rows) {
            const o = Ha(P.etd);
            o && O.set(o, (O.get(o) || 0) + 1);
          }
          return O;
        }),
        p = x(() => {
          const O = n.value,
            P = (O.getUTCDay() + 6) % 7,
            o = new Date(O);
          o.setUTCMonth(O.getUTCMonth() + 1, 0);
          const M = o.getUTCDate(),
            d = Date.parse(r.departureDate),
            k = Date.parse(r.dateTo);
          return Array.from({ length: Math.ceil((P + M) / 7) * 7 }, (g, u) => {
            const _ = new Date(O),
              f = _.setUTCDate(1 - P + u),
              D = _.toISOString().split("T")[0];
            return {
              date: D,
              number: _.getUTCDate(),
              count: b.value.get(D) || 0,
              enabled: f >= d && f <= k,
            };
          });
        });
      function R(O) {
        const P = new Date(n.value);
        P.setUTCMonth(P.getUTCMonth() + O);
        const o = P.toISOString().slice(0, 10);
        t.value = o < r.departureDate ? r.departureDate : o;
      }
      return (O, P) => {
        const o = ga;
        return (
          m(),
          $(
            "section",
            { class: "departure-calendar", "aria-label": l.value.views[2] },
            [
              i("header", Ho, [
                i("div", null, [
                  i("h3", null, h(v.value), 1),
                  i(
                    "p",
                    null,
                    h(l.value.calendarRange(a.departureDate, a.dateTo)),
                    1,
                  ),
                ]),
                i("div", qo, [
                  S(
                    o,
                    {
                      icon: e(Aa),
                      "aria-label": l.value.previousMonth,
                      disabled: !y.value,
                      onClick: P[0] || (P[0] = (M) => R(-1)),
                    },
                    null,
                    8,
                    ["icon", "aria-label", "disabled"],
                  ),
                  S(
                    o,
                    {
                      disabled: !y.value && t.value === a.departureDate,
                      onClick:
                        P[1] || (P[1] = (M) => (t.value = a.departureDate)),
                    },
                    { default: z(() => [fe(h(l.value.returnMonth), 1)]), _: 1 },
                    8,
                    ["disabled"],
                  ),
                  S(
                    o,
                    {
                      icon: e(Ca),
                      "aria-label": l.value.nextMonth,
                      disabled: !T.value,
                      onClick: P[2] || (P[2] = (M) => R(1)),
                    },
                    null,
                    8,
                    ["icon", "aria-label", "disabled"],
                  ),
                ]),
              ]),
              i("div", Zo, [
                (m(!0),
                $(
                  me,
                  null,
                  be(
                    l.value.weekdays,
                    (M) => (
                      m(),
                      $("span", { key: M, class: "calendar-weekday" }, h(M), 1)
                    ),
                  ),
                  128,
                )),
                (m(!0),
                $(
                  me,
                  null,
                  be(
                    p.value,
                    (M) => (
                      m(),
                      $(
                        "button",
                        {
                          key: M.date,
                          type: "button",
                          disabled: !M.enabled,
                          "aria-label": l.value.daySailings(M.date, M.count),
                          "aria-pressed": t.value === M.date,
                          class: F({
                            "has-sailings": M.count,
                            "outside-month": !M.date.startsWith(s.value),
                          }),
                          onClick: (d) => (t.value = M.date),
                        },
                        [
                          i("span", null, h(M.number), 1),
                          M.count
                            ? (m(), $("strong", Jo, h(M.count), 1))
                            : G("", !0),
                        ],
                        10,
                        Go,
                      )
                    ),
                  ),
                  128,
                )),
              ]),
            ],
            8,
            Wo,
          )
        );
      };
    },
  },
  Xo = ja(Qo, [["__scopeId", "data-v-1047cb01"]]),
  ei = { class: "schedule-results-content" },
  ai = { class: "schedule-metrics" },
  ti = { class: "results-tools" },
  li = { class: "tool-actions" },
  ni = { key: 0, class: "filter-count" },
  si = { key: 0, class: "active-filter-row" },
  ri = { key: 1, class: "schedule-alert", role: "alert" },
  oi = { key: 2, class: "route-summary" },
  ii = ["aria-label"],
  ui = { class: "schedule-table summary-table" },
  di = { scope: "col" },
  ci = { scope: "col" },
  vi = { scope: "col" },
  fi = { scope: "col" },
  mi = { scope: "col" },
  pi = { key: 0 },
  hi = { key: 0 },
  gi = { key: 3, class: "schedule-filter-empty" },
  bi = { class: "time-note" },
  yi = { key: 1, class: "calendar-day-heading" },
  ki = { key: 2, class: "schedule-filter-empty" },
  _i = ["aria-label"],
  Ci = { class: "schedule-table details-table" },
  wi = { scope: "col" },
  Di = { scope: "col" },
  Si = { scope: "col" },
  Pi = { scope: "col" },
  $i = { scope: "col" },
  Mi = { scope: "col" },
  Vi = { scope: "col" },
  Ti = { key: 0, class: "voyage-code" },
  Oi = { class: "route-codes" },
  Ni = { key: 0 },
  Ri = { class: "date-value" },
  Yi = { class: "date-value" },
  Ei = { key: 0 },
  xi = { class: "row-actions" },
  Fi = { key: 4, class: "schedule-cards" },
  Ii = { class: "schedule-card-head" },
  Ai = { key: 0, class: "schedule-service" },
  Bi = { class: "card-route" },
  Li = { class: "schedule-card-footer" },
  Ui = { class: "card-transit" },
  zi = { class: "row-actions" },
  Ki = ["aria-label"],
  ji = { key: 5, class: "comparison-tray" },
  Wi = { class: "comparison-selection" },
  Hi = { class: "tool-actions" },
  qi = { class: "filter-fields" },
  Zi = { for: "schedule-filter-carriers" },
  Gi = { for: "schedule-filter-mode" },
  Ji = { for: "schedule-filter-stops" },
  Qi = { for: "schedule-filter-departure" },
  Xi = { for: "schedule-filter-transit" },
  eu = { for: "schedule-filter-service" },
  au = { for: "schedule-filter-vessel" },
  tu = { for: "schedule-filter-terminal" },
  lu = { class: "filter-footer" },
  nu = ["aria-label"],
  su = { class: "schedule-table compare-table" },
  ru = { scope: "col" },
  ou = { scope: "row" },
  ol = "logisticsplus-schedule-favorites",
  iu = {
    __name: "SailingScheduleResults",
    props: {
      rows: { type: Array, required: !0 },
      loading: { type: Boolean, default: !1 },
      departureDate: { type: String, required: !0 },
      dateTo: { type: String, required: !0 },
      resetKey: { type: [String, Number], default: 0 },
    },
    emits: ["details"],
    setup(a, { expose: r, emit: t }) {
      const l = a,
        s = t,
        n = x(() => Gl[ta.value]),
        v = x(() => new Intl.NumberFormat(ta.value)),
        y = ["table", "cards", "calendar"],
        T = [nn, sn, $t],
        b = ["recommended", "departure", "arrival", "transit", "stops"],
        p = ["0-15", "16-25", "26-35", "36-Infinity"],
        R = [
          { key: "cargoNature", label: "cargoNature" },
          { key: "cutOffTime", label: "cutoff", date: !0 },
          { key: "siCutOffTime", label: "siCutoff", date: !0 },
          { key: "availableTime", label: "availableTime", date: !0 },
          { key: "terminal", label: "loadingTerminal" },
          { key: "destinationTerminal", label: "destinationTerminal" },
        ],
        O = j("table"),
        P = j("recommended"),
        o = j(tl()),
        M = j(l.departureDate),
        d = j(1),
        k = x(() => (O.value === "table" ? 20 : 12)),
        g = j(!1),
        u = j(!1),
        _ = j(!1),
        f = j(!1);
      Sl(() => {
        ((_.value = !1), (f.value = !1));
      });
      const D = j(V()),
        B = j([]),
        c = x(() => [...new Set(l.rows.map(ia).filter(Boolean))].sort()),
        I = x(() => Uo(Lo(l.rows, o.value, D.value), P.value)),
        U = x(() => Pt(I.value, !0)),
        te = x(() => I.value.filter((Z) => Z.direct === !0).length),
        J = x(() =>
          I.value.reduce(
            (Z, K) =>
              Number.isFinite(K.transitDays)
                ? Math.min(Z ?? K.transitDays, K.transitDays)
                : Z,
            null,
          ),
        ),
        Q = x(
          () =>
            Object.values(o.value).filter((Z) =>
              Array.isArray(Z) ? Z.length : Z,
            ).length,
        ),
        X = x(() =>
          O.value === "calendar"
            ? I.value.filter((Z) => Ha(Z.etd) === M.value)
            : I.value,
        ),
        ue = x(() => Math.max(1, Math.ceil(X.value.length / k.value))),
        ve = x(() => X.value.slice((d.value - 1) * k.value, d.value * k.value)),
        ke = x(() => R.filter((Z) => X.value.some((K) => !!K[Z.key]))),
        ee = x(() => {
          if (!B.value.length) return [];
          const Z = new Map(l.rows.map((K) => [K.id, K]));
          return B.value.map((K) => Z.get(K.id) || K);
        }),
        Y = x(() =>
          [
            { label: n.value.carrier, value: ia },
            {
              label: n.value.service,
              value: (K) => K.serviceName || K.routeName,
            },
            { label: n.value.vesselVoyage, value: Ia },
            {
              label: n.value.origin,
              value: (K) => Ma(K.originPort, K.originPortCode),
            },
            {
              label: n.value.destination,
              value: (K) => Ma(K.destinationPort, K.destinationPortCode),
            },
            {
              label: n.value.departure,
              value: (K) => fa(K.etd, K.etdTimeKnown !== !1),
            },
            {
              label: n.value.arrival,
              value: (K) => fa(K.eta, K.etaTimeKnown !== !1),
            },
            { label: n.value.routing, value: De },
            {
              label: n.value.transitDays,
              value: (K) =>
                Number.isFinite(K.transitDays) ? xe(K.transitDays) : "",
            },
            {
              label: n.value.transferPorts,
              value: (K) =>
                (K.transitPorts || [])
                  .map((Se) => Ma(Se.portName, Se.portCode))
                  .join(" → "),
            },
            ...R.map((K) => ({
              label: n.value[K.label],
              value: (Se) => Je(Se, K),
            })),
          ].filter((K) => ee.value.some((Se) => K.value(Se))),
        );
      (Ee(
        [O, P, o, M],
        () => {
          d.value = 1;
        },
        { deep: !0 },
      ),
        Ee(ue, (Z) => {
          d.value = Math.min(d.value, Z);
        }),
        Ee(
          () => l.resetKey,
          () => {
            (le(), he(), (u.value = !1), (M.value = l.departureDate));
          },
        ),
        Ee(
          () => l.departureDate,
          (Z) => {
            M.value = Z;
          },
        ));
      function le() {
        o.value = tl();
      }
      function V() {
        try {
          const Z = JSON.parse(localStorage.getItem(ol) || "[]");
          return new Set(Array.isArray(Z) ? Z : []);
        } catch {
          return new Set();
        }
      }
      function L(Z) {
        return !!(Z != null && Z.id && D.value.has(Z.id));
      }
      function E(Z) {
        return !!(Z != null && Z.id && B.value.some((K) => K.id === Z.id));
      }
      function W(Z) {
        return L(Z) ? n.value.removeFavorite : n.value.addFavorite;
      }
      function ne(Z) {
        return E(Z) ? n.value.removeCompare : n.value.addCompare;
      }
      function pe(Z) {
        if (Z != null && Z.id) {
          L(Z) ? D.value.delete(Z.id) : D.value.add(Z.id);
          try {
            localStorage.setItem(ol, JSON.stringify([...D.value]));
          } catch {}
        }
      }
      function re(Z) {
        Z != null &&
          Z.id &&
          (E(Z)
            ? ((B.value = B.value.filter((K) => K.id !== Z.id)),
              B.value.length || (f.value = !1))
            : B.value.length < 3
              ? B.value.push(Z)
              : qn.warning(n.value.compareLimit));
      }
      function he() {
        ((B.value = []), (f.value = !1));
      }
      function ge(Z) {
        return {
          direct: n.value.direct,
          transfer: n.value.transfer,
          unknown: n.value.unknownRouting,
        }[Z];
      }
      function De(Z) {
        return Z.direct === !1 &&
          Number.isInteger(Z.stopCount) &&
          Z.stopCount > 0
          ? n.value.transferCount(v.value.format(Z.stopCount))
          : ge(ut(Z));
      }
      function xe(Z) {
        return Number.isFinite(Z) ? n.value.days(v.value.format(Z)) : Ue;
      }
      function ea(Z) {
        return Z.min !== Z.max
          ? n.value.days(`${v.value.format(Z.min)}–${v.value.format(Z.max)}`)
          : xe(Z.min);
      }
      function Je(Z, K) {
        return K.date
          ? fa(
              Z[K.key],
              K.key !== "cutOffTime" || Z.source !== "OOCL_LIVE_QUERY",
            )
          : Z[K.key];
      }
      async function We() {
        if (g.value || !I.value.length) return;
        const Z = I.value,
          K = n.value,
          Se = `LogisticsPlus-schedules-${l.departureDate}.xlsx`;
        ((g.value = !0), (u.value = !1));
        try {
          const Ke = await Pn(() => import("./xlsx-D_0l8YDs.js"), []),
            je = jo(Ke, Z, K);
          Ke.writeFile(je, Se, { compression: !0 });
        } catch {
          u.value = !0;
        } finally {
          g.value = !1;
        }
      }
      return (
        r({
          isFavorite: L,
          isComparing: E,
          toggleFavorite: pe,
          toggleCompare: re,
        }),
        (Z, K) => {
          const Se = Pe,
            Ke = Wn,
            je = Hn,
            Fe = Vt,
            aa = Tt,
            Oe = ga,
            ae = Vl,
            ce = ql,
            $e = ha,
            Te = yl,
            Re = Zl;
          return (
            m(),
            $("div", ei, [
              i("dl", ai, [
                i("div", null, [
                  i("dt", null, h(n.value.overviewTotal), 1),
                  i("dd", null, h(v.value.format(I.value.length)), 1),
                ]),
                i("div", null, [
                  i("dt", null, h(n.value.overviewDirect), 1),
                  i("dd", null, h(v.value.format(te.value)), 1),
                ]),
                i("div", null, [
                  i("dt", null, h(n.value.overviewFastest), 1),
                  i("dd", null, h(xe(J.value)), 1),
                ]),
              ]),
              i("div", ti, [
                S(
                  je,
                  {
                    modelValue: O.value,
                    "onUpdate:modelValue":
                      K[0] || (K[0] = (w) => (O.value = w)),
                    "aria-label": n.value.viewMode,
                  },
                  {
                    default: z(() => [
                      (m(),
                      $(
                        me,
                        null,
                        be(y, (w, ie) =>
                          S(
                            Ke,
                            { key: w, value: w },
                            {
                              default: z(() => [
                                S(
                                  Se,
                                  null,
                                  {
                                    default: z(() => [(m(), ye(Va(T[ie])))]),
                                    _: 2,
                                  },
                                  1024,
                                ),
                                fe(" " + h(n.value.views[ie]), 1),
                              ]),
                              _: 2,
                            },
                            1032,
                            ["value"],
                          ),
                        ),
                        64,
                      )),
                    ]),
                    _: 1,
                  },
                  8,
                  ["modelValue", "aria-label"],
                ),
                i("div", li, [
                  S(
                    aa,
                    {
                      modelValue: P.value,
                      "onUpdate:modelValue":
                        K[1] || (K[1] = (w) => (P.value = w)),
                      class: "sort-select",
                      "aria-label": n.value.sortBy,
                    },
                    {
                      default: z(() => [
                        (m(),
                        $(
                          me,
                          null,
                          be(b, (w, ie) =>
                            S(
                              Fe,
                              {
                                key: w,
                                label: n.value.sortOptions[ie],
                                value: w,
                              },
                              null,
                              8,
                              ["label", "value"],
                            ),
                          ),
                          64,
                        )),
                      ]),
                      _: 1,
                    },
                    8,
                    ["modelValue", "aria-label"],
                  ),
                  S(
                    Oe,
                    {
                      icon: e(rn),
                      type: Q.value ? "primary" : void 0,
                      plain: "",
                      onClick: K[2] || (K[2] = (w) => (_.value = !0)),
                    },
                    {
                      default: z(() => [
                        fe(h(n.value.filters), 1),
                        Q.value
                          ? (m(), $("span", ni, h(Q.value), 1))
                          : G("", !0),
                      ]),
                      _: 1,
                    },
                    8,
                    ["icon", "type"],
                  ),
                  S(
                    Oe,
                    {
                      icon: e(bl),
                      disabled: !I.value.length,
                      loading: g.value,
                      onClick: We,
                    },
                    {
                      default: z(() => [
                        fe(h(n.value.exportExcel(I.value.length)), 1),
                      ]),
                      _: 1,
                    },
                    8,
                    ["icon", "disabled", "loading"],
                  ),
                ]),
              ]),
              Q.value
                ? (m(),
                  $("p", si, [
                    i("span", null, h(n.value.resultCount(I.value.length)), 1),
                    S(
                      Oe,
                      { link: "", type: "primary", onClick: le },
                      {
                        default: z(() => [fe(h(n.value.clearFilters), 1)]),
                        _: 1,
                      },
                    ),
                  ]))
                : G("", !0),
              u.value
                ? (m(), $("p", ri, h(n.value.exportError), 1))
                : G("", !0),
              I.value.length ? lpRenderSummary(I.value, s) : G("", !0),
              !I.value.length && !a.loading
                ? (m(),
                  $("div", gi, [
                    i("p", null, h(n.value.noFiltered), 1),
                    Q.value
                      ? (m(),
                        ye(
                          Oe,
                          { key: 0, icon: e(ml), onClick: le },
                          {
                            default: z(() => [fe(h(n.value.clearFilters), 1)]),
                            _: 1,
                          },
                          8,
                          ["icon"],
                        ))
                      : G("", !0),
                  ]))
                : (m(),
                  $(
                    me,
                    { key: 4 },
                    [
                      i("p", bi, h(n.value.localTime), 1),
                      O.value === "calendar"
                        ? (m(),
                          ye(
                            Xo,
                            {
                              key: 0,
                              modelValue: M.value,
                              "onUpdate:modelValue":
                                K[3] || (K[3] = (w) => (M.value = w)),
                              rows: I.value,
                              "departure-date": a.departureDate,
                              "date-to": a.dateTo,
                            },
                            null,
                            8,
                            ["modelValue", "rows", "departure-date", "date-to"],
                          ))
                        : G("", !0),
                      O.value === "calendar"
                        ? (m(),
                          $(
                            "h3",
                            yi,
                            h(n.value.daySailings(M.value, X.value.length)),
                            1,
                          ))
                        : G("", !0),
                      O.value === "calendar" && !X.value.length
                        ? (m(), $("p", ki, h(n.value.noDayResults), 1))
                        : G("", !0),
                      O.value === "table" && ve.value.length
                        ? (m(),
                          $(
                            "div",
                            {
                              key: 3,
                              class: "schedule-scroll",
                              role: "region",
                              tabindex: "0",
                              "aria-label": n.value.views[0],
                            },
                            [
                              i("table", Ci, [
                                i("thead", null, [
                                  i("tr", null, [
                                    i("th", wi, h(n.value.carrier), 1),
                                    i("th", Di, h(n.value.vesselVoyage), 1),
                                    i("th", Si, h(n.value.route), 1),
                                    i("th", Pi, h(n.value.departure), 1),
                                    i("th", $i, h(n.value.arrival), 1),
                                    i("th", Mi, h(n.value.transitDays), 1),
                                    (m(!0),
                                    $(
                                      me,
                                      null,
                                      be(
                                        ke.value,
                                        (w) => (
                                          m(),
                                          $(
                                            "th",
                                            { key: w.key, scope: "col" },
                                            h(n.value[w.label]),
                                            1,
                                          )
                                        ),
                                      ),
                                      128,
                                    )),
                                    i("th", Vi, h(n.value.actions), 1),
                                  ]),
                                ]),
                                i("tbody", null, [
                                  (m(!0),
                                  $(
                                    me,
                                    null,
                                    be(
                                      ve.value,
                                      (w) => (
                                        m(),
                                        $(
                                          "tr",
                                          {
                                            key: w.id,
                                            class: F({ "is-compared": E(w) }),
                                          },
                                          [
                                            i("td", null, [
                                              i(
                                                "strong",
                                                null,
                                                h(e(ia)(w) || e(Ue)),
                                                1,
                                              ),
                                            ]),
                                            i("td", null, [
                                              i(
                                                "strong",
                                                null,
                                                h(w.vesselName || e(Ue)),
                                                1,
                                              ),
                                              w.voyageNumber
                                                ? (m(),
                                                  $(
                                                    "small",
                                                    Ti,
                                                    h(w.voyageNumber),
                                                    1,
                                                  ))
                                                : G("", !0),
                                            ]),
                                            i("td", null, [
                                              i(
                                                "span",
                                                Oi,
                                                h(
                                                  w.originPortCode ||
                                                    w.originPort ||
                                                    e(Ue),
                                                ) +
                                                  " → " +
                                                  h(
                                                    w.destinationPortCode ||
                                                      w.destinationPort ||
                                                      e(Ue),
                                                  ),
                                                1,
                                              ),
                                              w.serviceName || w.routeName
                                                ? (m(),
                                                  $(
                                                    "small",
                                                    Ni,
                                                    h(
                                                      w.serviceName ||
                                                        w.routeName,
                                                    ),
                                                    1,
                                                  ))
                                                : G("", !0),
                                            ]),
                                            i(
                                              "td",
                                              Ri,
                                              h(
                                                e(fa)(
                                                  w.etd,
                                                  w.etdTimeKnown !== !1,
                                                ) || e(Ue),
                                              ),
                                              1,
                                            ),
                                            i(
                                              "td",
                                              Yi,
                                              h(
                                                e(fa)(
                                                  w.eta,
                                                  w.etaTimeKnown !== !1,
                                                ) || e(Ue),
                                              ),
                                              1,
                                            ),
                                            i("td", null, [
                                              S(
                                                ae,
                                                {
                                                  size: "small",
                                                  type:
                                                    w.direct === !0
                                                      ? "success"
                                                      : "info",
                                                  effect: "plain",
                                                },
                                                {
                                                  default: z(() => [
                                                    fe(h(De(w)), 1),
                                                  ]),
                                                  _: 2,
                                                },
                                                1032,
                                                ["type"],
                                              ),
                                              Number.isFinite(w.transitDays)
                                                ? (m(),
                                                  $(
                                                    "small",
                                                    Ei,
                                                    h(xe(w.transitDays)),
                                                    1,
                                                  ))
                                                : G("", !0),
                                            ]),
                                            (m(!0),
                                            $(
                                              me,
                                              null,
                                              be(
                                                ke.value,
                                                (ie) => (
                                                  m(),
                                                  $(
                                                    "td",
                                                    { key: ie.key },
                                                    h(Je(w, ie) || e(Ue)),
                                                    1,
                                                  )
                                                ),
                                              ),
                                              128,
                                            )),
                                            i("td", null, [
                                              i("div", xi, [
                                                S(
                                                  Oe,
                                                  {
                                                    link: "",
                                                    type: "primary",
                                                    onClick: (ie) =>
                                                      s("details", w),
                                                  },
                                                  {
                                                    default: z(() => [
                                                      fe(h(n.value.details), 1),
                                                    ]),
                                                    _: 1,
                                                  },
                                                  8,
                                                  ["onClick"],
                                                ),
                                                S(
                                                  Oe,
                                                  {
                                                    icon: L(w) ? e(yt) : e(kt),
                                                    type: L(w)
                                                      ? "primary"
                                                      : void 0,
                                                    text: "",
                                                    title: W(w),
                                                    "aria-label": W(w),
                                                    "aria-pressed": L(w),
                                                    onClick: (ie) => pe(w),
                                                  },
                                                  null,
                                                  8,
                                                  [
                                                    "icon",
                                                    "type",
                                                    "title",
                                                    "aria-label",
                                                    "aria-pressed",
                                                    "onClick",
                                                  ],
                                                ),
                                                S(
                                                  Oe,
                                                  {
                                                    icon: e(ft),
                                                    type: E(w)
                                                      ? "primary"
                                                      : void 0,
                                                    text: "",
                                                    title: ne(w),
                                                    "aria-label": ne(w),
                                                    "aria-pressed": E(w),
                                                    onClick: (ie) => re(w),
                                                  },
                                                  null,
                                                  8,
                                                  [
                                                    "icon",
                                                    "type",
                                                    "title",
                                                    "aria-label",
                                                    "aria-pressed",
                                                    "onClick",
                                                  ],
                                                ),
                                              ]),
                                            ]),
                                          ],
                                          2,
                                        )
                                      ),
                                    ),
                                    128,
                                  )),
                                ]),
                              ]),
                            ],
                            8,
                            _i,
                          ))
                        : O.value !== "table" && ve.value.length
                          ? (m(),
                            $("div", Fi, [
                              (m(!0),
                              $(
                                me,
                                null,
                                be(
                                  ve.value,
                                  (w) => (
                                    m(),
                                    $(
                                      "article",
                                      {
                                        key: w.id,
                                        class: F([
                                          "schedule-card",
                                          { "is-compared": E(w) },
                                        ]),
                                      },
                                      [
                                        i("div", Ii, [
                                          i(
                                            "span",
                                            null,
                                            h(e(ia)(w) || e(Ue)),
                                            1,
                                          ),
                                          S(
                                            ae,
                                            {
                                              size: "small",
                                              type:
                                                w.direct === !0
                                                  ? "success"
                                                  : "info",
                                              effect: "plain",
                                            },
                                            {
                                              default: z(() => [
                                                fe(h(De(w)), 1),
                                              ]),
                                              _: 2,
                                            },
                                            1032,
                                            ["type"],
                                          ),
                                        ]),
                                        i("h3", null, h(e(Ia)(w) || e(Ue)), 1),
                                        w.serviceName || w.routeName
                                          ? (m(),
                                            $(
                                              "p",
                                              Ai,
                                              h(w.serviceName || w.routeName),
                                              1,
                                            ))
                                          : G("", !0),
                                        i("div", Bi, [
                                          i("div", null, [
                                            i(
                                              "strong",
                                              null,
                                              h(
                                                e(Ma)(
                                                  w.originPort,
                                                  w.originPortCode,
                                                ) || e(Ue),
                                              ),
                                              1,
                                            ),
                                            i(
                                              "small",
                                              null,
                                              h(n.value.departure),
                                              1,
                                            ),
                                            i(
                                              "time",
                                              null,
                                              h(
                                                e(fa)(
                                                  w.etd,
                                                  w.etdTimeKnown !== !1,
                                                ) || e(Ue),
                                              ),
                                              1,
                                            ),
                                          ]),
                                          S(
                                            Se,
                                            { "aria-hidden": "true" },
                                            {
                                              default: z(() => [S(e(Ca))]),
                                              _: 1,
                                            },
                                          ),
                                          i("div", null, [
                                            i(
                                              "strong",
                                              null,
                                              h(
                                                e(Ma)(
                                                  w.destinationPort,
                                                  w.destinationPortCode,
                                                ) || e(Ue),
                                              ),
                                              1,
                                            ),
                                            i(
                                              "small",
                                              null,
                                              h(n.value.arrival),
                                              1,
                                            ),
                                            i(
                                              "time",
                                              null,
                                              h(
                                                e(fa)(
                                                  w.eta,
                                                  w.etaTimeKnown !== !1,
                                                ) || e(Ue),
                                              ),
                                              1,
                                            ),
                                          ]),
                                        ]),
                                        i("div", Li, [
                                          i("span", Ui, [
                                            fe(h(n.value.transitDays) + " ", 1),
                                            i(
                                              "strong",
                                              null,
                                              h(xe(w.transitDays)),
                                              1,
                                            ),
                                          ]),
                                          i("div", zi, [
                                            S(
                                              Oe,
                                              {
                                                icon: L(w) ? e(yt) : e(kt),
                                                type: L(w) ? "primary" : void 0,
                                                text: "",
                                                title: W(w),
                                                "aria-label": W(w),
                                                "aria-pressed": L(w),
                                                onClick: (ie) => pe(w),
                                              },
                                              null,
                                              8,
                                              [
                                                "icon",
                                                "type",
                                                "title",
                                                "aria-label",
                                                "aria-pressed",
                                                "onClick",
                                              ],
                                            ),
                                            S(
                                              Oe,
                                              {
                                                icon: e(ft),
                                                type: E(w) ? "primary" : void 0,
                                                text: "",
                                                title: ne(w),
                                                "aria-label": ne(w),
                                                "aria-pressed": E(w),
                                                onClick: (ie) => re(w),
                                              },
                                              null,
                                              8,
                                              [
                                                "icon",
                                                "type",
                                                "title",
                                                "aria-label",
                                                "aria-pressed",
                                                "onClick",
                                              ],
                                            ),
                                            S(
                                              Oe,
                                              {
                                                link: "",
                                                type: "primary",
                                                onClick: (ie) =>
                                                  s("details", w),
                                              },
                                              {
                                                default: z(() => [
                                                  fe(h(n.value.details), 1),
                                                ]),
                                                _: 1,
                                              },
                                              8,
                                              ["onClick"],
                                            ),
                                          ]),
                                        ]),
                                      ],
                                      2,
                                    )
                                  ),
                                ),
                                128,
                              )),
                            ]))
                          : G("", !0),
                      ue.value > 1
                        ? (m(),
                          $(
                            "nav",
                            {
                              key: 5,
                              class: "results-pagination",
                              "aria-label": n.value.viewMode,
                            },
                            [
                              S(
                                Oe,
                                {
                                  icon: e(Aa),
                                  "aria-label": n.value.previous,
                                  disabled: d.value <= 1,
                                  onClick:
                                    K[4] || (K[4] = (w) => (d.value -= 1)),
                                },
                                {
                                  default: z(() => [
                                    fe(h(n.value.previous), 1),
                                  ]),
                                  _: 1,
                                },
                                8,
                                ["icon", "aria-label", "disabled"],
                              ),
                              i(
                                "span",
                                null,
                                h(n.value.page(d.value, ue.value)),
                                1,
                              ),
                              S(
                                Oe,
                                {
                                  "aria-label": n.value.next,
                                  disabled: d.value >= ue.value,
                                  onClick:
                                    K[5] || (K[5] = (w) => (d.value += 1)),
                                },
                                {
                                  default: z(() => [
                                    fe(h(n.value.next) + " ", 1),
                                    S(Se, null, {
                                      default: z(() => [S(e(Ca))]),
                                      _: 1,
                                    }),
                                  ]),
                                  _: 1,
                                },
                                8,
                                ["aria-label", "disabled"],
                              ),
                            ],
                            8,
                            Ki,
                          ))
                        : G("", !0),
                    ],
                    64,
                  )),
              ee.value.length
                ? (m(),
                  $("div", ji, [
                    i(
                      "strong",
                      null,
                      h(n.value.compareSelection(ee.value.length)),
                      1,
                    ),
                    i("div", Wi, [
                      (m(!0),
                      $(
                        me,
                        null,
                        be(
                          ee.value,
                          (w) => (
                            m(),
                            ye(
                              ae,
                              {
                                key: w.id,
                                closable: "",
                                effect: "plain",
                                onClose: (ie) => re(w),
                              },
                              {
                                default: z(() => [
                                  fe(
                                    h(
                                      [e(ia)(w), e(Ia)(w)]
                                        .filter(Boolean)
                                        .join(" · ") || e(Ue),
                                    ),
                                    1,
                                  ),
                                ]),
                                _: 2,
                              },
                              1032,
                              ["onClose"],
                            )
                          ),
                        ),
                        128,
                      )),
                    ]),
                    i("div", Hi, [
                      S(
                        Oe,
                        { onClick: he },
                        {
                          default: z(() => [fe(h(n.value.clearCompare), 1)]),
                          _: 1,
                        },
                      ),
                      S(
                        Oe,
                        {
                          type: "primary",
                          icon: e(ft),
                          onClick: K[6] || (K[6] = (w) => (f.value = !0)),
                        },
                        { default: z(() => [fe(h(n.value.compare), 1)]), _: 1 },
                        8,
                        ["icon"],
                      ),
                    ]),
                  ]))
                : G("", !0),
              S(
                Re,
                {
                  modelValue: _.value,
                  "onUpdate:modelValue":
                    K[16] || (K[16] = (w) => (_.value = w)),
                  title: n.value.filters,
                  size: "min(440px, 100%)",
                  "append-to-body": "",
                },
                {
                  footer: z(() => [
                    i("div", lu, [
                      i(
                        "span",
                        null,
                        h(n.value.resultCount(I.value.length)),
                        1,
                      ),
                      S(
                        Oe,
                        { disabled: !Q.value, onClick: le },
                        {
                          default: z(() => [fe(h(n.value.clearFilters), 1)]),
                          _: 1,
                        },
                        8,
                        ["disabled"],
                      ),
                    ]),
                  ]),
                  default: z(() => [
                    i("div", qi, [
                      i("label", Zi, h(n.value.carrier), 1),
                      S(
                        aa,
                        {
                          id: "schedule-filter-carriers",
                          modelValue: o.value.carriers,
                          "onUpdate:modelValue":
                            K[7] || (K[7] = (w) => (o.value.carriers = w)),
                          multiple: "",
                          filterable: "",
                          clearable: "",
                          "collapse-tags": "",
                          "collapse-tags-tooltip": "",
                          placeholder: n.value.any,
                        },
                        {
                          default: z(() => [
                            (m(!0),
                            $(
                              me,
                              null,
                              be(
                                c.value,
                                (w) => (
                                  m(),
                                  ye(
                                    Fe,
                                    { key: w, label: w, value: w },
                                    null,
                                    8,
                                    ["label", "value"],
                                  )
                                ),
                              ),
                              128,
                            )),
                          ]),
                          _: 1,
                        },
                        8,
                        ["modelValue", "placeholder"],
                      ),
                      i("label", Gi, h(n.value.routing), 1),
                      S(
                        aa,
                        {
                          id: "schedule-filter-mode",
                          modelValue: o.value.routing,
                          "onUpdate:modelValue":
                            K[8] || (K[8] = (w) => (o.value.routing = w)),
                          clearable: "",
                          placeholder: n.value.any,
                        },
                        {
                          default: z(() => [
                            (m(),
                            $(
                              me,
                              null,
                              be(["direct", "transfer", "unknown"], (w) =>
                                S(
                                  Fe,
                                  { key: w, label: ge(w), value: w },
                                  null,
                                  8,
                                  ["label", "value"],
                                ),
                              ),
                              64,
                            )),
                          ]),
                          _: 1,
                        },
                        8,
                        ["modelValue", "placeholder"],
                      ),
                      i("label", Ji, h(n.value.stops), 1),
                      S(
                        aa,
                        {
                          id: "schedule-filter-stops",
                          modelValue: o.value.stops,
                          "onUpdate:modelValue":
                            K[9] || (K[9] = (w) => (o.value.stops = w)),
                          clearable: "",
                          placeholder: n.value.any,
                        },
                        {
                          default: z(() => [
                            (m(!0),
                            $(
                              me,
                              null,
                              be(
                                n.value.stopOptions,
                                (w, ie) => (
                                  m(),
                                  ye(
                                    Fe,
                                    { key: w, label: w, value: String(ie) },
                                    null,
                                    8,
                                    ["label", "value"],
                                  )
                                ),
                              ),
                              128,
                            )),
                          ]),
                          _: 1,
                        },
                        8,
                        ["modelValue", "placeholder"],
                      ),
                      i("label", Qi, h(n.value.earliestDeparture), 1),
                      S(
                        ce,
                        {
                          id: "schedule-filter-departure",
                          modelValue: o.value.departure,
                          "onUpdate:modelValue":
                            K[10] || (K[10] = (w) => (o.value.departure = w)),
                          type: "date",
                          "value-format": "YYYY-MM-DD",
                          format: "YYYY-MM-DD",
                          placeholder: n.value.any,
                        },
                        null,
                        8,
                        ["modelValue", "placeholder"],
                      ),
                      i("label", Xi, h(n.value.transitDays), 1),
                      S(
                        aa,
                        {
                          id: "schedule-filter-transit",
                          modelValue: o.value.transitDays,
                          "onUpdate:modelValue":
                            K[11] || (K[11] = (w) => (o.value.transitDays = w)),
                          clearable: "",
                          placeholder: n.value.any,
                        },
                        {
                          default: z(() => [
                            (m(),
                            $(
                              me,
                              null,
                              be(p, (w, ie) =>
                                S(
                                  Fe,
                                  {
                                    key: w,
                                    label: n.value.transitOptions[ie],
                                    value: w,
                                  },
                                  null,
                                  8,
                                  ["label", "value"],
                                ),
                              ),
                              64,
                            )),
                          ]),
                          _: 1,
                        },
                        8,
                        ["modelValue", "placeholder"],
                      ),
                      i("label", eu, h(n.value.service), 1),
                      S(
                        $e,
                        {
                          id: "schedule-filter-service",
                          modelValue: o.value.service,
                          "onUpdate:modelValue":
                            K[12] || (K[12] = (w) => (o.value.service = w)),
                          clearable: "",
                        },
                        null,
                        8,
                        ["modelValue"],
                      ),
                      i("label", au, h(n.value.vessel), 1),
                      S(
                        $e,
                        {
                          id: "schedule-filter-vessel",
                          modelValue: o.value.vessel,
                          "onUpdate:modelValue":
                            K[13] || (K[13] = (w) => (o.value.vessel = w)),
                          clearable: "",
                        },
                        null,
                        8,
                        ["modelValue"],
                      ),
                      i("label", tu, h(n.value.terminal), 1),
                      S(
                        $e,
                        {
                          id: "schedule-filter-terminal",
                          modelValue: o.value.terminal,
                          "onUpdate:modelValue":
                            K[14] || (K[14] = (w) => (o.value.terminal = w)),
                          clearable: "",
                        },
                        null,
                        8,
                        ["modelValue"],
                      ),
                      S(
                        Te,
                        {
                          modelValue: o.value.favorites,
                          "onUpdate:modelValue":
                            K[15] || (K[15] = (w) => (o.value.favorites = w)),
                        },
                        {
                          default: z(() => [fe(h(n.value.favoritesOnly), 1)]),
                          _: 1,
                        },
                        8,
                        ["modelValue"],
                      ),
                    ]),
                  ]),
                  _: 1,
                },
                8,
                ["modelValue", "title"],
              ),
              S(
                Re,
                {
                  modelValue: f.value,
                  "onUpdate:modelValue":
                    K[17] || (K[17] = (w) => (f.value = w)),
                  title: n.value.compare,
                  size: "min(960px, 100%)",
                  "append-to-body": "",
                },
                {
                  default: z(() => [
                    i(
                      "div",
                      {
                        class: "schedule-scroll",
                        role: "region",
                        tabindex: "0",
                        "aria-label": n.value.compare,
                      },
                      [
                        i("table", su, [
                          i("thead", null, [
                            i("tr", null, [
                              i("th", ru, h(n.value.field), 1),
                              (m(!0),
                              $(
                                me,
                                null,
                                be(
                                  ee.value,
                                  (w) => (
                                    m(),
                                    $(
                                      "th",
                                      { key: w.id, scope: "col" },
                                      h(e(Ia)(w) || e(ia)(w) || e(Ue)),
                                      1,
                                    )
                                  ),
                                ),
                                128,
                              )),
                            ]),
                          ]),
                          i("tbody", null, [
                            (m(!0),
                            $(
                              me,
                              null,
                              be(
                                Y.value,
                                (w) => (
                                  m(),
                                  $("tr", { key: w.label }, [
                                    i("th", ou, h(w.label), 1),
                                    (m(!0),
                                    $(
                                      me,
                                      null,
                                      be(
                                        ee.value,
                                        (ie) => (
                                          m(),
                                          $(
                                            "td",
                                            { key: ie.id },
                                            h(w.value(ie) || e(Ue)),
                                            1,
                                          )
                                        ),
                                      ),
                                      128,
                                    )),
                                  ])
                                ),
                              ),
                              128,
                            )),
                          ]),
                        ]),
                      ],
                      8,
                      nu,
                    ),
                  ]),
                  _: 1,
                },
                8,
                ["modelValue", "title"],
              ),
            ])
          );
        }
      );
    },
  },
  uu = ja(iu, [["__scopeId", "data-v-a9abe4db"]]),
  du = { key: 0, class: "sailing-header" },
  cu = { class: "sailing-header-content" },
  vu = ["aria-label"],
  fu = { href: "/" },
  mu = { href: "/workbenches" },
  pu = { class: "sailing-page-heading" },
  hu = { class: "sailing-heading-copy" },
  gu = { class: "sailing-heading-icon", "aria-hidden": "true" },
  bu = { key: 0, class: "sailing-refresh" },
  yu = { key: 0 },
  ku = { class: "sailing-fields" },
  _u = { class: "sailing-field sailing-from" },
  Cu = { for: "sailing-from" },
  wu = { class: "sailing-field sailing-to" },
  Du = { for: "sailing-to" },
  Su = { class: "sailing-search-actions" },
  Pu = { class: "sailing-search-options" },
  $u = { class: "sailing-range" },
  Mu = { for: "sailing-range" },
  Vu = { key: 0, class: "sailing-field-error", role: "alert" },
  Tu = ["aria-label"],
  Ou = ["disabled", "onClick"],
  Nu = ["aria-busy"],
  Ru = { class: "sailing-results-heading" },
  Yu = { id: "sailing-results-heading" },
  Eu = { key: 0, class: "sailing-route-line" },
  xu = { key: 0, class: "sailing-count" },
  Fu = { key: 0, class: "sailing-note sailing-note--error", role: "alert" },
  Iu = { key: 1, class: "sailing-note sailing-note--progress", role: "status" },
  Au = { key: 2, class: "sailing-note sailing-note--warning", role: "status" },
  Bu = { key: 3, class: "sailing-providers" },
  Lu = { class: "sailing-provider-body" },
  Uu = { class: "sailing-provider-grid" },
  zu = ["data-status"],
  Ku = { key: 0 },
  ju = { key: 4, class: "sailing-extra-routes" },
  Wu = { key: 0 },
  Hu = { key: 1 },
  qu = { key: 6, class: "sailing-empty" },
  il = 864e5,
  ul = 24e4,
  dl = "logisticsplus-sailing-schedule-recent",
  Zu = Object.assign(
    { name: "SailingSchedulesPage", inheritAttrs: !1 },
    {
      __name: "SailingSchedulesPage",
      props: { contentOnly: Boolean },
      setup(a) {
        const r = a,
          t = x(() => Ml[ta.value]);
        r.contentOnly || Bn(() => t.value.title);
        const l = {
            CMA: "CMA CGM",
            HAPAG: "Hapag-Lloyd",
            EMC: "Evergreen",
            YML: "Yang Ming",
          },
          s = j(null),
          n = j(null),
          v = j(4),
          y = j(ee()),
          T = j(le(y.value, 28)),
          b = j(!1),
          p = j(xe()),
          R = j(""),
          O = j(""),
          P = j(null),
          o = j(!1),
          M = j([]),
          d = j([]),
          k = j(0),
          g = j(0),
          u = j(!1),
          _ = j(!1),
          f = j(null),
          D = x(() =>
            f.value
              ? new Intl.DateTimeFormat(ta.value, {
                  hour: "numeric",
                  minute: "numeric",
                  second: "numeric",
                }).format(f.value)
              : "",
          ),
          B = x(() =>
            d.value.some((ae) => ["unavailable", "error"].includes(ae.status)),
          ),
          c = x(() => d.value.flatMap((ae) => ae.alternateLoading || [])),
          I = x(() => d.value.flatMap((ae) => ae.inlandRail || [])),
          U = j(null),
          te = j(!1),
          J = j(null),
          Q = x(
            () =>
              M.value.find((ae) => {
                var ce;
                return ae.id === ((ce = J.value) == null ? void 0 : ce.id);
              }) ?? J.value,
          );
        Sl(() => {
          te.value = !1;
        });
        let X,
          ue,
          ve = 0,
          ke = 0;
        Dl(Oe);
        function ee() {
          return new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Shanghai",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(new Date());
        }
        function Y(ae) {
          return Date.parse(`${ae}T00:00:00Z`);
        }
        function le(ae, ce) {
          const $e = Y(ae);
          return Number.isFinite($e)
            ? new Date($e + (ce - 1) * il).toISOString().slice(0, 10)
            : "";
        }
        function V(ae) {
          ((y.value = ae),
            typeof v.value == "number" && (T.value = le(ae, v.value * 7)));
        }
        function L(ae) {
          ((T.value = ae), (v.value = "custom"));
        }
        function E(ae) {
          ((v.value = ae),
            typeof ae == "number" && (T.value = le(y.value, ae * 7)));
        }
        function W() {
          (([s.value, n.value] = [n.value, s.value]), (R.value = ""));
        }
        function ne(ae) {
          return St(ae, ta.value);
        }
        function pe(ae) {
          return ae ? String(ae).slice(0, 10) : "—";
        }
        function re(ae) {
          return [ae.vessel, ae.voyage].filter(Boolean).join(" / ") || "—";
        }
        function he(ae) {
          return l[ae] || ae;
        }
        function ge(ae) {
          return [
            ...new Set(
              (ae.noticeCodes || [])
                .map((ce) => t.value.notices[ce])
                .filter(Boolean),
            ),
          ];
        }
        function De(ae) {
          return `${_a(ae.origin)}:${_a(ae.destination)}`;
        }
        function xe() {
          try {
            const ae = JSON.parse(localStorage.getItem(dl) || "[]");
            if (Array.isArray(ae))
              return ae
                .filter((ce) => {
                  var $e, Te;
                  return (
                    (($e = ce == null ? void 0 : ce.origin) == null
                      ? void 0
                      : $e.id) &&
                    ((Te = ce == null ? void 0 : ce.destination) == null
                      ? void 0
                      : Te.id)
                  );
                })
                .slice(0, 8);
          } catch {}
          return [];
        }
        function ea(ae) {
          p.value = [ae, ...p.value.filter((ce) => De(ce) !== De(ae))].slice(
            0,
            8,
          );
          try {
            localStorage.setItem(dl, JSON.stringify(p.value));
          } catch {}
        }
        function Je(ae) {
          ((s.value = ae.origin),
            (n.value = ae.destination),
            (b.value = !!ae.directOnly),
            (y.value = ee()),
            E(4),
            Z());
        }
        function We(ae) {
          ((J.value = ae), (te.value = !0));
        }
        function Z() {
          var $e, Te;
          if (
            ((R.value = ""),
            !(($e = s.value) != null && $e.id) ||
              !((Te = n.value) != null && Te.id))
          ) {
            R.value = "selectPorts";
            return;
          }
          if (_a(s.value) === _a(n.value)) {
            R.value = "distinctPorts";
            return;
          }
          const ae = K(y.value, T.value);
          if (!Number.isInteger(ae) || ae < 1 || ae > 70) {
            R.value = "dateRange";
            return;
          }
          const ce = {
            origin: s.value,
            destination: n.value,
            dateFrom: y.value,
            dateTo: T.value,
            directOnly: b.value,
          };
          Se(ce);
        }
        function K(ae, ce) {
          return (Y(ce) - Y(ae)) / il + 1;
        }
        function Se(ae, ce) {
          (Oe(),
            ce ||
              ((P.value = ae),
              (o.value = !1),
              (M.value = []),
              (d.value = []),
              (k.value = 0),
              (f.value = null),
              g.value++,
              (te.value = !1)),
            (ve = Date.now() + Math.ceil(K(ae.dateFrom, ae.dateTo) / 28) * ul),
            (ke = 0),
            (_.value = !1),
            je(ae, { action: ce, rememberSearch: !ce }));
        }
        function Ke() {
          ((ve = Date.now() + ul), (ke = 0), je(P.value));
        }
        async function je(
          ae,
          { background: ce = !1, action: $e, rememberSearch: Te = !1 } = {},
        ) {
          var ie;
          (Oe(), (O.value = ""), ce || (u.value = !0));
          const Re = new AbortController();
          X = Re;
          const w = Re.signal;
          try {
            const Ne = await el(ae, 1, w, $e);
            if (w.aborted) return;
            ((d.value = Ne.providers || []),
              (k.value =
                ((ie = Ne.pagination) == null ? void 0 : ie.total) ??
                Ne.data.length),
              (!o.value || !Ne.done || k.value <= Ne.data.length) &&
                (M.value = Ne.data),
              (o.value = !0),
              Te && ea(ae));
            const Ve = await Fe(ae, Ne, w);
            if (w.aborted) return;
            ((M.value = Ve),
              (f.value = new Date()),
              (ke = 0),
              (_.value = !1),
              Ne.done === !1 && aa(ae));
          } catch (Ne) {
            if (w.aborted) return;
            ce && ++ke < 3 && Ne.status !== 429
              ? aa(ae)
              : ((_.value = !1),
                (O.value =
                  Ne.status === 429
                    ? "rateLimited"
                    : o.value
                      ? "partialError"
                      : "searchError"));
          } finally {
            w.aborted || (u.value = !1);
          }
        }
        async function Fe(ae, ce, $e) {
          var ie, Ne, Ve;
          const Te =
            ((ie = ce.pagination) == null ? void 0 : ie.total) ??
            ce.data.length;
          if (ce.done === !1 || ce.data.length >= Te) return ce.data;
          const Re = (Ne = ce.pagination) == null ? void 0 : Ne.totalPages;
          if (!Number.isInteger(Re) || Re < 2 || Re > 100)
            throw new Error("Invalid schedule pagination");
          const w = new Map(ce.data.map((He) => [He.id, He]));
          for (let He = 2; He <= Re; He++) {
            const na = await el(ae, He, $e);
            if (
              na.done === !1 ||
              ((Ve = na.pagination) == null ? void 0 : Ve.total) !== Te
            )
              throw new Error("Schedule snapshot changed");
            for (const Le of na.data) w.set(Le.id, Le);
          }
          if (w.size !== Te) throw new Error("Schedule snapshot is incomplete");
          return [...w.values()];
        }
        function aa(ae) {
          if (Date.now() >= ve) {
            ((_.value = !1), (O.value = "partialError"));
            return;
          }
          ((_.value = !0),
            (ue = window.setTimeout(
              () => void je(ae, { background: !0 }),
              6e3,
            )));
        }
        function Oe() {
          (window.clearTimeout(ue), X == null || X.abort());
        }
        return (ae, ce) => {
          const $e = Pe,
            Te = ga,
            Re = ql,
            w = Vt,
            ie = Tt,
            Ne = yl,
            Ve = Fn,
            He = xn,
            na = dn;
          return (
            m(),
            ye(
              na,
              { locale: e($n) },
              {
                default: z(() => {
                  var Le, N;
                  return [
                    i(
                      "div",
                      {
                        class: F([
                          "sailing-page",
                          { "is-embedded": a.contentOnly },
                        ]),
                        "data-i18n-ignore": "",
                      },
                      [
                        a.contentOnly
                          ? G("", !0)
                          : (m(),
                            $("header", du, [
                              i("div", cu, [
                                S(An, { href: "/", compact: "" }),
                                i(
                                  "nav",
                                  {
                                    class: "sailing-nav",
                                    "aria-label": t.value.navigation,
                                  },
                                  [
                                    i("a", fu, h(t.value.home), 1),
                                    i("a", mu, h(t.value.workbenches), 1),
                                    S(In),
                                  ],
                                  8,
                                  vu,
                                ),
                              ]),
                            ])),
                        (m(),
                        ye(
                          Va(a.contentOnly ? "section" : "main"),
                          { class: "sailing-main" },
                          {
                            default: z(() => [
                              i("div", pu, [
                                i("div", hu, [
                                  i("span", gu, [
                                    S($e, null, {
                                      default: z(() => [S(e(hl))]),
                                      _: 1,
                                    }),
                                  ]),
                                  i("div", null, [
                                    i("h1", null, h(t.value.title), 1),
                                    i("p", null, h(t.value.description), 1),
                                  ]),
                                ]),
                                P.value
                                  ? (m(),
                                    $("div", bu, [
                                      D.value
                                        ? (m(),
                                          $(
                                            "small",
                                            yu,
                                            h(t.value.lastUpdated(D.value)),
                                            1,
                                          ))
                                        : G("", !0),
                                      S(
                                        Te,
                                        {
                                          icon: e(on),
                                          disabled: u.value || _.value,
                                          onClick:
                                            ce[0] ||
                                            (ce[0] = (A) =>
                                              Se(P.value, "refresh")),
                                        },
                                        {
                                          default: z(() => [
                                            fe(h(t.value.refresh), 1),
                                          ]),
                                          _: 1,
                                        },
                                        8,
                                        ["icon", "disabled"],
                                      ),
                                    ]))
                                  : G("", !0),
                              ]),
                              i(
                                "form",
                                {
                                  class: "sailing-panel sailing-search",
                                  novalidate: "",
                                  onSubmit: ua(Z, ["prevent"]),
                                },
                                [
                                  i("div", ku, [
                                    S(
                                      al,
                                      {
                                        id: "sailing-origin",
                                        modelValue: s.value,
                                        "onUpdate:modelValue":
                                          ce[1] ||
                                          (ce[1] = (A) => (s.value = A)),
                                        class: "sailing-origin",
                                        label: t.value.origin,
                                      },
                                      null,
                                      8,
                                      ["modelValue", "label"],
                                    ),
                                    S(
                                      Te,
                                      {
                                        class: "sailing-swap",
                                        icon: e(gl),
                                        "aria-label": t.value.swapPorts,
                                        title: t.value.swapPorts,
                                        onClick: W,
                                      },
                                      null,
                                      8,
                                      ["icon", "aria-label", "title"],
                                    ),
                                    S(
                                      al,
                                      {
                                        id: "sailing-destination",
                                        modelValue: n.value,
                                        "onUpdate:modelValue":
                                          ce[2] ||
                                          (ce[2] = (A) => (n.value = A)),
                                        class: "sailing-destination",
                                        label: t.value.destination,
                                      },
                                      null,
                                      8,
                                      ["modelValue", "label"],
                                    ),
                                    i("div", _u, [
                                      i("label", Cu, h(t.value.dateFrom), 1),
                                      S(
                                        Re,
                                        {
                                          id: "sailing-from",
                                          "model-value": y.value,
                                          type: "date",
                                          size: "large",
                                          format: "YYYY-MM-DD",
                                          "value-format": "YYYY-MM-DD",
                                          clearable: !1,
                                          "onUpdate:modelValue": V,
                                        },
                                        null,
                                        8,
                                        ["model-value"],
                                      ),
                                    ]),
                                    i("div", wu, [
                                      i("label", Du, h(t.value.dateTo), 1),
                                      S(
                                        Re,
                                        {
                                          id: "sailing-to",
                                          "model-value": T.value,
                                          type: "date",
                                          size: "large",
                                          format: "YYYY-MM-DD",
                                          "value-format": "YYYY-MM-DD",
                                          clearable: !1,
                                          "onUpdate:modelValue": L,
                                        },
                                        null,
                                        8,
                                        ["model-value"],
                                      ),
                                    ]),
                                  ]),
                                  i("div", Su, [
                                    i("div", Pu, [
                                      i("div", $u, [
                                        i(
                                          "label",
                                          Mu,
                                          h(t.value.datePreset),
                                          1,
                                        ),
                                        S(
                                          ie,
                                          {
                                            id: "sailing-range",
                                            "model-value": v.value,
                                            "onUpdate:modelValue": E,
                                          },
                                          {
                                            default: z(() => [
                                              (m(),
                                              $(
                                                me,
                                                null,
                                                be(10, (A) =>
                                                  S(
                                                    w,
                                                    {
                                                      key: A,
                                                      label: t.value.weeks(A),
                                                      value: A,
                                                    },
                                                    null,
                                                    8,
                                                    ["label", "value"],
                                                  ),
                                                ),
                                                64,
                                              )),
                                              S(
                                                w,
                                                {
                                                  label: t.value.customRange,
                                                  value: "custom",
                                                },
                                                null,
                                                8,
                                                ["label"],
                                              ),
                                            ]),
                                            _: 1,
                                          },
                                          8,
                                          ["model-value"],
                                        ),
                                      ]),
                                      S(
                                        Ne,
                                        {
                                          modelValue: b.value,
                                          "onUpdate:modelValue":
                                            ce[3] ||
                                            (ce[3] = (A) => (b.value = A)),
                                        },
                                        {
                                          default: z(() => [
                                            fe(h(t.value.directOnly), 1),
                                          ]),
                                          _: 1,
                                        },
                                        8,
                                        ["modelValue"],
                                      ),
                                    ]),
                                    S(
                                      Te,
                                      {
                                        type: "primary",
                                        "native-type": "submit",
                                        size: "large",
                                        icon: e(un),
                                        loading: u.value,
                                      },
                                      {
                                        default: z(() => [
                                          fe(h(t.value.search), 1),
                                        ]),
                                        _: 1,
                                      },
                                      8,
                                      ["icon", "loading"],
                                    ),
                                  ]),
                                  R.value
                                    ? (m(), $("p", Vu, h(t.value[R.value]), 1))
                                    : G("", !0),
                                ],
                                32,
                              ),
                              p.value.length
                                ? (m(),
                                  $(
                                    "section",
                                    {
                                      key: 0,
                                      class: "sailing-recent",
                                      "aria-label": t.value.recent,
                                    },
                                    [
                                      i("h2", null, [
                                        S($e, null, {
                                          default: z(() => [S(e(vl))]),
                                          _: 1,
                                        }),
                                        fe(h(t.value.recent), 1),
                                      ]),
                                      (m(!0),
                                      $(
                                        me,
                                        null,
                                        be(
                                          p.value,
                                          (A) => (
                                            m(),
                                            $(
                                              "button",
                                              {
                                                key: De(A),
                                                type: "button",
                                                disabled: u.value,
                                                onClick: (C) => Je(A),
                                              },
                                              [
                                                fe(h(ne(A.origin)) + " ", 1),
                                                S($e, null, {
                                                  default: z(() => [S(e(Kt))]),
                                                  _: 1,
                                                }),
                                                fe(
                                                  " " + h(ne(A.destination)),
                                                  1,
                                                ),
                                              ],
                                              8,
                                              Ou,
                                            )
                                          ),
                                        ),
                                        128,
                                      )),
                                    ],
                                    8,
                                    Tu,
                                  ))
                                : G("", !0),
                              i(
                                "section",
                                {
                                  class: "sailing-panel sailing-results",
                                  "aria-labelledby": "sailing-results-heading",
                                  "aria-busy": u.value,
                                },
                                [
                                  i("header", Ru, [
                                    i("div", null, [
                                      i("h2", Yu, h(t.value.results), 1),
                                      P.value
                                        ? (m(),
                                          $("div", Eu, [
                                            i("span", null, [
                                              fe(
                                                h(ne(P.value.origin)) + " ",
                                                1,
                                              ),
                                              S($e, null, {
                                                default: z(() => [S(e(Kt))]),
                                                _: 1,
                                              }),
                                              fe(
                                                " " +
                                                  h(ne(P.value.destination)),
                                                1,
                                              ),
                                            ]),
                                            i(
                                              "time",
                                              null,
                                              h(P.value.dateFrom) +
                                                " – " +
                                                h(P.value.dateTo),
                                              1,
                                            ),
                                          ]))
                                        : G("", !0),
                                    ]),
                                    o.value && (k.value || !_.value)
                                      ? (m(),
                                        $(
                                          "span",
                                          xu,
                                          h(t.value.resultCount(k.value)),
                                          1,
                                        ))
                                      : G("", !0),
                                  ]),
                                  O.value
                                    ? (m(),
                                      $("div", Fu, [
                                        fe(h(t.value[O.value]) + " ", 1),
                                        O.value === "partialError"
                                          ? (m(),
                                            ye(
                                              Te,
                                              {
                                                key: 0,
                                                link: "",
                                                type: "primary",
                                                onClick: Ke,
                                              },
                                              {
                                                default: z(() => [
                                                  fe(
                                                    h(t.value.retryPartial),
                                                    1,
                                                  ),
                                                ]),
                                                _: 1,
                                              },
                                            ))
                                          : G("", !0),
                                      ]))
                                    : u.value || _.value
                                      ? (m(), $("p", Iu, h(t.value.loading), 1))
                                      : B.value
                                        ? (m(),
                                          $("div", Au, [
                                            fe(
                                              h(
                                                M.value.length
                                                  ? t.value.partialError
                                                  : t.value.noConfirmed,
                                              ) + " ",
                                              1,
                                            ),
                                            S(
                                              Te,
                                              {
                                                link: "",
                                                type: "primary",
                                                onClick:
                                                  ce[4] ||
                                                  (ce[4] = (A) =>
                                                    Se(P.value, "retry")),
                                              },
                                              {
                                                default: z(() => [
                                                  fe(h(t.value.retry), 1),
                                                ]),
                                                _: 1,
                                              },
                                            ),
                                          ]))
                                        : G("", !0),
                                  d.value.length
                                    ? (m(),
                                      $("details", Bu, [
                                        i("summary", null, [
                                          fe(
                                            h(t.value.providerStatus) + " ",
                                            1,
                                          ),
                                          i(
                                            "small",
                                            null,
                                            h(
                                              t.value.providerCount(
                                                d.value.length,
                                              ),
                                            ),
                                            1,
                                          ),
                                        ]),
                                        i("div", Lu, [
                                          i("ul", Uu, [
                                            (m(!0),
                                            $(
                                              me,
                                              null,
                                              be(
                                                d.value,
                                                (A) => (
                                                  m(),
                                                  $(
                                                    "li",
                                                    {
                                                      key: A.code,
                                                      "data-status": A.status,
                                                    },
                                                    [
                                                      i(
                                                        "strong",
                                                        null,
                                                        h(he(A.code)),
                                                        1,
                                                      ),
                                                      i(
                                                        "span",
                                                        null,
                                                        h(
                                                          t.value.statuses[
                                                            A.status
                                                          ] || A.status,
                                                        ),
                                                        1,
                                                      ),
                                                      A.resultCount > 0
                                                        ? (m(),
                                                          $(
                                                            "small",
                                                            Ku,
                                                            h(
                                                              t.value.resultCount(
                                                                A.resultCount,
                                                              ),
                                                            ),
                                                            1,
                                                          ))
                                                        : G("", !0),
                                                      (m(!0),
                                                      $(
                                                        me,
                                                        null,
                                                        be(
                                                          ge(A),
                                                          (C) => (
                                                            m(),
                                                            $(
                                                              "small",
                                                              {
                                                                key: C,
                                                                class:
                                                                  "sailing-provider-notice",
                                                              },
                                                              h(C),
                                                              1,
                                                            )
                                                          ),
                                                        ),
                                                        128,
                                                      )),
                                                    ],
                                                    8,
                                                    zu,
                                                  )
                                                ),
                                              ),
                                              128,
                                            )),
                                          ]),
                                        ]),
                                      ]))
                                    : G("", !0),
                                  c.value.length || I.value.length
                                    ? (m(),
                                      $("div", ju, [
                                        c.value.length
                                          ? (m(),
                                            $("details", Wu, [
                                              i(
                                                "summary",
                                                null,
                                                h(t.value.alternateLoading) +
                                                  " · " +
                                                  h(c.value.length),
                                                1,
                                              ),
                                              S(
                                                He,
                                                {
                                                  data: c.value,
                                                  "row-key": "id",
                                                  size: "small",
                                                },
                                                {
                                                  default: z(() => [
                                                    S(
                                                      Ve,
                                                      {
                                                        prop: "origin",
                                                        label: t.value.origin,
                                                        "min-width": "124",
                                                      },
                                                      null,
                                                      8,
                                                      ["label"],
                                                    ),
                                                    S(
                                                      Ve,
                                                      {
                                                        prop: "loadingPort",
                                                        label:
                                                          t.value.loadingPort,
                                                        "min-width": "124",
                                                      },
                                                      null,
                                                      8,
                                                      ["label"],
                                                    ),
                                                    S(
                                                      Ve,
                                                      {
                                                        label:
                                                          t.value.departure,
                                                        "min-width": "115",
                                                      },
                                                      {
                                                        default: z(
                                                          ({ row: A }) => [
                                                            fe(
                                                              h(
                                                                pe(A.departure),
                                                              ),
                                                              1,
                                                            ),
                                                          ],
                                                        ),
                                                        _: 1,
                                                      },
                                                      8,
                                                      ["label"],
                                                    ),
                                                    S(
                                                      Ve,
                                                      {
                                                        label:
                                                          t.value.vesselVoyage,
                                                        "min-width": "150",
                                                      },
                                                      {
                                                        default: z(
                                                          ({ row: A }) => [
                                                            fe(h(re(A)), 1),
                                                          ],
                                                        ),
                                                        _: 1,
                                                      },
                                                      8,
                                                      ["label"],
                                                    ),
                                                    S(
                                                      Ve,
                                                      {
                                                        prop: "destination",
                                                        label:
                                                          t.value.destination,
                                                        "min-width": "124",
                                                      },
                                                      null,
                                                      8,
                                                      ["label"],
                                                    ),
                                                    S(
                                                      Ve,
                                                      {
                                                        label: t.value.arrival,
                                                        "min-width": "115",
                                                      },
                                                      {
                                                        default: z(
                                                          ({ row: A }) => [
                                                            fe(
                                                              h(pe(A.arrival)),
                                                              1,
                                                            ),
                                                          ],
                                                        ),
                                                        _: 1,
                                                      },
                                                      8,
                                                      ["label"],
                                                    ),
                                                  ]),
                                                  _: 1,
                                                },
                                                8,
                                                ["data"],
                                              ),
                                            ]))
                                          : G("", !0),
                                        I.value.length
                                          ? (m(),
                                            $("details", Hu, [
                                              i(
                                                "summary",
                                                null,
                                                h(t.value.inlandRail) +
                                                  " · " +
                                                  h(I.value.length),
                                                1,
                                              ),
                                              S(
                                                He,
                                                {
                                                  data: I.value,
                                                  "row-key": "id",
                                                  size: "small",
                                                },
                                                {
                                                  default: z(() => [
                                                    S(
                                                      Ve,
                                                      {
                                                        prop: "origin",
                                                        label: t.value.origin,
                                                        "min-width": "124",
                                                      },
                                                      null,
                                                      8,
                                                      ["label"],
                                                    ),
                                                    S(
                                                      Ve,
                                                      {
                                                        label:
                                                          t.value.vesselVoyage,
                                                        "min-width": "150",
                                                      },
                                                      {
                                                        default: z(
                                                          ({ row: A }) => [
                                                            fe(h(re(A)), 1),
                                                          ],
                                                        ),
                                                        _: 1,
                                                      },
                                                      8,
                                                      ["label"],
                                                    ),
                                                    S(
                                                      Ve,
                                                      {
                                                        label:
                                                          t.value.departure,
                                                        "min-width": "115",
                                                      },
                                                      {
                                                        default: z(
                                                          ({ row: A }) => [
                                                            fe(
                                                              h(
                                                                pe(A.departure),
                                                              ),
                                                              1,
                                                            ),
                                                          ],
                                                        ),
                                                        _: 1,
                                                      },
                                                      8,
                                                      ["label"],
                                                    ),
                                                    S(
                                                      Ve,
                                                      {
                                                        prop: "dischargePort",
                                                        label:
                                                          t.value.railDischarge,
                                                        "min-width": "124",
                                                      },
                                                      null,
                                                      8,
                                                      ["label"],
                                                    ),
                                                    S(
                                                      Ve,
                                                      {
                                                        label:
                                                          t.value
                                                            .railDischargeEta,
                                                        "min-width": "115",
                                                      },
                                                      {
                                                        default: z(
                                                          ({ row: A }) => [
                                                            fe(
                                                              h(
                                                                pe(
                                                                  A.dischargeEta,
                                                                ),
                                                              ),
                                                              1,
                                                            ),
                                                          ],
                                                        ),
                                                        _: 1,
                                                      },
                                                      8,
                                                      ["label"],
                                                    ),
                                                    S(
                                                      Ve,
                                                      {
                                                        prop: "facility",
                                                        label: t.value.facility,
                                                        "min-width": "124",
                                                      },
                                                      null,
                                                      8,
                                                      ["label"],
                                                    ),
                                                    S(
                                                      Ve,
                                                      {
                                                        prop: "modes",
                                                        label: t.value.mode,
                                                        "min-width": "120",
                                                      },
                                                      null,
                                                      8,
                                                      ["label"],
                                                    ),
                                                    S(
                                                      Ve,
                                                      {
                                                        prop: "requestedDestination",
                                                        label:
                                                          t.value.destination,
                                                        "min-width": "124",
                                                      },
                                                      null,
                                                      8,
                                                      ["label"],
                                                    ),
                                                    S(
                                                      Ve,
                                                      {
                                                        label: t.value.arrival,
                                                        "min-width": "115",
                                                      },
                                                      {
                                                        default: z(
                                                          ({ row: A }) => [
                                                            fe(
                                                              h(
                                                                pe(
                                                                  A.destinationEta,
                                                                ),
                                                              ),
                                                              1,
                                                            ),
                                                          ],
                                                        ),
                                                        _: 1,
                                                      },
                                                      8,
                                                      ["label"],
                                                    ),
                                                  ]),
                                                  _: 1,
                                                },
                                                8,
                                                ["data"],
                                              ),
                                            ]))
                                          : G("", !0),
                                      ]))
                                    : G("", !0),
                                  P.value
                                    ? qe(
                                        (m(),
                                        ye(
                                          uu,
                                          {
                                            key: 5,
                                            ref_key: "scheduleResults",
                                            ref: U,
                                            rows: M.value,
                                            loading: u.value,
                                            "departure-date": P.value.dateFrom,
                                            "date-to": P.value.dateTo,
                                            "reset-key": g.value,
                                            onDetails: We,
                                          },
                                          null,
                                          8,
                                          [
                                            "rows",
                                            "loading",
                                            "departure-date",
                                            "date-to",
                                            "reset-key",
                                          ],
                                        )),
                                        [[da, o.value && M.value.length]],
                                      )
                                    : G("", !0),
                                  !M.value.length &&
                                  !u.value &&
                                  !_.value &&
                                  !O.value &&
                                  !B.value
                                    ? (m(),
                                      $("div", qu, [
                                        S(
                                          $e,
                                          { "aria-hidden": "true" },
                                          {
                                            default: z(() => [S(e($t))]),
                                            _: 1,
                                          },
                                        ),
                                        i(
                                          "p",
                                          null,
                                          h(
                                            o.value
                                              ? t.value.noResults
                                              : t.value.ready,
                                          ),
                                          1,
                                        ),
                                      ]))
                                    : G("", !0),
                                ],
                                8,
                                Nu,
                              ),
                            ]),
                            _: 1,
                          },
                        )),
                        S(
                          Bo,
                          {
                            modelValue: te.value,
                            "onUpdate:modelValue":
                              ce[5] || (ce[5] = (A) => (te.value = A)),
                            schedule: Q.value,
                            favorite: !!(
                              Q.value &&
                              (Le = U.value) != null &&
                              Le.isFavorite(Q.value)
                            ),
                            comparing: !!(
                              Q.value &&
                              (N = U.value) != null &&
                              N.isComparing(Q.value)
                            ),
                            onToggleFavorite:
                              ce[6] ||
                              (ce[6] = (A) => {
                                var C;
                                return (C = U.value) == null
                                  ? void 0
                                  : C.toggleFavorite(A);
                              }),
                            onToggleCompare:
                              ce[7] ||
                              (ce[7] = (A) => {
                                var C;
                                return (C = U.value) == null
                                  ? void 0
                                  : C.toggleCompare(A);
                              }),
                          },
                          null,
                          8,
                          ["modelValue", "schedule", "favorite", "comparing"],
                        ),
                      ],
                      2,
                    ),
                  ];
                }),
                _: 1,
              },
              8,
              ["locale"],
            )
          );
        };
      },
    },
  ),
  Pd = ja(Zu, [["__scopeId", "data-v-3929beb3"]]);
export { Pd as default };
