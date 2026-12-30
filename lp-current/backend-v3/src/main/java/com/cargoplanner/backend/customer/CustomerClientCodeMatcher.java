package com.cargoplanner.backend.customer;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import java.util.List;
import java.util.Locale;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Shared client-code matcher used by manual Excel imports and batch materialization.
 * Matching order: active SHIPPER/CONSIGNEE customer code first, then username fallback.
 */
@Service
public class CustomerClientCodeMatcher {
  private final JdbcTemplate jdbcTemplate;

  public CustomerClientCodeMatcher(JdbcTemplate jdbcTemplate) {
    this.jdbcTemplate = jdbcTemplate;
  }

  public record Match(long id, String publicId, String partyRole) {}

  public List<Match> candidates(String code, AuthenticatedUser actor) {
    if (code == null || code.isBlank()) return List.of();
    String normalized = code.trim().toUpperCase(Locale.ROOT);
    boolean admin = actor != null && actor.isAdmin();
    String base = """
        SELECT id, public_id, party_role FROM cp_customers
        WHERE UPPER(TRIM(client_code)) = ? AND status = 'ACTIVE'
          AND party_role IN ('SHIPPER', 'CONSIGNEE')
        """;
    String scoped = admin ? base : base + " AND responsible_agent_id = ?";
    Object[] codeArgs = admin
        ? new Object[] {normalized}
        : new Object[] {normalized, actor == null ? -1L : actor.id()};
    List<Match> matches = jdbcTemplate.query(
        scoped,
        (rs, rowNumber) -> new Match(
            rs.getLong("id"), rs.getString("public_id"), rs.getString("party_role")),
        codeArgs
    );
    if (!matches.isEmpty()) return matches;
    String byUsername = """
        SELECT id, public_id, party_role FROM cp_customers
        WHERE UPPER(username) = ? AND status = 'ACTIVE'
          AND party_role IN ('SHIPPER', 'CONSIGNEE')
        """;
    String usernameSql = admin ? byUsername : byUsername + " AND responsible_agent_id = ?";
    Object[] usernameArgs = admin
        ? new Object[] {normalized}
        : new Object[] {normalized, actor == null ? -1L : actor.id()};
    return jdbcTemplate.query(
        usernameSql,
        (rs, rowNumber) -> new Match(
            rs.getLong("id"), rs.getString("public_id"), rs.getString("party_role")),
        usernameArgs
    );
  }

  public boolean hasRoleConflict(long shipmentId, String partyRole, long customerId) {
    Integer conflicts = jdbcTemplate.queryForObject(
        """
        SELECT COUNT(*) FROM cp_customer_shipment_access
        WHERE shipment_id = ? AND relationship_role = ? AND customer_id <> ?
        """,
        Integer.class, shipmentId, partyRole, customerId);
    return conflicts != null && conflicts > 0;
  }
}
