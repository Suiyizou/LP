package com.cargoplanner.backend.booking;

import static com.cargoplanner.backend.customer.CustomerAuthInterceptor.CURRENT_CUSTOMER_ATTRIBUTE;

import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.customer.CustomerPrincipal;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/customer/booking/quotes")
class BookingQuoteController {
  private final BookingBridgeClient client;

  BookingQuoteController(BookingBridgeClient client) {
    this.client = client;
  }

  @GetMapping
  ResponseEntity<ObjectNode> list(
      @RequestAttribute(value = CURRENT_CUSTOMER_ATTRIBUTE, required = false) CustomerPrincipal customer,
      @RequestParam(defaultValue = "50") int limit,
      @RequestParam(required = false) Long beforeId
  ) {
    return ResponseEntity.ok().cacheControl(CacheControl.noStore())
        .body(client.list(requireCustomerId(customer), limit, beforeId));
  }

  @PostMapping
  ResponseEntity<ObjectNode> submit(
      @RequestAttribute(value = CURRENT_CUSTOMER_ATTRIBUTE, required = false) CustomerPrincipal customer,
      @Valid @RequestBody QuoteSubmission submission
  ) {
    return ResponseEntity.accepted().cacheControl(CacheControl.noStore())
        .body(client.submit(requireCustomerId(customer), submission));
  }

  @GetMapping("/{taskId}")
  ResponseEntity<ObjectNode> detail(
      @RequestAttribute(value = CURRENT_CUSTOMER_ATTRIBUTE, required = false) CustomerPrincipal customer,
      @PathVariable long taskId
  ) {
    String customerId = requireCustomerId(customer);
    if (taskId < 1) throw new ApiException(HttpStatus.NOT_FOUND, "BOOKING_QUOTE_NOT_FOUND", "Booking quote not found");
    return ResponseEntity.ok().cacheControl(CacheControl.noStore())
        .body(client.detail(customerId, taskId));
  }

  @DeleteMapping("/{taskId}")
  ResponseEntity<Void> rejectDelete(
      @RequestAttribute(value = CURRENT_CUSTOMER_ATTRIBUTE, required = false) CustomerPrincipal customer
  ) {
    requireCustomerId(customer);
    return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED)
        .allow(HttpMethod.GET, HttpMethod.HEAD, HttpMethod.OPTIONS)
        .cacheControl(CacheControl.noStore())
        .build();
  }

  static String requireCustomerId(CustomerPrincipal customer) {
    if (customer == null) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "BOOKING_LOGIN_REQUIRED", "Customer login required");
    }
    if (customer.isOverseaAgent() || !customer.hasCustomerScope()
        || customer.scopeCustomerId() != customer.id()
        || !BookingBridgeClient.validCustomerId(customer.publicId())
        || !customer.publicId().equals(customer.scopeCustomerPublicId())
        || !"ACTIVE".equals(customer.status())) {
      throw new ApiException(HttpStatus.FORBIDDEN, "BOOKING_CUSTOMER_REQUIRED", "Customer quote access required");
    }
    return customer.publicId();
  }

  @JsonIgnoreProperties(ignoreUnknown = true)
  record QuoteSubmission(
      @NotBlank @Size(max = 120) String name,
      @NotBlank @Pattern(regexp = "[A-Za-z]{2}[A-Za-z0-9]{3}") String originLocode,
      @NotBlank @Pattern(regexp = "[A-Za-z]{2}[A-Za-z0-9]{3}") String destinationLocode,
      @NotBlank @Pattern(regexp = "[0-9][A-Za-z0-9_]{2,11}") String containerCode,
      @NotBlank @Pattern(regexp = "[A-Za-z]{2,12}") String carrier,
      @NotNull UUID clientSubmissionId
  ) {
    QuoteSubmission {
      name = strip(name);
      originLocode = strip(originLocode);
      destinationLocode = strip(destinationLocode);
      containerCode = strip(containerCode);
      carrier = strip(carrier);
    }

    private static String strip(String value) {
      return value == null ? null : value.strip();
    }
  }
}
