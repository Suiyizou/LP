'use strict';
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const path=require('node:path');
module.exports=async function edge({actor,get,cookies,staff,admin,customer,store,pageEntry,verifyHome,
 lpSpring,dwSpring,sid,options,delay,users,origins,context,open,pass,sql,state}){
 const {lp,drewes,booking}=origins;
 const form=async(ctx,site)=>{
  const {version,bookingIntent}=await (await get(ctx,site+'/oidc/session')).json();
  assert(version&&bookingIntent);return {view:version,intent:bookingIntent};
 };
 const post=(ctx,site,data,origin=site)=>ctx.request.post(site+'/oidc/booking',{...options,headers:{Origin:origin},form:data});
 const location=(r,site,prefix)=>{
  assert.equal(r.status(),303);
  const url=new URL(r.headers().location,site);
  assert(url.origin===site&&url.pathname.startsWith(prefix));
  return url.href;
 };
 const status=async(ctx,route='/')=>(await get(ctx,booking+route)).status();
 async function rejectedCallback(ctx,url){
  const r=await get(ctx,url);
  assert.equal(r.status(),303);
  assert(r.headers().location==='/_lp/failed');
  assert.equal(await status(ctx,'/_lp/failed'),409);
 }
 async function pending(ctx,site){
  const entry=location(await post(ctx,site,await form(ctx,site)),booking,'/_lp/enter/');
  const auth=location(await get(ctx,entry),lp,'/identity/auth');
  const callback=location(await get(ctx,auth),booking,'/sso/callback');
  assert(new URL(callback).searchParams.has('code'));
  return {entry,callback};
 }
 const dwAdmin=actor('drewes-admin');
 await dwAdmin.ctx.clearCookies({name:sid});
 const delayed=await pending(dwAdmin.ctx,drewes),started=Date.now();
 const aForm=await form(admin.ctx,lp);
 assert.equal((await post(admin.ctx,lp,aForm,drewes)).status(),403);
 assert.equal((await post(admin.ctx,lp,{...aForm,intent:'invalid'})).status(),409);
 assert.equal((await get(admin.ctx,lp+'/oidc/booking?target=external')).status(),400);
 pass('入口来源与旧视图','跨站提交 403，失配签名 409，额外跳转参数 400');

 const extra=await admin.ctx.newPage();
 await Promise.all([admin.b.goto(booking+'/'),extra.goto(booking+'/')]);
 for(const p of [admin.b,extra])await verifyHome(p,admin.record);
 await extra.goto(booking+'/tasks');
 await extra.goBack();
 await verifyHome(extra,admin.record);
 await extra.reload();
 await verifyHome(extra,admin.record);
 const two=await Promise.all([post(admin.ctx,lp,aForm),post(admin.ctx,lp,aForm)]);
 const entries=two.map(r=>location(r,booking,'/_lp/enter/'));
 assert(entries[0]!==entries[1]);
 for(const r of await Promise.all(entries.map(url=>get(admin.ctx,url))))assert.equal(location(r,booking,'/'),booking+'/');
 assert.equal((await get(admin.ctx,entries[0])).status(),409);
 pass('重复点击、回退与刷新','两个标签显示同一管理员，两个并发入口均直达首页，已用入口重放 409');

 const c=customer.ctx;
 await c.clearCookies({name:sid});
 const one=await pending(c,lp),twoFlows=await pending(c,lp);
 await rejectedCallback(c,one.callback);
 assert.equal(location(await get(c,twoFlows.callback),booking,'/'),booking+'/');
 await rejectedCallback(c,twoFlows.callback);
 await customer.b.reload();
 assert.equal(await customer.b.locator('.user-pill').innerText(),customer.record.display);
 pass('并发授权与回调重放','原版只保留一个待办事务，旧回调与重复回调均为 409，最新客户会话仍有效');

 // Expire the real RP row, keeping the original browser SID and OP binding.
 const db=new DatabaseSync(path.join(state,'lp-oidc','oidc.sqlite3'));
 try{
  // Do not expire the independent 300s flow waiting for its 60s code.
  db.exec("PRAGMA busy_timeout=5000; UPDATE sessions SET expires=0 WHERE expires>unixepoch()+300;");
 }finally{db.close()}
 const staleSid=(await cookies(c,sid))[0].value;
 const restored=await pageEntry(customer);
 await verifyHome(restored,customer.record);
 assert((await cookies(c,sid))[0].value!==staleSid);
 pass('服务端会话到期','保留浏览器原 Cookie，强制本机 Booking 会话记录到期，点击后自动重新认证并轮换会话');
 const exit=await c.request.post(booking+'/logout',options);
 assert.equal(location(exit,booking,'/login'),booking+'/login');
 assert.equal((await cookies(c,sid)).length,0);
 const reopened=await c.newPage();
 await reopened.goto(lp+'/oidc/booking');
 await verifyHome(reopened,customer.record);
 pass('Booking 单独退出与 GET 兼容','退出后清除订舱会话，兼容入口复用有效授权进入客户首页');

 const lpStaff=await open(await context(),users.lp[1],false);
 const assistant=await lpStaff.ctx.newPage();
 await assistant.goto(lp+'/customers/assistant');
 await assistant.locator('.ops-launch:visible').first().click();
 const [fromTool]=await Promise.all([lpStaff.ctx.waitForEvent('page'),
  assistant.locator('.ops-body a[href="/oidc/booking"]:visible').first().click()]);
 await verifyHome(fromTool,lpStaff.record);
 pass('业务助手','LP 员工工具面板点击一次直接进入本人订舱首页');
 const priorForm=await form(lpStaff.ctx,lp);
 lpSpring.sql("INSERT INTO cp_user_menu_permissions(subject,permissions,revision,updated_by) VALUES ('internal:102','business',1,101)");
 assert.equal(await status(lpStaff.ctx),403);
 assert.equal((await post(lpStaff.ctx,lp,priorForm)).status(),403);
 pass('LP 实时收回订舱权限','修改真实本机菜单授权，原会话及工作台旧入口均返回 403');
 const dForm=await form(staff.ctx,drewes);
 store.set('test-drewes-menu',staff.u.subject,{enabled:false,role:'employee',revision:2},Date.now()+60000);
 assert.equal(await status(staff.ctx),403);
 assert.equal((await post(staff.ctx,drewes,dForm)).status(),403);
 pass('Drewes 撤权','收回本地测试授权后，原会话与旧入口均为 403');

 const opAction=async(ctx,action)=>{
  const p=await ctx.newPage();
  await p.goto(lp+'/identity/'+action);
  await p.locator('button.submit').click();
  return p;
 };
 const oldAdmin=(await cookies(admin.ctx,sid))[0];
 const switched=await opAction(admin.ctx,'switch');
 await switched.locator('#username').waitFor();
 assert.equal(await status(admin.ctx),401);
 await switched.fill('#username',customer.u.username);
 await switched.fill('#customerCode',customer.u.code);
 await switched.fill('#password',customer.u.pin);
 await switched.locator('button.submit').click();
 await switched.waitForURL(url=>url.pathname==='/customer-workspace/shipments');
 const fresh=await pageEntry({p:switched,ctx:admin.ctx});
 await verifyHome(fresh,customer.record);
 assert.equal(await status(admin.ctx,'/settings/quote-audit'),403);
 assert.equal((await post(admin.ctx,lp,aForm)).status(),409);
 await extra.reload();
 assert.equal(await extra.locator('.user-pill').innerText(),customer.record.display);
 assert.equal(await extra.locator('nav a[href="/bookings"]').count(),0);
 pass('同浏览器管理员切换客户','旧会话 401，旧管理员表单 409，旧页刷新为同站客户，审计 403');
 await opAction(admin.ctx,'logout');
 assert.equal(await status(admin.ctx),401);
 await admin.ctx.addCookies([oldAdmin]);
 assert.equal(await status(admin.ctx),401);
 pass('统一退出','当前客户会话和之前管理员会话均在下一请求被拒绝');

 const dCustomer=actor('drewes-customer');
 dwSpring.sql("UPDATE cp_customers SET status='DISABLED' WHERE public_id='firm-1'");
 assert.equal(await status(dCustomer.ctx),401);
 pass('账号禁用','Drewes 本地 MySQL 客户状态改为禁用，原订舱请求 401');

 const stillLive=await open(await context(),users.lp[0],false);
 lpSpring.sql("UPDATE cp_users SET role='BUSINESS' WHERE id=101");
 assert.equal(await status(stillLive.ctx,'/settings/quote-audit'),401);
 pass('管理员降权','LP 目录将管理员改为员工，原会话访问管理功能返回 401');

 const reserve=await open(await context(),users.lp[2],false);
 const recoveryView=await form(reserve.ctx,lp);
 await reserve.ctx.clearCookies({name:'__Secure-lp_app'});
 const recovery=await post(reserve.ctx,lp,recoveryView);
 const via=await reserve.ctx.newPage();
 await via.goto(location(recovery,lp,'/identity/auth'));
 await verifyHome(via,reserve.record);
 pass('工作台会话过期','保留认证中心登录，工作台重新走一次 OIDC 后静默进入');
 const lastView=await form(reserve.ctx,lp);
 await reserve.ctx.clearCookies();
 const needLogin=await post(reserve.ctx,lp,lastView);
 const expired=await reserve.ctx.newPage();
 await expired.goto(location(needLogin,lp,'/identity/auth'));
 await expired.fill('#username',reserve.u.username);
 await expired.fill('#password',reserve.u.pin);
 await expired.locator('button.submit').click();
 await verifyHome(expired,reserve.record);
 pass('全部浏览器会话失效','清空三站 Cookie 后使用刚过期的工作台视图，输入一次账号密码进入本人首页');
 await delay(Math.max(0,62000-(Date.now()-started)));
 await rejectedCallback(dwAdmin.ctx,delayed.callback);
 assert.equal((await cookies(dwAdmin.ctx,sid)).length,0);
 pass('授权码过期','真实等待超过 60 秒，原版回调失败并显示 409，无新会话或循环');
 await lpSpring.stop();
 assert.equal(await status(reserve.ctx),503);
 const down=await get(reserve.ctx,lp+'/oidc/booking');
 assert.equal(down.status(),503);
 assert(!down.headers().location);
 pass('认证依赖异常','停止本地 LP 账号目录，工作台入口和存量订舱请求均返回 503，无重定向');
};
