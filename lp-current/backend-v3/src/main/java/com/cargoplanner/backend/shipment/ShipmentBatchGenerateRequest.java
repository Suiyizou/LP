package com.cargoplanner.backend.shipment;

import java.util.List;

public record ShipmentBatchGenerateRequest(
    String customerId,
    String overseaAgentId,
    Boolean publishToCustomer,
    List<String> itemIds
) {}
