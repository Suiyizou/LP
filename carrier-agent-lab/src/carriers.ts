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
};

export const BROWSER_CARRIERS = Object.values(CARRIERS).filter(
  (carrier) => carrier.mode === "BROWSER_AGENT",
);

export const OFFICIAL_HOSTS = [...new Set(Object.values(CARRIERS).flatMap((carrier) => carrier.officialHosts))];
