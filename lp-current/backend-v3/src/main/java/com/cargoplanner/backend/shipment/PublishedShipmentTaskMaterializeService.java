package com.cargoplanner.backend.shipment;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.customer.BusinessCustomerService;
import com.cargoplanner.backend.customer.CustomerClientCodeMatcher;
import com.cargoplanner.backend.customer.CustomerShipmentBatchBindingRequest;
import com.cargoplanner.backend.customer.CustomerTransferRequest;
import com.cargoplanner.backend.customer.ShipmentPublicationRequest;
import com.cargoplanner.backend.shipment.PublishedShipmentTaskRepository.Item;
import com.cargoplanner.backend.shipment.PublishedShipmentTaskRepository.Outcome;
import com.cargoplanner.backend.shipment.PublishedShipmentTaskRepository.Task;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Service
class PublishedShipmentTaskMaterializeService {
  private final PublishedShipmentTaskRepository repository;
  private final PublishedShipmentTaskService tasks;
  private final ShipmentTrackingService tracking;
  private final BusinessCustomerService customers;
  private final JdbcTemplate jdbcTemplate;
  private final CustomerClientCodeMatcher clientCodeMatcher;
  private final TransactionTemplate transactions;
  private final Clock clock;

  @Autowired
  PublishedShipmentTaskMaterializeService(
      PublishedShipmentTaskRepository repository,
      PublishedShipmentTaskService tasks,
      ShipmentTrackingService tracking,
      BusinessCustomerService customers,
      JdbcTemplate jdbcTemplate,
      CustomerClientCodeMatcher clientCodeMatcher,
      PlatformTransactionManager transactionManager
  ) {
    this(repository, tasks, tracking, customers, jdbcTemplate, clientCodeMatcher,
        transactionManager, Clock.systemUTC());
  }

  PublishedShipmentTaskMaterializeService(
      PublishedShipmentTaskRepository repository,
      PublishedShipmentTaskService tasks,
      ShipmentTrackingService tracking,
      BusinessCustomerService customers,
      JdbcTemplate jdbcTemplate,
      CustomerClientCodeMatcher clientCodeMatcher,
      PlatformTransactionManager transactionManager,
      Clock clock
  ) {
    this.repository = repository;
    this.tasks = tasks;
    this.tracking = tracking;
    this.customers = customers;
    this.jdbcTemplate = jdbcTemplate;
    this.clientCodeMatcher = clientCodeMatcher;
    this.transactions = new TransactionTemplate(transactionManager);
    this.clock = clock;
  }

  Map<String, Object> generate(
      String taskId,
      ShipmentBatchGenerateRequest request,
      AuthenticatedUser user
  ) {
    PublishedShipmentTaskService.requireManager(user);
    if (request == null) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Shipment generation request is required");
    }
    Set<String> selectedIds = null;
    if (request.itemIds() != null) {
      if (request.itemIds().isEmpty()) {
        throw new ApiException(HttpStatus.BAD_REQUEST, "Select at least one shipment row");
      }
      selectedIds = new HashSet<>();
      for (String id : request.itemIds()) {
        if (id != null && !id.isBlank()) selectedIds.add(id.trim());
      }
      if (selectedIds.isEmpty()) {
        throw new ApiException(HttpStatus.BAD_REQUEST, "Select at least one shipment row");
      }
    }
    final Set<String> requestedIds = selectedIds;
    final String fallbackCustomerId = trimToNull(request.customerId());
    Map<String, Object> result = transactions.execute(transaction -> {
      Task task = repository.findTask(taskId, true);
      if (task == null) {
        throw new ApiException(HttpStatus.NOT_FOUND, "TASK_NOT_FOUND", "Batch task not found");
      }
      if (task.ownerId() != user.id() && !user.isAdmin()) {
        throw new ApiException(HttpStatus.FORBIDDEN, "Batch task access has not been granted");
      }
      if (task.published() == null) {
        throw new ApiException(HttpStatus.CONFLICT, "TASK_NOT_PUBLISHED", "Run the batch query first");
      }
      if (!"COMPLETED".equals(task.status())) {
        throw new ApiException(HttpStatus.CONFLICT, "TASK_NOT_COMPLETED", "Wait for this batch query to finish");
      }
      if (!PublishedShipmentTaskService.queryOnly(task)) {
        throw new ApiException(
            HttpStatus.CONFLICT, "TASK_NOT_QUERY_ONLY", "Only query-only batches can generate shipments");
      }
      tasks.executionOwner(task);
      // Customer matching and binding follow the acting user's scope. An admin may
      // generate another business user's task and still match customers globally.
      final AuthenticatedUser actor = user;
      if (fallbackCustomerId != null) {
        customers.requireActiveShipmentImportCustomer(fallbackCustomerId, actor);
        if (request.overseaAgentId() != null && !request.overseaAgentId().isBlank()) {
          customers.transferCustomers(
              new CustomerTransferRequest(List.of(fallbackCustomerId), request.overseaAgentId().trim()),
              actor,
              "batch:" + task.id()
          );
        }
      }
      List<Item> items = repository.listItems(task.id());
      if (requestedIds != null) {
        Set<String> knownIds = new HashSet<>();
        for (Item item : items) {
          if (item.input() != null && item.input().id() != null) knownIds.add(item.input().id());
        }
        Set<String> unknown = new HashSet<>(requestedIds);
        unknown.removeAll(knownIds);
        if (!unknown.isEmpty()) {
          throw new ApiException(
              HttpStatus.BAD_REQUEST, "UNKNOWN_ITEM_IDS",
              "Unknown shipment row ids: " + String.join(", ", unknown));
        }
      }
      boolean publish = Boolean.TRUE.equals(request.publishToCustomer());
      Instant now = clock.instant();
      List<String> shipmentIds = new ArrayList<>();
      Map<String, Object> generatedByItem = new LinkedHashMap<>();
      int skipped = 0;
      int matchedCount = 0;
      int pendingCount = 0;
      int unassignedCount = 0;
      int compensatedCount = 0;
      for (Item item : items) {
        String itemId = item.input() == null ? null : item.input().id();
        if (requestedIds != null && (itemId == null || !requestedIds.contains(itemId))) continue;
        if (!"SUCCEEDED".equals(item.status()) || item.payload() == null
            || !(item.payload() instanceof ObjectNode payload)) {
          skipped++;
          continue;
        }
        var input = item.input();
        String clientCode = input.importedDetails() == null
            ? null : trimToNull(input.importedDetails().clientNameCode());
        String existingShipmentId = trimToNull(item.shipmentId());
        if (existingShipmentId != null) {
          Compensation compensation = compensateExistingShipment(
              existingShipmentId, clientCode, fallbackCustomerId, publish, actor, task.id(), now);
          String matchStatus = String.valueOf(compensation.outcome().get("matchStatus"));
          if ("MATCHED".equals(matchStatus)) matchedCount++;
          else if ("PENDING".equals(matchStatus)) pendingCount++;
          else if ("UNASSIGNED".equals(matchStatus)) unassignedCount++;
          if (compensation.changed()) compensatedCount++;
          else skipped++;
          generatedByItem.put(itemId == null ? existingShipmentId : itemId, compensation.outcome());
          continue;
        }
        ShipmentTrackRequest track = new ShipmentTrackRequest(
            input.carrier(), task.draft().channel(), input.type(), input.number(),
            true, input.importedDetails(), task.id());
        tracking.validatePublishedRequest(track, actor, true);
        ObjectNode response = tracking.persistPublishedResult(track, payload, actor, false);
        String shipmentId = response.path("shipmentId").asText(null);
        if (shipmentId == null || shipmentId.isBlank()) {
          throw new ApiException(
              HttpStatus.BAD_GATEWAY, "UPSTREAM_EMPTY",
              "Tracking returned no shipment that can be saved");
        }
        Map<String, Object> itemOutcome = assignGeneratedShipment(
            shipmentId, clientCode, fallbackCustomerId, publish, actor, task.id(), now);
        String matchStatus = String.valueOf(itemOutcome.get("matchStatus"));
        if ("MATCHED".equals(matchStatus)) matchedCount++;
        else if ("PENDING".equals(matchStatus)) pendingCount++;
        else unassignedCount++;
        generatedByItem.put(itemId == null ? shipmentId : itemId, itemOutcome);
        repository.advance(
            item,
            new Outcome("SUCCEEDED", null, null, response, shipmentId, null, null, 0, null),
            now
        );
        shipmentIds.add(shipmentId);
      }
      Map<String, Object> value = new LinkedHashMap<>();
      value.put("taskId", task.id());
      value.put("generatedCount", shipmentIds.size());
      value.put("compensatedCount", compensatedCount);
      value.put("matchedCount", matchedCount);
      value.put("pendingCount", pendingCount);
      value.put("unassignedCount", unassignedCount);
      value.put("skippedCount", skipped);
      value.put("shipmentIds", shipmentIds);
      value.put("generatedByItem", generatedByItem);
      return value;
    });
    if (result == null) result = new LinkedHashMap<>();
    result.put("task", tasks.status(taskId, user));
    return result;
  }

  private Map<String, Object> assignGeneratedShipment(
      String shipmentId,
      String clientCode,
      String fallbackCustomerId,
      boolean publish,
      AuthenticatedUser actor,
      String taskId,
      Instant now
  ) {
    String auditSource = "batch:" + taskId;
    Map<String, Object> outcome = new LinkedHashMap<>();
    outcome.put("shipmentId", shipmentId);
    outcome.put("clientCode", clientCode);
    if (clientCode != null) {
      List<CustomerClientCodeMatcher.Match> candidates =
          clientCodeMatcher.candidates(clientCode, actor);
      if (candidates.size() == 1) {
        CustomerClientCodeMatcher.Match matched = candidates.get(0);
        long numericId = shipmentNumericId(shipmentId);
        if (clientCodeMatcher.hasRoleConflict(numericId, matched.partyRole(), matched.id())) {
          queueClientMatch(numericId, clientCode, "ROLE_CONFLICT", actor, now);
          outcome.put("matchStatus", "PENDING");
          outcome.put("matchReason", "ROLE_CONFLICT");
          return outcome;
        }
        bindAndPublish(matched.publicId(), shipmentId, publish, actor, auditSource, now);
        outcome.put("matchStatus", "MATCHED");
        outcome.put("customerId", matched.publicId());
        outcome.put("partyRole", matched.partyRole());
        return outcome;
      }
      String reason = candidates.isEmpty() ? "NO_MATCH" : "AMBIGUOUS";
      queueClientMatch(shipmentNumericId(shipmentId), clientCode, reason, actor, now);
      outcome.put("matchStatus", "PENDING");
      outcome.put("matchReason", reason);
      return outcome;
    }
    if (fallbackCustomerId != null) {
      bindAndPublish(fallbackCustomerId, shipmentId, publish, actor, auditSource, now);
      outcome.put("matchStatus", "MATCHED");
      outcome.put("customerId", fallbackCustomerId);
      return outcome;
    }
    outcome.put("matchStatus", "UNASSIGNED");
    return outcome;
  }

  private Compensation compensateExistingShipment(
      String shipmentId,
      String clientCode,
      String fallbackCustomerId,
      boolean publish,
      AuthenticatedUser actor,
      String taskId,
      Instant now
  ) {
    String auditSource = "batch:" + taskId;
    Map<String, Object> outcome = new LinkedHashMap<>();
    outcome.put("shipmentId", shipmentId);
    outcome.put("clientCode", clientCode);
    outcome.put("existing", true);
    String targetCustomerId = null;
    String matchedRole = null;
    if (clientCode != null) {
      List<CustomerClientCodeMatcher.Match> candidates =
          clientCodeMatcher.candidates(clientCode, actor);
      if (candidates.size() == 1) {
        CustomerClientCodeMatcher.Match matched = candidates.get(0);
        long numericId = shipmentNumericId(shipmentId);
        if (clientCodeMatcher.hasRoleConflict(numericId, matched.partyRole(), matched.id())) {
          outcome.put("matchStatus", "PENDING");
          outcome.put("matchReason", "ROLE_CONFLICT");
          return new Compensation(outcome, false);
        }
        targetCustomerId = matched.publicId();
        matchedRole = matched.partyRole();
      } else {
        outcome.put("matchStatus", "PENDING");
        outcome.put("matchReason", candidates.isEmpty() ? "NO_MATCH" : "AMBIGUOUS");
        return new Compensation(outcome, false);
      }
    } else if (fallbackCustomerId != null) {
      targetCustomerId = fallbackCustomerId;
    }
    if (targetCustomerId == null) {
      outcome.put("matchStatus", "UNASSIGNED");
      return new Compensation(outcome, false);
    }
    boolean alreadyBound = isCustomerBound(targetCustomerId, shipmentId);
    boolean changed = false;
    if (!alreadyBound) {
      customers.bindShipments(
          targetCustomerId,
          new CustomerShipmentBatchBindingRequest(List.of(shipmentId)),
          actor,
          auditSource
      );
      changed = true;
    }
    if (publish) {
      boolean alreadyPublished = isPublished(targetCustomerId, shipmentId);
      customers.setShipmentPublication(
          targetCustomerId,
          shipmentId,
          new ShipmentPublicationRequest(true),
          actor,
          auditSource
      );
      if (!alreadyPublished) changed = true;
    }
    resolvePendingMatch(shipmentId, targetCustomerId, now);
    outcome.put("matchStatus", "MATCHED");
    outcome.put("customerId", targetCustomerId);
    if (matchedRole != null) outcome.put("partyRole", matchedRole);
    return new Compensation(outcome, changed);
  }

  private void bindAndPublish(
      String customerId,
      String shipmentId,
      boolean publish,
      AuthenticatedUser actor,
      String auditSource,
      Instant now
  ) {
    customers.bindShipments(
        customerId,
        new CustomerShipmentBatchBindingRequest(List.of(shipmentId)),
        actor,
        auditSource
    );
    if (publish) {
      customers.setShipmentPublication(
          customerId,
          shipmentId,
          new ShipmentPublicationRequest(true),
          actor,
          auditSource
      );
    }
    resolvePendingMatch(shipmentId, customerId, now);
  }

  private long shipmentNumericId(String publicId) {
    Long id = jdbcTemplate.queryForObject(
        "SELECT id FROM cp_shipments WHERE public_id = ?", Long.class, publicId);
    if (id == null) {
      throw new ApiException(HttpStatus.NOT_FOUND, "SHIPMENT_NOT_FOUND", "Shipment not found");
    }
    return id;
  }

  private boolean isCustomerBound(String customerPublicId, String shipmentPublicId) {
    Integer count = jdbcTemplate.queryForObject(
        """
        SELECT COUNT(*) FROM cp_customer_shipment_access access
        JOIN cp_customers customer ON customer.id = access.customer_id
        JOIN cp_shipments shipment ON shipment.id = access.shipment_id
        WHERE customer.public_id = ? AND shipment.public_id = ?
        """,
        Integer.class, customerPublicId, shipmentPublicId);
    return count != null && count > 0;
  }

  private boolean isPublished(String customerPublicId, String shipmentPublicId) {
    Integer count = jdbcTemplate.queryForObject(
        """
        SELECT COUNT(*) FROM cp_customer_shipment_access access
        JOIN cp_customers customer ON customer.id = access.customer_id
        JOIN cp_shipments shipment ON shipment.id = access.shipment_id
        WHERE customer.public_id = ? AND shipment.public_id = ?
          AND access.publication_status = 'PUBLISHED'
        """,
        Integer.class, customerPublicId, shipmentPublicId);
    return count != null && count > 0;
  }

  private void resolvePendingMatch(String shipmentPublicId, String customerPublicId, Instant now) {
    Timestamp timestamp = Timestamp.from(now);
    jdbcTemplate.update(
        """
        UPDATE cp_shipment_client_match_queue
        SET match_status = 'RESOLVED', match_reason = 'AUTO_BOUND',
            matched_customer_id = (SELECT id FROM cp_customers WHERE public_id = ?),
            resolved_at = ?, updated_at = ?
        WHERE shipment_id = (SELECT id FROM cp_shipments WHERE public_id = ?)
          AND match_status = 'PENDING'
        """,
        customerPublicId, timestamp, timestamp, shipmentPublicId
    );
  }

  private void queueClientMatch(
      long shipmentId,
      String clientCode,
      String reason,
      AuthenticatedUser actor,
      Instant now
  ) {
    String code = clientCode.length() > 160 ? clientCode.substring(0, 160) : clientCode;
    Timestamp timestamp = Timestamp.from(now);
    jdbcTemplate.update(
        """
        INSERT INTO cp_shipment_client_match_queue (
          shipment_id, imported_client_code, match_status, match_reason, requested_by,
          created_at, updated_at
        ) VALUES (?, ?, 'PENDING', ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          imported_client_code = VALUES(imported_client_code),
          match_status = 'PENDING', match_reason = VALUES(match_reason),
          requested_by = VALUES(requested_by), matched_customer_id = NULL,
          resolved_at = NULL, updated_at = VALUES(updated_at)
        """,
        shipmentId, code, reason, actor.id(), timestamp, timestamp
    );
  }

  private static String trimToNull(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }

  private record Compensation(Map<String, Object> outcome, boolean changed) {}
}
