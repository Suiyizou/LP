package com.cargoplanner.backend.booking;

import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.customer.CustomerAuthService;
import com.cargoplanner.backend.customer.CustomerPrincipal;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

@Component
class BookingEmbedSession {
  private static final String COOKIE_NAME = "booking_embed_session";
  private static final int MAX_SESSIONS = 4096;

  private final CustomerAuthService auth;
  private final MenuPermissions menus;
  private final boolean forceSecureCookie;
  private final Map<String, Session> sessions = new LinkedHashMap<>();

  BookingEmbedSession(
      CustomerAuthService auth,
      MenuPermissions menus,
      @Value("${app.booking.secure-cookie:${APP_BOOKING_SECURE_COOKIE:false}}") boolean forceSecureCookie
  ) {
    this.auth = auth;
    this.menus = menus;
    this.forceSecureCookie = forceSecureCookie;
  }

  synchronized ResponseCookie issue(String customerId, String token, boolean secure) {
    if (token == null || token.isBlank()) throw expired();
    Instant now = Instant.now();
    Duration lifetime = Duration.ofHours(Math.max(1, auth.sessionTtlHours()));
    sessions.values().removeIf(session -> !session.expiresAt().isAfter(now));
    String ticket = sessions.entrySet().stream()
        .filter(entry -> entry.getValue().customerId().equals(customerId)
            && entry.getValue().token().equals(token))
        .map(Map.Entry::getKey)
        .findFirst()
        .orElseGet(() -> UUID.randomUUID().toString());
    if (!sessions.containsKey(ticket) && sessions.size() >= MAX_SESSIONS) {
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "BOOKING_EMBED_BUSY", "Booking session limit reached");
    }
    sessions.put(ticket, new Session(customerId, token, now.plus(lifetime)));
    return cookie(secure).value(ticket).maxAge(lifetime).build();
  }

  String authenticate(HttpServletRequest request) {
    String ticket = ticketFrom(request);
    Session session = find(ticket);
    if (session == null) throw expired();
    try {
      CustomerPrincipal customer = auth.authenticate(session.token(), request);
      String customerId = BookingQuoteController.requireCustomerId(customer);
      MenuPermissions.require(menus.current(customer), "booking");
      if (session.customerId().equals(customerId)) return customerId;
    } catch (ApiException error) {
      if (error.status() != HttpStatus.UNAUTHORIZED && error.status() != HttpStatus.FORBIDDEN) throw error;
    }
    revoke(ticket);
    throw expired();
  }

  ResponseCookie clear(boolean secure) {
    return cookie(secure).maxAge(Duration.ZERO).build();
  }

  private ResponseCookie.ResponseCookieBuilder cookie(boolean secure) {
    return ResponseCookie.from(COOKIE_NAME)
        .httpOnly(true)
        .secure(forceSecureCookie || secure)
        .sameSite("Strict")
        .path(BookingEmbedController.EMBED_PATH);
  }

  private synchronized Session find(String ticket) {
    Session session = sessions.get(ticket);
    if (session == null || session.expiresAt().isAfter(Instant.now())) return session;
    sessions.remove(ticket);
    return null;
  }

  private synchronized void revoke(String ticket) {
    sessions.remove(ticket);
  }

  private static String ticketFrom(HttpServletRequest request) {
    Cookie[] cookies = request.getCookies();
    if (cookies != null) {
      for (Cookie cookie : cookies) {
        if (COOKIE_NAME.equals(cookie.getName())) return cookie.getValue();
      }
    }
    return null;
  }

  private static ApiException expired() {
    return new ApiException(HttpStatus.UNAUTHORIZED, "BOOKING_EMBED_EXPIRED", "Booking session expired");
  }

  private record Session(String customerId, String token, Instant expiresAt) {}
}
