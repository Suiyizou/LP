package com.cargoplanner.backend.customer;

import com.cargoplanner.backend.shipment.InlandTrackingLink;
import java.util.List;

public record ShipmentInlandTrackingLinksRequest(List<InlandTrackingLink> links) {}
