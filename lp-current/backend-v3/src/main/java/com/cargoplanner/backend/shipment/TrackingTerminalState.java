package com.cargoplanner.backend.shipment;

import com.fasterxml.jackson.databind.JsonNode;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public final class TrackingTerminalState {
  private TrackingTerminalState() {}

  public static boolean isEmptyReturned(JsonNode snapshot) {
    if (snapshot == null || !snapshot.isObject()) return false;
    JsonNode containers = snapshot.path("containers");
    if (containers.isArray() && !containers.isEmpty()) {
      List<String> states = new ArrayList<>();
      for (JsonNode container : containers) {
        String state = latestContainerState(container);
        if (state != null) states.add(state);
      }
      if (!states.isEmpty()) {
        return states.size() == containers.size()
            && states.stream().allMatch(TrackingTerminalState::isEquivalentStatus);
      }
    }
    return isEquivalentStatus(eventText(snapshot.path("summary").path("latestEvent")))
        || isEquivalentStatus(eventText(snapshot.path("tracking").path("status")));
  }

  public static boolean isEquivalentStatus(String value) {
    String normalized = normalize(value);
    if (normalized.isEmpty()) return false;
    if (normalized.contains("还空箱") || normalized.contains("空箱返还")
        || normalized.contains("空箱已退回") || normalized.contains("空箱已归还")) return true;
    if (!normalized.contains("EMPTY") && !normalized.contains("MTY")) return false;
    return normalized.equals("EMPTY RETURN")
        || normalized.equals("MTY RETURN")
        || normalized.contains("RETURN OF EMPTY")
        || normalized.contains("EMPTY DROP OFF")
        || normalized.contains("RETURNED")
        || normalized.contains("RETURN COMPLETE")
        || normalized.contains("RETURN CONFIRMED")
        || normalized.contains("RECEIVED AT DEPOT")
        || normalized.contains("RECEIVED IN DEPOT")
        || normalized.contains("IN DEPOT")
        || normalized.contains("AT DEPOT");
  }

  /**
   * Display terminal state follows the current evidence of every reported container.
   * A planned return, a pickup, or missing declared containers cannot complete the shipment.
   */
  public static boolean isOverviewEmptyReturned(JsonNode snapshot, String shipmentStatus) {
    if (snapshot == null || !snapshot.isObject()) {
      return isOverviewReturnEvent(null, shipmentStatus);
    }
    JsonNode containers = snapshot.path("containers");
    JsonNode declared = snapshot.path("summary").path("containerCount").path("declared");
    String declaredText = declared.asText().trim();
    if ((declared.isIntegralNumber() || declared.isTextual()) && declaredText.matches("[0-9]+")) {
      if (containers.size() == 0
          || !declaredText.replaceFirst("^0+(?!$)", "").equals(Integer.toString(containers.size()))) {
        return false;
      }
    }
    if (containers.isArray() && !containers.isEmpty()) {
      for (JsonNode container : containers) {
        JsonNode event = container.path("latestEvent");
        if (event.isMissingNode() || event.isNull()) event = container.path("currentMilestone");
        if (event.isMissingNode() || event.isNull()) {
          event = mostRecentOverviewMilestone(container.path("milestones"));
        }
        if (!isOverviewReturnEvent(event, eventText(event))) return false;
      }
      return true;
    }
    JsonNode summary = snapshot.path("summary").path("latestEvent");
    String summaryStatus = eventText(summary);
    if (summaryStatus != null) return isOverviewReturnEvent(summary, summaryStatus);
    JsonNode tracking = snapshot.path("tracking").path("status");
    String reportedStatus = eventText(tracking);
    return reportedStatus != null
        ? isOverviewReturnEvent(tracking, reportedStatus)
        : isOverviewReturnEvent(null, shipmentStatus);
  }

  private static boolean isOverviewReturnEvent(JsonNode event, String value) {
    if (isEstimated(event)) return false;
    String status = normalize(value);
    if (status.matches(".*(?:未|待|预计|计划|預計|計劃|提空箱|提取空箱|空箱提取|"
        + "\\b(?:NOT|PENDING|EXPECTED|ESTIMATED|SCHEDULED|PICKUP|PICK UP|PICKED UP)\\b).*")) {
      return false;
    }
    return status.equals("EMPTY CONTAINER RETURN") || status.equals("MTY CONTAINER RETURN")
        || isEquivalentStatus(value);
  }

  private static JsonNode mostRecentOverviewMilestone(JsonNode milestones) {
    JsonNode latest = milestones.path(0);
    Long latestTime = null;
    for (JsonNode milestone : milestones) {
      if (isEstimated(milestone) || eventText(milestone) == null) continue;
      Long time = null;
      for (String field : List.of("occurredAt", "time", "sourceTime")) {
        time = TrackingArrivalOrder.parse(milestone.path(field).asText(null));
        if (time != null) break;
      }
      if (time != null && (latestTime == null || time > latestTime)) {
        latest = milestone;
        latestTime = time;
      }
    }
    return latest;
  }

  private static boolean isEstimated(JsonNode event) {
    return event != null && event.isObject()
        && ((event.path("actual").isBoolean() && !event.path("actual").booleanValue())
            || "ESTIMATED".equalsIgnoreCase(event.path("timeType").asText()));
  }

  private static String latestContainerState(JsonNode container) {
    String state = eventText(container.path("latestEvent"));
    if (state != null) return state;
    state = eventText(container.path("currentMilestone"));
    if (state != null) return state;
    JsonNode milestones = container.path("milestones");
    return milestones.isArray() && !milestones.isEmpty() ? eventText(milestones.get(0)) : null;
  }

  private static String eventText(JsonNode node) {
    if (node == null || node.isMissingNode() || node.isNull()) return null;
    if (node.isTextual()) return blankToNull(node.asText());
    for (String field : List.of("name", "eventName", "status", "description", "event")) {
      String value = blankToNull(node.path(field).asText(null));
      if (value != null) return value;
    }
    return null;
  }

  private static String normalize(String value) {
    if (value == null || value.isBlank()) return "";
    return Normalizer.normalize(value, Normalizer.Form.NFKC)
        .toUpperCase(Locale.ROOT)
        .replaceAll("[^A-Z0-9\\p{IsHan}]+", " ")
        .replaceAll("\\s+", " ")
        .trim();
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }
}
