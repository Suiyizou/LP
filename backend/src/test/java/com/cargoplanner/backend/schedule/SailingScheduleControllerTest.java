package com.cargoplanner.backend.schedule;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.cargoplanner.backend.common.ApiExceptionHandler;
import com.cargoplanner.backend.common.ApiPathSanitizationFilter;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class SailingScheduleControllerTest {
  private static final String API = "/api/public/sailing-schedules";

  @Test
  void adaptsPortLookupsAndPollingResponsesFromOceanScope() throws Exception {
    AtomicReference<String> portsQuery = new AtomicReference<>();
    AtomicReference<String> citiesQuery = new AtomicReference<>();
    AtomicReference<String> schedulesQuery = new AtomicReference<>();
    HttpServer upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext("/api/ports/search", exchange -> {
      portsQuery.set(exchange.getRequestURI().getRawQuery());
      reply(exchange, """
          {"data":[{"id":"port-1","name":"Port +","code":"DEHAM","unexpected":"private"}],
           "pagination":{"page":1,"pageSize":12,"total":1,"totalPages":1}}
          """);
    });
    upstream.createContext("/api/cosco/cities/search", exchange -> {
      citiesQuery.set(exchange.getRequestURI().getRawQuery());
      reply(exchange, """
          {"data":[{"uuid":"123","name":"New Port","fullName":"New Port,Country,NLRTM","locode":"NLRTM",
                    "cityCode":"RTM","country":"Country","unexpected":"private"}]}
          """);
    });
    upstream.createContext("/api/schedules/search", exchange -> {
      schedulesQuery.set(exchange.getRequestURI().getRawQuery());
      reply(exchange, """
          {"data":[{"id":"schedule-1","carrierCode":"COSCO","eta":"","direct":null,
                    "cargoNature":"FCL","originalEtd":"2026-11-19",
                    "transitPorts":[{"portCode":"SGSIN","nextVesselName":"Example","waitingHours":4,"raw":"private"}],
                    "routeNodes":[{"portCode":"NLRTM","type":"origin","hidden":"private"}],
                    "rawSourceData":"private"}],
           "pagination":{"page":2,"pageSize":20,"total":21,"totalPages":2},"done":false,
           "providers":[{"code":"COSCO","status":"fetching","resultCount":1,
                         "warnings":["private", "COSCO_RATE_LIMITED: raw details"],
                         "inlandRail":[{"facility":"T1","dischargePort":"Port","privateData":"private"}]},
                        {"code":"OOCL","status":"success","resultCount":0,
                         "alternateLoading":[{"loadingPort":"Another Port","voyage":"1A","raw":"private"}]}]}
          """);
    });
    upstream.start();
    try {
      MockMvc mvc = controller("http://127.0.0.1:" + upstream.getAddress().getPort());

      mvc.perform(get(API + "/ports").param("q", "Port +上海"))
          .andExpect(status().isOk())
          .andExpect(header().string("Cache-Control", "no-store"))
          .andExpect(jsonPath("$.data[0].code").value("DEHAM"))
          .andExpect(jsonPath("$.data[0].unexpected").doesNotExist());
      assertThat(portsQuery.get()).contains("q=Port%20%2B%E4%B8%8A%E6%B5%B7", "pageSize=12");

      mvc.perform(get(API + "/ports").param("q", "New Port").param("source", "cosco"))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.data[0].uuid").value("123"))
          .andExpect(jsonPath("$.data[0].unexpected").doesNotExist());
      assertThat(citiesQuery.get()).isEqualTo("q=New%20Port");

      mvc.perform(get(API + "/search")
              .param("origin", "port-1").param("destination", "SGSIN")
              .param("dateFrom", "2026-11-19").param("dateTo", "2026-11-26")
              .param("page", "2").param("direct", "false").param("refresh", "true"))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.done").value(false))
          .andExpect(jsonPath("$.pagination.totalPages").value(2))
          .andExpect(jsonPath("$.providers[0].status").value("fetching"))
          .andExpect(jsonPath("$.providers[0].noticeCodes[0]").value("RATE_LIMITED"))
          .andExpect(jsonPath("$.providers[0].inlandRail[0].facility").value("T1"))
          .andExpect(jsonPath("$.providers[0].inlandRail[0].privateData").doesNotExist())
          .andExpect(jsonPath("$.providers[1].alternateLoading[0].loadingPort").value("Another Port"))
          .andExpect(jsonPath("$.providers[1].alternateLoading[0].raw").doesNotExist())
          .andExpect(jsonPath("$.providers[0].warnings").doesNotExist())
          .andExpect(jsonPath("$.data[0].eta").value(""))
          .andExpect(jsonPath("$.data[0].cargoNature").value("FCL"))
          .andExpect(jsonPath("$.data[0].originalEtd").value("2026-11-19"))
          .andExpect(jsonPath("$.data[0].routeNodes[0].type").value("origin"))
          .andExpect(jsonPath("$.data[0].routeNodes[0].hidden").doesNotExist())
          .andExpect(jsonPath("$.data[0].transitPorts[0].nextVesselName").value("Example"))
          .andExpect(jsonPath("$.data[0].transitPorts[0].waitingHours").value(4))
          .andExpect(jsonPath("$.data[0].transitPorts[0].raw").doesNotExist())
          .andExpect(jsonPath("$.data[0].rawSourceData").doesNotExist());
      assertThat(schedulesQuery.get())
          .contains("origin=port-1", "destination=SGSIN", "dateFrom=2026-11-19", "dateTo=2026-11-26",
              "page=2", "pageSize=20", "direct=false")
          .doesNotContain("refresh");

      mvc.perform(get(API + "/search")
              .param("origin", "New Port").param("destination", "SGSIN")
              .param("originCity", "New Port,Country,NLRTM").param("originCityUuid", "123")
              .param("dateFrom", "2026-11-19").param("dateTo", "2026-11-26")
              .param("sort", "earliestArrival").param("retry", "true").param("refresh", "true"))
          .andExpect(status().isOk());
      assertThat(schedulesQuery.get()).contains("origin=New%20Port", "originCity=New%20Port%2CCountry%2CNLRTM",
          "originCityUuid=123", "sort=earliestArrival", "refresh=true", "retry=true");
    } finally {
      upstream.stop(0);
    }
  }

  @Test
  void distinguishesInvalidInputFromUnavailableSchedules() throws Exception {
    MockMvc mvc = controller("");
    mvc.perform(get(API + "/search").param("origin", "CNSHA").param("destination", "SGSIN")
            .param("dateFrom", "2026-02-30").param("dateTo", "2026-03-07"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("SAILING_SCHEDULE_INVALID_QUERY"));
    mvc.perform(get(API + "/search").param("origin", "CNSHA").param("destination", "SGSIN")
            .param("dateFrom", "2026-01-01").param("dateTo", "2026-03-12"))
        .andExpect(status().isBadRequest());
    mvc.perform(get(API + "/search").param("origin", "CNSHA").param("destination", "SGSIN")
            .param("dateFrom", "2026-01-01").param("dateTo", "2026-03-11")
            .param("originCity", "Shanghai,China,(.*)+").param("originCityUuid", "123"))
        .andExpect(status().isBadRequest());
    mvc.perform(get(API + "/search").param("origin", "CNSHA").param("destination", "SGSIN")
            .param("dateFrom", "2026-01-01").param("dateTo", "2026-03-11").param("sort", "unexpected"))
        .andExpect(status().isBadRequest());
    mvc.perform(get(API + "/search").param("origin", "CNSHA").param("destination", "SGSIN")
            .param("dateFrom", "2026-01-01").param("dateTo", "2026-03-11"))
        .andExpect(status().isServiceUnavailable())
        .andExpect(jsonPath("$.code").value("SAILING_SCHEDULE_UNAVAILABLE"));
  }

  private static MockMvc controller(String baseUrl) {
    return MockMvcBuilders.standaloneSetup(new SailingScheduleController(
        new SailingScheduleClient(baseUrl, new ObjectMapper())))
        .setControllerAdvice(new ApiExceptionHandler())
        .addFilters(new ApiPathSanitizationFilter())
        .build();
  }

  private static void reply(HttpExchange exchange, String json) throws IOException {
    byte[] body = json.getBytes(StandardCharsets.UTF_8);
    exchange.getResponseHeaders().set("Content-Type", "application/json");
    exchange.sendResponseHeaders(200, body.length);
    try (var output = exchange.getResponseBody()) {
      output.write(body);
    }
  }
}
