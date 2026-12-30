package com.cargoplanner.backend.customer;

import java.util.List;

public record ShipmentAssignmentRequest(
    List<String> shipmentIds,
    String customerId,
    Boolean publishToCustomer
) {}
