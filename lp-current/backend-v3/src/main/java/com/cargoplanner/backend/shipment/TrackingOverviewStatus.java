package com.cargoplanner.backend.shipment;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Locale;

/** Independent status indicators used by the tracking overview. */
public enum TrackingOverviewStatus {
  UNFINISHED,
  TODAY_UPDATED,
  EMPTY_RETURNED,
  TODAY_CREATED;

  private static final ZoneId BUSINESS_ZONE = ZoneId.of("Asia/Shanghai");

  public static TrackingOverviewStatus parse(String value) {
    if (value == null || value.isBlank()) return null;
    try {
      return valueOf(value.trim().toUpperCase(Locale.ROOT));
    } catch (IllegalArgumentException ignored) {
      return null;
    }
  }

  public static LocalDate businessToday() {
    return LocalDate.now(BUSINESS_ZONE);
  }

  public boolean usesTransportStatus() {
    return this == EMPTY_RETURNED || this == UNFINISHED;
  }

  public boolean matches(
      Instant createdAt, Instant updatedAt, JsonNode snapshot, String trackingStatus,
      LocalDate businessDate
  ) {
    return switch (this) {
      case TODAY_CREATED -> isOnDate(createdAt, businessDate);
      case TODAY_UPDATED -> isOnDate(updatedAt, businessDate);
      case EMPTY_RETURNED -> TrackingTerminalState.isOverviewEmptyReturned(snapshot, trackingStatus);
      case UNFINISHED -> !TrackingTerminalState.isOverviewEmptyReturned(snapshot, trackingStatus);
    };
  }

  private static boolean isOnDate(Instant timestamp, LocalDate date) {
    return timestamp != null && timestamp.atZone(BUSINESS_ZONE).toLocalDate().equals(date);
  }
}
