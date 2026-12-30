package com.cargoplanner.backend.booking;

import static com.cargoplanner.backend.customer.CustomerAuthInterceptor.CURRENT_CUSTOMER_ATTRIBUTE;

import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.customer.CustomerPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class BookingEmbedController {
  public static final String EMBED_PATH = "/api/customer/booking/embed";
  private static final MediaType HTML = MediaType.parseMediaType("text/html;charset=UTF-8");
  private static final int MAX_FORM_BYTES = 128 * 1024;
  private static final int MAX_QUERY_LENGTH = 8_192;
  private static final String ID = "[1-9][0-9]{0,18}";
  private static final String COMPARE_TASK = "/compare/" + ID;
  private static final String TASK = "/tasks/" + ID;
  private static final Set<String> GET_PAGES = Set.of(
      "/", "/tasks", "/tasks/new", "/tasks/carrier-availability", "/tasks/fx-check", "/compare"
  );
  private static final Pattern GET_DETAIL = Pattern.compile(
      TASK + "|" + COMPARE_TASK + "(?:/poll|/export\\.xlsx|/quote/" + ID
          + "(?:/sailings|/sailing/" + ID + "/fees))?"
  );
  private static final Set<String> GET_ASSETS = Set.of(
      "/static/css/app.css",
      "/static/js/htmx-lite.js",
      "/static/js/sailing-detail-tabs.js",
      "/static/js/msc-fees.js",
      "/static/js/compare-task-tabs.js",
      "/static/js/list-loader.js"
  );
  private static final Pattern POST_TASK = Pattern.compile(
      "/tasks/create|" + TASK + "/quote|" + COMPARE_TASK + "/(?:refresh(?:/[A-Za-z]{2,12})?|refresh-unpriced)"
  );
  private static final List<String> REQUEST_HEADERS = List.of(
      "Accept", "Content-Type", "HX-Request", "X-List-Page"
  );
  private static final List<String> RESPONSE_HEADERS = List.of(
      "Content-Type", "Content-Disposition", "HX-Refresh"
  );

  private final BookingBridgeClient client;
  private final BookingEmbedSession sessions;

  BookingEmbedController(BookingBridgeClient client, BookingEmbedSession sessions) {
    this.client = client;
    this.sessions = sessions;
  }

  @PostMapping("/api/customer/booking/ui-session")
  ResponseEntity<Map<String, String>> createSession(
      @RequestAttribute(value = CURRENT_CUSTOMER_ATTRIBUTE, required = false) CustomerPrincipal customer,
      HttpServletRequest request
  ) {
    String customerId = BookingQuoteController.requireCustomerId(customer);
    client.requireCustomerService();
    String cookie = sessions.issue(customerId, request.getHeader("X-Customer-Token"), request.isSecure()).toString();
    return ResponseEntity.ok().cacheControl(CacheControl.noStore())
        .header(HttpHeaders.SET_COOKIE, cookie)
        .body(Map.of("url", EMBED_PATH + "/"));
  }

  @RequestMapping({EMBED_PATH, EMBED_PATH + "/{*path}"})
  ResponseEntity<byte[]> embed(HttpServletRequest request) {
    String rawPath = request.getRequestURI().substring(request.getContextPath().length());
    String path = rawPath.substring(EMBED_PATH.length());
    if (path.isEmpty()) path = "/";
    String method = request.getMethod();
    boolean get = "GET".equals(method) || "HEAD".equals(method);
    boolean allowed = get
        ? GET_PAGES.contains(path) || GET_DETAIL.matcher(path).matches() || GET_ASSETS.contains(path)
        : "POST".equals(method) && POST_TASK.matcher(path).matches();
    if (!allowed) return page(HttpStatus.NOT_FOUND, "订舱页面不存在", null);
    if (!get && !"same-origin".equals(request.getHeader("Sec-Fetch-Site"))) {
      return page(HttpStatus.FORBIDDEN, "请在主系统内提交询价", null);
    }

    try {
      String customerId = sessions.authenticate(request);
      String query = request.getQueryString();
      if (query != null && (query.length() > MAX_QUERY_LENGTH || query.indexOf('#') >= 0)) {
        return page(HttpStatus.BAD_REQUEST, "查询参数无效", null);
      }
      byte[] body = get ? new byte[0] : readForm(request);
      String target = EMBED_PATH + path + (query == null ? "" : "?" + query);
      var headers = new LinkedHashMap<String, String>();
      for (String name : REQUEST_HEADERS) {
        String value = request.getHeader(name);
        if (value != null) headers.put(name, value);
      }
      return proxyResponse(client.embedded(target, customerId, method, headers, body));
    } catch (ApiException error) {
      if (error.status() == HttpStatus.UNAUTHORIZED) {
        String cookie = sessions.clear(request.isSecure()).toString();
        return page(HttpStatus.UNAUTHORIZED, "订舱会话已失效", cookie);
      }
      return page(error.status(), "订舱服务暂不可用", null);
    }
  }

  private static byte[] readForm(HttpServletRequest request) {
    String contentType = request.getContentType();
    boolean form = contentType != null && contentType.split(";", 2)[0].strip()
        .equalsIgnoreCase(MediaType.APPLICATION_FORM_URLENCODED_VALUE);
    if (contentType != null && !form) {
      throw new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Unsupported booking form");
    }
    try {
      byte[] data = request.getInputStream().readNBytes(MAX_FORM_BYTES + 1);
      if (data.length > MAX_FORM_BYTES) throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "Booking form too large");
      if (data.length > 0 && !form) {
        throw new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Unsupported booking form");
      }
      return data;
    } catch (IOException error) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid booking form");
    }
  }

  private static ResponseEntity<byte[]> proxyResponse(HttpResponse<byte[]> upstream) {
    ResponseEntity.BodyBuilder response = secured(ResponseEntity.status(upstream.statusCode()));
    for (String name : RESPONSE_HEADERS) {
      upstream.headers().firstValue(name).ifPresent(value -> response.header(name, value));
    }
    for (String header : List.of("Location", "HX-Redirect", "X-Next-Page")) {
      String url = upstream.headers().firstValue(header).orElse(null);
      if (url == null || url.isEmpty()) continue;
      if (!allowedRedirect(url)) return page(HttpStatus.BAD_GATEWAY, "订舱链接无效", null);
      response.header(header, url);
    }
    return response.body(upstream.body());
  }

  private static boolean allowedRedirect(String value) {
    try {
      URI uri = URI.create(value);
      String path = uri.getRawPath();
      if (uri.isAbsolute() || uri.getRawAuthority() != null || path == null || !path.startsWith(EMBED_PATH + "/")) {
        return false;
      }
      String suffix = path.substring(EMBED_PATH.length());
      return GET_PAGES.contains(suffix) || GET_DETAIL.matcher(suffix).matches();
    } catch (IllegalArgumentException error) {
      return false;
    }
  }

  private static ResponseEntity<byte[]> page(HttpStatus status, String title, String cookie) {
    String metadata = status == HttpStatus.UNAUTHORIZED
        ? "<meta name=\"booking-embed-status\" content=\"expired\">" : "";
    String html = "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\">" + metadata
        + "<title>" + title + "</title></head><body><main><h1>" + title + "</h1></main></body></html>";
    ResponseEntity.BodyBuilder response = secured(ResponseEntity.status(status)).contentType(HTML);
    if (cookie != null) response.header(HttpHeaders.SET_COOKIE, cookie);
    return response.body(html.getBytes(StandardCharsets.UTF_8));
  }

  private static ResponseEntity.BodyBuilder secured(ResponseEntity.BodyBuilder response) {
    return response.cacheControl(CacheControl.noStore())
        .header("X-Frame-Options", "SAMEORIGIN")
        .header("X-Content-Type-Options", "nosniff")
        .header("Content-Security-Policy", "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'");
  }
}
