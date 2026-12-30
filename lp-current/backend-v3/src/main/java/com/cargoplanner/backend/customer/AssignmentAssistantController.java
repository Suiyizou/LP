package com.cargoplanner.backend.customer;

import com.cargoplanner.backend.assistant.ShipmentIntentService;
import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.common.ClientInfo;
import com.fasterxml.jackson.databind.*;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import static com.cargoplanner.backend.customer.AssignmentAssistantService.*;

/** No general-purpose command endpoint. Queries cannot carry a user, role or write action. */
@RestController
@RequestMapping("/api/business/shipments/assistant")
public class AssignmentAssistantController {
  private final CustomerAccessGuard guard;
  private final AssignmentAssistantService service;
  private final ShipmentIntentService intent;
  private final BusinessCustomerService sales;
  private final MenuPermissions menus;
  private static final ObjectReader INPUT = new ObjectMapper().readerFor(JsonNode.class)
      .with(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY, DeserializationFeature.FAIL_ON_TRAILING_TOKENS);

  public AssignmentAssistantController(CustomerAccessGuard guard, AssignmentAssistantService service,
      ShipmentIntentService intent, BusinessCustomerService sales, MenuPermissions menus) {
    this.guard=guard;
    this.service=service;
    this.intent=intent;
    this.sales=sales;
    this.menus=menus;
  }

  private long authorize(AuthenticatedUser actor) {
    guard.requireManager(actor);
    var grant=menus.current(actor);
    MenuPermissions.require(grant,"business");
    return grant.revision();
  }
  private static ApiException invalid() {
    return new ApiException(HttpStatus.BAD_REQUEST,"ASSISTANT_INPUT_INVALID","请核对工具参数和确认选项。");
  }
  private static void shape(JsonNode value,String... keys) {
    if (value==null || !value.isObject() || value.size()!=keys.length) throw invalid();
    for(String key:keys) if (!value.hasNonNull(key)) throw invalid();
  }
  private static JsonNode input(byte[] bytes,String... keys) {
    if(bytes==null || bytes.length>16384) throw invalid();
    try {
      JsonNode root=INPUT.readValue(bytes);
      shape(root,keys);
      return root;
    } catch(IOException ex) { throw invalid(); }
  }
  private static List<Item> items(JsonNode body) {
    var rows=body.get("items");
    if (!body.get("publish").isBoolean() || !rows.isArray() || rows.isEmpty() || rows.size()>20) throw invalid();
    List<Item> result=new ArrayList<>();
    for(JsonNode row:rows) {
      shape(row,"shipmentId","customerId");
      if(!row.get("shipmentId").isTextual() || !row.get("customerId").isTextual()) throw invalid();
      result.add(new Item(row.get("shipmentId").textValue(),row.get("customerId").textValue()));
    }
    return List.copyOf(result);
  }
  @GetMapping("/tools/{tool}")
  public Object lookup(@PathVariable String tool, HttpServletRequest request,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    authorize(actor);
    if ("customers".equals(tool) && request.getParameterMap().isEmpty()) return sales.list(actor);
    if (!"shipments".equals(tool) || request.getParameterMap().size()!=1) throw invalid();
    String[] pages=request.getParameterValues("page");
    if (pages==null || pages.length!=1 || !pages[0].matches("[1-9][0-9]{0,5}")) throw invalid();
    return sales.listShipmentSnapshots(actor,Integer.parseInt(pages[0]),100,null,false);
  }

  @PostMapping("/interpret")
  public Map<String,Object> interpret(@RequestBody byte[] bytes,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    authorize(actor);
    JsonNode body=input(bytes,"instruction","count","customers");
    if(!body.get("instruction").isTextual() || !body.get("count").isInt() || !body.get("customers").isInt()) throw invalid();
    return intent.parseRules(body.get("instruction").textValue(),body.get("count").intValue(),body.get("customers").intValue());
  }

  @PostMapping("/preview")
  public Map<String,Object> preview(@RequestBody byte[] bytes,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    long revision=authorize(actor);
    var body=input(bytes,"items","publish");
    return service.previewTool(new Plan(items(body),body.get("publish").booleanValue(),null),actor,revision);
  }

  @PostMapping("/cancel")
  public Map<String,Boolean> cancel(@RequestBody byte[] bytes,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    authorize(actor);
    var proof=input(bytes,"proof").get("proof");
    if(!proof.isTextual()) throw invalid();
    service.cancelTool(proof.textValue(),actor);
    return Map.of("cancelled",true);
  }

  @PostMapping("/confirm")
  public Map<String,Object> confirm(@RequestBody byte[] bytes,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor,
      HttpServletRequest request) {
    long revision=authorize(actor);
    var body=input(bytes,"items","publish","proof","operation","approved");
    List<Item> items=items(body);
    boolean publish=body.get("publish").booleanValue();
    if (!body.get("approved").isBoolean() || !body.get("approved").booleanValue() ||
        !body.get("proof").isTextual() ||
        !(publish?"PUBLISH":"SAVE_DRAFT").equals(body.get("operation").textValue())) throw invalid();
    return service.confirmTool(new Plan(items,publish,body.get("proof").textValue()),actor,revision,ClientInfo.ip(request));
  }
}
