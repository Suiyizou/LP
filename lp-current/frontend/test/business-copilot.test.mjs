import {test} from "node:test";
import assert from "node:assert/strict";
import {classify, maskInput, allocationExample} from "../src/i18n/copilot.js";
import {toCustomerCodes} from "../src/i18n/assignmentAssistant.js";

test("business help and a proposed assignment are distinct",()=>{
 assert.equal(classify("怎样让不同客户看到自己的货？").kind,"chat");
 assert.equal(classify("怎么把票单分配给四家客户？").kind,"chat");
 assert.equal(classify("前两票给 A，接下来两票给 B，第5、6票给 C，最后两票给 D").kind,"allocation");
 assert.equal(classify("确认发布").kind,"confirm");
});
test("an explicit follow-up changes one ordinal",()=>{
 assert.deepEqual(classify("把第二票改给 B"),{kind:"adjust",index:1,owner:1});
 assert.deepEqual(classify("T12 改回 A"),{kind:"adjust",index:11,owner:0});
 assert.notEqual(classify("把第二票改给 B 还是 C？").kind,"adjust");
});
test("list ordinals and attachment aliases stay separate",()=>{
 assert.deepEqual(classify("第四票到哪了？"),{kind:"detail",alias:false,row:3});
 assert.deepEqual(classify("查看 T4"),{kind:"detail",alias:true,row:3});
 assert.equal(classify("查看最近的票单和货踪").kind,"list");
});
test("known identifiers are replaced in question prompts",()=>{
 assert.equal(maskInput("客户 alice 需要查看 DEMO123",[ {referenceNo:"DEMO123"} ],[{username:"alice"}]),"客户 A 需要查看 T1");
});
test("example alias assignments cover the entire selection",()=>{
 assert.equal(toCustomerCodes(allocationExample(Array(8).fill(0),Array(4).fill(0))),"T1、T2 给 C1,T3、T4 给 C2,T5、T6 给 C3,T7、T8 给 C4");
 assert.equal(allocationExample([1],[1,2]),"");
 assert.equal(allocationExample([1,2,3],[1]),"T1-T3 给 A");
});
