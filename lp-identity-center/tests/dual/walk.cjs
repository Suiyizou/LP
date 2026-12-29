'use strict';
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const roleName={admin:'管理员',employee:'员工',customer:'客户'};
const roleValue={admin:'admin',employee:'user',customer:'quote_only'};
const badge={admin:'管理员',employee:'公司员工',customer:'仅询价'};
const clean=url=>new URL(url).pathname.replace(/^(\/identity\/(?:entry|flow|auth))\/.*/,'$1');
module.exports=async function walk({users,origins,labels,out,sql,proof,browser}){
 const site=origins.booking,allowed=Object.values(origins);
 const report={when:new Date().toISOString(),proof,accounts:[],checks:[]};
 const note=text=>{console.log('PASS',text);report.checks.push(text)};
 const actors=[];
 async function context(){
  const ctx=await browser.newContext({locale:'zh-CN',viewport:{width:1580,height:940},serviceWorkers:'block'});
  ctx.setDefaultTimeout(9500);
  await ctx.route('**/*',r=>allowed.includes(new URL(r.request().url()).origin)?r.continue():r.abort());
  ctx.on('response',r=>{
   if(r.status()>=400&&!['/oidc/session'].includes(clean(r.url())))console.log('HTTP',r.status(),clean(r.url()).slice(0,65));
  });
  ctx.on('page',p=>p.on('pageerror',e=>console.warn('PAGE',e.name,clean(p.url()),String(e.message).slice(0,88))));
  return ctx;
 }
 async function shot(page,file){
  await page.evaluate(async()=>{await document.fonts.ready;await Promise.allSettled([...document.images].map(i=>i.decode()))});
  await page.screenshot({path:path.join(out,file+'.png'),fullPage:file.endsWith('-form'),animations:'disabled'});
 }
 async function open(ctx,u,save=true){
  console.log('Open',u.tag);
  const p=await ctx.newPage(),origin=origins[u.source],steps=[];
  p.on('requestfailed',r=>console.log('FAILED',clean(r.url()),r.failure()?.errorText));
  p.on('console',msg=>{if(msg.text().includes('Content Security Policy'))console.warn('CSP',msg.text().split('?')[0].slice(0,73))});
  const listener=r=>{
   if(r.request().isNavigationRequest()){
    steps.push([new URL(r.url()).host,clean(r.url()),r.status()]);
    if(process.env.DEBUG_DUAL)console.log('NAV',...steps.at(-1));
   }
  };
  ctx.on('response',listener);
  await p.goto(origin+'/oidc/start');
  await p.locator('#username').waitFor();
  if(save&&u.role==='employee')await shot(p,u.source+'-login');
  await p.fill('#username',u.username);
  if(u.role==='customer')await p.fill('#customerCode',u.code);
  await p.fill('#password',u.pin);
  await p.locator('button.submit').click();
  const target=u.role==='customer'?'/customer-workspace/shipments':'/workbenches';
  await p.waitForURL(url=>url.origin===origin&&url.pathname===target);
  const link=p.locator('a[href="/oidc/booking"]:visible').first();
  await link.waitFor();
  const info=await p.evaluate(async()=>{const d=await (await fetch('/oidc/session')).json();return [d.subject,d.displayName,d.role,d.bookingEnabled]});
  assert.deepEqual(info,[u.subject,u.name,u.role,true]);
  if(save)await shot(p,u.tag+'-workbench');
  const start=steps.length;
  const popup=ctx.waitForEvent('page');
  await link.click();
  const b=await popup;
  await b.waitForURL(site+'/');
  const label=labels[u.source]+' · '+u.name+'（'+roleName[u.role]+'）';
  assert.equal(await b.locator('.user-pill').innerText(),label);
  assert.equal(await b.locator('.user-role-pill').innerText(),badge[u.role]);
  const stepsAfter=steps.slice(start);
  assert.deepEqual(stepsAfter.map(e=>e[1]),['/oidc/booking','/identity/entry','/sso/start','/identity/auth','/sso/callback','/']);
  ctx.off('response',listener);
  const row=sql("SELECT id,lp_username,lp_display_name,lp_email,role FROM app_user WHERE lp_subject='"+u.subject+"'").split('|');
  assert.deepEqual(row.slice(1),[u.username,label,u.email,roleValue[u.role]]);
  assert.equal(await b.locator('nav a[href="/bookings"]').count(),u.role==='customer'?0:1);
  assert.equal(await b.locator('nav a[href="/settings"]').count(),u.role==='admin'?1:0);
  if(save)await shot(b,u.tag+'-booking');
  const record={tag:u.tag,display:label,login:u.username,role:row[4],email:u.email,localSubject:u.subject,bookingId:Number(row[0]),steps:stepsAfter};
  if(save)report.accounts.push(record);
  note(u.tag+' SSO / '+label+' / '+row[4]);
  return {u,p,b,ctx,record};
 }
 async function task(actor,i){
  const {u,b,record}=actor;
  await b.goto(site+'/tasks/new');
  const form=b.locator('form.task-create-form');
  await form.waitFor();
  const name=labels[u.source]+' · '+u.name+' · '+['上海至鹿特丹','青岛至汉堡','宁波至新加坡'][i%3];
  const [origin,destination]=[['CNSHA','NLRTM'],['CNTAO','DEHAM'],['CNNGB','SGSIN']][i%3];
  await form.locator('[name=name]').fill(name);
  for(const [field,code] of [['origin',origin],['dest',destination]]){
   const input=form.locator('#'+field+'_port_query');
   await input.fill(code);await input.press('Enter');
   assert.equal(await form.locator('#'+field+'_locode').inputValue(),code);
  }
  const min=await form.locator('#etd_from').getAttribute('min');
  const day=d=>new Date(Date.parse(min+'T00:00:00Z')+d*86400000).toISOString().slice(0,10);
  await form.locator('#etd_from').fill(day(4));await form.locator('#etd_to').fill(day(14));
  await form.locator('button[type=submit]:enabled').waitFor();
  await form.locator('#route-fx-status').filter({hasText:'USD'}).waitFor({state:'attached'});
  const cma=form.locator('[name=carriers][value=CMA]');
  if(!(await cma.isChecked()))await cma.check();
  assert(await cma.isEnabled());
  if(u.role==='customer')await shot(b,u.tag+'-form');
  b.on('dialog',async d=>{console.log('FORM',d.message().slice(0,80));await d.dismiss()});
  const response=b.waitForResponse(r=>clean(r.url())==='/tasks/create');
  await form.locator('button[type=submit]').click();
  const r=await response;
  if(r.status()!==303)console.log('Submission error',(await r.text()).slice(0,95));
  assert.equal(r.status(),303);
  const id=Number(r.headers().location.match(/compare\/(\d+)/)[1]);
  await b.waitForURL(url=>url.pathname==='/compare/'+id);
  const db=sql('SELECT t.name,t.owner_user_id,r.status FROM quote_task t JOIN quote_run r ON r.task_id=t.id WHERE t.id='+id);
  assert.equal(db,name+'|'+record.bookingId+'|queued');
  record.taskId=id;record.task=name;record.status='queued';
  console.log('QUEUED',id,name);
 }
 try{
  for(const source of ['drewes','lp']){
   for(const i of [0,1,3])actors.push(await open(await context(),users[source][i]));
  }
  assert.equal(new Set(actors.map(x=>x.record.bookingId)).size,6);
  note('same directory IDs + same login names, six separate native accounts');
  for(const [i,x] of actors.entries())await task(x,i);
  for(const {u,b,ctx,record} of actors){
   await b.goto(site+'/tasks');
   const text=await b.locator('body').innerText();
   for(const a of actors)assert.equal(text.includes(a.record.task),a.record===record);
   await shot(b,u.tag+'-tasks');
   const get=p=>ctx.request.get(site+p,{ignoreHTTPSErrors:true,maxRedirects:0});
   const other=actors.find(x=>x.u.source!==u.source&&x.u.role===u.role);
   const detail=await get('/compare/'+other.record.taskId);
   // The native app deliberately redirects missing/inaccessible tasks back to /compare.
   assert.equal(detail.status(),303);
   assert.equal(detail.headers().location,'/compare');
   const own=await get('/compare/'+record.taskId);
   assert.equal(own.status(),200);
   const back=await get('/compare');
   assert.equal(back.status(),200);
   const visible=await back.text();
   assert(visible.includes(record.task)&&!visible.includes(other.record.task));
   const orders=await get('/bookings');
   assert.equal(orders.status(),u.role==='customer'?403:200);
   const audit=await get('/settings/quote-audit');
   assert.equal(audit.status(),u.role==='admin'?200:403);
   if(u.role==='admin'){
    await b.goto(site+'/settings/quote-audit');
    const ids=await b.locator('tbody tr td:nth-child(3)').allTextContents();
    assert.deepEqual(ids.map(Number).sort((a,b)=>a-b),actors.filter(x=>x.u.role==='customer').map(x=>x.record.taskId));
    await shot(b,u.tag+'-audit');
   }
   record.checks={own:own.status(),other:detail.status(),redirect:detail.headers().location,orders:orders.status(),audit:audit.status()};
   note(u.tag+' own task only / orders '+orders.status()+' / audit '+audit.status());
  }
  const native=await context(),p=await native.newPage();
  await p.goto(site+'/');assert.equal(p.url(),site+'/login');
  await p.locator('details.login-local > summary').click();
  await shot(p,'native-login');
  await p.fill('input[name=identifier]',proof.admin.username);
  await p.locator('.login-form [name=password]').fill(proof.admin.password);
  await p.locator('.login-form button[type=submit]').click();
  await p.waitForURL(site+'/');
  await p.setViewportSize({width:1880,height:1210});
  await p.goto(site+'/tasks');
  const all=await p.locator('body').innerText();
  for(const a of actors)assert(all.includes(a.record.task));
  await shot(p,'super-admin');
  note('native super_admin sees all six local tasks');
  const prior=actors.find(a=>a.u.tag==='lp-employee');
  const switched=await open(prior.ctx,users.drewes[3],false);
  const old=await prior.ctx.request.get(origins.lp+'/oidc/session',{ignoreHTTPSErrors:true,maxRedirects:0});
  assert.equal(old.status(),401);
  assert.equal(switched.record.bookingId,actors.find(a=>a.u.tag==='drewes-customer').record.bookingId);
  await prior.b.reload();assert.equal(await prior.b.locator('.user-pill').innerText(),switched.record.display);
  assert.equal(await prior.b.locator('nav a[href="/bookings"]').count(),0);
  note('same browser LP staff to Drewes customer, old portal invalid, Booking uses current identity after reload');
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(report,null,2));
 }catch(err){
  for(const c of browser.contexts().slice(-1)){
   for(const p of c.pages().slice(-1))console.warn('At',clean(p.url()),(await p.title().catch(()=>'')));
  }
  throw err;
 }
};
