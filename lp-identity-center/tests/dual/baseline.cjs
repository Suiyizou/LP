'use strict';
// Original LP preview path for browser comparisons, using the pre-change local snapshot.
// Run with Node 22: node tests/dual/baseline.cjs [before-721fdf6] from lp-identity-center.
// No diagnostic routes are installed in the new provider for this test.
const assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process');
const fs=require('node:fs'),http=require('node:http'),https=require('node:https'),os=require('node:os'),path=require('node:path');
const {randomBytes,X509Certificate,createHash}=require('node:crypto');
const express=require('express');
const {chromium}=require('playwright');
const {startSpring}=require('../native/lp-spring.cjs');
const {withBooking}=require('./booking.cjs');
const root=path.resolve(__dirname,'../..');
const benchmark=process.argv.includes('--benchmark');
const snapshot=process.argv.slice(2).find(arg=>arg!=='--benchmark')||'before-721fdf6';
assert(/^before-[0-9a-f]{7}$/.test(snapshot));
const before=path.join(root,'.local-demo',snapshot);
assert(fs.existsSync(path.join(before,'server.mjs')),'Missing the archived LP preview provider');
const digest=name=>createHash('sha256').update(fs.readFileSync(path.join(before,name))).digest('hex');
const out=path.resolve(root,'../output/playwright/booking-sso');
const origins={lp:'https://localhost:19443',booking:'https://127.0.0.1:19444'};
const rows=()=>[[101,'ADMIN','manager','admin'],[102,'BUSINESS','staff','employee'],[103,'BUSINESS','reserve','employee'],
 ['firm-1','SHIPPER','sender','customer'],['firm-2','CONSIGNEE','recipient','customer']].map(([id,lp,username,role],i)=>({
  id,lp,username,role,tag:'lp-'+role,
  name:['林涛','周宁','陈宇','云谷设备','远航机械'][i],
  pin:randomBytes(12).toString('hex'),code:String(5200+i),email:'lp.'+username+'@example.org'
 }));
const bind=(server,port,host='127.0.0.1')=>new Promise((ok,bad)=>server.once('error',bad).listen(port,host,ok));
function gateway(state){
 const app=express(),host=new URL(origins.lp).host;
 const web=path.resolve(root,'../tmp/lp-roles-142-20261216/frontend/dist-direct-20261218');
 assert(fs.existsSync(path.join(web,'index.html')), 'Missing original LP dist');
 app.use((req,res,next)=>{
  if(req.headers.host!==host)return res.sendStatus(400);
  if(!/^\/(identity|oidc)\//.test(req.url))return next();
  const upstream=http.request({hostname:'127.0.0.1',port:19415,path:req.url,method:req.method,
   headers:{...req.headers,host,'x-forwarded-proto':'https','x-real-ip':'127.0.0.1'}},r=>{
    res.writeHead(r.statusCode,r.headers);r.pipe(res);
   });
  upstream.on('error',()=>res.headersSent?res.end():res.sendStatus(503));
  req.pipe(upstream);
 });
 app.use(express.static(web,{index:false,redirect:false}));
 app.get('/',(_,res)=>res.redirect(303,'/oidc/start'));
 app.get(['/workbenches','/customer-workspace/shipments'],(_,res)=>res.sendFile(path.join(web,'index.html')));
 return https.createServer({cert:fs.readFileSync(path.join(state,'localhost.crt')),key:fs.readFileSync(path.join(state,'localhost.key'))},app);
}
async function lab(){
 const state=fs.mkdtempSync(path.join(os.tmpdir(),'lp-identity-contract-')),servers=[],springs=[];
 const users=rows();
 let op,browser;
 try{
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(state,'localhost.cnf'),'[req]\ndistinguished_name=dn\n[dn]\n');
  execFileSync(process.env.OPENSSL||'openssl',['req','-config','localhost.cnf','-x509','-newkey','rsa:2048','-nodes','-days','1',
   '-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1',
   '-keyout','localhost.key','-out','localhost.crt'],{cwd:state,windowsHide:true,stdio:'ignore'});
  const cert=new X509Certificate(fs.readFileSync(path.join(state,'localhost.crt')));
  const pin=createHash('sha256').update(cert.publicKey.export({type:'spki',format:'der'})).digest('base64');
  for(const ip of ['127.0.0.1','::1']){
   const proxy=gateway(state);await bind(proxy,19443,ip);servers.push(proxy);
  }
  const sentinel=http.createServer();await bind(sentinel,19415);await new Promise(r=>sentinel.close(r));
  const env={STATE_DIRECTORY:state,LP_TEST_ONLY:'1',LP_NATIVE_LAB:'1',LP_BOOKING_PREVIEW:'1',LP_BOOKING_SHARE_USERNAME:'1'};
  for(const k of ['SystemRoot','WINDIR','PATH','COMSPEC','TEMP','TMP'])if(process.env[k])env[k]=process.env[k];
  op=spawn(process.execPath,[path.join(before,'server.mjs')],{cwd:before,windowsHide:true,env,stdio:'ignore'});
  springs.push(await startSpring(state,users,{limited:benchmark}));
  assert.equal(op.exitCode,null);
  const {createStore}=await import(require('node:url').pathToFileURL(path.join(before,'store.mjs')).href);
  const store=createStore(path.join(state,'sessions.db'),Buffer.from(fs.readFileSync(path.join(state,'store.key'),'ascii').trim(),'hex'));
  const employee=users.find(u=>u.id===102);
  try{store.writeEmail('internal:'+employee.id,employee.email)}finally{store.close()}
  await withBooking(state,async(sql,proof)=>{
   browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--no-proxy-server','--no-first-run',
    '--ignore-certificate-errors-spki-list='+pin]});
   if(benchmark)await require('./bench.cjs')({browser,employee,proof,sql,origins,out,before:true,snapshot});
   else await measure(browser,employee,proof,sql);
   await browser.close();
  });
 }finally{
  if(browser?.isConnected())await browser.close();
  if(op&&op.exitCode===null){const done=new Promise(r=>op.once('close',r));op.kill();await done}
  for(const s of servers){s.closeAllConnections();s.close()}
  await Promise.all(springs.map(s=>s.stop()));
  const folder=fs.realpathSync(state);
  assert(path.dirname(folder)===fs.realpathSync(os.tmpdir())&&/^lp-identity-contract-[\w-]{6}$/.test(path.basename(folder))&&!fs.lstatSync(state).isSymbolicLink());
  await fs.promises.rm(folder,{recursive:true,force:true,maxRetries:8,retryDelay:150});
 }
}
async function measure(browser,u,proof,sql){
 const allowed=Object.values(origins);
 const ctx=await browser.newContext({locale:'zh-CN',viewport:{width:1580,height:940},serviceWorkers:'block'});
 ctx.setDefaultTimeout(9500);
 await ctx.route('**/*',r=>allowed.includes(new URL(r.request().url()).origin)?r.continue():r.abort());
 const report={when:new Date().toISOString(),proof,account:u.tag,browser:browser.version(),snapshot,
  providerSha256:Object.fromEntries(['server.mjs','portal.mjs','booking-preview.mjs','booking-receipt.mjs'].map(name=>[name,digest(name)])),
  runs:[]};
 const p=await ctx.newPage();
 await p.goto(origins.lp+'/oidc/start');
 await p.fill('#username',u.username);
 await p.fill('#password',u.pin);
 await p.locator('button.submit').click();
 await p.waitForURL(url=>url.origin===origins.lp&&url.pathname==='/workbenches');
 const link=p.locator('a[href="/oidc/booking"]:visible').first();
 await link.waitFor();
 for(const visit of ['first','repeat']){
  await p.bringToFront();
  const steps=[];
  const listener=r=>{
   if(!r.request().isNavigationRequest())return;
   const {host,pathname}=new URL(r.url());
   const route=pathname.replace(/^(\/identity\/(?:entry|flow|auth))\/.*/,'$1');
   if(!/^\/(?:oidc\/booking(?:\/(?:callback|receipt))?|identity\/(?:auth|flow|entry)|sso\/(?:callback|start)|login)?$/.test(route))throw Error('Unknown navigation');
   steps.push([host,route,r.status()]);
  };
  ctx.on('response',listener);
  const popup=ctx.waitForEvent('page');
  let clicks=0;
  const click=async locator=>{await locator.click();clicks++};
  try{
   const start=performance.now();
   await click(link);
   const booking=await popup;
   await click(booking.locator('a#continue'));
   if(visit==='first'){
    await click(booking.locator('a[href="/sso/start"]'));
    await click(booking.locator('button[name="decision"][value="allow"]'));
   }
   await booking.waitForURL(origins.booking+'/');
   const badge=booking.locator('.user-pill');
   await badge.waitFor({state:'visible'});
   const ms=Math.round(performance.now()-start);
   assert.equal(await badge.innerText(),u.name);
   assert.equal(await booking.locator('.user-role-pill').innerText(),'公司员工');
   assert.equal(sql("SELECT lp_username,role FROM app_user WHERE lp_subject='internal:102'"),u.username+'|user');
   assert(steps.some(([,path,status])=>path==='/oidc/booking/receipt'&&status===200));
   const redirects=steps.filter(([,,s])=>s>=300&&s<400).length;
   report.runs.push({visit,clicks,redirects,ms,steps});
   console.log('LP baseline',visit,{clicks,redirects,ms});
   await booking.close();
  }finally{
   ctx.off('response',listener);
   console.log('Navigations',JSON.stringify(steps));
  }
 }
 await ctx.close();
 fs.writeFileSync(path.join(out,'before.json'),JSON.stringify(report,null,2)+'\n');
}
lab().catch(e=>{
 console.error('Local LP baseline failed',e.name,e.stack.split('\n').filter(x=>/^\s+at .+\.cjs:\d+/.test(x)).slice(0,4));
 process.exitCode=1;
});
