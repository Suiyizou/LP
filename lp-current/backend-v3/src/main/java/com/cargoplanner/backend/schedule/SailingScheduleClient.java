package com.cargoplanner.backend.schedule;

import com.cargoplanner.backend.common.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.StreamSupport;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriComponentsBuilder;

@Component
public class SailingScheduleClient {
  private static final int MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
  private static final List<String> PORT_FIELDS = List.of(
      "id", "name", "nameZh", "localName", "country", "countryCode", "code", "locode", "region", "city", "aliases"
  );
  private static final List<String> COSCO_CITY_FIELDS = List.of(
      "uuid", "name", "fullName", "locode", "cityCode", "country"
  );
  private static final List<String> SCHEDULE_FIELDS = List.of(
      "id", "source", "sourceDescription", "carrier", "carrierCode", "serviceName", "routeName",
      "vesselName", "voyageNumber", "originPort", "originPortCode", "destinationPort", "destinationPortCode",
      "etd", "eta", "etdTimeKnown", "etaTimeKnown", "originalEtd", "originalEta",
      "transitDays", "transitDaysBasis", "direct", "stopCount", "cargoNature", "frequency", "scheduleStatus",
      "tags", "delayHours", "terminal", "destinationTerminal", "terminalRemark",
      "cutOffTime", "siCutOffTime", "availableTime", "lastUpdated", "transitPorts", "routeNodes"
  );
  private static final List<String> TRANSIT_FIELDS = List.of(
      "portName", "portCode", "terminal", "arrivalTime", "departureTime", "waitingHours",
      "nextVesselName", "nextVoyageNumber"
  );
  private static final List<String> ROUTE_NODE_FIELDS = List.of(
      "portName", "portCode", "terminal", "date", "time", "type"
  );
  private static final List<String> INLAND_RAIL_FIELDS = List.of(
      "id", "vessel", "voyage", "origin", "departure", "dischargePort", "dischargeEta",
      "facility", "modes", "requestedDestination", "destinationEta"
  );
  private static final List<String> ALTERNATE_LOADING_FIELDS = List.of(
      "id", "origin", "loadingPort", "departure", "vessel", "voyage", "destination", "arrival"
  );
  private static final List<String> PROVIDER_NOTICE_CODES = List.of(
      "CMA_MAINTENANCE", "MAERSK_CONFIG_REQUIRED", "PUBLICATION_UNSUPPORTED", "INLAND_UNSUPPORTED",
      "PORT_NOT_FOUND", "RESULT_PORT_MISMATCH", "AUTH_REQUIRED", "PARSE_INCOMPLETE", "RESPONSE_INVALID",
      "ACCESS_BLOCKED", "RATE_LIMITED", "CAPTCHA_REQUIRED", "VERIFICATION_REQUIRED", "TIMEOUT",
      "COUNT_RECONCILIATION_INCOMPLETE", "LIVE_FETCH_DISABLED"
  );

  private final RestClient restClient;
  private final ObjectMapper mapper;
  private final URI baseUri;

  public SailingScheduleClient(
      @Value("${app.sailing-schedule.base-url:${APP_SAILING_SCHEDULE_BASE_URL:http://127.0.0.1:3100}}") String baseUrl,
      ObjectMapper mapper
  ) {
    this.baseUri = baseUrl.isBlank() ? null : origin(baseUrl.strip());
    this.mapper = mapper;
    SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory() {
      @Override
      protected void prepareConnection(HttpURLConnection connection, String method) throws IOException {
        super.prepareConnection(connection, method);
        connection.setInstanceFollowRedirects(false);
      }
    };
    factory.setConnectTimeout(Duration.ofSeconds(3));
    factory.setReadTimeout(Duration.ofSeconds(12));
    this.restClient = RestClient.builder().requestFactory(factory).build();
  }

  public JsonNode ports(String query, int pageSize) {
    ObjectNode payload = load("/api/ports/search", Map.of("q", query, "pageSize", pageSize));
    payload.retain("data", "pagination");
    keepPagination(payload);
    keepFields(payload.path("data"), PORT_FIELDS);
    return payload;
  }

  public JsonNode coscoCities(String query) {
    ObjectNode payload = load("/api/cosco/cities/search", Map.of("q", query));
    payload.retain("data");
    keepFields(payload.path("data"), COSCO_CITY_FIELDS);
    return payload;
  }

  public JsonNode search(Map<String, Object> params) {
    ObjectNode payload = load("/api/schedules/search", params);
    payload.retain("data", "pagination", "done", "providers");
    keepPagination(payload);
    for (JsonNode row : payload.path("data")) {
      object(row).retain(SCHEDULE_FIELDS);
      keepFields(row.path("transitPorts"), TRANSIT_FIELDS);
      keepFields(row.path("routeNodes"), ROUTE_NODE_FIELDS);
    }
    for (JsonNode item : payload.path("providers")) {
      ObjectNode provider = object(item);
      JsonNode warnings = provider.remove("warnings");
      provider.retain("code", "status", "resultCount", "inlandRail", "alternateLoading");
      keepFields(provider.path("inlandRail"), INLAND_RAIL_FIELDS);
      keepFields(provider.path("alternateLoading"), ALTERNATE_LOADING_FIELDS);
      addNoticeCodes(provider, warnings);
    }
    return payload;
  }

  private static void keepPagination(ObjectNode payload) {
    object(payload.path("pagination")).retain("page", "pageSize", "total", "totalPages");
  }

  private static void keepFields(JsonNode rows, List<String> fields) {
    for (JsonNode row : rows) {
      object(row).retain(fields);
    }
  }

  private static void addNoticeCodes(ObjectNode provider, JsonNode warnings) {
    if (warnings == null || !warnings.isArray()) return;
    List<String> messages = StreamSupport.stream(warnings.spliterator(), false)
        .filter(JsonNode::isTextual)
        .map(item -> item.textValue().toUpperCase(Locale.ROOT))
        .toList();
    List<String> notices = PROVIDER_NOTICE_CODES.stream()
        .filter(code -> messages.stream().anyMatch(message -> message.contains(code)))
        .toList();
    if (!notices.isEmpty()) {
      ArrayNode array = provider.putArray("noticeCodes");
      notices.forEach(array::add);
    }
  }

  private ObjectNode load(String path, Map<String, Object> params) {
    if (baseUri == null) throw unavailable();

    UriComponentsBuilder uri = UriComponentsBuilder.fromUri(baseUri).replacePath(path);
    params.keySet().forEach(key -> uri.queryParam(key, "{" + key + "}"));
    URI requestUri = uri.encode().buildAndExpand(params).toUri();
    try {
      return restClient.get()
          .uri(requestUri)
          .accept(MediaType.APPLICATION_JSON)
          .exchange((request, response) -> {
            if (!response.getStatusCode().is2xxSuccessful()) throw upstreamError();
            byte[] body = response.getBody().readNBytes(MAX_RESPONSE_BYTES + 1);
            if (body.length > MAX_RESPONSE_BYTES) throw upstreamError();
            ObjectNode payload;
            try {
              payload = object(mapper.readTree(body));
            } catch (IOException error) {
              throw upstreamError();
            }
            if (!payload.path("data").isArray()) throw upstreamError();
            return payload;
          });
    } catch (ResourceAccessException error) {
      if (error.getMostSpecificCause() instanceof SocketTimeoutException) {
        throw new ApiException(HttpStatus.GATEWAY_TIMEOUT, "SAILING_SCHEDULE_TIMEOUT", "The sailing schedule service timed out");
      }
      throw unavailable();
    } catch (RestClientException error) {
      throw upstreamError();
    }
  }

  private static ObjectNode object(JsonNode value) {
    if (value instanceof ObjectNode object) return object;
    throw upstreamError();
  }

  private static URI origin(String value) {
    URI uri = URI.create(value);
    if (uri.getHost() == null || (!"http".equalsIgnoreCase(uri.getScheme()) && !"https".equalsIgnoreCase(uri.getScheme()))
        || uri.getUserInfo() != null || uri.getRawQuery() != null || uri.getRawFragment() != null
        || !(uri.getRawPath().isEmpty() || "/".equals(uri.getRawPath()))) {
      throw new IllegalArgumentException("APP_SAILING_SCHEDULE_BASE_URL must be an HTTP(S) origin");
    }
    return uri;
  }

  private static ApiException unavailable() {
    return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "SAILING_SCHEDULE_UNAVAILABLE", "The sailing schedule service is unavailable");
  }

  private static ApiException upstreamError() {
    return new ApiException(HttpStatus.BAD_GATEWAY, "SAILING_SCHEDULE_UPSTREAM_ERROR", "The sailing schedule service returned an invalid response");
  }
}
