'use strict';
// Validate the LP link against an unmodified, loopback-only Booking archive.
// Never submit the native form or forward LP credentials to Booking.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash,X509Certificate}=require('node:crypto');
const {chromium}=require('playwright');
const {run}=require('./lab.cjs');
const {withNative}=require('./native/launcher.cjs');
const booking='https://127.0.0.1:19444';
const out=path.resolve(__dirname,'../../output/LP-原生登录与身份接口-20261218');

run(async({state,origin,subjects,password})=>{
 fs.mkdirSync(out,{recursive:true});
 const cert=new X509Certificate(fs.readFileSync(path.join(state,'localhost.crt')));
 const pin=createHash('sha256').update(cert.publicKey.export({type:'spki',format:'der'})).digest('base64');
 await withNative(state,async(source,stopped)=>{
  assert(source.unmodifiedNative && !source.directAdapter);
  const browser=await chromium.launch({channel:'chrome',args:['--no-proxy-server','--disable-background-networking',
   '--no-first-run','--ignore-certificate-errors-spki-list='+pin,
   '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
  const stop=()=>void browser.close().catch(()=>{});
  stopped.addEventListener('abort',stop,{once:true});
  const record={checkedAt:new Date().toISOString(),environment:'local fixtures, LP workbench and unchanged Booking archive',
   nativeCommit:source.commit,verifiedFiles:source.verifiedFiles,roles:[]};
  try{
   for(const u of subjects){
    const ctx=await browser.newContext({locale:'zh-CN',viewport:{width:1440,height:900},serviceWorkers:'block'});
    ctx.setDefaultTimeout(12000);
    const nav=[],violations=[];
    await ctx.route('**/*',route=>{
     const r=route.request(),url=new URL(r.url());
     if(![booking,origin].includes(url.origin))return route.abort();
     if(url.origin===booking && (r.method()!=='GET'||url.search||url.pathname.startsWith('/sso/')||
         r.headers().authorization||r.headers().cookie||r.headers().referer?.startsWith(origin))){
      violations.push('unexpected Booking request');return route.abort();
     }
     return route.continue();
    });
    ctx.on('response',r=>{
     const req=r.request(),url=new URL(r.url());
     if(req.isNavigationRequest())nav.push([req.method(),(url.origin===booking?'Booking':'LP')+url.pathname,r.status()]);
    });
    const p=await ctx.newPage();
    await p.goto(origin+'/oidc/start');
    await p.fill('#username',u.username);
    if(u.customer)await p.fill('#customerCode',u.id);
    await p.fill('#password',password);
    await p.locator('button.submit').click();
    await p.waitForURL(url=>url.origin===origin&&url.pathname===(u.customer?'/customer-workspace/shipments':'/workbenches'));
    const api=async endpoint=>ctx.request.get(origin+endpoint,{ignoreHTTPSErrors:true,maxRedirects:0});
    const lp=await (await api('/oidc/session')).json();
    assert.equal(lp.role,u.role);
    assert.equal(lp.bookingIntent,undefined);
    const links=p.locator('a[href="/oidc/booking"]:visible');
    await links.first().waitFor();
    assert.equal(await p.locator('#booking-consent:visible').count(),0);
    await p.evaluate(()=>document.fonts.ready);
    await p.screenshot({path:path.join(out,u.role+'-LP.png'),animations:'disabled'});
    const total=await links.count();
    const steps=[['GET','LP/oidc/booking',303],['GET','Booking/',303],['GET','Booking/login',200]];
    for(let i=0;i<total;i++){
     const start=nav.length;
     const popup=ctx.waitForEvent('page');
     await links.nth(i).click();
     const page=await popup;
     await page.waitForURL(booking+'/login');
     await page.locator('form[action="/login"] button[type=submit]').waitFor();
     assert.deepEqual(nav.slice(start),steps);
     assert.equal(await page.title(),'登录 · Auto-booking');
     assert.equal(await page.locator('form[action="/login"] input[name=identifier]').inputValue(),'');
     assert.equal(await page.locator('form[action="/login"] input[type=password]').inputValue(),'');
     assert(!(await page.innerText('body')).includes('LP'));
     assert.equal((await ctx.cookies(booking)).length,0);
     if(!i)await page.screenshot({path:path.join(out,u.role+'-Booking.png'),animations:'disabled'});
     await page.close();
    }
    assert.deepEqual(violations,[]);
    assert.equal((await api('/identity/me')).status(),401);
    assert.equal((await api('/identity/access/booking')).status(),401);
    assert.equal((await api('/oidc/session')).status(),200);
    u.granted=false;u.revision++;
    assert.equal((await api('/oidc/booking')).status(),403);
    record.roles.push({role:u.role,links:total,steps,noBookingCookie:true,noImplicitGrant:true,revokedEntry:403});
    console.log('PASS',u.role,total,'LP link(s) -> Booking / -> native /login, no SSO');
    await ctx.close();
   }
   fs.writeFileSync(path.join(out,'入口实测.json'),JSON.stringify(record,null,2));
  }catch(e){
   console.error(e.name,e.stack?.match(/booking-login\.cjs:\d+/)?.[0]);
   throw e;
  }finally{stopped.removeEventListener('abort',stop);await browser.close()}
 });
},{native:true,trial:true,passwordOnly:true});
