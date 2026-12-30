package com.cargoplanner.backend.customer;

public record ResolveClientMatchRequest(String customerId, Boolean publishToCustomer) {
  public ResolveClientMatchRequest(String customerId) {
    this(customerId, null);
  }
}
