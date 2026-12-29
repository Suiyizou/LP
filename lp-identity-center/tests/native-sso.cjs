'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {setTimeout:delay} = require('node:timers/promises');
const video=process.env.LP_RECORD_NATIVE==='1';
if(video&&!process.env.PLAYWRIGHT_BROWSERS_PATH)process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve(__dirname,'../.playwright/bin');
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {withNative} = require('./native/launcher.cjs');
const {run} = require('./lab.cjs');
const site='https://127.0.0.1:19444';
const mapping={admin:['管理员','admin','管理员'], employee:['员工','user','公司员工'], customer:['客户','quote_only','仅询价']};


async function verify({state,root,origin,callback,password,subjects,sessions}){
 assert.equal(callback,site+'/sso/callback');
 const output=path.join(root,'artifacts','native');
 fs.mkdirSync(output,{recursive:true});
 await withNative(state,async source=>{
  const browser=await chromium.launch({channel:'chrome',args:['--disable-background-networking','--no-proxy-server','--no-first-run']});
  const actors=[], issues=[];
  const checked={date:new Date().toISOString(),source,browser:browser.version(),lp:origin,booking:site,
   directory:'isolated LP sample users',database:'disposable PostgreSQL 16',roles:[]};
  try{
   for (const user of subjects.slice(0,3)){
    const role=user.role, [label,nativeRole,badge]=mapping[role], email=role+'@example.org';
    const size={width:1600,height:970};
    const context=await browser.newContext({ignoreHTTPSErrors:true,locale:'zh-CN',viewport:size,serviceWorkers:'block',
      ...(video?{recordVideo:{dir:path.join(state,'video'),size}}:{})});
    await context.route('**/*',route=>{
     const url=new URL(route.request().url());
     if([site,origin].includes(url.origin))return route.continue();
     issues.push('Non-local browser request');return route.abort();
    });
    let page=await context.newPage();
    page.setDefaultTimeout(45000);
    page.on('requestfailed',r=>{if(r.isNavigationRequest())console.log('nav failed',r.failure()?.errorText)});
    page.on('console',m=>{if(m.type()==='error'&&m.text().toLowerCase().includes('content security'))console.log('Browser policy stopped navigation')});
    const requests=[];
    page.on('response',r=>{
      const url=new URL(r.url());
      if(r.request().isNavigationRequest()){
       const p=url.pathname.startsWith('/identity/flow/')?'/identity/flow':url.pathname.startsWith('/identity/auth/')?'/identity/auth/resume':url.pathname;
       const item={service:url.origin===site?'Auto-booking':'LP',path:p,status:r.status()};
       requests.push(item);
       if(process.env.LP_TRACE==='1')console.log(new Date().toISOString().slice(11,19),item.service,p,r.status());
       if(item.status>=400)console.log('Navigation error',role,item);
      }
    });
    const snap=async name=>{
     await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(img=>img.decode()))});
     await page.screenshot({path:path.join(output,role+'-'+name+'.png'),animations:'disabled',fullPage:true});
     if(video)await delay({login:750,email:1350,consent:1900,dashboard:2400,tasks:1800}[name]);
    };
    const submit=async()=>{const [res]=await Promise.all([page.waitForNavigation({waitUntil:'load'}),page.locator('button.submit').click()]);
      assert.equal(res.status(),200)};
    const get=p=>context.request.get(site+p,{maxRedirects:0});
    const session=async()=>{const r=await get('/sso/session');assert.equal(r.status(),200);return r.json()};
    const checkHeader=async()=>{
     assert.equal(await page.locator('.user-pill').innerText(),email);
     assert.equal(await page.locator('.user-role-pill').innerText(),badge);
     assert.equal(await page.locator('.brand-title').innerText(),'Auto-booking');
    };
    console.log('Login',role);
    // Start with the protected LP booking link. The browser follows both real
    // callbacks, including the independent booking origin. No response mocks.
    await page.goto(origin+'/oidc/booking');
    assert.equal(await page.locator('[name=role], select').count(),0);
    if(video)await delay(650);
    await page.fill('#username',user.username);
    if(user.customer)await page.fill('#customerCode',user.id);
    await snap('login');
    await page.fill('#password',password);
    if(video)await delay(550);
    await submit();
    if(role!=='admin'){
     assert.equal(await page.inputValue('#email'),'');
     if(video)await delay(550);
     await page.fill('#email',email);await snap('email');await submit();
    }
    assert.equal(await page.locator('.person span').innerText(),label);
    assert.equal(await page.locator('#lp-username').innerText(),user.username);
    const displayName=await page.locator('#lp-name').innerText();
    assert.match(await page.locator('.smallprint').innerText(),/共享 LP 用户名/);
    assert.equal(await page.locator('#shared-email').innerText(),email);
    assert.equal(await page.locator('input[type=password]').count(),0);
    await snap('consent');
    const start=Date.now();
    await submit();
    const approvalMs=Date.now()-start;
    assert.equal(page.url(),site+'/');
    assert.equal(await page.locator('h1.page-title').innerText(),'仪表盘');
    await checkHeader();await snap('dashboard');
    const proof=await session();
    assert.equal(proof.sub,user.subject);
    assert.equal(proof.lpRole,role);
    assert.equal(proof.username,user.username);
    assert.equal(proof.displayName,displayName);
    assert.equal(proof.preview,false);
    assert.equal(proof.nativeRole,nativeRole);
    for(const key of ['email','nativeUsername','nativeEmail'])assert.equal(proof[key],email);
    assert.equal(proof.email_verified,false);
    const route=requests.slice();
    for(const [service,p,status] of [['LP','/oidc/callback',303],['Auto-booking','/sso/start',303],['Auto-booking','/sso/callback',303],['Auto-booking','/',200]])
     assert(route.some(item=>item.service===service&&item.path===p&&item.status===status));
    assert(!route.some(item=>['/login','/sso/workspace','/services/booking'].includes(item.path)));
    assert.equal(await page.locator('.dashboard-records td a').first().innerText(),proof.sampleTask);
    const links=await page.locator('nav.nav a').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href')));
    assert.equal(links.includes('/bookings'),!user.customer);
    assert.equal(links.some(h=>h.startsWith('/settings')),!user.customer);
    await page.locator('nav.nav a[href="/tasks"]').click();
    await page.waitForURL(site+'/tasks');
    await checkHeader();
    assert((await page.locator('body').innerText()).includes(proof.sampleTask));
    await snap('tasks');
    const checkpoint=requests.length;
    const reenter=Date.now();
    await page.goto(origin+'/oidc/booking');
    assert.equal(page.url(),site+'/');
    const reuseMs=Date.now()-reenter;
    await checkHeader();
    const repeat=requests.slice(checkpoint);
    assert(!repeat.some(item=>['/login','/identity/flow','/sso/workspace'].includes(item.path)));
    assert(repeat.some(item=>item.path==='/sso/callback'&&item.status===303));
    assert.deepEqual(await session(),proof);
    const record={...proof,lpLabel:label,headerEmail:await page.locator('.user-pill').innerText(),headerRole:await page.locator('.user-role-pill').innerText(),
     links,route,repeat,approvalMs,reuseMs};
    if(video){
     await delay(1700);
     const clip=page.video();
     await page.close();
     const file=path.join(output,role+'.webm');
     await clip.saveAs(file);
     assert(fs.statSync(file).size>50000);
     page=await context.newPage();
     page.setDefaultTimeout(20000);
    }
    actors.push({context,role,page,get,session,submit,proof,record,checkHeader});
    checked.roles.push(record);
    console.log('PASS',role,proof.email,proof.nativeRole,'dashboard, tasks, SSO reuse');
   }
   assert.equal(new Set(actors.map(a=>a.proof.nativeId)).size,3);
   assert.equal(sessions.size,3);
   for(const a of actors){
    await a.page.goto(site+'/tasks');await a.checkHeader();
    const text=await a.page.locator('body').innerText();
    for(const b of actors)assert.equal(text.includes(b.proof.sampleTask),a===b);
    a.record.ownTaskOnly=true;
   }
   for(const [index,a] of actors.entries()){
    await a.page.goto(origin+'/identity/logout');await a.submit();
    for(const endpoint of ['/sso/session','/']){
     const result=await a.get(endpoint);
     assert.equal(result.status(),401);
    }
    a.record.afterLpLogout=401;
    for(const other of actors.slice(index+1))assert.deepEqual(await other.session(),other.proof);
   }
   assert.equal(sessions.size,0);assert.deepEqual(issues,[]);
   const current=JSON.parse(fs.readFileSync(path.join(state,'verified.json'),'utf8'));
   for(const [file,digest] of [['dashboard.html',current.dashboardSha256],['base.html',current.baseSha256]]){
    const bytes=fs.readFileSync(path.join(state,'upstream/app/templates',file));
    assert.equal(require('node:crypto').createHash('sha256').update(bytes).digest('hex'),digest);
   }
   checked.templatesUnchanged=true;
   fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(checked,null,2)+'\n');
   console.log('PASS original templates, isolated sample tasks, sign-out and remaining sessions');
  }finally{
   // Flush all encoders before the temporary cluster and video directory go away.
   try{await Promise.all(browser.contexts().map(ctx=>ctx.close()))}
   finally{await browser.close()}
  }
 });
}
run(verify,{seedAdmin:true,native:true});
