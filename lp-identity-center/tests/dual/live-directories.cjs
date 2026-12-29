'use strict';
// Restore stopped test JVMs without closing the active identity or Booking host.
// This only rebuilds the synthetic test directories. Existing directory logins expire.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {setTimeout:wait}=require('node:timers/promises');
const {startSpring}=require('../native/lp-spring.cjs');
const fixtures=require('./live-fixtures.cjs');
const folder=path.resolve(__dirname,'../../.local-demo/dual-live');
const file=path.join(folder,'ready.json');
async function resume(){
 const cfg=JSON.parse(fs.readFileSync(file,'utf8'));
 const passwords=[...fs.readFileSync(path.join(folder,'六角色测试账号.txt'),'utf8').matchAll(/^密码 +([0-9a-f]{24})\r?$/gm)];
 assert(passwords.length===6&&cfg.accounts.length===6);
 const active=()=>{
  try{process.kill(cfg.pid,0);return JSON.parse(fs.readFileSync(file,'utf8')).when===cfg.when}
  catch{return false}
 };
 assert(active());
 const state=fs.mkdtempSync(path.join(os.tmpdir(),'lp-identity-contract-'));
 async function hold(source){
  const users=fixtures(source);
  for(const u of [users[0],users[1],users[3]]){
   const idx=cfg.accounts.findIndex(v=>v.tag===u.tag&&v.username===u.username&&v.name===u.name);
   assert(idx>=0);u.pin=passwords[idx][1];
  }
  for(let i=0;i<3&&active();i++){
   const svc=await startSpring(state,users,{drewes:source==='drewes',limited:true,recovery:true});
   try{while(active()&&svc.running())await wait(2000)}
   finally{await svc.stop()}
  }
 }
 const results=await Promise.allSettled(['lp','drewes'].map(hold));
 fs.rmdirSync(state);
 assert(results.every(r=>r.status==='fulfilled'));
}
resume().catch(e=>{console.error('Local directory recovery stopped',e.name);process.exitCode=1});
