package com.cargoplanner.backend.booking;

import com.cargoplanner.backend.common.ApiException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
class BookingBridgeClient {
  private static final Logger LOG = LoggerFactory.getLogger(BookingBridgeClient.class);
  private static final Pattern NAMESPACE = Pattern.compile("[A-Za-z0-9_-]{1,48}");
  private static final Pattern CUSTOMER_ID = Pattern.compile("[A-Za-z0-9_-]{1,128}");
  private static final Pattern BEARER_TOKEN = Pattern.compile("[A-Za-z0-9._~+/-]{1,512}=*");
  private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(10);
  private static final String QUOTES = "/internal/platform/quotes";
  private static final String AUDIT = "/internal/platform/quote-audit";

  private final String baseUrl;
  private final String serviceToken;
  private final String auditToken;
  private final String namespace;
  private final ObjectMapper mapper;
  private final HttpClient http;

  BookingBridgeClient(
      @Value("${app.booking.base-url:${APP_BOOKING_BASE_URL:}}") String baseUrl,
      @Value("${app.booking.service-token:${APP_BOOKING_SERVICE_TOKEN:}}") String serviceToken,
      @Value("${app.booking.platform-audit-token:${APP_BOOKING_PLATFORM_AUDIT_TOKEN:}}") String auditToken,
      @Value("${app.booking.platform-namespace:${APP_BOOKING_PLATFORM_NAMESPACE:}}") String namespace,
      ObjectMapper mapper
  ) {
    this.baseUrl = validatedBaseUrl(baseUrl);
    this.serviceToken = serviceToken.strip();
    this.auditToken = auditToken.strip();
    this.namespace = namespace.strip();
    this.mapper = mapper;
    this.http = HttpClient.newBuilder()
        .version(HttpClient.Version.HTTP_1_1)
        .connectTimeout(Duration.ofSeconds(3))
        .followRedirects(HttpClient.Redirect.NEVER)
        .build();
  }

  ObjectNode list(String customerId, int limit, Long beforeId) {
    ObjectNode body = exchange(QUOTES + pageQuery(limit, beforeId), customerId, null, false);
    ObjectNode page = page(body);
    ArrayNode items = (ArrayNode) page.get("items");
    body.get("items").forEach(item -> items.add(task(item)));
    return page;
  }

  ObjectNode submit(String customerId, BookingQuoteController.QuoteSubmission submission) {
    return task(exchange(QUOTES, customerId, submission, false));
  }

  ObjectNode detail(String customerId, long taskId) {
    ObjectNode result = task(exchange(QUOTES + "/" + taskId, customerId, null, false));
    if (result.get("taskId").asLong() != taskId) throw invalidResponse();
    return result;
  }

  ObjectNode audit(int limit, Long beforeId, String customerId) {
    String path = AUDIT + pageQuery(limit, beforeId);
    if (customerId != null) path += "&owner=" + ownerFor(customerId);
    ObjectNode body = exchange(path, null, null, true);
    ObjectNode page = page(body);
    ArrayNode items = (ArrayNode) page.get("items");
    for (JsonNode entry : body.get("items")) {
      String owner = entry.path("owner").asText("");
      String prefix = namespace + "_";
      if (!owner.startsWith(prefix)) throw invalidResponse();
      String entryCustomerId = owner.substring(prefix.length());
      if (!validCustomerId(entryCustomerId)
          || (customerId != null && !customerId.equals(entryCustomerId))) {
        throw invalidResponse();
      }
      ObjectNode item = fields(entry, "taskId", "runId", "owner", "status", "recordedAt");
      item.put("customerId", entryCustomerId);
      items.add(item);
    }
    return page;
  }

  static boolean validCustomerId(String customerId) {
    return customerId != null && CUSTOMER_ID.matcher(customerId).matches();
  }

  private String ownerFor(String customerId) {
    if (!validCustomerId(customerId)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "BOOKING_INVALID_CUSTOMER", "Invalid customer identifier");
    }
    return namespace + "_" + customerId;
  }

  private ObjectNode exchange(
      String path, String customerId, BookingQuoteController.QuoteSubmission submission, boolean audit
  ) {
    try {
      HttpRequest.Builder request = requestBuilder(path, customerId, audit).header("Accept", "application/json");
      if (submission != null) {
        request.header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofByteArray(mapper.writeValueAsBytes(submission)));
      }
      HttpResponse<byte[]> response = http.send(request.build(), HttpResponse.BodyHandlers.ofByteArray());
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        throw upstreamError(response.statusCode());
      }
      if (mapper.readTree(response.body()) instanceof ObjectNode object) return object;
      throw invalidResponse();
    } catch (InterruptedException error) {
      Thread.currentThread().interrupt();
      throw unavailable();
    } catch (JsonProcessingException error) {
      throw invalidResponse();
    } catch (IOException error) {
      LOG.warn("Booking service unavailable ({})", error.getClass().getSimpleName());
      throw unavailable();
    }
  }

  void requireCustomerService() {
    token(false);
  }

  HttpResponse<byte[]> embedded(
      String path, String customerId, String method, Map<String, String> headers, byte[] body
  ) {
    try {
      HttpRequest.Builder request = requestBuilder(path, customerId, false);
      headers.forEach(request::header);
      request.method(
          method, body.length == 0 ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofByteArray(body)
      );
      return http.send(request.build(), HttpResponse.BodyHandlers.ofByteArray());
    } catch (IllegalArgumentException error) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid booking request");
    } catch (InterruptedException error) {
      Thread.currentThread().interrupt();
      throw unavailable();
    } catch (IOException error) {
      LOG.warn("Booking service unavailable ({})", error.getClass().getSimpleName());
      throw unavailable();
    }
  }

  private HttpRequest.Builder requestBuilder(String path, String customerId, boolean audit) {
    String token = token(audit);
    HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(baseUrl + path))
        .timeout(REQUEST_TIMEOUT)
        .header("Authorization", "Bearer " + token)
        .header("X-Booking-Platform", namespace);
    if (customerId != null) request.header("X-Booking-Owner", ownerFor(customerId));
    return request;
  }

  private String token(boolean audit) {
    String token = audit ? auditToken : serviceToken;
    if (baseUrl.isEmpty() || !BEARER_TOKEN.matcher(token).matches() || !NAMESPACE.matcher(namespace).matches()
        || (audit && auditToken.equals(serviceToken))) {
      throw unavailable();
    }
    return token;
  }

  private static String pageQuery(int limit, Long beforeId) {
    if (limit < 1 || limit > 100 || (beforeId != null && beforeId < 1)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "BOOKING_INVALID_PAGE", "Invalid booking page");
    }
    return "?limit=" + limit + (beforeId == null ? "" : "&beforeId=" + beforeId);
  }

  private ObjectNode page(ObjectNode body) {
    JsonNode cursor = body.get("nextBeforeId");
    if (!body.path("items").isArray() || cursor == null
        || (!cursor.isNull() && (!cursor.isIntegralNumber() || !cursor.canConvertToLong()
            || cursor.asLong() < 1))) {
      throw invalidResponse();
    }
    ObjectNode page = mapper.createObjectNode();
    page.set("nextBeforeId", cursor);
    page.putArray("items");
    return page;
  }

  private ObjectNode task(JsonNode source) {
    JsonNode taskId = source.path("taskId");
    if (!taskId.isIntegralNumber() || !taskId.canConvertToLong() || taskId.asLong() < 1) {
      throw invalidResponse();
    }
    ObjectNode task = fields(
        source, "taskId", "name", "originLocode", "destinationLocode", "containerCode",
        "carrier", "status", "createdAt"
    );
    projectArray(source.get("runs"), task.putArray("runs"), "runId", "status", "startedAt", "finishedAt");
    projectArray(
        source.get("quotes"), task.putArray("quotes"), "carrier", "status", "priceUsd", "vessel",
        "voyage", "etd", "eta"
    );
    return task;
  }

  private void projectArray(JsonNode source, ArrayNode target, String... allowedFields) {
    if (source == null) return;
    if (!source.isArray()) throw invalidResponse();
    source.forEach(item -> target.add(fields(item, allowedFields)));
  }

  private ObjectNode fields(JsonNode source, String... allowedFields) {
    if (!source.isObject()) throw invalidResponse();
    ObjectNode target = mapper.createObjectNode();
    for (String field : allowedFields) {
      JsonNode value = source.get(field);
      if (value != null && value.isValueNode()) target.set(field, value);
    }
    return target;
  }

  private static ApiException upstreamError(int code) {
    return switch (code) {
      case 400, 422 -> new ApiException(
          HttpStatus.BAD_REQUEST, "BOOKING_INVALID_QUOTE", "Check carrier, route, and container type");
      case 404 -> new ApiException(HttpStatus.NOT_FOUND, "BOOKING_QUOTE_NOT_FOUND", "Booking quote not found");
      case 409 -> new ApiException(HttpStatus.CONFLICT, "BOOKING_QUOTE_CONFLICT", "Booking request conflicts with an existing submission");
      case 429 -> new ApiException(HttpStatus.TOO_MANY_REQUESTS, "BOOKING_BUSY", "Booking quote service is busy");
      default -> {
        LOG.warn("Booking service request returned HTTP {}", code);
        yield unavailable();
      }
    };
  }

  private static ApiException invalidResponse() {
    return new ApiException(HttpStatus.BAD_GATEWAY, "BOOKING_INVALID_RESPONSE", "Invalid booking service response");
  }

  private static ApiException unavailable() {
    return new ApiException(
        HttpStatus.SERVICE_UNAVAILABLE, "BOOKING_UNAVAILABLE", "Booking quote service unavailable"
    );
  }

  private static String validatedBaseUrl(String configured) {
    if (configured.isBlank()) return "";
    URI uri;
    try {
      uri = URI.create(configured.strip());
    } catch (IllegalArgumentException error) {
      throw new IllegalArgumentException("Invalid booking service base URL");
    }
    if (!("http".equalsIgnoreCase(uri.getScheme()) || "https".equalsIgnoreCase(uri.getScheme()))
        || uri.getHost() == null || uri.getUserInfo() != null || uri.getRawQuery() != null
        || uri.getRawFragment() != null || !uri.getRawPath().matches("/?")) {
      throw new IllegalArgumentException("Booking service base URL must be an HTTP origin");
    }
    return configured.strip().replaceFirst("/$", "");
  }
}
