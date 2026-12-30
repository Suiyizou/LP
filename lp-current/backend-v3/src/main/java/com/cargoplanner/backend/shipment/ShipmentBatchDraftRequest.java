package com.cargoplanner.backend.shipment;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.List;
import java.util.Map;

public record ShipmentBatchDraftRequest(
    String sourceFileName,
    String taskName,
    String channel,
    List<ShipmentBatchItemRequest> items,
    String customerId,
    Boolean publishToCustomer,
    String mode,
    JsonNode sourceRows,
    Integer expectedRevision,
    Boolean noCustomer,
    Boolean bindOnSuccess,
    Boolean bindByCode,
    Map<String, String> codeRecipients
) {
  public ShipmentBatchDraftRequest(String sourceFileName, String taskName, String channel,
      List<ShipmentBatchItemRequest> items, String customerId, Boolean publishToCustomer,
      String mode, JsonNode sourceRows, Integer expectedRevision, Boolean noCustomer, Boolean bindOnSuccess) {
    this(sourceFileName, taskName, channel, items, customerId, publishToCustomer, mode,
        sourceRows, expectedRevision, noCustomer, bindOnSuccess, null, null);
  }

  public ShipmentBatchDraftRequest(String sourceFileName, String taskName, String channel,
      List<ShipmentBatchItemRequest> items, String customerId, Boolean publishToCustomer,
      String mode, JsonNode sourceRows, Integer expectedRevision, Boolean noCustomer) {
    this(sourceFileName, taskName, channel, items, customerId, publishToCustomer, mode,
        sourceRows, expectedRevision, noCustomer, null);
  }

  public ShipmentBatchDraftRequest(String sourceFileName, String taskName, String channel,
      List<ShipmentBatchItemRequest> items, String customerId, Boolean publishToCustomer,
      String mode, JsonNode sourceRows, Integer expectedRevision) {
    this(sourceFileName, taskName, channel, items, customerId, publishToCustomer, mode,
        sourceRows, expectedRevision, null);
  }
}
