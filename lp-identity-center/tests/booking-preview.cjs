'use strict';
// Local lab only. A separate LP client redeems a code; Booking remains unmodified.
process.env.LP_BOOKING_PREVIEW='1';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash,X509Certificate}=require('node:crypto');
const {chromium}=require('playwright');
const {run}=require('./lab.cjs');
const {withNative}=require('./native/launcher.cjs');
const out=path.join(__dirname,'../artifacts/booking-preview');
const booking='https://127.0.0.1:19444';
const receipt='/oidc/booking/receipt',callback='/oidc/booking/callback';
const lpSteps=[['GET','LP/oidc/booking',303],['GET','LP/identity/auth',303],
 ['GET','LP'+callback,303],['GET','LP'+receipt,200]];
const steps=[...lpSteps,['GET','Booking/',303],['GET','Booking/login',200]];

async function screenshot(page,role,label){
 await page.evaluate(()=>document.fonts.ready);
 await page.screenshot({path:path.join(out,role+'-'+label+'.png'),animations:'disabled'});
}

async function verifyRole(ctx,origin,u,password){
 const nav=[],violations=[];
 let auth,returned,response;
 ctx.setDefaultTimeout(12000);
 await ctx.route('**/*',async route=>{
  const r=route.request(),url=new URL(r.url());
  if(![booking,origin].includes(url.origin))return route.abort();
  if(url.origin===booking){
   const h=await r.allHeaders();
   if(r.method()!=='GET'||url.search||url.pathname.startsWith('/sso/')||
      h.authorization||h.cookie||h.referer?.startsWith(origin)){
    violations.push('unexpected Booking request');return route.abort();
   }
  }
  return route.continue();
 });
 ctx.on('response',res=>{
  const req=res.request(),url=new URL(res.url());
  if(!req.isNavigationRequest())return;
  nav.push([req.method(),(url.origin===booking?'Booking':'LP')+url.pathname,res.status()]);
  if(url.origin!==origin)return;
  if(url.pathname==='/identity/auth')auth=url.searchParams;
  if(url.pathname===callback)returned=url;
  if(url.pathname===receipt)response=res;
 });
 const p=await ctx.newPage();
 await p.goto(origin+'/oidc/start');
 await p.fill('#username',u.username);
 if(u.customer)await p.fill('#customerCode',u.id);
 await p.fill('#password',password);
 await p.locator('button.submit').click();
 await p.waitForURL(url=>url.origin===origin&&url.pathname===(u.customer?'/customer-workspace/shipments':'/workbenches'));
 const api=endpoint=>ctx.request.get(origin+endpoint,{ignoreHTTPSErrors:true,maxRedirects:0});
 const session=await (await api('/oidc/session')).json();
 assert.equal(session.role,u.role);
 assert.equal(session.bookingIntent,undefined);
 const links=p.locator('a[href="/oidc/booking"]:visible');
 await links.first().waitFor();
 assert.equal(await p.locator('#booking-consent:visible').count(),0);
 await screenshot(p,u.role,'LP');
 const total=await links.count();
 assert.equal(total,u.customer?1:2);
 const masks=new Set();
 for(let i=0;i<total;i++){
  const start=nav.length;
  auth=returned=response=undefined;
  const popup=ctx.waitForEvent('page');
  await links.nth(i).click();
  const page=await popup;
  await page.waitForURL(origin+receipt);
  await page.locator('dialog[open]').waitFor();
  assert.deepEqual(nav.slice(start),lpSteps);
  assert.equal(auth.get('client_id'),'lp-booking-preview');
  assert.equal(auth.get('scope'),'openid');
  assert.equal(auth.get('prompt'),'none');
  assert.equal(auth.get('redirect_uri'),origin+callback);
  assert.equal(auth.get('code_challenge_method'),'S256');
  assert(auth.get('nonce')&&auth.get('state')&&auth.get('code_challenge'));
  assert(returned.searchParams.get('state')===auth.get('state'));
  const raw=returned.searchParams.get('code');
  assert(raw&&raw.length>16);
  assert(!returned.searchParams.has('access_token')&&!returned.searchParams.has('id_token'));
  assert(response.headers()['cache-control']?.includes('no-store'));
  assert.equal(response.headers()['referrer-policy'],'no-referrer');
  const html=await response.text();
  assert(!html.includes(raw)&&!html.includes(auth.get('state'))&&!html.includes(session.version));
  assert(!/(?:access_token|id_token|client_secret|code_verifier)["']?\s*[:=]\s*["']?[\w.-]{12,}|bearer\s+[\w.-]{12,}/i.test(html));
  const mask=(await page.locator('#code').innerText()).trim();
  assert(mask===raw.slice(0,4)+'••••••••'+raw.slice(-4));
  assert(!masks.has(mask));masks.add(mask);
  assert((await page.locator('#role').innerText()).includes(u.role));
  for(const endpoint of ['/identity/auth','/identity/token','/identity/me'])assert(html.includes(endpoint));
  const next=page.locator('a#continue');
  assert((await next.getAttribute('href'))===booking+'/');
  if(!i){
   await screenshot(page,u.role,'授权弹窗');
   await page.setViewportSize({width:390,height:844});
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
   await screenshot(page,u.role,'授权弹窗-手机');
   await page.setViewportSize({width:1440,height:900});
  }
  // Replays stay on the local issuer. Do not persist URLs with query strings.
  assert.equal((await api(receipt)).status(),409);
  assert.equal((await api(callback+returned.search)).status(),409);
  await next.click();
  await page.waitForURL(booking+'/login');
  await page.locator('form[action="/login"] button[type=submit]').waitFor();
  assert.deepEqual(nav.slice(start),steps);
  assert.equal(await page.title(),'登录 · Auto-booking');
  assert(!(await page.locator('form[action="/login"] input[name=identifier]').inputValue()));
  assert(!(await page.locator('form[action="/login"] input[type=password]').inputValue()));
  assert(!(await page.innerText('body')).includes('LP'));
  assert.equal((await ctx.cookies(booking)).length,0);
  if(!i)await screenshot(page,u.role,'Booking');
  await page.close();
 }
 assert.deepEqual(violations,[]);
 assert.equal((await api('/identity/me')).status(),401);
 assert.equal((await api('/identity/access/booking')).status(),401);
 assert.equal((await api('/oidc/session')).status(),200);
 u.granted=false;u.revision++;
 assert.equal((await api('/oidc/booking')).status(),403);
 console.log('PASS',u.role,total,'LP link(s) -> masked LP receipt -> native Booking login');
 return {role:u.role,links:total,steps,masked:true,callbackReplay:409,receiptReplay:409,
  noBookingCookie:true,noImplicitBookingGrant:true,revokedEntry:403};
}

run(async({state,origin,subjects,password})=>{
 fs.mkdirSync(out,{recursive:true});
 const cert=new X509Certificate(fs.readFileSync(path.join(state,'localhost.crt')));
 const pin=createHash('sha256').update(cert.publicKey.export({type:'spki',format:'der'})).digest('base64');
 await withNative(state,async(source,stopped)=>{
  assert(source.unmodifiedNative&&!source.directAdapter);
  const browser=await chromium.launch({channel:'chrome',args:['--no-proxy-server','--disable-background-networking',
   '--no-first-run','--ignore-certificate-errors-spki-list='+pin,
   '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
  const stop=()=>void browser.close().catch(()=>{});
  stopped.addEventListener('abort',stop,{once:true});
  const record={checkedAt:new Date().toISOString(),environment:'local fixtures, LP preview and unchanged Booking archive',
   nativeCommit:source.commit,verifiedFiles:source.verifiedFiles,roles:[]};
  try{
   assert.deepEqual(subjects.map(u=>u.role),['admin','employee','customer']);
   for(const u of subjects){
    const ctx=await browser.newContext({locale:'zh-CN',viewport:{width:1440,height:900},serviceWorkers:'block'});
    try{record.roles.push(await verifyRole(ctx,origin,u,password))}
    finally{await ctx.close()}
   }
   fs.writeFileSync(path.join(out,'入口实测.json'),JSON.stringify(record,null,2));
  }catch(e){
   console.error(e.name,e.stack?.match(/booking-preview\.cjs:\d+/)?.[0]);
   throw e;
  }finally{stopped.removeEventListener('abort',stop);await browser.close()}
 });
},{native:true,trial:true,passwordOnly:true});
