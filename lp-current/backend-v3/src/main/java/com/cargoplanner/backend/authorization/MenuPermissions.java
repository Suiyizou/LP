package com.cargoplanner.backend.authorization;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.common.ClientInfo;
import com.cargoplanner.backend.customer.CustomerPrincipal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** A menu grant is necessary but never replaces the domain's owner/participant checks. */
@Service
public class MenuPermissions {
  private static final List<String> EMPLOYEE = List.of("schedules", "forecast", "tracking", "packing", "rail", "business", "booking");
  private static final List<String> CUSTOMER = List.of("business", "booking");
  private static final List<String> ALL = List.of("schedules", "forecast", "tracking", "packing", "rail", "business", "booking");
  private static final List<String> CUSTOMER_ALLOWED = List.of("business", "booking");
  private static final String USERS = """
      SELECT id, username, display_name, role, status FROM cp_users
      WHERE status IN ('ACTIVE','DISABLED') AND role IN ('ADMIN','BUSINESS')
      """;
  private static final String CUSTOMERS = """
      SELECT id, public_id, username, display_name, status FROM cp_customers
      WHERE status IN ('ACTIVE','DISABLED') AND party_role IN ('SHIPPER','CONSIGNEE')
      """;
  private static final String ASSIGNMENTS = """
      SELECT responsible_agent_id, display_name FROM cp_customers
      WHERE status IN ('ACTIVE','DISABLED') AND party_role IN ('SHIPPER','CONSIGNEE')
      """;
  private final JdbcTemplate db;

  public MenuPermissions(JdbcTemplate db) { this.db = db; }

  public record Access(String subject, List<String> permissions, long revision) {}
  public record UserView(String subject, String username, String displayName, String role,
                         String status, List<String> permissions, List<String> allowed,
                         long revision, List<String> assignedCustomers) {}
  public record Update(String subject, List<String> permissions, Long revision) {}
  private record Grant(String csv, long revision) {}
  private record Account(long id, String subject, String username, String name, String role, String status) {
    List<String> allowed() { return "customer".equals(role) ? CUSTOMER_ALLOWED : ALL; }
    Access access(Grant grant) {
      if ("admin".equals(role)) return new Access(subject, ALL, 0);
      if (grant == null) return new Access(subject, "customer".equals(role) ? CUSTOMER : EMPLOYEE, 0);
      List<String> saved = Arrays.asList(grant.csv().split(","));
      return new Access(subject, allowed().stream().filter(saved::contains).toList(), grant.revision());
    }
    UserView view(Grant grant, List<String> assignments) {
      Access access = access(grant);
      return new UserView(subject, username, name, role, status, access.permissions(), allowed(),
          access.revision(), assignments);
    }
  }

  public Access current(AuthenticatedUser user) {
    if (user == null || !"ACTIVE".equals(user.status())) throw denied();
    // Overseas employees sign in through the employee realm, but cannot acquire
    // sales, administration or booking privileges by inheriting employee defaults.
    if (user.isOverseaAgent()) {
      String subject = "internal:" + user.id();
      Grant saved = grant(subject);
      List<String> allowed = List.of("tracking", "business");
      if (saved == null) return new Access(subject, allowed, 0);
      List<String> selected = Arrays.asList(saved.csv().split(","));
      return new Access(subject, allowed.stream().filter(selected::contains).toList(), saved.revision());
    }
    if (!user.isAdmin() && !user.isBusiness()) throw denied();
    var account = new Account(user.id(), "internal:" + user.id(), user.username(), user.displayName(),
        user.isAdmin() ? "admin" : "employee", user.status());
    return account.access(user.isAdmin() ? null : grant(account.subject()));
  }

  public Access current(CustomerPrincipal customer) {
    if (customer == null || !"ACTIVE".equals(customer.status()) || customer.publicId() == null
        || !("SHIPPER".equals(customer.partyRole()) || "CONSIGNEE".equals(customer.partyRole()))
        || customer.scopeCustomerId() == null || customer.scopeCustomerId() != customer.id()
        || !customer.publicId().equals(customer.scopeCustomerPublicId())) throw denied();
    String subject = "customer:" + customer.publicId();
    return new Account(customer.id(), subject, customer.username(), customer.displayName(), "customer",
        customer.status()).access(grant(subject));
  }

  private Grant grant(String subject) {
    return db.query("SELECT permissions, revision FROM cp_user_menu_permissions WHERE subject = ?",
        (r,i) -> new Grant(r.getString(1), r.getLong(2)), subject).stream().findFirst().orElse(null);
  }

  public static void require(Access actor, String... any) {
    if (actor == null || Arrays.stream(any).noneMatch(actor.permissions()::contains)) throw denied();
  }

  public static ApiException denied() {
    return new ApiException(HttpStatus.FORBIDDEN, "MENU_ACCESS_DENIED", "当前账号没有该功能权限");
  }

  private static void adminOnly(AuthenticatedUser actor) {
    if (actor == null || !actor.isAdmin() || !"ACTIVE".equals(actor.status())) throw denied();
  }

  private static Account user(java.sql.ResultSet r, int i) throws java.sql.SQLException {
    return new Account(r.getLong("id"), "internal:" + r.getLong("id"), r.getString("username"),
        r.getString("display_name"), "ADMIN".equals(r.getString("role")) ? "admin" : "employee", r.getString("status"));
  }
  private static Account customer(java.sql.ResultSet r, int i) throws java.sql.SQLException {
    return new Account(r.getLong("id"), "customer:" + r.getString("public_id"), r.getString("username"),
        r.getString("display_name"), "customer", r.getString("status"));
  }

  @Transactional(readOnly = true)
  public List<UserView> list(AuthenticatedUser actor) {
    adminOnly(actor);
    Map<String, Grant> grants = new HashMap<>();
    db.query("SELECT subject,permissions,revision FROM cp_user_menu_permissions", r -> {
      grants.put(r.getString(1), new Grant(r.getString(2), r.getLong(3)));
    });
    Map<String, List<String>> assignments = new HashMap<>();
    db.query(ASSIGNMENTS + " ORDER BY id", r -> {
      assignments.computeIfAbsent("internal:" + r.getLong(1), k -> new ArrayList<>()).add(r.getString(2));
    });
    var accounts = new ArrayList<>(db.query(USERS + " ORDER BY id", MenuPermissions::user));
    accounts.addAll(db.query(CUSTOMERS + " ORDER BY id", MenuPermissions::customer));
    return accounts.stream().map(a -> a.view(grants.get(a.subject()),
        assignments.getOrDefault(a.subject(), List.of()))).toList();
  }

  private Account lockAccount(String subject) {
    if (subject == null) throw invalid();
    List<Account> targets;
    if (subject.matches("internal:[1-9][0-9]{0,18}")) {
      long id;
      try { id = Long.parseLong(subject.substring(9)); }
      catch (NumberFormatException e) { throw invalid(); }
      targets = db.query(USERS + " AND id = ? FOR UPDATE", MenuPermissions::user, id);
    } else if (subject.matches("customer:[A-Za-z0-9][A-Za-z0-9_-]{0,35}")) {
      targets = db.query(CUSTOMERS + " AND public_id = ? FOR UPDATE", MenuPermissions::customer, subject.substring(9));
    } else throw invalid();
    if (targets.size() != 1 || !subject.equals(targets.get(0).subject()))
      throw new ApiException(HttpStatus.NOT_FOUND, "账号不存在或已删除");
    return targets.get(0);
  }

  @Transactional
  public UserView update(AuthenticatedUser actor, Update update, String ip) {
    adminOnly(actor);
    if (update == null || update.permissions() == null || update.revision() == null || update.revision() < 0)
      throw invalid();
    Account account = lockAccount(update.subject());
    if ("admin".equals(account.role())) throw denied();
    List<String> requested = update.permissions();
    if (requested.size() > account.allowed().size() || requested.stream().anyMatch(java.util.Objects::isNull)
        || new HashSet<>(requested).size() != requested.size()
        || !account.allowed().containsAll(requested)) throw invalid();
    String subject = account.subject();
    Access previous = account.access(grant(subject));
    if (update.revision() != previous.revision()) throw stale();
    String csv = String.join(",", account.allowed().stream().filter(requested::contains).toList());
    long revision = previous.revision() + 1;
    if (previous.revision() == 0) {
      try {
        db.update("INSERT INTO cp_user_menu_permissions (subject,permissions,revision,updated_by) VALUES (?,?,?,?)",
            subject, csv, revision, actor.id());
      } catch (DuplicateKeyException race) { throw stale(); }
    } else {
      int changed = db.update("""
          UPDATE cp_user_menu_permissions SET permissions = ?, revision = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP(6)
          WHERE subject = ? AND revision = ?
          """, csv, revision, actor.id(), subject, previous.revision());
      if (changed != 1) throw stale();
    }
    db.update("""
        INSERT INTO cp_admin_audit_log (admin_user_id, action, target_type, target_id, detail, ip_address)
        VALUES (?, 'UPDATE_MENU_PERMISSIONS', ?, ?, ?, ?)
        """, actor.id(), "customer".equals(account.role()) ? "CUSTOMER" : "USER", account.id(),
        subject + " r" + revision + " [" + String.join(",", previous.permissions()) + "] -> [" + csv + "]", ClientInfo.trim(ip, 64));
    return account.view(new Grant(csv, revision), "employee".equals(account.role()) ?
        db.query(ASSIGNMENTS + " AND responsible_agent_id = ? ORDER BY id", (r,i) -> r.getString(2), account.id()) : List.of());
  }

  private static ApiException stale() { return new ApiException(HttpStatus.CONFLICT, "授权已变更，请刷新后重试"); }
  private static ApiException invalid() { return new ApiException(HttpStatus.BAD_REQUEST, "账号、权限或版本无效"); }
}
