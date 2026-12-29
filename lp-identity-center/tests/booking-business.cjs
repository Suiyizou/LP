'use strict';
// Local full stack. Separate from the read-only authentication contract tests.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {randomBytes,X509Certificate,createHash}=require('node:crypto');
const {chromium}=require('playwright');
const {run}=require('./lab.cjs');
const {withNative}=require('./native/launcher.cjs');
const {submitQuote}=require('./native/quote-ui.cjs');
const site='https://127.0.0.1:19444';
const out=path.resolve(__dirname,'../../output/LP-Booking-角色业务联调');
const interactive=process.argv.includes('--open');
const tags=['admin','employee','customer','consignee','chen'];
const labels={admin:'管理员',employee:'员工',customer:'客户'};
const href=u=>new URL(u).pathname.replace(/^\/identity\/(auth|flow)\/.+/,'/identity/$1');
async function shot(p,file){
 await p.evaluate(async()=>{await document.fonts.ready;await Promise.allSettled([...document.images].map(i=>i.decode()))});
 await p.screenshot({path:path.join(out,file+'.png'),animations:'disabled',fullPage:file.endsWith('-tasks')});
}
async function localContext(b,origin){
 const c=await b.newContext({locale:'zh-CN',viewport:interactive?null:{width:1760,height:1080},serviceWorkers:'block'});
 await c.route('**/*',r=>[origin,site].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
 c.setDefaultTimeout(12500);
 c.on('page',p=>p.on('pageerror',e=>console.log('Page error',href(p.url()),e.name)));
 return c;
}
async function check(lab,b,source,sql,fallback){
 const {origin,subjects,spring}=lab;
 const report={date:new Date().toISOString(),original:source.commit,files:source.verifiedFiles,
  backend:'LP Spring Boot + MySQL, LP OIDC, Auto-booking + PostgreSQL',carrier:'Local fixture / CMA & MAERSK',accounts:[]};
 const actors=[];
 for(const index of [2,1,3,4,0]){
  const user=subjects[index],tag=tags[index];
  const c=await localContext(b,origin);
  const steps=[];
  // Isolate API assertions from prior rejected POSTs. Never replay a business mutation.
  const api=(url,opts={})=>c.request.fetch(site+url,{maxRedirects:0,ignoreHTTPSErrors:true,
    maxRetries:0,...opts,headers:{...opts.headers,Connection:'close'}});
  c.on('response',r=>{
    if(r.request().isNavigationRequest()){
     const step=[r.request().method(),new URL(r.url()).origin===site?'Booking':'LP',href(r.url()),r.status()];
     steps.push(step);
     if(process.env.LP_TRACE)console.log(...step);
    }else if(r.status()>=400)console.warn('Resource',href(r.url()),r.status());
  });
  const p=await c.newPage();
  const anonymous=await api('/');
  assert.equal(anonymous.headers().location,'/login');
  await p.goto(origin+'/oidc/start');
  await p.fill('#username',user.username);
  if(user.code)await p.fill('#customerCode',user.code);
  if(index===2)await shot(p,'LP-login');
  await p.fill('#password',user.pin);
  await p.locator('button.submit').click();
  if(await p.locator('#password').count())throw Error('LP denied login');
  await p.waitForURL(u=>u.origin===origin&&u.pathname===(user.customer?'/customer-workspace/shipments':'/workbenches'));
  const link=p.locator('a[href="/oidc/booking"]:visible').first();
  await link.waitFor();
  await shot(p,tag+'-LP');
  const start=steps.length;
  const popup=c.waitForEvent('page');
  await link.click();
  const ab=await popup;
  try{
    await ab.waitForURL(site+'/');
    await ab.locator('.lp-name').waitFor();
  }catch(e){
    console.warn('Stopped:',tag,href(ab.url()),steps.slice(-5));
    await shot(ab,'diagnostic');throw e;
  }
  const ss=steps.slice(start);
  assert.deepEqual(ss.map(x=>[x[2],x[3]]),[['/oidc/booking',303],['/sso/start',303],['/identity/auth',303],['/sso/callback',303],['/',200]]);
  assert.equal(await ab.locator('.user-pill').innerText(),user.email);
  assert.equal(await ab.locator('.user-role-pill').innerText(),labels[user.role]);
  assert.equal(await ab.locator('.lp-name').innerText(),user.name);
  assert.equal(await ab.locator('nav a[href^="/settings"],nav a[href="/bookings"]').count(),0);
  assert.equal(await ab.locator('.lp-lab').count(),1);
  console.log('PASS',tag,'LP login & Booking native identity');
  const proof=await submitQuote({page:ab,out,role:user.role,tag});
  const info={tag,role:user.role,name:user.name,username:user.username,email:user.email,steps:ss,proof};
  const actor={user,c,p,ab,tag,api,info,index};
  actors[index]=actor;report.accounts[index]=info;
 }
 await require('./native/role-checks.cjs').verify({actors,report,site,origin,sql,spring,fallback,shot,out});
 fs.writeFileSync(path.join(out,'实测结果.json'),JSON.stringify(report,null,2));
}
async function main(lab){
 const key=new X509Certificate(fs.readFileSync(path.join(lab.state,'localhost.crt')));
 const pin=createHash('sha256').update(key.publicKey.export({type:'spki',format:'der'})).digest('base64');
 const fallback=randomBytes(24).toString('hex');
 if(!interactive)fs.writeFileSync(path.join(lab.state,'native-fallback'),fallback,{flag:'wx',mode:0o600});
 fs.mkdirSync(out,{recursive:true});
 await withNative(lab.state,async(source,stopped,sql)=>{
  assert(source.business&&source.directAdapter);
  if(!interactive)fs.unlinkSync(path.join(lab.state,'native-fallback'));
  const browser=await chromium.launch({channel:'chrome',headless:!interactive,args:['--disable-background-networking','--no-proxy-server','--no-first-run',
   '--disable-save-password-bubble','--ignore-certificate-errors-spki-list='+pin,'--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
  stopped.addEventListener('abort',()=>void browser.close().catch(()=>{}),{once:true});
  try{
   if(!interactive)return await check(lab,browser,source,sql,fallback);
   const ctx=await localContext(browser,lab.origin);
   const page=await ctx.newPage();
   await page.goto(lab.origin+'/oidc/start');
   console.log('联调已就绪。关闭所有试用窗口后，本轮数据会清空。');
   await new Promise(resolve=>{
    const done=()=>{if(!ctx.pages().length)resolve()};
    ctx.on('page',p=>p.on('close',done));page.on('close',done);browser.on('disconnected',resolve);
   });
  }catch(e){
   console.error('Trial error',e.name,e.message.split('\n')[0].replace(/https?:\S+/g,'').slice(0,120),e.stack?.split('\n').filter(x=>x.includes('tests\\')).slice(0,3));
   throw e;
  }finally{await browser.close()}
 });
}
run(main,{native:true,trial:true,direct:true,business:true}).catch(e=>{console.error(e.name);process.exitCode=1});
