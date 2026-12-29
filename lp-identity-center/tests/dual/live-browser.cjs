'use strict';
// Independent browser clients of run.cjs --live. Never start or stop the server here.
const {chromium,request}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {setTimeout:wait}=require('node:timers/promises');
const base=path.resolve(__dirname,'../../.local-demo/dual-live');
const out=path.resolve(__dirname,'../../../output/playwright/booking-live');
const origins={lp:'https://localhost:19443',drewes:'https://drewes.localhost:19445',booking:'https://127.0.0.1:19444'};
const {booking,lp}=origins;
const manual=process.argv[2]==='--open',source=process.argv[3];
const filming=process.argv[2]==='--film';
const capture=filming?require('./live-capture.cjs'):null;
const display=u=>(u.source==='lp'?'LP':'Drewes')+' · '+u.name+'（'+({admin:'管理员',employee:'员工',customer:'客户'})[u.role]+'）';
const roles={admin:'admin',employee:'user',customer:'quote_only'};
const badges={admin:'管理员',employee:'公司员工',customer:'仅询价'};
const report={when:new Date().toISOString(),accounts:[],switches:[]};
let browser,accounts,stage='startup';
async function context(){
 const ctx=await browser.newContext({locale:'zh-CN',viewport:manual?null:filming?{width:capture.width,height:capture.height}:{width:1580,height:940},serviceWorkers:'block'});
 ctx.setDefaultTimeout(18000);
 await ctx.route('**/*',r=>Object.values(origins).includes(new URL(r.request().url()).origin)?r.continue():r.abort());
 return ctx;
}
function password(u){
 const values=[...fs.readFileSync(path.join(base,'六角色测试账号.txt'),'utf8').matchAll(/^密码 +([0-9a-f]{24})\r?$/gm)];
 assert(values.length===6&&new Set(values.map(m=>m[1])).size===6);
 return values[accounts.indexOf(u)][1];
}
async function login(p,u,switched=false,film=null){
 const site=origins[u.source];
 stage=u.tag+' login';
 if(!switched)await p.goto(site+'/oidc/start');
 await p.locator('#username').waitFor();
 assert(new URL(p.url()).origin===lp);
 if(film){
  assert(switched&&u.role==='customer');
  await wait(830);
  await film.click(p,p.locator('#username'));
  await p.locator('#username').pressSequentially(u.username,{delay:90});
  const field=p.locator('#password');
  assert.equal(await field.getAttribute('type'),'password');
  await film.click(p,field);
  await field.fill(password(u));
  await film.click(p,p.locator('#customerCode'));
  await p.locator('#customerCode').fill(u.code);
  await wait(480);
  await film.click(p,p.locator('button.submit'));
 }else{
  await p.fill('#username',u.username);
  if(u.role==='customer')await p.fill('#customerCode',u.code);
  await p.fill('#password',password(u));
  await p.locator('button.submit').click();
 }
 stage=u.tag+' verify workbench';
 const target=u.role==='customer'?'/customer-workspace/shipments':'/workbenches';
 await p.waitForURL(url=>url.origin===site&&url.pathname===target);
 await p.locator('a[href="/oidc/booking"]:visible').first().waitFor();
 const claims=await p.evaluate(async()=>{
  const d=await (await fetch('/oidc/session')).json();
  return [d.subject,d.displayName,d.role,d.bookingEnabled];
 });
 assert.deepEqual(claims,[u.subject,u.name,u.role,true]);
 await p.bringToFront();
 console.log('Workbench verified',u.tag,target);
}
async function shot(p,name){
 await p.evaluate(async()=>{await document.fonts.ready;await Promise.allSettled([...document.images].map(i=>i.decode()))});
 await p.screenshot({path:path.join(out,name+'.png'),animations:'disabled'});
}
async function checkBooking(b,u){
 await b.locator('.user-pill').waitFor({state:'visible'});
 assert.equal(await b.locator('.user-pill').innerText(),display(u));
 assert.equal(await b.locator('.user-role-pill').innerText(),badges[u.role]);
 assert.equal(await b.locator('nav a[href="/bookings"]').count(),u.role==='customer'?0:1);
 assert.equal(await b.locator('nav a[href="/settings"]').count(),u.role==='admin'?1:0);
}
async function enter(p,u,visit,film=null){
 stage=u.tag+' '+visit;
 const ctx=p.context(), first=visit==='first',steps=[];
 const links=p.locator('a[href="/oidc/booking"]:visible');
 const link=u.role==='customer'?(first?links.first():links.last()):p.locator(
  'a.'+(first?'workspace-navigation__schedules':'workbench-entry-card')+'[href="/oidc/booking"]:visible').first();
 await p.bringToFront();
 if(film)await film.aim(p,link);
 else await link.scrollIntoViewIfNeeded();
 const track=r=>{
  if(!r.request().isNavigationRequest())return;
  const url=new URL(r.url());
  const route=url.pathname.replace(/^\/_lp\/enter\/.*/,'/_lp/enter').replace(/^\/identity\/auth\/.*/,'/identity/auth');
  steps.push({origin:url.origin,route,status:r.status(),method:r.request().method()});
 };
 ctx.on('response',track);
 try{
  film?.hit();
  const start=performance.now();
  const [b]=await Promise.all([ctx.waitForEvent('page'),link.click()]);
  await b.waitForURL(booking+'/');
  await b.locator('.user-pill').waitFor({state:'visible'});
  const ms=Math.round(performance.now()-start);
  await checkBooking(b,u);
  const expected=first?['/oidc/booking','/_lp/enter','/identity/auth','/sso/callback','/']:['/oidc/booking','/_lp/enter','/'];
  assert.deepEqual(steps.map(x=>x.route),expected);
  assert.deepEqual(steps.map(x=>x.origin),expected.map(x=>x==='/oidc/booking'?origins[u.source]:x==='/identity/auth'?lp:booking));
  assert.equal(steps[0].method,'POST');
  assert.equal(steps.at(-1).status,200);
  const redirects=steps.filter(x=>x.status>=300&&x.status<400).length;
  assert.equal(redirects,steps.length-1);
  if(!film)await shot(b,u.tag+'-'+visit);
  const session=(await ctx.cookies(booking)).find(c=>c.name==='__Host-ab-lp-session');
  assert(session?.httpOnly&&session.secure);
  console.log('Verified',stage,ms,'ms',redirects,'redirects');
  return {b,session:session.value,result:{clicks:1,redirects,ms,routes:expected}};
 }finally{ctx.off('response',track)}
}
async function both(p,u,switched=false){
 await login(p,u,switched);
 await shot(p,u.tag+'-workbench');
 const first=await enter(p,u,'first');
 await first.b.close();
 await wait(1100);
 const repeat=await enter(p,u,'repeat');
 assert(first.session===repeat.session);
 report.accounts.push({tag:u.tag,display:display(u),role:roles[u.role],first:first.result,repeat:repeat.result,sameSession:true});
 return repeat;
}
async function status(ctx,route='/'){
 const res=await ctx.request.get(booking+route,{ignoreHTTPSErrors:true,maxRedirects:0});
 const code=res.status(); await res.dispose();return code;
}
async function oldSessionCheck(ctx,session){
 // Test the actual previous session even if a background fetch has already
 // received a cookie deletion. Do not alter the browser being recorded.
 const sid='__Host-ab-lp-session';
 const present=(await ctx.cookies(booking)).some(c=>c.name===sid&&c.value===session);
 const probe=await request.newContext({ignoreHTTPSErrors:true});
 try{
  const old=await probe.get(booking+'/',{maxRedirects:0,headers:{cookie:sid+'='+session}});
  console.log('Previous administrator session',old.status(),'still in browser',present);
  assert.equal(old.status(),401);
 }finally{await probe.dispose()}
}
async function logout(p){
 stage='sign out test session';
 await p.goto(lp+'/identity/logout');
 await p.locator('button.submit').click();
 await p.locator('#username').waitFor();
 assert.equal(await status(p.context()),401);
}
const account=(site,role)=>accounts.find(a=>a.tag===site+'-'+role);
async function recordSite(site){
 const ctx=await context(),p=await ctx.newPage();
 const admin=account(site,'admin'),customer=account(site,'customer');
 await login(p,admin);
 await p.evaluate(()=>document.fonts.ready);
 stage=site+' capture start';
 const film=await capture.recorder(p,site),entries=[];
 async function visit(u,n){
  const visit=await enter(p,u,n,film);
  entries.push(visit.result);
  await wait(630);
  await film.move(visit.b,1350,46,570);
  await wait(1950);
  return visit;
 }
 film.chapter('管理员首次进入 Booking');
 await wait(1650);
 const first=await visit(admin,'first');
 film.chapter('返回工作台，再次进入 Booking');
 await film.focus(p);
 await wait(1200);
 const second=await visit(admin,'repeat');
 assert(first.session===second.session);
 stage=site+' account menu';
 film.chapter('管理员切换为客户');
 await film.focus(p);
 await wait(950);
 await film.click(p,p.locator('.persistent-workspace__account:visible,.portal-account-trigger:visible').first());
 await wait(780);
 await film.click(p,p.locator('.identity-switch:visible').first());
 await p.waitForURL(url=>url.origin===lp&&url.pathname==='/identity/switch');
 await wait(1550);
 await film.click(p,p.locator('button.submit'));
 await p.locator('#username').waitFor();
 await oldSessionCheck(ctx,second.session);
 await login(p,customer,true,film);
 film.chapter('客户首次进入 Booking');
 await wait(1650);
 const third=await visit(customer,'first');
 assert(second.session!==third.session);
 film.chapter('客户返回工作台，再次进入 Booking');
 await film.focus(p);
 await wait(1200);
 const fourth=await visit(customer,'repeat');
 assert(third.session===fourth.session);
 await oldSessionCheck(ctx,second.session);
 stage=site+' refresh previous tab';
 film.chapter('回到原管理员标签页并刷新');
 await film.focus(second.b);
 await wait(1300);
 await second.b.reload();
 await checkBooking(second.b,customer);
 const orders=await status(ctx,'/bookings'),audit=await status(ctx,'/settings/quote-audit');
 assert.deepEqual([orders,audit],[403,403]);
 console.log(site,'verified customer in old tab, orders and audit',orders,audit);
 await wait(3100);
 stage=site+' encode';
 await film.finish(entries);
 await logout(p);await ctx.close();
}
async function change(site){
 const ctx=await context(), p=await ctx.newPage();
 const admin=account(site,'admin'),customer=account(site,'customer');
 const old=await both(p,admin);
 stage=site+' account menu';
 await p.bringToFront();
 await p.locator('.persistent-workspace__account:visible,.portal-account-trigger:visible').first().click();
 await p.locator('.identity-switch:visible').first().click();
 await p.waitForURL(url=>url.origin===lp&&url.pathname==='/identity/switch');
 await p.locator('button.submit').click();
 await p.locator('#username').waitFor();
 const oldStatus=await status(ctx);
 assert.equal(oldStatus,401);
 const fresh=await both(p,customer,true);
 assert(old.session!==fresh.session);
 stage=site+' previous tab and access';
 await old.b.bringToFront();await old.b.reload();await checkBooking(old.b,customer);
 const orders=await status(ctx,'/bookings'),audit=await status(ctx,'/settings/quote-audit');
 assert.deepEqual([orders,audit],[403,403]);
 await shot(old.b,'switch-'+site);
 report.switches.push({from:admin.tag,to:customer.tag,oldStatus,orders,audit,image:'switch-'+site+'.png'});
 console.log('Switched',site,oldStatus,orders,audit);
 await logout(p);await ctx.close();
}
async function platforms(){
 const ctx=await context(), p=await ctx.newPage();
 const a=account('lp','employee'),d=account('drewes','employee');
 assert(a.username===d.username&&a.subject!==d.subject);
 const old=await both(p,a);
 const q=await ctx.newPage(),now=await both(q,d);
 stage='same username different platform';
 assert(now.session!==old.session);
 await old.b.bringToFront();await old.b.reload();await checkBooking(old.b,d);
 await shot(old.b,'switch-platform');
 report.crossPlatform={from:a.tag,to:d.tag,image:'switch-platform.png',differentSession:true};
 console.log('Same username, switched platform, verified new identity in old tab');
 await logout(q);await ctx.close();
}
async function main(){
 assert(process.argv.length===2||((manual||filming)&&['lp','drewes'].includes(source)));
 const cfg=JSON.parse(fs.readFileSync(path.join(base,'ready.json'),'utf8'));
 assert.deepEqual(cfg.origins,origins);
 assert(/^[a-zA-Z0-9+/]{43}=$/.test(cfg.pin));
 accounts=cfg.accounts;
 browser=await chromium.launch({channel:'chrome',headless:!manual,args:['--disable-background-networking','--no-proxy-server','--no-first-run',
  '--host-resolver-rules=MAP drewes.localhost 127.0.0.1','--ignore-certificate-errors-spki-list='+cfg.pin,
  ...(manual?['--start-maximized']:[])]});
 try{
  if(filming)return await recordSite(source);
  if(manual){
   const ctx=await context(),p=await ctx.newPage();
   await login(p,account(source,'employee'));
   console.log('Ready for manual use',source,process.pid);
   while(browser.isConnected()&&ctx.pages().length)await wait(1500);
   return;
  }
  fs.mkdirSync(out,{recursive:true});
  report.browser=browser.version();
  for(const site of ['lp','drewes'])await change(site);
  await platforms();
  report.accounts.sort((a,b)=>accounts.findIndex(u=>u.tag===a.tag)-accounts.findIndex(u=>u.tag===b.tag));
  fs.writeFileSync(path.join(out,'live-results.json'),JSON.stringify(report,null,2));
  require('./live-gallery.cjs');
 }finally{await browser.close()}
}
main().catch(e=>{
 // Browser errors may contain redirect URLs or filled values.
 console.error('Stopped at',stage,e.name,(e.stack||'').match(/live-browser\.cjs:\d+:\d+/g));
 process.exitCode=1;
});
