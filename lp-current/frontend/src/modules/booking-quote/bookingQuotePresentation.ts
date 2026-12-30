import type { BookingStatusTone } from "./bookingQuoteTypes";

const stateTones: Record<string, BookingStatusTone> = {
  pending: "neutral",
  queued: "neutral",
  running: "warning",
  done: "success",
  partial: "warning",
  failed: "danger",
  ok: "success",
  success: "success",
  no_sailing: "neutral",
  unpriced: "warning",
  error: "danger"
};

export function bookingStatus(status: string | null | undefined) {
  const key = String(status || "").toLowerCase();
  return {
    key: Object.hasOwn(stateTones, key) ? key : "unknown",
    tone: stateTones[key] || "neutral"
  };
}

export function bookingDate(value: string | null | undefined, locale: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(date);
  }
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}
