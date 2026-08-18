import type { CarrierCode } from "./contracts.js";

export interface CarrierDefinition {
  code: CarrierCode;
  name: string;
  trackingUrl: string | null;
  mode: "BROWSER_AGENT" | "EXISTING_SYSTEM";
  strongPrefixes: string[];
  officialHosts: string[];
  queryHint: string;
}

export const CARRIERS: Record<CarrierCode, CarrierDefinition> = {
  MAERSK: {
    code: "MAERSK",
    name: "Maersk",
    trackingUrl: "https://www.maersk.com/tracking/",
    mode: "BROWSER_AGENT",
    strongPrefixes: ["MAEU", "MSKU"],
    officialHosts: ["maersk.com"],
    queryHint: "Use the public shipment/container tracking input. Booking and bill numbers may be described as shipment numbers.",
  },
  OOCL: {
    code: "OOCL",
    name: "OOCL",
    trackingUrl: "https://www.oocl.com/eng/ourservices/eservices/cargotracking/pages/cargotracking.aspx",
    mode: "BROWSER_AGENT",
    strongPrefixes: ["OOLU"],
    officialHosts: ["oocl.com"],
    queryHint: "Choose B/L, booking, or container when the page exposes a tracking-type selector, then search.",
  },
  CMA: {
    code: "CMA",
    name: "CMA CGM",
    trackingUrl: "https://www.cma-cgm.com/ebusiness/tracking",
    mode: "BROWSER_AGENT",
    strongPrefixes: ["CMDU", "CMAU"],
    officialHosts: ["cma-cgm.com"],
    queryHint: "Use Shipment Tracking and select the matching reference type if requested by the page.",
  },
  COSCO: {
    code: "COSCO",
    name: "COSCO SHIPPING Lines",
    trackingUrl: null,
    mode: "EXISTING_SYSTEM",
    strongPrefixes: ["COSU"],
    officialHosts: ["elines.coscoshipping.com", "coscoshipping.com"],
    queryHint: "Delegate to the existing COSCO integration; do not run the browser agent.",
  },
  HAPAG_LLOYD: {
    code: "HAPAG_LLOYD",
    name: "Hapag-Lloyd",
    trackingUrl: "https://www.hapag-lloyd.com/solutions/tracking/#/?language=en",
    mode: "BROWSER_AGENT",
    strongPrefixes: ["HLCU"],
    officialHosts: ["hapag-lloyd.com"],
    queryHint: "Use Track by booking or Track by container according to the requested reference type.",
  },
  MSC: {
    code: "MSC",
    name: "MSC",
    trackingUrl: "https://www.msc.com/en/track-a-shipment",
    mode: "BROWSER_AGENT",
    strongPrefixes: ["MSCU", "MEDU"],
    officialHosts: ["msc.com", "mymsc.com"],
    queryHint: "Use the public Track a Shipment widget; inspect embedded frames if the main DOM has no input.",
  },
  MATSON: {
    code: "MATSON",
    name: "Matson",
    trackingUrl: "https://www.matson.com/shipment-tracking.html",
    mode: "BROWSER_AGENT",
    strongPrefixes: ["MATS"],
    officialHosts: ["matson.com", "cargo.matson.com"],
    queryHint: "Use the public Ocean Shipment Tracking form and select container, booking, or bill of lading to match the request.",
  },
  ONE: {
    code: "ONE",
    name: "Ocean Network Express (ONE)",
    trackingUrl: "https://ecomm.one-line.com/one-ecom/manage-shipment/cargo-tracking",
    mode: "BROWSER_AGENT",
    strongPrefixes: ["ONEY"],
    officialHosts: ["one-line.com"],
    queryHint: "Use Cargo Tracking. If the page requests a ONE B/L without the ONEY prefix, follow that visible instruction and retain the full queried number in evidence.",
  },
  HMM: {
    code: "HMM",
    name: "HMM",
    trackingUrl: "https://www.hmm21.com/e-service/general/trackNTrace/TrackNTrace.do",
    mode: "BROWSER_AGENT",
    strongPrefixes: ["HDMU"],
    officialHosts: ["hmm21.com"],
    queryHint: "Use Track & Trace and choose B/L, booking, or container according to the request.",
  },
  EVERGREEN: {
    code: "EVERGREEN",
    name: "Evergreen Line",
    trackingUrl: "https://ct.shipmentlink.com/servlet/TDB1_CargoTracking.do",
    mode: "BROWSER_AGENT",
    strongPrefixes: ["EGLV"],
    officialHosts: ["shipmentlink.com", "evergreen-line.com", "evergreen-marine.com"],
    queryHint: "Use ShipmentLink Cargo Tracking and select B/L, booking, or container as displayed by the page.",
  },
  YANG_MING: {
    code: "YANG_MING",
    name: "Yang Ming",
    trackingUrl: "https://www.yangming.com/en/esolution/cargo_tracking",
    mode: "BROWSER_AGENT",
    strongPrefixes: ["YMJA"],
    officialHosts: ["yangming.com"],
    queryHint: "Use Cargo Tracking, which accepts container, B/L, or booking numbers in its public search field.",
  },
  WAN_HAI: {
    code: "WAN_HAI",
    name: "Wan Hai Lines",
    trackingUrl: "https://www.wanhai.com/views/cargo_track_v2/tracking_query.xhtml",
    mode: "BROWSER_AGENT",
    strongPrefixes: ["WHLC"],
    officialHosts: ["wanhai.com"],
    queryHint: "Use the public tracking page; if needed, try the official legacy /views/cargoTrack/CargoTrack.xhtml route. Stop with HUMAN_REQUIRED at Imperva or another verification step.",
  },
  ZIM: {
    code: "ZIM",
    name: "ZIM",
    trackingUrl: "https://www.zim.com/tools/track-a-shipment",
    mode: "BROWSER_AGENT",
    strongPrefixes: ["ZIMU"],
    officialHosts: ["zim.com"],
    queryHint: "Use Track a Shipment; the public field accepts B/L, booking, or container numbers.",
  },
};

export const BROWSER_CARRIERS = Object.values(CARRIERS).filter(
  (carrier) => carrier.mode === "BROWSER_AGENT",
);

export const OFFICIAL_HOSTS = [...new Set(Object.values(CARRIERS).flatMap((carrier) => carrier.officialHosts))];
