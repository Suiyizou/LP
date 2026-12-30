package com.cargoplanner.backend.shipment;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

class TrackingTerminalStateTest {
  private final ObjectMapper objectMapper = new ObjectMapper();

  @Test
  void recognizesNormalizedEmptyReturnEquivalents() {
    assertThat(TrackingTerminalState.isEquivalentStatus("Empty Returned")).isTrue();
    assertThat(TrackingTerminalState.isEquivalentStatus("Empty return")).isTrue();
    assertThat(TrackingTerminalState.isEquivalentStatus("Empty container received at depot")).isTrue();
    assertThat(TrackingTerminalState.isEquivalentStatus("MTY in depot")).isTrue();
    assertThat(TrackingTerminalState.isEquivalentStatus("已还空箱")).isTrue();
    assertThat(TrackingTerminalState.isEquivalentStatus("Empty pickup")).isFalse();
    assertThat(TrackingTerminalState.isEquivalentStatus("Vessel arrived")).isFalse();
  }

  @Test
  void acceptsSummaryTerminalStateWhenContainersDoNotReportCurrentStates() throws Exception {
    JsonNode snapshot = objectMapper.readTree("""
        {"summary":{"latestEvent":{"name":"Empty Returned"}},"containers":[]}
        """);
    assertThat(TrackingTerminalState.isEmptyReturned(snapshot)).isTrue();
  }

  @Test
  void requiresEveryContainerToReachTheTerminalState() throws Exception {
    JsonNode partial = objectMapper.readTree("""
        {"summary":{"latestEvent":{"name":"Empty Returned"}},"containers":[
          {"number":"A","latestEvent":"Empty Returned"},
          {"number":"B","latestEvent":"Gate out for delivery"}
        ]}
        """);
    JsonNode complete = objectMapper.readTree("""
        {"containers":[
          {"number":"A","latestEvent":"Empty Returned"},
          {"number":"B","latestEvent":{"name":"Empty in depot"}}
        ]}
        """);

    assertThat(TrackingTerminalState.isEmptyReturned(partial)).isFalse();
    assertThat(TrackingTerminalState.isEmptyReturned(complete)).isTrue();
  }

  @Test
  void overviewRequiresActualReturnAndAllDeclaredBoxes() throws Exception {
    JsonNode complete = objectMapper.readTree("""
        {"summary":{"containerCount":{"declared":"1"}},"containers":[
          {"latestEvent":{"name":"Empty container return","actual":true}}
        ]}
        """);
    JsonNode partial = objectMapper.readTree("""
        {"summary":{"containerCount":{"declared":2},"latestEvent":"Empty container return"},
         "containers":[{"latestEvent":"Empty container return"}]}
        """);
    JsonNode estimated = objectMapper.readTree("""
        {"summary":{"latestEvent":{"name":"Empty container return","timeType":"ESTIMATED"}}}
        """);

    assertThat(TrackingTerminalState.isOverviewEmptyReturned(complete, "In transit")).isTrue();
    assertThat(TrackingTerminalState.isOverviewEmptyReturned(partial, "Empty container return")).isFalse();
    assertThat(TrackingTerminalState.isOverviewEmptyReturned(estimated, "Empty container return")).isFalse();
    assertThat(TrackingTerminalState.isOverviewEmptyReturned(null, "Empty pickup at depot")).isFalse();
    assertThat(TrackingTerminalState.isOverviewEmptyReturned(null, "Empty container return")).isTrue();
  }

  @Test
  void overviewFreshnessMatchesShanghaiDatesIndependentlyOfCompletion() {
    LocalDate date = LocalDate.of(2026, 11, 11);
    Instant beforeMidnight = Instant.parse("2026-11-10T15:59:59Z");
    Instant afterMidnight = Instant.parse("2026-11-10T16:00:00Z");
    assertThat(TrackingOverviewStatus.TODAY_CREATED.matches(
        beforeMidnight, afterMidnight, null, "Empty container return", date)).isFalse();
    assertThat(TrackingOverviewStatus.TODAY_UPDATED.matches(
        beforeMidnight, afterMidnight, null, "Empty container return", date)).isTrue();
    assertThat(TrackingOverviewStatus.EMPTY_RETURNED.matches(
        beforeMidnight, afterMidnight, null, "Empty container return", date)).isTrue();
  }

  @Test
  void overviewUsesLatestDatedCarrierEvidenceWithoutAssumingTimelineOrder() throws Exception {
    JsonNode maersk = objectMapper.readTree("""
        {"summary":{"containerCount":{"declared":1}},"containers":[{
          "latestEvent":null,"currentMilestone":null,
          "milestones":[
            {"name":"Gate out Empty","timeType":"ACTUAL","occurredAt":"2026-08-24T01:25:00Z"},
            {"name":"Gate out for delivery","timeType":"ACTUAL","time":"2026-09-08T16:00:00Z"},
            {"name":"Empty container return","timeType":"REPORTED","occurredAt":null,"time":null,
             "sourceTime":"2026-09-09T10:12:00"},
            {"name":"Empty pickup at depot","timeType":"ESTIMATED","occurredAt":"2026-09-10T16:00:00Z"}
          ]
        }]}
        """);
    assertThat(TrackingTerminalState.isOverviewEmptyReturned(maersk, "In transit")).isTrue();
    JsonNode laterActualPickup = objectMapper.readTree(
        maersk.toString().replace("\"ESTIMATED\"", "\"ACTUAL\"")
    );
    assertThat(TrackingTerminalState.isOverviewEmptyReturned(laterActualPickup, "Empty returned")).isFalse();
    JsonNode undated = objectMapper.readTree("""
        {"containers":[{"milestones":["Gate out Empty","Empty container return"]}]}
        """);
    assertThat(TrackingTerminalState.isOverviewEmptyReturned(undated, "Empty returned")).isFalse();
  }
}
