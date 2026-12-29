package com.cargoplanner.backend.shipment;

import com.cargoplanner.backend.common.ApiException;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.List;
import org.springframework.http.HttpStatus;

public record InlandTrackingLink(
    String containerNumber,
    String loadNumber,
    String carrierName,
    String url
) {
  public static List<InlandTrackingLink> validate(List<InlandTrackingLink> links) {
    if (links == null || links.size() > 50) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Provide up to 50 inland tracking links");
    }
    return links.stream().map(InlandTrackingLink::normalize).toList();
  }

  private static InlandTrackingLink normalize(InlandTrackingLink link) {
    if (link == null) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Inland tracking link is required");
    }
    String url = link.url() == null ? "" : link.url().trim();
    try {
      URI uri = new URI(url);
      if (url.length() > 8192 || uri.getHost() == null
          || !("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))
          || uri.getRawUserInfo() != null || url.indexOf('\\') >= 0
          || url.chars().anyMatch(Character::isISOControl)) {
        throw new URISyntaxException(url, "Invalid tracking URL");
      }
    } catch (URISyntaxException error) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Inland tracking URL must be a valid HTTP or HTTPS link without embedded credentials");
    }
    return new InlandTrackingLink(
        label(link.containerNumber()), label(link.loadNumber()), label(link.carrierName()), url
    );
  }

  private static String label(String value) {
    if (value == null || value.isBlank()) return null;
    String normalized = value.trim();
    if (normalized.length() > 160 || normalized.chars().anyMatch(Character::isISOControl)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Inland tracking labels must be at most 160 characters without control characters");
    }
    return normalized;
  }
}
