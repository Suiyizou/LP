'use strict';
// Run the actual LP Vue build, the OIDC issuer and the original booking UI on loopback.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {X509Certificate,createHash,randomBytes}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {chromium}=require('playwright');
const {run}=require('./lab.cjs');
const {withNative}=require('./native/launcher.cjs');
const site='https://127.0.0.1:19444';
const interactive=process.argv.includes('--open');
const out=path.resolve(__dirname,'../../output/LP-订舱直达-20261218');
function routeName(url){
 if(!url)return 'pending';
 const u=new URL(url);
 const prefix=u.origin===site?'AB':'LP';
 return prefix+u.pathname.replace(/^\/identity\/flow\/.+/,'/identity/flow').replace(/^\/identity\/auth\/.+/,'/identity/auth/resume');
}
async function snap(page,file){
 await page.evaluate(async()=>{await document.fonts.ready; await Promise.allSettled([...document.images].map(i=>i.decode()))});
 await page.screenshot({path:path.join(out,file+'.png'),animations:'disabled'});
}
const check=async({state,origin,subjects},browser,source,sql,fallback)=>{
 fs.mkdirSync(out,{recursive:true});
 assert(source.directAdapter&&source.nativeUiUnchanged);
 const record={commit:source.commit,files:source.verifiedFiles,mode:'LP local Vue + synthetic accounts + OIDC + original UI + temporary PostgreSQL',
  templatesUnchanged:true,bookingChange:'original auth hook, BookingEntry and explicit database bindings',roles:[]};
 const actors=[];
 for(const user of subjects){
  const {role,pin,code,username,email}=user;
  const extra=user.id==='firm-2';
  const imageRole=extra?'consignee':role;
  const c=await browser.newContext({locale:'zh-CN',viewport:{width:1480,height:938},serviceWorkers:'block'});
  await c.route('**/*',r=>[origin,site].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
  c.setDefaultTimeout(13500);
  const steps=[];
  let callbackURL;
  c.on('response',r=>{
    if(r.request().isNavigationRequest()){
      if(new URL(r.url()).origin===site&&new URL(r.url()).pathname==='/sso/callback')callbackURL=r.url();
      const line=[r.request().method(),routeName(r.url()),r.status()];
      steps.push(line);
      if(process.env.LP_TRACE) console.log(...line);
    }else if(r.status()>=400)console.warn('resource',routeName(r.url()),r.status());
  });
  c.on('page',p=>p.on('pageerror',e=>console.log('page error',e.name)));
  const p=await c.newPage();
  const api=(url,opts={})=>c.request.fetch(url,{maxRedirects:0,ignoreHTTPSErrors:true,...opts});
  const session=async()=>{
   const trace=randomBytes(16).toString('hex');
   const res=await api(site+'/',{headers:{'X-Lab-Trace':trace}});
   if(res.status()!==200)return res;
   const file=path.join(state,trace);
   for(let i=0;i<60&&!fs.existsSync(file);i++)await delay(20);
   const proof=JSON.parse(fs.readFileSync(file,'utf8'));
   return {status:()=>200,json:async()=>proof};
  };
  const anonymous=await api(site+'/');
  assert.equal(anonymous.status(),303);
  assert.equal(anonymous.headers().location,'/login');
  assert.equal((await api(site+'/sso/workspace')).status(),404);
  const lpView=async()=>{const res=await api(origin+'/oidc/session');assert.equal(res.status(),200);return res.json()};
  const entry=(view,intent,from=origin)=>api(origin+'/oidc/booking',{method:'POST',headers:{Origin:from},form:{view,intent}});
  const shot=async name=>snap(p,imageRole+'-'+name);
  await p.goto(origin+'/oidc/start');
  await p.fill('#username',username);
  if(code)await p.fill('#customerCode',code);
  if(role==='admin')await shot('login');
  await p.fill('#password',pin);
  await p.locator('button.submit').click();
  await p.waitForURL(u=>u.origin===origin&&u.pathname===(role==='customer'?'/customer-workspace/shipments':'/workbenches'));
  const view=await lpView();
  assert(view.bookingIntent&&view.bookingEnabled&&view.role===role);
  const link=p.locator('a[href="/oidc/booking"]:visible').first();
  try{await link.waitFor();}catch(e){await shot('failed-workbench');throw e}
  await shot('LP');
  const enter=async item=>{
   const start=steps.length;
   const popup=c.waitForEvent('page');
   await item.click();
   const ab=await popup;
   await ab.waitForURL(site+'/',{waitUntil:'domcontentloaded',timeout:13500}).catch(()=>{});
   if(ab.url()!==site+'/'){
    console.log('Stopped at',routeName(ab.url()));
    await snap(ab,role+'-unexpected');
   }
   assert.equal(routeName(ab.url()),'AB/');
   assert.equal(ab.url(),site+'/');
   await ab.locator('.user-pill').waitFor();
   assert.equal(await ab.locator('.user-pill').innerText(),email);
   assert.equal(await ab.locator('h1.page-title').innerText(),'仪表盘');
   const route=steps.slice(start);
   assert.deepEqual(route[0],['POST','LP/oidc/booking',303]);
   assert.deepEqual(route.filter(i=>i[2]===200),[['GET','AB/',200]]);
   assert(route.some(i=>i[1]==='AB/sso/callback'&&i[2]===303));
   assert(!route.some(i=>['AB/login','AB/sso/workspace','LP/identity/flow','LP/identity/profile'].includes(i[1])));
   const cookies=await c.cookies(site);
   assert(cookies.some(k=>k.name==='__Host-lp-ab'&&k.secure&&k.httpOnly));
   assert(!cookies.some(k=>['ab_session','__Host-lp-ab-flow'].includes(k.name)));
   const res=await session();
   assert.equal(res.status(),200);
   const profile=await res.json();
   assert.equal(profile.sub,user.subject);
   assert.equal(profile.email,email);
   assert.equal(profile.username,username);
   assert.equal(profile.role,role);
   assert.equal(profile.displayName,user.name);
   assert.equal(profile.ownerKey,user.owner);
   assert.equal(profile.customerId,user.customer?user.id:null);
   assert.equal(profile.nativeRole,role==='customer'?'quote_only':'user');
   assert.equal(await ab.locator('.user-role-pill').innerText(),role==='customer'?'仅询价':'公司员工');
   if(role==='customer')assert.equal(await ab.locator('nav a[href^="/settings"],nav a[href="/bookings"]').count(),0);
   assert.equal(profile.nativeUsername,email);
   return {ab,route,profile};
  };
  const first=await enter(link);
  assert(callbackURL?.startsWith(site+'/sso/callback?'));
  assert.equal((await api(callbackURL)).status(),409);
  callbackURL=null;
  assert.equal((await session()).status(),200);
  await snap(first.ab,imageRole+'-Auto-booking');
  await first.ab.goto(site+'/tasks');
  const taskList=await first.ab.locator('body').innerText();
  assert(taskList.includes(first.profile.sampleTask));
  assert.equal((taskList.match(/演示 · /g)||[]).length,1);
  await snap(first.ab,imageRole+'-tasks');
  await first.ab.close();
  const second=await enter(p.locator('a[href="/oidc/booking"]:visible').last());
  assert.equal(first.profile.nativeId,second.profile.nativeId);
  assert.equal(steps.filter(i=>i[0]==='POST'&&i[1]==='LP/identity/flow').length,1);
  const claims={role,nativeRole:first.profile.nativeRole,identityMatches:true,lpLogins:1,
   received:{username:first.profile.username,email:first.profile.email,displayName:first.profile.displayName,
    role:first.profile.role,email_verified:first.profile.email_verified},
   nativePasswordCookie:false,ownTaskOnly:true,repeatedCallback:409,first:first.route,repeat:second.route};
  if(extra)record.secondCustomer=claims;
  else record.roles.push(claims);
  actors.push({c,p,ab:second.ab,view,session,lpView,entry,api,user,claims,profile:first.profile});
  console.log('PASS',role,'workbench submit -> native dashboard, task, re-entry');
 }
 for(const a of actors){
  const {api,view,entry,session,claims}=a;
  const {version,bookingIntent}=view;
  assert.equal((await entry(version,bookingIntent,'https://other.invalid')).status(),403);
  assert.equal((await entry(version,'changed')).status(),409);
  assert.equal((await entry('old',bookingIntent)).status(),409);
  assert.equal((await session()).status(),200);
  assert.equal((await api(site+'/bookings')).status(),403);
  assert.equal((await api(site+'/tasks/delete',{method:'POST'})).status(),403);
  claims.originAndViewProtected=true;
 }
 const [manager,employee,customer]=actors;
 assert.equal(new Set(actors.map(a=>a.profile.nativeId)).size,4);
 assert.notEqual(actors[2].profile.customerId,actors[3].profile.customerId);
 const taskScope={own:0,othersDenied:0,crossCompanyDenied:0};
 for(const a of actors){
  for(const b of actors){
   assert(Number.isSafeInteger(b.profile.taskId));
   const detail=await a.api(site+'/tasks/'+b.profile.taskId);
   if(a===b){
    assert.equal(detail.status(),200);
    assert((await detail.text()).includes(b.profile.sampleTask));
    taskScope.own++;
   }
   else {
    assert([303,302,403,404].includes(detail.status()));
    assert(!(await detail.text()).includes(b.profile.sampleTask));
    taskScope.othersDenied++;
    if(a.user.customer&&b.user.customer)taskScope.crossCompanyDenied++;
   }
  }
 }
 assert.deepEqual(taskScope,{own:4,othersDenied:12,crossCompanyDenied:2});
 record.taskScope=taskScope;
 console.log('PASS all four own tasks and twelve cross-account denials, including both cross-company reads');
 record.noSessionRedirect='/login';
 record.workspaceStatus=404;
 assert.equal((await manager.session()).status(),200);
 await manager.p.goto(origin+'/identity/logout');
 await manager.p.locator('button.submit').click();
 assert.equal((await manager.session()).status(),401);
 manager.claims.logoutInvalidatesBooking=true;
 // Reuse the same browser and the same LP tab with a different identity.
 const tab=manager.p;
 await tab.fill('#username',employee.user.username);
 await tab.fill('#password',employee.user.pin);
 await tab.locator('button.submit').click();
 await tab.waitForURL(u=>u.pathname==='/workbenches');
 assert.equal((await manager.entry(manager.view.version,manager.view.bookingIntent)).status(),409);
 assert.equal((await manager.session()).status(),303);
 const getLink=await manager.c.newPage();
 await getLink.goto(origin+'/oidc/booking');
 assert.equal(routeName(getLink.url()),'LP/identity/flow');
 assert.equal(await getLink.locator('#lp-username').innerText(),employee.user.username);
 await getLink.locator('[value=deny]').click();
 assert.notEqual((await manager.session()).status(),200);
 await getLink.close();
 const next=manager.c.waitForEvent('page');
 await tab.locator('a[href="/oidc/booking"]:visible').first().click();
 const current=await next;
 await current.waitForURL(site+'/');
 assert.equal(await current.locator('.user-pill').innerText(),employee.user.email);
 const currentProfile=await (await manager.session()).json();
 assert.equal(currentProfile.sub,employee.user.subject);
 assert.equal(currentProfile.role,'employee');
 assert.equal(currentProfile.nativeRole,'user');
 record.sameBrowserSwitch={from:'admin',to:'employee',staleSubmit:409,oldSession:401,plainLinkRequiresApproval:true};
 console.log('PASS same-browser account change and plain GET approval fallback');
 const login=await manager.api(site+'/login');
 assert.equal(login.status(),200);
 const form=await login.text();
 assert(!form.includes('/sso/start')&&form.includes('action="/login"'));
 record.nativeLoginUnchanged=true;
 const employeeBinding=" WHERE subject='internal:102'";
 sql('UPDATE lp_booking_binding SET enabled=false'+employeeBinding);
 try{
  assert.equal((await manager.session()).status(),403);
  assert.equal((await manager.session()).status(),303);
  const blocked=manager.c.waitForEvent('page');
  await tab.locator('a[href="/oidc/booking"]:visible').first().click();
  const denied=await blocked;
  await denied.locator('body').filter({hasText:'当前账号未获此项授权'}).waitFor();
  assert.equal(routeName(denied.url()),'AB/sso/callback');
  assert.equal((await manager.c.cookies(site)).some(k=>['__Host-lp-ab','__Host-lp-ab-flow','ab_session'].includes(k.name)),false);
  assert.equal(await denied.getByText('返回 LP 工作台').getAttribute('href'),origin+'/workbenches');
  await denied.getByText('使用订舱账号登录').click();
  await denied.waitForURL(site+'/login');
  assert.equal(await denied.locator('form[action="/login"]').count(),1);
  await denied.close();
 }finally{sql('UPDATE lp_booking_binding SET enabled=true'+employeeBinding)}
 record.unboundStatus=403;
 const opened=manager.c.waitForEvent('page');
 await tab.locator('a[href="/oidc/booking"]:visible').first().click();
 const restored=await opened;
 await restored.waitForURL(site+'/');
 assert.equal(await restored.locator('.user-pill').innerText(),employee.user.email);
 const logout=await manager.api(site+'/logout',{method:'POST',headers:{Origin:site}});
 assert.equal(logout.status(),303);
 assert.equal(logout.headers().location,'/login');
 assert.equal((await manager.session()).status(),303);
 assert.equal((await manager.lpView()).role,'employee');
 record.bookingLogoutKeepsLP=true;
 const manualLogin=async()=>{
  const local=await manager.c.newPage();
  await local.goto(site+'/login');
  const loginForm=local.locator('form[action="/login"]');
  await loginForm.locator('input[name=identifier]').fill('native@example.org');
  await loginForm.locator('input[name=password]').fill(fallback);
  await loginForm.locator('button[type=submit]').click();
  await local.waitForURL(site+'/');
  assert.equal(await local.locator('.user-pill').innerText(),'native@example.org');
  assert((await manager.c.cookies(site)).some(k=>k.name==='ab_session'));
  assert(!(await manager.c.cookies(site)).some(k=>k.name==='__Host-lp-ab'));
  await local.close();
 };
 const again=async()=>{
  const page=manager.c.waitForEvent('page');
  await tab.locator('a[href="/oidc/booking"]:visible').first().click();
  return page;
 };
 await manualLogin();
 const passed=await again();
 await passed.waitForURL(site+'/');
 assert.equal(await passed.locator('.user-pill').innerText(),employee.user.email);
 assert(!(await manager.c.cookies(site)).some(k=>k.name==='ab_session'));
 await passed.close();
 await manualLogin();
 sql("UPDATE lp_booking_binding SET owner_key='logisticspluscn_staff-999'"+employeeBinding);
 try {
  const denied=await again();
  await denied.locator('body').filter({hasText:'当前账号未获此项授权'}).waitFor();
  assert.equal((await manager.c.cookies(site)).some(k=>['__Host-lp-ab','ab_session'].includes(k.name)),false);
  await denied.close();
 } finally {sql("UPDATE lp_booking_binding SET owner_key='logisticspluscn_staff-102'"+employeeBinding)}
 record.passwordLogin={beforeSSO:true,afterSSO:true,wrongOwnerBlocked:true};
 console.log('PASS native password login, LP re-entry, switch back and no fallback on owner mismatch');
 const who=" WHERE username='employee@example.org'";
 for(const [name,change,restore] of [['disabled','enabled=false','enabled=true'],['roleMismatch',"role='quote_only'","role='user'"]]){
  sql("UPDATE app_user SET "+change+who);
  try{
   const denied=await again();
   await denied.locator('body').filter({hasText:'当前账号未获此项授权'}).waitFor();
   assert.equal((await manager.c.cookies(site)).some(k=>['__Host-lp-ab','ab_session'].includes(k.name)),false);
   await denied.close();
   record[name]=403;
  }finally{sql("UPDATE app_user SET "+restore+who)}
 }
 console.log('PASS disabled account and role mismatch refused');
 const fourth=actors[3];
 const {DatabaseSync}=require('node:sqlite');
 const store=new DatabaseSync(path.join(state,'native-sessions','oidc.sqlite3'));
 try {
  // Expire the temporary Booking sessions, with no change to the LP login.
  assert(store.prepare('UPDATE sessions SET expires=0').run().changes>=1);
 } finally { store.close() }
 const expired=await fourth.ab.goto(site+'/');
 assert.equal(expired.status(),401);
 assert.equal(await fourth.ab.getByText('返回 LP 工作台').count(),1);
 assert.equal((await fourth.lpView()).role,'customer');
 const opens=fourth.c.waitForEvent('page');
 await fourth.p.locator('a[href="/oidc/booking"]:visible').first().click();
 const renewed=await opens;
 await renewed.waitForURL(site+'/');
 assert.equal(await renewed.locator('.user-pill').innerText(),fourth.user.email);
 for (const a of [employee,customer]){
  const start=a.c.waitForEvent('page');
  await a.p.locator('a[href="/oidc/booking"]:visible').first().click();
  await (await start).waitForURL(site+'/');
 }
 record.expiry={old:401,reentryWithoutPassword:true};
 console.log('PASS server-side expiry and return through LP without a second password');
 console.log('PASS binding removal, missing binding on callback, original Booking logout');
 const v=employee.view;
 employee.user.revision++;
 assert.equal((await employee.entry(v.version,v.bookingIntent)).status(),409);
 assert.equal((await employee.session()).status(),403);
 employee.user.granted=false;
 assert.equal((await employee.entry(v.version,v.bookingIntent)).status(),403);
 assert.equal((await employee.lpView()).bookingIntent,undefined);
 employee.claims.revisionAndRemovalBlocked=true;
 const changed=await customer.api(origin+'/oidc/profile/email',{method:'PUT',headers:{Origin:origin,'X-LP-View':customer.view.version},
    data:{previousEmail:customer.user.email,email:'new-contact@example.org'}});
 assert.equal(changed.status(),200);
 assert.equal((await customer.entry(customer.view.version,customer.view.bookingIntent)).status(),409);
 assert.equal((await customer.session()).status(),403);
 customer.claims.profileChangeBlocked=true;
 for(const a of actors)await a.c.close();
 fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(record,null,2));
 console.log('PASS direct protections, role and email changes, logout and original login form');
};
async function main(lab){
 const cert=new X509Certificate(fs.readFileSync(path.join(lab.state,'localhost.crt')));
 const pin=createHash('sha256').update(cert.publicKey.export({type:'spki',format:'der'})).digest('base64');
 const fallback=randomBytes(24).toString('hex');
 if(!interactive)fs.writeFileSync(path.join(lab.state,'native-fallback'),fallback,{flag:'wx',mode:0o600});
 await withNative(lab.state,async(source,stopped,sql)=>{
  if(!interactive)fs.unlinkSync(path.join(lab.state,'native-fallback'));
  const b=await chromium.launch({channel:'chrome',headless:!interactive,args:['--disable-background-networking','--no-proxy-server','--no-first-run',
    '--disable-save-password-bubble','--ignore-certificate-errors-spki-list='+pin,'--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
  const close=()=>void b.close().catch(()=>{});
  stopped.addEventListener('abort',close,{once:true});
  try{
   if(!interactive)return await check(lab,b,source,sql,fallback);
   const ctx=await b.newContext({locale:'zh-CN',serviceWorkers:'block',viewport:null});
   await ctx.route('**/*',r=>[lab.origin,site].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
   const page=await ctx.newPage();
   await page.goto(lab.origin+'/oidc/start');
   console.log('LP 本机试用 · 点订舱进入原版仪表盘 · 业务数据只读。账号在 .local-demo/订舱直达试用账号.txt');
   await new Promise(resolve=>{
    const finished=()=>{if(!ctx.pages().length)resolve()};
    ctx.on('page',p=>p.on('close',finished));page.on('close',finished);b.on('disconnected',resolve);
   });
  }finally{await b.close()}
 });
}
run(main,{native:true,trial:true,direct:true,secondCustomer:!interactive}).catch(e=>{console.error(e.name,e.stack?.split('\n').filter(s=>s.includes('booking-direct.cjs')).slice(0,3));process.exitCode=1});
