'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const sid='__Host-ab-lp-session';
const options={ignoreHTTPSErrors:true,maxRedirects:0};
module.exports=async function exceptions({actors,users,origins,sql,proof,springs,context,open,report,note,state}){
 const {lp,drewes,booking}=origins, results=report.exceptions=[];
 const pass=(name,result)=>{results.push({name,result});note(name+' / '+result)};
 const actor=tag=>actors.find(x=>x.u.tag===tag);
 const get=(ctx,url)=>ctx.request.get(url,options);
 const cookies=async(ctx,name)=>(await ctx.cookies()).filter(c=>c.name===name);
 const staff=actor('drewes-employee'),admin=actor('lp-admin'),customer=actor('lp-customer');
 const {createStore}=await import('../../store.mjs');
 const store=createStore(path.join(state,'sessions.db'),Buffer.from(fs.readFileSync(path.join(state,'store.key'),'ascii').trim(),'hex'));
 const pageEntry=async({ctx,p})=>{
  await p.bringToFront();
  const [b]=await Promise.all([ctx.waitForEvent('page'),p.locator('a[href="/oidc/booking"]:visible').first().click()]);
  return b;
 };
 async function verifyHome(page,record){
  await page.waitForURL(booking+'/');
  assert.equal(await page.locator('.user-pill').innerText(),record.display);
 }
 try{
  if(report.checks.includes('LP missing email completed once, native super_admin replaced by quote_only'))
   pass('资料补齐与原生账号隔离','新客户只补填一次邮箱，订舱登录替换原生超级管理员，旧页刷新后仅询价，审计 403');
  for(const site of [lp,drewes])for(const part of ['receipt','callback']){
   const r=await get(admin.ctx,site+'/oidc/booking/'+part);
   assert.equal(r.status(),410);
   assert.doesNotMatch(await r.text(),/授权码|LP 身份已核验/);
  }
  pass('旧联调页','开启旧预览变量后，两站旧回执和诊断回调仍均返回 410');
  const [saved]=await cookies(staff.ctx,sid);
  assert(saved.httpOnly&&saved.secure&&saved.domain==='127.0.0.1');
  await staff.ctx.clearCookies({name:sid});
  const recovered=await pageEntry(staff);
  await verifyHome(recovered,staff.record);
  assert((await cookies(staff.ctx,sid))[0].value!==saved.value);
  pass('Booking 会话丢失','Drewes 员工再次点击后无交互恢复，原版服务签发新会话');
  const lpSpring=springs.find(s=>s.webPort===19482);
  const dwSpring=springs.find(s=>s.webPort===19582);
  await require('./edge-cases.cjs')({actors,users,origins,sql,proof,context,open,report,note,state,pass,
   actor,get,cookies,staff,admin,customer,store,pageEntry,verifyHome,lpSpring,dwSpring,sid,options,delay});
 }finally{store.close()}
};
