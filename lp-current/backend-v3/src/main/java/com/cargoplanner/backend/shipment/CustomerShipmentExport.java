package com.cargoplanner.backend.shipment;

import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.customer.CustomerAuthInterceptor;
import com.cargoplanner.backend.customer.CustomerPrincipal;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.sql.Timestamp;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** Customer downloads are re-authorized in one read, including after a withdrawal or transfer. */
@RestController
public class CustomerShipmentExport {
  private static final String[] HEADERS = {
      "查询编号 / Reference", "状态 / Status", "船司 / Carrier", "业务号 / Job", "采购单 / PO", "更新时间 / Updated (UTC)"
  };
  private final NamedParameterJdbcTemplate jdbc;

  public CustomerShipmentExport(JdbcTemplate database) {
    this.jdbc = new NamedParameterJdbcTemplate(database);
  }

  public record Selection(List<String> shipmentIds) {}

  @PostMapping("/api/customer/shipments/export.xlsx")
  public ResponseEntity<byte[]> export(
      @RequestBody Selection selection,
      @RequestAttribute(CustomerAuthInterceptor.CURRENT_CUSTOMER_ATTRIBUTE) CustomerPrincipal customer
  ) {
    if (customer == null || customer.isOverseaAgent() || !"ACTIVE".equals(customer.status())
        || !customer.hasCustomerScope() || customer.scopeCustomerId() != customer.id()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "An active customer account is required");
    }
    List<String> ids = selection == null ? null : selection.shipmentIds();
    if (ids == null || ids.isEmpty() || ids.size() > 100
        || ids.stream().anyMatch(id -> id == null || !id.matches("[a-zA-Z0-9_-]{1,64}"))
        || new HashSet<>(ids).size() != ids.size()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Select 1 to 100 unique shipments");
    }
    // The browser sends IDs only. Never export client-supplied row values or an internal projection.
    Map<String,String[]> rows = new HashMap<>();
    jdbc.query("""
        SELECT s.public_id, r.reference_no_raw, s.tracking_status, s.carrier_code,
               s.job_number, s.client_po_number, s.updated_at
        FROM cp_customer_shipment_access a
        JOIN cp_customers c ON c.id = a.customer_id AND c.status = 'ACTIVE'
        JOIN cp_shipments s ON s.id = a.shipment_id
        LEFT JOIN cp_shipment_references r ON r.id = (
          SELECT ref.id FROM cp_shipment_references ref WHERE ref.shipment_id = s.id
          ORDER BY CASE WHEN ref.reference_type = 'BOOKING' THEN 0 ELSE 1 END,
                   ref.primary_reference DESC, ref.id ASC LIMIT 1
        )
        WHERE c.id = :customer AND c.public_id = :subject AND c.party_role IN ('SHIPPER', 'CONSIGNEE')
          AND a.publication_status = 'PUBLISHED' AND s.public_id IN (:ids)
        """, Map.of("customer", customer.id(), "subject", customer.publicId(), "ids", ids), rs -> {
          Timestamp updated = rs.getTimestamp("updated_at");
          rows.put(rs.getString("public_id"), new String[] {
              rs.getString("reference_no_raw"), rs.getString("tracking_status"), rs.getString("carrier_code"),
              rs.getString("job_number"), rs.getString("client_po_number"),
              updated == null ? "" : updated.toInstant().toString()
          });
        });
    if (!rows.keySet().containsAll(ids)) {
      throw new ApiException(HttpStatus.FORBIDDEN, "Shipment selection changed. Refresh before exporting");
    }
    try (var workbook = new XSSFWorkbook(); var output = new ByteArrayOutputStream()) {
      var sheet = workbook.createSheet("Shipments");
      var style = workbook.createCellStyle();
      var font = workbook.createFont();
      font.setBold(true);
      style.setFont(font);
      var headers = sheet.createRow(0);
      for (int i = 0; i < HEADERS.length; i++) {
        var cell = headers.createCell(i);
        cell.setCellValue(HEADERS[i]);
        cell.setCellStyle(style);
        sheet.setColumnWidth(i, (i == 5 ? 35 : 26) * 256);
      }
      sheet.createFreezePane(0, 1);
      for (String id : ids) {
        var row = sheet.createRow(sheet.getLastRowNum() + 1);
        String[] fields = rows.get(id);
        for (int i = 0; i < fields.length; i++) {
          // Force text even when a reference or PO begins with a formula character.
          row.createCell(i).setCellValue(fields[i] == null ? "" : fields[i]);
        }
      }
      workbook.write(output);
      return ResponseEntity.ok().cacheControl(CacheControl.noStore())
          .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
          .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"LP-shipments.xlsx\"")
          .body(output.toByteArray());
    } catch (IOException error) {
      throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Shipment export failed");
    }
  }
}
