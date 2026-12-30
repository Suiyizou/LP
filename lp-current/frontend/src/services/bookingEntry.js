import { canUse, identityView } from "./identityCenter.js";

// All entry points in this tab share the same click guard. A second tab still
// needs its own OIDC transaction. Only the server can validate each launch.
let lastLaunch;

// Capture only whether this entry displayed the disclosure. The session check
// may refresh the intent between rendering the page and the user's click.
export function useBookingEntry() {
  const { version, subject, bookingIntent } = identityView() || {};
  const showBookingConsent = Boolean(bookingIntent && canUse("booking"));

  function openBooking(event) {
    if (event.defaultPrevented) return;
    const view = identityView();
    const now = performance.now();
    if (!event.isTrusted || !view || view.version !== version || view.subject !== subject ||
        !canUse("booking") || (showBookingConsent && !view.bookingIntent) ||
        (lastLaunch?.version === version && now - lastLaunch.at < 1000)) {
      event.preventDefault();
      return;
    }
    lastLaunch = { version, at: now };
    // Keep the normal GET flow for older centers, copied links and modified clicks.
    if (!showBookingConsent || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;

    event.preventDefault();
    const form = document.createElement("form");
    form.hidden = true;
    form.method = "post";
    form.action = new URL("/oidc/booking", window.location.origin).href;
    form.target = "_blank";
    form.rel = "noopener";
    for (const [name, value] of [["view", view.version], ["intent", view.bookingIntent]]) {
      const field = document.createElement("input");
      field.type = "hidden";
      field.name = name;
      field.value = value;
      form.append(field);
    }
    document.body.append(form);
    try {
      form.submit();
    } finally {
      form.remove();
    }
  }

  return { showBookingConsent, openBooking };
}
