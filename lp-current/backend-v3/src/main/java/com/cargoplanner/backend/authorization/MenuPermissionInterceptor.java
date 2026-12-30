package com.cargoplanner.backend.authorization;

import static com.cargoplanner.backend.auth.UserAuthInterceptor.CURRENT_USER_ATTRIBUTE;
import static com.cargoplanner.backend.customer.CustomerAuthInterceptor.CURRENT_CUSTOMER_ATTRIBUTE;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.booking.BookingEmbedController;
import com.cargoplanner.backend.customer.CustomerPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;

/** Use the matched controller pattern instead of interpreting a user-provided URL. */
public class MenuPermissionInterceptor implements HandlerInterceptor {
  private final MenuPermissions permissions;

  public MenuPermissionInterceptor(MenuPermissions permissions) { this.permissions = permissions; }

  @Override
  public boolean preHandle(HttpServletRequest req, HttpServletResponse res, Object handler) {
    if ("OPTIONS".equalsIgnoreCase(req.getMethod())) return true;
    Object matched = req.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
    if (matched == null) throw MenuPermissions.denied();
    String path = matched.toString();
    // The user administration form manages employee agents. Keep the deprecated
    // customer-to-customer bindings and all other agent-management routes closed.
    if (under(path, "/api/business/customers/oversea-agents")) {
      Object user = req.getAttribute(CURRENT_USER_ATTRIBUTE);
      boolean mutation = switch (req.getMethod() + " " + path) {
        case "POST /api/business/customers/oversea-agents",
             "POST /api/business/customers/oversea-agents/batch",
             "PATCH /api/business/customers/oversea-agents/{userId}",
             "POST /api/business/customers/oversea-agents/{userId}/reset-password",
             "DELETE /api/business/customers/oversea-agents/{userId}" -> true;
        default -> false;
      };
      if (!mutation || !(user instanceof AuthenticatedUser actor) || !actor.isAdmin()
          || !"ACTIVE".equals(actor.status())) throw MenuPermissions.denied();
    }
    if ((under(path, "/api/business/customers/transfer") && !"POST".equals(req.getMethod()))
        || path.endsWith("/linked-customers")) throw MenuPermissions.denied();

    if (path.endsWith("/menu-permissions")) res.setHeader("Cache-Control", "private, no-store");

    // These paths authenticate inside the controller/session using a different
    // credential. They apply the same policy there, after validating identity.
    if (under(path, "/api/public", BookingEmbedController.EMBED_PATH)) return true;
    if (under(path, "/api/customer/booking")) {
      MenuPermissions.require(permissions.current((CustomerPrincipal) req.getAttribute(CURRENT_CUSTOMER_ATTRIBUTE)), "booking");
    } else if (under(path, "/api/customer/shipments", "/api/customer/shipment-files")) {
      MenuPermissions.require(permissions.current((CustomerPrincipal) req.getAttribute(CURRENT_CUSTOMER_ATTRIBUTE)), "business");
    } else {
      AuthenticatedUser actor = (AuthenticatedUser) req.getAttribute(CURRENT_USER_ATTRIBUTE);
      if (actor != null && actor.isOverseaAgent()
          && under(path, "/api/business", "/api/shipments", "/api/shipment-files", "/api/tracking")
          && !agentRead(req.getMethod(), path)) throw MenuPermissions.denied();
      if (under(path, "/api/business/shipments", "/api/shipments", "/api/shipment-files")) {
        // Shipment details and carrier refresh are shared. Assignment, deletion,
        // publication, file uploads/comments and visibility changes are business writes.
        boolean shared = "GET".equals(req.getMethod()) || "HEAD".equals(req.getMethod())
            || ("POST".equals(req.getMethod()) && ("/api/business/shipments/refresh-all".equals(path)
                || "/api/business/shipments/batch-refresh".equals(path)));
        if (shared) MenuPermissions.require(permissions.current(actor), "business", "tracking");
        else MenuPermissions.require(permissions.current(actor), "business");
      } else if (under(path, "/api/business/shipment-batch-tasks", "/api/tracking")) {
        MenuPermissions.require(permissions.current(actor), "tracking");
        if (under(path, "/api/tracking/cma-session") && !actor.isAdmin()
            && !("GET".equals(req.getMethod()) || "HEAD".equals(req.getMethod()))) throw MenuPermissions.denied();
      } else if (under(path, "/api/business")) {
        MenuPermissions.require(permissions.current(actor), "business");
      } else if (under(path, "/api/cargo-imports", "/api/excel-cleaning", "/api/text-recognition", "/api/workspace-files")) {
        MenuPermissions.require(permissions.current(actor), "packing", "rail");
      } else if (under(path, "/api/booking")) {
        MenuPermissions.require(permissions.current(actor), "booking");
      }
    }
    return true;
  }

  // Match controller templates only. New management endpoints must never
  // become available just because the employee has the shipments menu.
  private static boolean agentRead(String method, String path) {
    if (!"GET".equals(method) && !"HEAD".equals(method)) return false;
    return switch (path) {
      case "/api/business/shipments", "/api/business/shipments/{shipmentId}",
           "/api/business/customers", "/api/business/customers/{customerId}",
           "/api/business/customers/{customerId}/shipments",
           "/api/business/customers/shipments/{shipmentId}/snapshot",
           "/api/shipments/{shipmentId}/files", "/api/shipments/{shipmentId}/file-comments",
           "/api/shipment-files/{fileId}/download", "/api/shipment-files/{fileId}/preview" -> true;
      default -> false;
    };
  }

  private static boolean under(String path, String... roots) {
    for (String root : roots) if (path.equals(root) || path.startsWith(root + "/")) return true;
    return false;
  }
}
