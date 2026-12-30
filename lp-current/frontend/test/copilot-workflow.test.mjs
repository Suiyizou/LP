import test from "node:test";
import assert from "node:assert/strict";
import { allocationInput, groupTickets, workflowAction, ticketInput, editInput } from "../src/features/businessAssistant/workflowInput.js";
import { workflowCopy } from "../src/i18n/copilotWorkflow.js";
import { parseTrackingInput } from "../src/features/businessAssistant/trackingInput.js";

const names=["安禾设备","博远贸易","辰帆机械","东川电子"];
const directory=names.map((name,i)=>({displayName:String.fromCharCode(65+i)+" 客户 · "+name,
  username:"client."+i,id:"customer-"+i}));
const tickets=Array.from({length:8},(_,i)=>({shipmentId:"ticket-"+(i+1),referenceNo:"LPDEMO00000"+(i+1)}));
const q="帮我新建四个客户，分别是 A、B、C、D，把这八票货物按照每人两票分配给他们，让他们登录后只能看到自己的货。";

test("four new aliases request missing fields, do not invent credentials or infer a party role",()=>{
  assert.equal(workflowAction(q),"allocateClients");
  const result=allocationInput(q);
  assert.equal(result.each,2);
  assert.equal(result.publish,true);
  assert.equal(result.inconsistent,false);
  assert.deepEqual(result.rows.map(x=>x.displayName),["A","B","C","D"]);
  assert.ok(result.rows.every(x=>!x.id && !x.clientCode && !x.username && !x.partyRole));
});

test("resolve unique customer aliases and exact names, preserve ordered two-per-customer groups",()=>{
  for (const command of [q,q.replace("A、B、C、D",names.join("、"))]) {
    const {rows,each}=allocationInput(command,directory);
    assert.deepEqual(rows.map(x=>x.id),directory.map(x=>x.id));
    assert.deepEqual(groupTickets(rows,tickets,each),directory.map((x,i)=>({
      id:x.id,shipmentIds:tickets.slice(i*2,i*2+2).map(t=>t.shipmentId)
    })));
  }
  const duplicate=[...directory,{id:"another",username:"other",displayName:"B 客户 · 博远贸易"}];
  assert.equal(allocationInput(q,duplicate).rows[1].id,"");
  assert.equal(allocationInput(q.replace("A、B、C、D","安禾设备、博远贸易、辰帆机械、东川电子"),duplicate).rows[1].id,"");
});

test("block quantity mismatch, missing IDs, duplicate tickets and dangerous instructions",()=>{
  const {rows}=allocationInput(q,directory);
  assert.equal(groupTickets(rows,tickets.slice(1),2),null);
  assert.equal(groupTickets(rows,[tickets[0],...tickets.slice(0,7)],2),null);
  assert.equal(groupTickets(rows,[{},...tickets.slice(1)],2),null);
  assert.equal(groupTickets(rows,tickets,1),null);
  assert.equal(allocationInput(q.replace("四个","五个")).inconsistent,true);
  assert.equal(allocationInput("新建99999999999999999个客户并分配").inconsistent,true);
  for (const prefix of ["删除票单", "取消", "怎么", "修改权限", "支付", "密码", "发邮件", "不要", "覆盖"])
    assert.equal(workflowAction(prefix+q),"");
});

test("create by structured reference, resolve edits by exact context or ordinal only",()=>{
  const command="新建 MSC 提单号 LPTEST990001，从上海到汉堡";
  assert.equal(workflowAction(command),"createShipment");
  assert.deepEqual(ticketInput(command),{carrier:"MSC",type:"BILLOFLADING",number:"LPTEST990001",origin:"上海",destination:"汉堡"});
  const update="把第二票业务编号改为 JOB-002";
  assert.equal(workflowAction(update),"editShipment");
  assert.deepEqual(editInput({action:"editShipment",command:update,rows:tickets}),{field:"job",targetId:"ticket-2",value:"JOB-002"});
  assert.equal(editInput({action:"editShipment",command:"修改第九票客户 PO",rows:tickets}).targetId,"");
  assert.equal(editInput({action:"editShipment",command:"修改第一票和第三票业务编号",rows:tickets}).targetId,"");
  const edit="把安禾设备客户备注改为 周五复核";
  assert.equal(workflowAction(edit),"editClient");
  assert.deepEqual(editInput({action:"editClient",command:edit},directory),{field:"remark",targetId:"customer-0",value:"周五复核"});
});

test("reuse the workbench importer for ordered references and bilingual workflow copy", async()=>{
  assert.deepEqual(Object.keys(workflowCopy.zh).sort(),Object.keys(workflowCopy.en).sort());
  const text=tickets.map(x=>x.referenceNo).join("\n");
  const result=await parseTrackingInput(text+"\n"+tickets[0].referenceNo,"zh");
  assert.deepEqual(result.errors,[]);
  assert.equal(result.duplicates,1);
  assert.deepEqual(result.items.map(x=>x.number),tickets.map(x=>x.referenceNo));
});
