package com.cargoplanner.backend.schedule;

import com.cargoplanner.backend.common.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/public/sailing-schedules")
public class SailingScheduleController {
  private static final Pattern PORT_ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");
  private static final Pattern DATE = Pattern.compile("[0-9]{4}-[0-9]{2}-[0-9]{2}");
  private static final Pattern CITY_SUFFIX = Pattern.compile("[\\p{L}\\p{N}\\p{M}\\p{Zs}.'’/&-]+");
  private static final Set<String> SORTS = Set.of(
      "recommended", "earliestDeparture", "earliestArrival", "shortestTransit", "fewestStops"
  );

  private final SailingScheduleClient client;

  public SailingScheduleController(SailingScheduleClient client) {
    this.client = client;
  }

  @GetMapping("/ports")
  public JsonNode ports(
      @RequestParam(defaultValue = "") String q,
      @RequestParam(defaultValue = "12") String pageSize,
      @RequestParam(defaultValue = "") String source
  ) {
    String query = q.strip();
    if (!lookupText(query, 80)) {
      throw invalidQuery("Invalid port search term");
    }
    return switch (source) {
      case "" -> client.ports(query, positiveInteger(pageSize, 100, "pageSize"));
      case "cosco" -> client.coscoCities(query);
      default -> throw invalidQuery("Unknown port search source");
    };
  }

  @GetMapping("/search")
  public JsonNode search(
      @RequestParam(defaultValue = "") String origin,
      @RequestParam(defaultValue = "") String destination,
      @RequestParam(defaultValue = "") String dateFrom,
      @RequestParam(defaultValue = "") String dateTo,
      @RequestParam(defaultValue = "1") String page,
      @RequestParam(defaultValue = "20") String pageSize,
      @RequestParam(defaultValue = "") String direct,
      @RequestParam Map<String, String> options
  ) {
    Map<String, Object> params = new LinkedHashMap<>();
    putLocation(params, options, "origin", origin);
    putLocation(params, options, "destination", destination);
    String originCityId = options.getOrDefault("originCityUuid", "");
    String destinationCityId = options.getOrDefault("destinationCityUuid", "");
    boolean sameLocation = !originCityId.isEmpty() && !destinationCityId.isEmpty()
        ? originCityId.equalsIgnoreCase(destinationCityId)
        : origin.strip().equalsIgnoreCase(destination.strip());
    if (sameLocation) {
      throw invalidQuery("Choose different origin and destination ports");
    }
    LocalDate start = date(dateFrom);
    LocalDate end = date(dateTo);
    long span = ChronoUnit.DAYS.between(start, end);
    if (span < 0 || span >= 70) {
      throw invalidQuery("Choose a date range of up to 70 days");
    }

    int requestedPage = positiveInteger(page, 1_000, "page");
    params.put("dateFrom", start);
    params.put("dateTo", end);
    params.put("page", requestedPage);
    params.put("pageSize", positiveInteger(pageSize, 100, "pageSize"));
    if (!direct.isEmpty()) {
      params.put("direct", requiredBoolean(direct, "direct"));
    }
    String sort = options.getOrDefault("sort", "");
    if (!sort.isEmpty()) {
      if (!SORTS.contains(sort)) throw invalidQuery("Unknown schedule sort");
      params.put("sort", sort);
    }
    // Polls and subsequent pages read the existing upstream query state.
    boolean refresh = optionalBoolean(options, "refresh");
    boolean retry = optionalBoolean(options, "retry");
    if (requestedPage == 1 && refresh) params.put("refresh", true);
    if (requestedPage == 1 && retry) params.put("retry", true);
    return client.search(params);
  }

  private static void putLocation(
      Map<String, Object> params, Map<String, String> options, String field, String port
  ) {
    String city = options.getOrDefault(field + "City", "").strip();
    String cityId = options.getOrDefault(field + "CityUuid", "");
    boolean hasCity = !city.isEmpty() || !cityId.isEmpty();
    if (!PORT_ID.matcher(port).matches() && (!hasCity || port.isBlank() || !lookupText(port, 120))) {
      throw invalidQuery("Invalid " + field + " port");
    }
    params.put(field, port);
    if (hasCity) {
      // OceanScope interpolates the final city segment into a regular expression.
      String finalSegment = city.substring(city.lastIndexOf(',') + 1);
      if (!lookupText(city, 180) || !CITY_SUFFIX.matcher(finalSegment).matches()
          || !PORT_ID.matcher(cityId).matches()) {
        throw invalidQuery("Invalid " + field + " carrier location");
      }
      params.put(field + "City", city);
      params.put(field + "CityUuid", cityId);
    }
  }

  private static boolean lookupText(String value, int maxLength) {
    return value.length() <= maxLength && value.chars().noneMatch(Character::isISOControl);
  }

  private static boolean optionalBoolean(Map<String, String> options, String field) {
    String value = options.getOrDefault(field, "");
    return !value.isEmpty() && requiredBoolean(value, field);
  }

  private static boolean requiredBoolean(String value, String field) {
    if (!"true".equals(value) && !"false".equals(value)) {
      throw invalidQuery(field + " must be true or false");
    }
    return Boolean.parseBoolean(value);
  }

  private static LocalDate date(String value) {
    if (DATE.matcher(value).matches()) {
      try {
        LocalDate parsed = LocalDate.parse(value);
        if (parsed.getYear() > 0) return parsed;
      } catch (DateTimeParseException ignored) {
        // Report invalid calendar dates as request errors.
      }
    }
    throw invalidQuery("Dates must use YYYY-MM-DD format");
  }

  private static int positiveInteger(String value, int max, String field) {
    try {
      int number = Integer.parseInt(value);
      if (number >= 1 && number <= max) return number;
    } catch (NumberFormatException ignored) {
      // Report invalid page parameters as request errors.
    }
    throw invalidQuery(field + " must be between 1 and " + max);
  }

  private static ApiException invalidQuery(String message) {
    return new ApiException(HttpStatus.BAD_REQUEST, "SAILING_SCHEDULE_INVALID_QUERY", message);
  }
}
