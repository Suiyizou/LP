import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { compileScript, compileTemplate, compileStyle, parse } from "vue/compiler-sfc";
import {
  candidateRows, canChange, checkPending, commitChange, createChange,
  eligibleAgents, eligibleCustomers, noteDraft
} from "../src/features/businessAssistant/copilotChange.js";
import { changeCopy } from "../src/i18n/copilotChange.js";
import { newClientCopy } from "../src/i18n/copilotNewClient.js";
import { createOneClient, reviewClient } from "../src/features/businessAssistant/copilotChangeClient.js";

const employee = {
  subject:"internal:2", version:"v1", role:"BUSINESS", kind:"internal", permissions:["business"],
  session:{user:{id:2, role:"BUSINESS", displayName:"Mira", status:"ACTIVE"}}
};
function setup(action = "note") {
  const customer = { id:"a", username:"a.company", status:"ACTIVE", partyRole:"SHIPPER",
    responsibleAgentId:2, displayName:"Demo", shipmentCount:1 };
  const row = { shipmentId:"only-one", referenceNo:"LP01", carrier:"MSC", publicationStatus:"DRAFT",
    note:"Previous", updatedAt:"2026-11-01", assignedAt:"2026-11-02" };
  const job = { action, customer, rows:[row], index:0 };
  const data = {
    clients:[customer], bound:[row],
    agents:[{id:7, displayName:"Sam", username:"sam", status:"ACTIVE", current:false}],
    pending:{items:[],total:0}
  };
  const form = {customerId:"a", shipmentId:row.shipmentId, text:" Confirmed ", append:true, agentId:7, reason:" Coverage "};
  const latest = () => createChange(employee, job, data, form);
  const state = {};
  const options = () => ({checked:true, current:()=>true, state, plan:latest(), refresh:latest});
  return {customer,row,data,form,job,latest,state,options};
}

test("only an active employee or administrator with business permission can write", () => {
  assert.equal(canChange(employee,"note"),true);
  for (const actor of [null, {...employee,kind:"customer"}, {...employee,permissions:[]},
    {...employee,role:"CUSTOMER"}, {...employee,version:""}, {...employee,session:{user:{...employee.session.user,status:"DISABLED"}}}])
    assert.equal(canChange(actor,"publish"),false);
  const admin = {...employee,role:"ADMIN",session:{user:{...employee.session.user,role:"ADMIN"}}};
  assert.equal(canChange(admin,"publish"),true);
  assert.equal(canChange(admin,"handover"),false);
  assert.equal(canChange(employee,"delete"),false);
});

test("limit choices to owned, active shippers or consignees and bound tickets", () => {
  const {customer,row,job,form,data,latest} = setup();
  const others = [{...customer,responsibleAgentId:4},{...customer,status:"DISABLED"},{...customer,partyRole:"AGENT"}];
  assert.deepEqual(eligibleCustomers(employee,[customer,...others]),[customer]);
  const another = {...row,shipmentId:"other",referenceNo:"AX9"};
  assert.deepEqual(candidateRows(job,[another]),[]);
  assert.deepEqual(candidateRows(job,[{...row,carrier:"YML"}]),[]);
  assert.deepEqual(candidateRows({...job, index:7},[row]),[]);
  assert.deepEqual(candidateRows({...job,rows:[],index:null},[row]),[row]);
  assert.deepEqual(candidateRows({...job,rows:[another,row],index:1},[row,another]),[row]);
  data.bound.push(another);
  form.shipmentId = "other";
  assert.throws(latest,/pickTicket/);
  form.shipmentId = row.shipmentId;
  form.customerId = "other";
  assert.throws(latest,/pickCustomer/);
});

test("without a list an ordinal still requires a manual selection from this customer", () => {
  const { row, job, data, form, latest } = setup();
  job.rows = [];
  const other = {...row, shipmentId:"another", referenceNo:"LP02"};
  data.bound.push(other);
  assert.deepEqual(candidateRows(job,data.bound),[row,other]);
  for (const id of ["", "foreign"]) {
    form.shipmentId = id;
    assert.throws(latest,/pickTicket/);
  }
  form.shipmentId = other.shipmentId;
  assert.equal(latest().shipmentId,other.shipmentId);
  job.rows = [row];
  assert.throws(latest,/pickTicket/);
});

test("note input is an editable suggestion, never the full command", () => {
  assert.deepEqual(noteDraft("给第一票追加备注：已核对"),{text:"已核对",append:true});
  assert.deepEqual(noteDraft("将备注改为“请补资料”"),{text:"请补资料",append:false});
  assert.deepEqual(noteDraft("Replace note: revised"),{text:"revised",append:false});
  assert.equal(noteDraft("帮我修改备注").text,"");
});

test("append and replace validate the resulting note against the 2000-character server limit", () => {
  const {latest,form} = setup();
  assert.equal(latest().note,"Previous\nConfirmed");
  form.text = "A".repeat(2000);
  assert.throws(latest,/tooLong/);
  form.append = false;
  assert.equal(latest().note.length,2000);
  form.text = "Previous";
  assert.throws(latest,/unchanged/);
  form.text = "   ";
  assert.throws(latest,/noteRequired/);
});

test("review and checkbox required, stale server fields or changed session cancel before any call",async()=>{
  const {options,row,state}=setup();
  const initial = options();
  let calls = 0;
  const api={ updateBusinessShipmentNote:async()=>{ calls++; } };
  await assert.rejects(commitChange({...initial,api,checked:false}),/denied/);
  await assert.rejects(commitChange({...initial,api,current:()=>false}),/denied/);
  let active=true;
  await assert.rejects(commitChange({...initial,api,current:()=>active,
    refresh:()=>{active=false;return initial.plan;}}),/stale/);
  row.note = "Other edit";
  await assert.rejects(commitChange({...initial,api}),/stale/);
  assert.equal(calls,0);
  assert.equal(state.attempted,undefined);
});

test("concurrent cards and repeated clicks cannot write a note twice",async()=>{
  const {options,state,row}=setup();
  const initial = options();
  let calls=0;
  let finish;
  const gate=new Promise(resolve=>{finish=resolve;});
  const api={ updateBusinessShipmentNote:async(shipmentId,note)=>{
    calls++; await gate; row.note=note;return {shipmentId,note};
  },fetchBusinessCustomerShipments:async()=>({total:1,items:[row]})};
  const saving=commitChange({...initial,api});
  await assert.rejects(commitChange({...initial,state:{},api}),/busy/);
  finish();
  await saving;
  assert.equal(state.done,true);
  await assert.rejects(commitChange({...initial,api}),/busy/);
  assert.equal(calls,1);
});

test("a missing response, wrong note or network failure never marks success or retries",async()=>{
  for(const send of [async()=>null, async()=>({shipmentId:"only-one",note:"wrong"}), async()=>{throw Error("offline");}]){
    const {options,state}=setup();
    const initial = {...options(),api:{updateBusinessShipmentNote:send}};
    await assert.rejects(commitChange(initial));
    assert.equal(state.attempted,true);
    assert.notEqual(state.done,true);
    await assert.rejects(commitChange(initial),/busy/);
  }
});

for (const action of ["publish","unpublish"]) {
  test(action+" affects one binding and verifies the server's response",async()=>{
    const {row,options,state,latest}=setup(action);
    const publish=action==="publish";
    row.publicationStatus=publish?"DRAFT":"PUBLISHED";
    const change=options();
    const api={setBusinessShipmentPublication:async(customer,id,flag)=>{
      assert.deepEqual([customer,id,flag],["a","only-one",publish]);
      row.publicationStatus=flag?"PUBLISHED":"DRAFT";
      return row;
    },fetchBusinessCustomerShipments:async()=>({total:1,items:[row]}),
    visibility:async customerId=>({customerId,active:true,trackingMenu:true,items:[{...row,visible:publish}]})};
    await commitChange({...change,api});
    assert.equal(state.done,true);
    assert.throws(latest,/unchanged/);
    await assert.rejects(commitChange({...change,state:{},refresh:()=>change.plan,
      api:{setBusinessShipmentPublication:async()=>({...row,shipmentId:"another"})}}),/unknown/);
  });
}

test("handover blocks self, inactive agents, pending decisions and changed owner or shipment set",async()=>{
  const {data,customer,row,latest,options}=setup("handover");
  assert.deepEqual(eligibleAgents(employee,[{id:2,status:"ACTIVE",current:false},
    {id:3,status:"DISABLED",current:false},{id:4,status:"ACTIVE",current:true}]),[]);
  assert.throws(()=>checkPending({items:[{customerIds:["a","z"]}],total:1},"a"),/pending/);
  assert.throws(()=>checkPending({items:[],total:20},"a"),/pending/);
  const initial=options();
  data.bound=[{...row,shipmentId:"different"}];
  await assert.rejects(commitChange({...initial,api:{}}),/stale/);
  customer.responsibleAgentId=9;
  assert.throws(latest,/pickCustomer/);
});

test("handover submits exactly one customer, never assumes PENDING is success",async()=>{
  const {options}=setup("handover");
  const initial=options();
  for(const status of ["PENDING","APPROVED"]){
    const state={};
    const api={handoverBusinessCustomers:async body=>{
      assert.deepEqual(body,{customerIds:["a"],targetBusinessUserId:7,reason:"Coverage"});
      return {...body,status,customerCount:1,shipmentCount:1,sourceBusinessUserId:2,requestId:"handover-1"};
    },fetchBusinessHandoverRequest:async requestId=>({requestId,customerIds:["a"],customerCount:1,
      shipmentCount:1,sourceBusinessUserId:2,targetBusinessUserId:7,reason:"Coverage",status})};
    const process=commitChange({...initial,api,state});
    if(status==="APPROVED")await process;
    else await assert.rejects(process,/unknown/);
    assert.equal(Boolean(state.done),status==="APPROVED");
  }
});

test("bilingual labels and the Vue template, script and styles compile",()=>{
  assert.deepEqual(Object.keys(changeCopy.zh).sort(),Object.keys(changeCopy.en).sort());
  assert.deepEqual(Object.keys(newClientCopy.zh).sort(),Object.keys(newClientCopy.en).sort());
  const read=name=>fs.readFileSync(new URL("../src/features/businessAssistant/"+name,import.meta.url),"utf8");
  for(const name of ["CopilotChange.vue","CopilotNewClient.vue","CopilotWorkflow.vue"]){
    const {descriptor,errors}=parse(read(name));
    assert.deepEqual(errors,[]);
    const {bindings}=compileScript(descriptor,{id:"change"});
    assert.deepEqual(compileTemplate({source:descriptor.template.content,id:"change",compilerOptions:{bindingMetadata:bindings}}).errors,[]);
    for(const style of descriptor.styles)
      assert.deepEqual(compileStyle({source:style.src?read(style.src):style.content,id:"change",scoped:true}).errors,[]);
  }
});

function clientInput() {
  const fields={displayName:" Demo client ",username:"shipper.demo",userCode:"abc-001",partyRole:"SHIPPER",contactEmail:"contact@example.invalid",remark:"sample"};
  const secret="exampleOnly5";
  const preview=reviewClient(fields,secret);
  return {fields,secret,preview,current:()=>employee,checked:true,job:{}};
}

test("customer form validation matches the original data and role limits",()=>{
  const {fields,secret,preview}=clientInput();
  assert.equal(preview.clientCode,"ABC-001");
  assert.equal(preview.displayName,"Demo client");
  for(const override of [{displayName:" "},{username:"bad\nname"},{userCode:"1234"},{partyRole:"ADMIN"},
    {contactEmail:"bad@address"},{remark:".".repeat(501)},{displayName:secret}]){
    assert.throws(()=>reviewClient({...fields,...override},secret));
  }
  for(const weak of ["short","      ","a".repeat(129)]){
    assert.throws(()=>reviewClient(fields,weak),/badPassword/);
  }
  assert.doesNotThrow(()=>reviewClient(fields,"123456"));
  assert.doesNotThrow(()=>reviewClient({...fields,displayName:"x",username:"wrong name"},"123456"));
  const alternate=reviewClient({...fields,partyRole:"CONSIGNEE",contactEmail:"",username:"企业用户"},secret);
  assert.equal(alternate.partyRole,"CONSIGNEE");
});

test("customer creation requires the correct role, a deliberate confirmation and an unchanged review",async()=>{
  const config=clientInput();
  let called=false;
  config.send=async()=>{called=true;};
  await assert.rejects(createOneClient({...config,checked:false}),/denied/);
  await assert.rejects(createOneClient({...config,current:()=>null}),/denied/);
  await assert.rejects(createOneClient({...config,current:()=>({...employee,permissions:[]})}),/denied/);
  config.fields.username="new.login";
  await assert.rejects(createOneClient(config),/changed/);
  assert.equal(called,false);
});

test("new customer password is request-only and only the name and login survive acknowledgement",async()=>{
  const config=clientInput();
  const {preview,job,secret}=config;
  let request;
  config.send=async body=>{
    request=body;
    assert.equal(body.password,secret);
    assert.equal(JSON.stringify([preview,job]).includes(secret),false);
    return {id:"synthetic",status:"ACTIVE",customerCode:body.clientCode,...body};
  };
  config.read=async id=>{
    assert.equal(request.password,"");
    return {...preview,id,status:"ACTIVE",responsibleAgentId:2};
  };
  const saving=createOneClient(config);
  await assert.rejects(createOneClient({...config,job:{}}),/busy/);
  await saving;
  assert.equal(request.password,"");
  assert.deepEqual(job,{newClientReceipt:{username:preview.username,displayName:preview.displayName}});
  await assert.rejects(createOneClient(config),/busy/);
});

test("new customer ignores ambiguous acknowledgements and blocks blind retries",async()=>{
  for(const send of [async()=>null,async()=>{throw Error("Timeout")}]){
    const config={...clientInput(),send};
    await assert.rejects(createOneClient(config));
    assert.deepEqual(config.job,{creationUnknown:true});
    await assert.rejects(createOneClient(config),/busy/);
  }
});

test("a write echo with missing, stale or conflicting readback is not a receipt",async()=>{
  for (const read of [async()=>({items:[],total:0}), async()=>{throw Error("offline")},
    async()=>({items:[setup().row],total:1})]) {
    const {options,state}=setup();
    const config=options();
    const api={updateBusinessShipmentNote:async(shipmentId,note)=>({shipmentId,note}),fetchBusinessCustomerShipments:read};
    await assert.rejects(commitChange({...config,api}));
    assert.equal(state.acknowledged,true);
    assert.equal(state.done,undefined);
    assert.equal(state.receipt,undefined);
    await assert.rejects(commitChange({...config,api}),/busy/);
  }
});

test("a published binding and a hidden customer menu are reported separately",async()=>{
  const {options,state,row}=setup("publish");
  const published={...row,publicationStatus:"PUBLISHED"};
  await commitChange({...options(),api:{
    setBusinessShipmentPublication:async()=>published,
    fetchBusinessCustomerShipments:async()=>({items:[published],total:1}),
    visibility:async customerId=>({customerId,active:true,trackingMenu:false,items:[{...published,visible:false}]})
  }});
  assert.equal(state.done,true);
  assert.equal(state.receipt.visible,false);
});

test("customer profile readback must match the creation and remain in scope",async()=>{
  for(const read of [async()=>{throw Object.assign(Error("forbidden"),{status:403})},
    async id=>({...clientInput().preview,id,status:"ACTIVE",responsibleAgentId:8})]){
    const config=clientInput();
    const send=async()=>({...config.preview,id:"demo",status:"ACTIVE"});
    await assert.rejects(createOneClient({...config,read,send}));
    assert.equal(config.job.creationUnknown,true);
    assert.equal(config.job.newClientReceipt,undefined);
  }
  await assert.rejects(createOneClient({...clientInput(),job:{cancelled:true}}),/denied/);
});
