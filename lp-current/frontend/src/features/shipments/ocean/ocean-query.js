import { supportsShipmentReference, TRACKING_ADAPTER_MODE } from "../../../services/trackingCarriers.js";
import { preferredTrackingReference } from "../shipmentPresentation.js";

// Never silently submit the previous shipment's carrier or relabel a BL as a booking.
export function oceanQueryFields(row, mode = TRACKING_ADAPTER_MODE) {
  const snapshot = row?.snapshot;
  const carrier = String(row?.carrier || snapshot?.provider?.code || "").trim().toUpperCase();
  if (!supportsShipmentReference(carrier, "BOOKING", mode)) {
    return { carrier: "", type: "", number: "" };
  }
  const type = String(row?.referenceType || snapshot?.tracking?.type || "").trim().toUpperCase();
  const number = String(row?.referenceNo || snapshot?.tracking?.number || "").trim();
  if (number && supportsShipmentReference(carrier, type, mode)) return { carrier, type, number };
  const fallback = preferredTrackingReference({
    carrier, bookingNumber: row?.bookingNumber, referenceType: type, referenceNo: type ? number : ""
  });
  return { carrier, type: "BOOKING", number: fallback.type === "BOOKING" ? fallback.number : "" };
}
