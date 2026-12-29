'use strict';
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const roleName={admin:'管理员',employee:'员工',customer:'客户'};
const roleValue={admin:'admin',employee:'user',customer:'quote_only'};
const badge={admin:'管理员',employee:'公司员工',customer:'仅询价'};
const {capture}=require('./capture.cjs');
const {setTimeout:delay}=require('node:timers/promises');
const clean=url=>new URL(url).pathname.replace(/^(\/identity\/(?:entry|flow|auth))\/.*/,'$1').replace(/^\/_lp\/enter\/.*/,'/_lp/enter');
module.exports=async function after({users,origins,labels,out,sql,proof,browser,springs,state}){
 const site=origins.booking,allowed=Object.values(origins);
 const report={when:new Date().toISOString(),proof,browser:browser.version(),accounts:[],checks:[]};
 const note=text=>{console.log('PASS',text);report.checks.push(text)};
 const actors=[];
 async function context(){
  const ctx=await browser.newContext({locale:'zh-CN',viewport:{width:1580,height:940},serviceWorkers:'block'});
  ctx.setDefaultTimeout(22000);
  await ctx.route('**/*',r=>allowed.includes(new URL(r.request().url()).origin)?r.continue():r.abort());
  ctx.on('response',r=>{
   if(r.status()>=400&&!['/oidc/session'].includes(clean(r.url())))console.log('HTTP',r.status());
  });
  ctx.on('page',p=>p.on('pageerror',e=>console.warn('PAGE',e.name)));
  return ctx;
 }
 async function shot(page,file){
  await page.evaluate(async()=>{await document.fonts.ready;await Promise.allSettled([...document.images].map(i=>i.decode()))});
  await page.screenshot({path:path.join(out,file+'.png'),fullPage:file.endsWith('-form'),animations:'disabled'});
 }
 async function open(ctx,u,save=true){
  console.log('Open',u.tag);
  const p=await ctx.newPage(),origin=origins[u.source];
  await p.goto(origin+'/oidc/start');
  await p.locator('#username').waitFor();
  if(save&&u.role==='employee')await shot(p,u.source+'-login');
  await p.fill('#username',u.username);
  if(u.role==='customer')await p.fill('#customerCode',u.code);
  await p.fill('#password',u.pin);
  await p.locator('button.submit').click();
  const target=u.role==='customer'?'/customer-workspace/shipments':'/workbenches';
  await p.waitForURL(url=>url.origin===origin&&url.pathname===target);
  const links=p.locator('a[href="/oidc/booking"]:visible');
  await links.first().waitFor();
  const info=await p.evaluate(async()=>{const d=await (await fetch('/oidc/session')).json();return [d.subject,d.displayName,d.role,d.bookingEnabled]});
  assert.deepEqual(info,[u.subject,u.name,u.role,true]);
  if(save)await shot(p,u.tag+'-workbench');
  const label=labels[u.source]+' · '+u.name+'（'+roleName[u.role]+'）';
  const runs=[],videos=[];
  async function enter(visit){
   const entry=u.role==='customer'?'customer':visit==='first'?'menu':'card';
   const link=entry==='customer'?(visit==='first'?links.first():links.last()):
    p.locator('a.'+(entry==='menu'?'workspace-navigation__schedules':'workbench-entry-card')+'[href="/oidc/booking"]:visible').first();
   await link.waitFor();
   const steps=[];
   let method;
   const listener=r=>{
    if(!r.request().isNavigationRequest())return;
    method??=r.request().method();
    const {host}=new URL(r.url());
    const route=clean(r.url());
    const known=/^\/(?:oidc\/booking(?:\/(?:callback|receipt))?|_lp\/enter|identity\/(?:auth|flow|entry)|sso\/(?:callback|start)|login)?$/;
    steps.push([host,known.test(route)?route:'[unexpected]',r.status()]);
   };
   await p.bringToFront();
   await link.scrollIntoViewIfNeeded();
   const finish=save&&u.role==='employee'&&await capture(p,link,out,u.tag+'-'+visit+'.mp4');
   ctx.on('response',listener);
   try{
    const start=performance.now();
    const [b]=await Promise.all([ctx.waitForEvent('page'),link.click()]);
    await b.waitForURL(site+'/');
    await b.locator('.user-pill').waitFor({state:'visible'});
    const ms=Math.round(performance.now()-start);
    assert.equal(await b.locator('.user-pill').innerText(),label);
    assert.equal(await b.locator('.user-role-pill').innerText(),badge[u.role]);
    const expected=visit==='first'?['/oidc/booking','/_lp/enter','/identity/auth','/sso/callback','/']:
     ['/oidc/booking','/_lp/enter','/'];
    assert.deepEqual(steps.map(e=>e[1]),expected);
    assert.deepEqual(steps.map(e=>e[0]),expected.map(route=>new URL(route==='/oidc/booking'?origin:route==='/identity/auth'?origins.lp:site).host));
    assert.equal(method,'POST');
    assert.equal(steps.at(-1)[2],200);
    const redirects=steps.filter(([,,s])=>s>=300&&s<400).length;
    assert.equal(redirects,steps.length-1);
    runs.push({visit,entry,method,clicks:1,redirects,ms,steps});
    console.log('Measured',u.tag,visit,{redirects,ms});
    if(finish)videos.push({visit,...await finish()});
    return b;
   }catch(e){
    console.error('Unexpected local entry',u.tag,visit,steps);
    throw e;
   }finally{ctx.off('response',listener)}
  }
  let b=await enter('first');
  if(save){
   await shot(b,u.tag+'-first');
   await b.close();
   // Respect the existing one-second double-click guard. This wait is outside the measurement.
   await delay(1100);
   b=await enter('repeat');
  }
  const row=sql("SELECT id,lp_username,lp_display_name,lp_email,role FROM app_user WHERE lp_subject='"+u.subject+"'").split('|');
  assert.deepEqual(row.slice(1),[u.username,label,u.email,roleValue[u.role]]);
  assert.equal(await b.locator('nav a[href="/bookings"]').count(),u.role==='customer'?0:1);
  assert.equal(await b.locator('nav a[href="/settings"]').count(),u.role==='admin'?1:0);
  if(save)await shot(b,u.tag+'-booking');
  const record={tag:u.tag,display:label,login:u.username,role:row[4],email:u.email,localSubject:u.subject,bookingId:Number(row[0]),steps:runs[0].steps,runs,videos};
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
  b.on('dialog',async d=>{console.log('FORM dialog');await d.dismiss()});
  await b.bringToFront();
  const [r]=await Promise.all([b.waitForResponse(r=>clean(r.url())==='/tasks/create'),
    form.locator('button[type=submit]:enabled').click()]).catch(async error=>{
      console.warn('Task form stopped',u.tag,await form.locator(':invalid').count());
      await shot(b,'task-check');
      throw error;
    });
  if(r.status()!==303)console.log('Submission error',r.status());
  assert.equal(r.status(),303);
  const id=Number(r.headers().location.match(/compare\/(\d+)/)[1]);
  await b.waitForURL(url=>url.pathname==='/compare/'+id);
  const db=sql('SELECT t.name,t.owner_user_id,r.status FROM quote_task t JOIN quote_run r ON r.task_id=t.id WHERE t.id='+id);
  assert.equal(db,name+'|'+record.bookingId+'|queued');
  record.taskId=id;record.task=name;record.status='queued';
  console.log('QUEUED',id,name);
 }
 try{
  if(process.argv.includes('--edges')){
   for(const [site,i] of [['drewes',0],['drewes',1],['drewes',3],['lp',0],['lp',3]])
     actors.push(await open(await context(),users[site][i],false));
   return await require('./exceptions.cjs')({actors,users,origins,labels,out,sql,proof,browser,springs,context,open,report,note,state});
  }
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
  const missing=users.lp[4],newPage=await native.newPage();
  await newPage.goto(origins.lp+'/oidc/start');
  await newPage.fill('#username',missing.username);
  await newPage.fill('#customerCode',missing.code);
  await newPage.fill('#password',missing.pin);
  await newPage.locator('button.submit').click();
  await newPage.fill('#email',missing.email);
  await newPage.locator('button.submit').click();
  await newPage.waitForURL(url=>url.pathname==='/customer-workspace/shipments');
  const [enterCustomer]=await Promise.all([native.waitForEvent('page'),
   newPage.locator('a[href="/oidc/booking"]:visible').first().click()]);
  await enterCustomer.waitForURL(site+'/');
  assert.equal(await enterCustomer.locator('.user-pill').innerText(),'LP · '+missing.name+'（客户）');
  assert(!(await native.cookies(site)).some(c=>c.name==='ab_session'));
  assert.equal((await native.request.get(site+'/settings/quote-audit',{ignoreHTTPSErrors:true,maxRedirects:0})).status(),403);
  await p.reload();
  assert.equal(await p.locator('.user-role-pill').innerText(),'仅询价');
  note('LP missing email completed once, native super_admin replaced by quote_only');
  const prior=actors.find(a=>a.u.tag==='lp-employee');
  const switched=await open(prior.ctx,users.drewes[3],false);
  const old=await prior.ctx.request.get(origins.lp+'/oidc/session',{ignoreHTTPSErrors:true,maxRedirects:0});
  assert.equal(old.status(),401);
  assert.equal(switched.record.bookingId,actors.find(a=>a.u.tag==='drewes-customer').record.bookingId);
  await prior.b.reload();assert.equal(await prior.b.locator('.user-pill').innerText(),switched.record.display);
  assert.equal(await prior.b.locator('nav a[href="/bookings"]').count(),0);
  note('same browser LP staff to Drewes customer, old portal invalid, Booking uses current identity after reload');
  await require('./exceptions.cjs')({actors,users,origins,labels,out,sql,proof,browser,springs,context,open,report,note,state});
  fs.writeFileSync(path.join(out,'after.json'),JSON.stringify(report,null,2)+'\n');
 }catch(err){
  const lines=String(err.stack||'').split('\n').filter(s=>/^\s+at .*\.cjs:\d+/.test(s)).slice(0,4);
  console.error('Local after check stopped',err.name,err.message?.match(/ENOTFOUND|ECONNRESET|ECONNREFUSED|Timeout|ERR_\w+/)?.[0],lines);
  if(err.name==='AssertionError'&&[err.actual,err.expected].every(Number.isInteger))
    console.error('HTTP / count',err.actual,'expected',err.expected);
  throw Error('Local Booking regression check failed');
 }
};
