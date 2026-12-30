package com.cargoplanner.backend.text;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

class TextCargoRecognitionTest {
  private final ObjectMapper json = new ObjectMapper();
  private final TextCargoRecognition contract = new TextCargoRecognition(json);
  private static final String SOURCE = "P1: 3 cartons, outer 400 x 300 x 200 mm, total gross 36 kg.";
  private static final String OUTER = "外墙板 86 块 150×600×3000 mm 单块体积0.27 m³ 86块体积合计23.22 m³ 单块重量130 kg 合计11.18 吨";
  private static final String INNER = "内墙板 42 块 100×600×3000 mm 单块体积0.18 m³ 42块合计7.56 m³ 每块125 kg 合计5.25 吨";

  private static Map<String,Object> panel(int line) {
    var panel = row();
    panel.remove("packageNo");
    panel.put("sourceRows", List.of(line));
    panel.put("name", line == 1 ? "外墙板" : "内墙板");
    panel.put("length", line == 1 ? 150 : 100);
    panel.put("width", 600);
    panel.put("height", 3000);
    panel.put("dimensionEvidence", panel.get("length") + "×600×3000 mm");
    panel.put("quantity", line == 1 ? 86 : 42);
    panel.put("quantityEvidence", panel.get("quantity") + " 块");
    panel.put("weight", line == 1 ? 130 : 125);
    return withWeight(panel, line == 1 ? "单块重量130 kg" : "每块125 kg", "per-package");
  }

  @Test void loosePanelsRetainTheirPerPieceMassAndPrintedSubtotalsDoNotBecomeGrandTotals() {
    var result = run(OUTER + "\n" + INNER, List.of(panel(1), panel(2)));
    assertEquals(List.of(), result.get("issues"), () -> String.valueOf(result.get("issues")));
    var cargos = maps(result.get("rows"));
    assertEquals(List.of(86, 42), cargos.stream().map(c -> c.get("quantity")).toList());
    assertEquals(List.of(15.0, 10.0), cargos.stream().map(c -> c.get("lengthCm")).toList());
    assertEquals(List.of(130.0, 125.0), cargos.stream().map(c -> c.get("weightKg")).toList());
    for (var cargo : cargos) {
      assertEquals(60.0, cargo.get("widthCm"));
      assertEquals(300.0, cargo.get("heightCm"));
      assertFalse(cargo.containsKey("packageNo"));
      assertTrue(cargo.get("remark").toString().contains("核对"));
    }
    var report = map(result.get("reconciliation"));
    assertEquals("review-required", report.get("status"));
    assertEquals("unknown", report.get("sourceTotalsStatus"));
    var actual = map(report.get("actual"));
    assertEquals(128, ((Number) actual.get("packageCount")).intValue());
    assertEquals(16430.0, ((Number) actual.get("grossWeightKg")).doubleValue());
    assertEquals(30.78, ((Number) actual.get("calculatedVolumeM3")).doubleValue());
  }

  @Test void doNotAcceptContradictoryPanelEvidenceOrAmbiguousPackaging() {
    for (String bad : List.of(OUTER.replace("11.18", "11.19"), OUTER.replace("23.22", "23.23"),
        OUTER.replace("0.27", "0.25"), OUTER.replace("86块体积", "88块体积"))) {
      assertCode(run(bad, List.of(panel(1))), "TEXT_TOTAL_MISMATCH");
    }
    for (String suffix : List.of("，纸箱装", "，每托 2 块", "，每 2 块一捆", "，净重")) {
      assertCode(run(OUTER + suffix, List.of(panel(1))), "TEXT_PACKAGE_SEMANTICS_CONFLICT");
    }
    assertCode(run(OUTER, List.of(panel(1), panel(1))), "TEXT_PACKAGE_SEMANTICS_CONFLICT");
    var falseIdentity = panel(1);
    falseIdentity.put("packageNo", "invented");
    assertCode(run(OUTER, List.of(falseIdentity)), "TEXT_PACKAGE_SEMANTICS_CONFLICT");
  }

  @Test void groupTotalUsesOuterCountAndConvertsOriginalUnitsWithoutRounding() {
    Map<String,Object> result = run(SOURCE, List.of(row()));
    Map<String,Object> cargo = maps(result.get("rows")).get(0);
    assertEquals(3, cargo.get("quantity")); assertEquals(12.0, cargo.get("weightKg"));
    assertEquals(40.0, cargo.get("lengthCm")); assertEquals(30.0, cargo.get("widthCm"));
    assertEquals("review-required", map(result.get("reconciliation")).get("status"));
    assertEquals("llm", map(result.get("reconciliation")).get("recognitionSource"));
  }

  @Test void sourceOmissionBlocksTheEntireResultEvenWhenAnotherCargoIsValid() {
    var result = run(SOURCE + "\nP2: 1 carton, outer 20 x 20 x 10 cm, gross per carton 5 kg.", List.of(row()));
    assertCode(result, "TEXT_SOURCE_INCOMPLETE");
    assertEquals("blocked", map(result.get("reconciliation")).get("status"));
  }

  @Test void missingQuantityAndUnknownGrossBasisCannotBeFilledWithConvenientDefaults() {
    var missing = row(); missing.put("quantity", null);
    assertCode(run(SOURCE, List.of(missing)), "TEXT_FIELD_MISSING");
    var unknown = row(); unknown.put("weightBasis", "unknown");
    assertCode(run(SOURCE, List.of(unknown)), "TEXT_WEIGHT_BASIS_UNPROVEN");
  }

  @Test void literalSourceEvidenceDoesNotPermitReorderingDimensionsOrUsingNetWeight() {
    var swapped = row(); swapped.put("length", 300); swapped.put("width", 400);
    assertCode(run(SOURCE, List.of(swapped)), "TEXT_PACKAGE_SEMANTICS_CONFLICT");
    var net = row(); net.put("weightEvidence", "total net 36 kg");
    assertCode(run(SOURCE.replace("total gross", "total net"), List.of(net)), "TEXT_PACKAGE_SEMANTICS_CONFLICT");
  }

  @Test void unitSuffixesCannotValidateTheWrongMagnitudeAndAmbiguousNumbersRemainBlocked() {
    var wrong = row(); wrong.put("weightUnit", "g");
    assertCode(run(SOURCE, List.of(wrong)), "TEXT_UNIT_UNPROVEN");
    var ambiguity = row(); ambiguity.put("weight", 1234); ambiguity.put("weightEvidence", "total gross 1,234 kg");
    assertCode(run(SOURCE.replace("36 kg", "1,234 kg"), List.of(ambiguity)), "TEXT_EVIDENCE_INVALID");
  }

  @Test void truncatedAndDuplicateKeyResponsesAreProtocolFailuresInsteadOfRuleSuccess() {
    assertThrows(IllegalArgumentException.class, () -> contract.recognize(SOURCE, "en", request ->
        Map.of("choices", List.of(Map.of("finish_reason", "length", "message", Map.of("content", "{}"))))));
    assertThrows(IllegalArgumentException.class, () -> contract.recognize(SOURCE, "en", request ->
        completion("{\"complete\":true,\"rows\":[],\"issues\":[],\"excludedLines\":[],\"complete\":false}")));
  }

  @Test void footerHandlingAppliesToEveryPackageEvenWhenTheModelDropsTheGlobalInstruction() {
    String source = SOURCE + "\nHandling instructions: all packages must keep upright; do not stack.";
    var result = contract.recognize(source, "en", request -> {
      try { return completion(json.writeValueAsString(Map.of("complete", true, "rows", List.of(row()), "issues", List.of(),
          "excludedLines", List.of(Map.of("sourceRowNumber", 2, "reason", "global handling note")), "sourceTotals", Map.of()))); }
      catch (Exception error) { throw new IllegalStateException(error); }
    });
    var cargo = maps(result.get("rows")).get(0);
    assertEquals(true, cargo.get("nonStack")); assertEquals(true, cargo.get("keepUpright"));
    assertEquals(List.of(2), map(map(cargo.get("packageInfo")).get("globalHandling")).get("sourceRows"));
  }

  @Test void aFooterWithAPackageExceptionCannotBeForcedOntoEveryHandlingUnit() {
    String source = SOURCE + "\n" + SOURCE.replace("P1", "P2") + "\nAll packages must keep upright except P2.";
    var second = row(); second.put("packageNo", "P2"); second.put("sourceRows", List.of(2));
    var result = contract.recognize(source, "en", request -> {
      try { return completion(json.writeValueAsString(Map.of("complete", true, "rows", List.of(row(), second), "issues", List.of(),
          "excludedLines", List.of(Map.of("sourceRowNumber", 3, "reason", "scoped handling note")), "sourceTotals", Map.of()))); }
      catch (Exception error) { throw new IllegalStateException(error); }
    });
    assertCode(result, "TEXT_PACKAGE_SEMANTICS_CONFLICT");
    assertTrue(maps(result.get("rows")).stream().noneMatch(cargo -> Boolean.TRUE.equals(cargo.get("keepUpright"))));
  }

  @Test void independentlyQuotedPrintedControlsCountAsCoveredSourceLines() {
    String source = SOURCE + "\nTotal: 3 cartons, gross 36 kg.";
    var result = contract.recognize(source, "en", request -> {
      try { return completion(json.writeValueAsString(Map.of("complete", true, "rows", List.of(row()), "issues", List.of(),
          "excludedLines", List.of(), "sourceTotals", Map.of(
              "packageCount", Map.of("value", 3, "sourceRows", List.of(2), "evidence", "3 cartons"),
              "grossWeight", Map.of("value", 36, "unit", "kg", "sourceRows", List.of(2), "evidence", "gross 36 kg"))))); }
      catch (Exception error) { throw new IllegalStateException(error); }
    });
    assertEquals("review-required", map(result.get("reconciliation")).get("status"));
    assertEquals(0, maps(result.get("issues")).size());
    assertEquals(new java.math.BigDecimal("36"), map(map(result.get("reconciliation")).get("expected")).get("grossWeightKg"));
  }

  @Test void documentBasisMakesPieceCountAndEachGrossVerifiableInTheFurnitureManifest() {
    String source = """
        家具装箱清单。数量均为外包装件数，尺寸均为每件外包装长×宽×高，重量均为每件外包装毛重。
        FT-1200 桌件，25 件，长120 cm、宽80 cm、高40 cm，每件毛重25 kg。
        SR-4L 置物架，60 件，长75 cm、宽35 cm、高60 cm，每件毛重6 kg。
        OC-668 椅件，20 件，长65 cm、宽65 cm、高85 cm，每件毛重12 kg。
        VM-150 床垫，30 件，长140 cm、宽70 cm、高25 cm，每件毛重18 kg。
        SF-2S 沙发，10 件，长150 cm、宽80 cm、高60 cm，每件毛重35 kg，顶部不可重压。
        BK-95 书柜木箱，40 件，长95 cm、宽40 cm、高35 cm，每件毛重10 kg，包装类型为木箱。
        全票合计185件外包装，总毛重2515 kg。
        """;
    List<Map<String,Object>> proposed = List.of(
        furnitureRow(2, "FT-1200", "桌件", 120, 80, 40, 25, 25),
        furnitureRow(3, "SR-4L", "置物架", 75, 35, 60, 60, 6),
        furnitureRow(4, "OC-668", "椅件", 65, 65, 85, 20, 12),
        furnitureRow(5, "VM-150", "床垫", 140, 70, 25, 30, 18),
        furnitureRow(6, "SF-2S", "沙发", 150, 80, 60, 10, 35),
        furnitureRow(7, "BK-95", "书柜木箱", 95, 40, 35, 40, 10));
    proposed.get(5).put("type", "木箱");
    Map<String,Object> totals = Map.of(
        "packageCount", Map.of("value", 185, "sourceRows", List.of(8), "evidence", "185件外包装"),
        "grossWeight", Map.of("value", 2515, "unit", "kg", "sourceRows", List.of(8), "evidence", "总毛重2515 kg"));
    // The model does not use or explicitly exclude L1. Its packaging declaration is validated directly.
    var result = recognizeWithTotals(source, proposed, totals);
    assertEquals(List.of(), result.get("issues"));
    var reconciliation = map(result.get("reconciliation"));
    assertEquals("review-required", reconciliation.get("status"));
    var expected = map(reconciliation.get("expected"));
    assertEquals(185, ((Number) expected.get("packageCount")).intValue());
    assertEquals(2515, ((Number) expected.get("grossWeightKg")).intValue());
    var cargo = maps(result.get("rows"));
    assertEquals(6, cargo.size());
    assertEquals(46.1025, ((Number) map(reconciliation.get("actual")).get("calculatedVolumeM3")).doubleValue());
    assertEquals(true, cargo.get(4).get("nonStack"));
    assertEquals(Map.of("sourceRowNumber", 6, "evidence", "顶部不可重压"),
        map(cargo.get(4).get("packageInfo")).get("nonStackEvidence"));
    assertEquals("pallet", cargo.get(5).get("type"));
    assertTrue(cargo.stream().allMatch(row -> List.of(1).equals(map(row.get("packageInfo")).get("packageBasisSourceRows"))));
  }

  @Test void pieceCountScopeIsRequiredAndCannotOverrideAnExplicitLocalInnerCount() {
    String prefix = "数量均为外包装件数，重量均为每件外包装毛重。\n";
    String row = "FT-1200 桌件，25 件，长120 cm、宽80 cm、高40 cm，每件毛重25 kg。";
    var unscoped = furnitureRow(1, "FT-1200", "桌件", 120, 80, 40, 25, 25);
    assertCode(run(row, List.of(unscoped)), "TEXT_PACKAGE_SEMANTICS_CONFLICT");
    var inner = furnitureRow(2, "FT-1200", "桌件", 120, 80, 40, 25, 25);
    assertCode(run(prefix + row.replace("25 件", "内装25 件"), List.of(inner)), "TEXT_PACKAGE_SEMANTICS_CONFLICT");
    assertCode(run(row + "\n" + prefix.stripTrailing(), List.of(unscoped)), "TEXT_PACKAGE_SEMANTICS_CONFLICT");
    assertCode(run(prefix + row.replace("每件毛重", "毛重"), List.of(withWeight(inner, "毛重25 kg", "per-package"))),
        "TEXT_WEIGHT_BASIS_UNPROVEN");
    assertCode(run(prefix + row.replace("每件毛重", "每件净重"), List.of(withWeight(inner, "每件净重25 kg", "per-package"))),
        "TEXT_PACKAGE_SEMANTICS_CONFLICT");
    assertCode(run(prefix + row, List.of(withWeight(inner, "每件毛重25 kg", "group-total"))),
        "TEXT_WEIGHT_BASIS_UNPROVEN");
    assertCode(run(prefix + row.replace("25 件", "SKU-A25 件"), List.of(inner)), "TEXT_PACKAGE_SEMANTICS_CONFLICT");
    var second = furnitureRow(4, "FT-1200", "桌件", 120, 80, 40, 25, 25);
    assertCode(run(prefix + row + "\n本段数量均为产品数量。\n" + row, List.of(inner, second)),
        "TEXT_PACKAGE_SEMANTICS_CONFLICT");
  }

  @Test void eachPieceGrossQuoteMustBindTheProposedWeightEvenWithATotalOnTheSameLine() {
    String source = "数量均为外包装件数，重量均为每件外包装毛重。\n"
        + "FT-1200 桌件，25 件，长120 cm、宽80 cm、高40 cm，每件毛重25 kg，总毛重625 kg。";
    var cargo = furnitureRow(2, "FT-1200", "桌件", 120, 80, 40, 25, 25);
    assertEquals(List.of(), run(source, List.of(cargo)).get("issues"));
    var wrong = withWeight(cargo, "每件毛重25 kg，总毛重625 kg", "per-package");
    wrong.put("weight", 625);
    assertCode(run(source, List.of(wrong)), "TEXT_WEIGHT_BASIS_UNPROVEN");
    wrong.put("weightBasis", "group-total"); wrong.put("weight", 25);
    assertCode(run(source, List.of(wrong)), "TEXT_WEIGHT_BASIS_UNPROVEN");
    var asGroupTotal = withWeight(cargo, "总毛重625 kg", "group-total");
    asGroupTotal.put("weight", 625);
    assertEquals(List.of(), run(source, List.of(asGroupTotal)).get("issues"));
  }

  @Test void subtotalAndCargoDetailCannotServeAsTheDocumentTotal() {
    List<Map<String,Object>> rows = List.of(row());
    var subtotal = recognizeWithTotals(SOURCE + "\n小计：3 cartons.",
        rows, Map.of("packageCount", Map.of("value", 3, "sourceRows", List.of(2), "evidence", "3 cartons")));
    assertCode(subtotal, "TEXT_EVIDENCE_INVALID");
    var detail = recognizeWithTotals(SOURCE, rows,
        Map.of("packageCount", Map.of("value", 3, "sourceRows", List.of(1), "evidence", "3 cartons")));
    assertCode(detail, "TEXT_EVIDENCE_INVALID");
    var ignored = recognizeWithTotals(SOURCE + "\n全票合计3件外包装，总毛重36 kg。", rows, Map.of());
    assertCode(ignored, "TEXT_EVIDENCE_INVALID");
    var wronglyBound = recognizeWithTotals(SOURCE + "\n全票合计3件外包装，总毛重36 kg。", rows, Map.of(
        "packageCount", Map.of("value", 36, "sourceRows", List.of(2), "evidence", "总毛重36 kg"),
        "grossWeight", Map.of("value", 36, "unit", "kg", "sourceRows", List.of(2), "evidence", "总毛重36 kg")));
    assertCode(wronglyBound, "TEXT_EVIDENCE_INVALID");
  }

  @Test void explicitOuterPackagingTypeCanNormalizeAModelAliasWithoutGuessingFromTheName() {
    var modelRow = row();
    modelRow.put("type", "crate");
    String source = SOURCE.replace(".", "");
    var explicit = run(source + "，包装类型为木箱。", List.of(modelRow));
    assertEquals(List.of(), explicit.get("issues"));
    assertEquals("pallet", maps(explicit.get("rows")).get(0).get("type"));
    var ordinary = run(source + "，包装形式：纸箱。", List.of(modelRow));
    assertEquals("normal", maps(ordinary.get("rows")).get(0).get("type"));
    assertCode(run(source + "，货名为木箱。", List.of(modelRow)), "TEXT_FIELD_MISSING");
    assertCode(run(source + "，内包装类型为木箱。", List.of(modelRow)), "TEXT_FIELD_MISSING");
    assertCode(run(source + "，备注：木箱。", List.of(modelRow)), "TEXT_FIELD_MISSING");
    assertCode(run(source + "，包装类型为木箱，包装类型为纸箱。", List.of(modelRow)), "TEXT_FIELD_MISSING");
  }

  @Test void onlyAnUnqualifiedTopRestrictionOnTheSameCargoLineCanRestoreTheMissingFlag() {
    String source = SOURCE.replace(".", "");
    for (String note : List.of("顶部禁止重压", "上方不得重压")) {
      var result = run(source + "，" + note + "。", List.of(row()));
      assertEquals(List.of(), result.get("issues"));
      var cargo = maps(result.get("rows")).get(0);
      assertEquals(true, cargo.get("nonStack"));
      assertEquals(note, map(map(cargo.get("packageInfo")).get("nonStackEvidence")).get("evidence"));
    }
    assertCode(run(source + "，无需顶部不可重压。", List.of(row())), "TEXT_PACKAGE_SEMANTICS_CONFLICT");
    assertCode(run(source + "，顶部不可重压，部分包装除外。", List.of(row())), "TEXT_PACKAGE_SEMANTICS_CONFLICT");
    assertCode(run(source + "，顶部不可重压，顶部可以重压。", List.of(row())), "TEXT_PACKAGE_SEMANTICS_CONFLICT");
    var separate = row(); separate.put("sourceRows", List.of(1, 2));
    assertCode(run(source + "\n顶部不可重压。", List.of(separate)), "TEXT_PACKAGE_SEMANTICS_CONFLICT");
  }

  @Test void completeParagraphBatchingCoversAllSixtyOnePackagesWithoutDroppingTheTail() {
    List<String> paragraphs = new ArrayList<>();
    for (int i = 1; i <= 61; i++) paragraphs.add("P" + i + ": 3 cartons, outer 400 x 300 x 200 mm, total gross 36 kg.");
    AtomicInteger requests = new AtomicInteger();
    var result = contract.recognize(String.join("\n\n", paragraphs), "en", request -> {
      requests.incrementAndGet();
      String body = String.valueOf(maps(request.get("messages")).get(1).get("content"));
      String targets = body.substring(body.indexOf("TARGET_LINES:\n") + "TARGET_LINES:\n".length());
      List<Map<String,Object>> rows = new ArrayList<>();
      for (String line : targets.lines().toList()) {
        int colon = line.indexOf(':'); if (colon < 0) continue;
        int number = Integer.parseInt(line.substring(1, colon));
        var cargo = row(); cargo.put("sourceRows", List.of(number));
        cargo.put("packageNo", "P" + ((number + 1) / 2)); rows.add(cargo);
      }
      return completion(payload(rows));
    });
    assertEquals(2, requests.get()); assertEquals(61, maps(result.get("rows")).size());
    assertEquals(List.of(121), maps(result.get("rows")).get(60).get("sourceRowNumbers"));
    assertEquals("review-required", map(result.get("reconciliation")).get("status"));
  }

  private Map<String,Object> run(String source, List<Map<String,Object>> rows) { return contract.recognize(source, "en", request -> completion(payload(rows))); }
  private Map<String,Object> recognizeWithTotals(String source, List<Map<String,Object>> rows, Map<String,Object> totals) {
    return contract.recognize(source, "auto", request -> {
      try { return completion(json.writeValueAsString(Map.of("complete", true, "rows", rows, "issues", List.of(),
          "excludedLines", List.of(), "sourceTotals", totals))); }
      catch (Exception error) { throw new IllegalStateException(error); }
    });
  }

  private static Map<String,Object> furnitureRow(int source, String model, String name, int length, int width,
      int height, int quantity, int eachWeight) {
    Map<String,Object> row = row();
    row.remove("packageNo");
    row.put("sourceRows", List.of(source));
    row.put("name", name);
    row.put("model", model);
    row.put("length", length); row.put("width", width); row.put("height", height); row.put("dimensionUnit", "cm");
    row.put("dimensionEvidence", "长" + length + " cm、宽" + width + " cm、高" + height + " cm");
    row.put("quantity", quantity); row.put("quantityEvidence", quantity + " 件");
    row.put("weight", eachWeight);
    return withWeight(row, "每件毛重" + eachWeight + " kg", "per-package");
  }

  private static Map<String,Object> withWeight(Map<String,Object> row, String evidence, String basis) {
    Map<String,Object> updated = new LinkedHashMap<>(row);
    updated.put("weightEvidence", evidence);
    updated.put("weightBasis", basis);
    return updated;
  }

  private String payload(List<Map<String,Object>> rows) {
    try { return json.writeValueAsString(Map.of("complete", true, "rows", rows, "issues", List.of(), "excludedLines", List.of(), "sourceTotals", Map.of())); }
    catch (Exception error) { throw new IllegalStateException(error); }
  }
  static Map<String,Object> completion(String content) { return Map.of("choices", List.of(Map.of("finish_reason", "stop", "message", Map.of("role", "assistant", "content", content)))); }
  static Map<String,Object> row() {
    Map<String,Object> row = new LinkedHashMap<>();
    row.put("sourceRows", List.of(1)); row.put("packageNo", "P1"); row.put("name", "Carton");
    row.put("length", 400); row.put("width", 300); row.put("height", 200); row.put("dimensionUnit", "mm");
    row.put("quantity", 3); row.put("quantityBasis", "explicit-count"); row.put("weight", 36); row.put("weightUnit", "kg"); row.put("weightBasis", "group-total");
    row.put("dimensionEvidence", "400 x 300 x 200 mm"); row.put("quantityEvidence", "3 cartons"); row.put("weightEvidence", "total gross 36 kg");
    row.put("type", "normal"); row.put("nonStack", false); row.put("keepUpright", false); return row;
  }
  private void assertCode(Map<String,Object> result, String code) { assertTrue(maps(result.get("issues")).stream().anyMatch(issue -> code.equals(issue.get("code"))), () -> String.valueOf(result)); }
  @SuppressWarnings("unchecked") private static Map<String,Object> map(Object value) { return (Map<String,Object>) value; }
  @SuppressWarnings("unchecked") private static List<Map<String,Object>> maps(Object value) { return (List<Map<String,Object>>) value; }
}
