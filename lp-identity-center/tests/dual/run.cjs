'use strict';
// Local dual-site lab. Two real Spring sites, one OP and one pristine Booking.
const assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process');
const fs=require('node:fs'),http=require('node:http'),https=require('node:https'),os=require('node:os'),path=require('node:path');
const {X509Certificate,createHash}=require('node:crypto');
const express=require('express');
// APIRequestContext uses Node DNS, independently of Chrome's local resolver.
// Limit the alias to this test process, with no change to the hosts file.
const dns=require('node:dns').promises,lookup=dns.lookup.bind(dns);
dns.lookup=(host,options)=>host!=='drewes.localhost'?lookup(host,options):
  lookup('127.0.0.1',options).then(v=>options?.family===6&&options.all?[]:v);
const {chromium}=require('playwright');
const {startSpring}=require('../native/lp-spring.cjs');
const {withBooking}=require('./booking.cjs');
const root=path.resolve(__dirname,'../..');
const dist=p=>path.resolve(root,'../tmp',p);
const legacy=process.argv.includes('--legacy');
const live=process.argv.includes('--live');
if(live)assert(process.argv.length===3,'Use --live only with a fresh local lab');
const out=path.resolve(root,legacy?'../output/LP-Drewes-Booking':'../output/playwright/booking-sso');
const origins={lp:'https://localhost:19443',drewes:'https://drewes.localhost:19445',booking:'https://127.0.0.1:19444'};
const labels={lp:'LP',drewes:'Drewes'};
const rows=require('./live-fixtures.cjs');
const bind=(server,port,host='127.0.0.1')=>new Promise((ok,bad)=>server.once('error',bad).listen(port,host,ok));
function gateway(state,site){
 const app=express(),isD=site==='drewes',host=new URL(origins[site]).host;
 const web=dist(isD?'drewes-oidc-lab/dist':'lp-roles-142-20261216/frontend/'+(legacy?'dist-direct-20261218':'dist-booking-sso-latest'));
 assert(fs.existsSync(path.join(web,'index.html')), 'Build both workbenches first');
 const agent=new http.Agent({keepAlive:true,timeout:2000,maxFreeSockets:8});
 app.use((req,res,next)=>req.headers.host===host?next():res.sendStatus(400));
 // Match Booking's existing public StaticFiles mount. Only verified
 // immutable assets are served here. No index fallback to a workbench.
 if(site==='booking')app.use('/static',express.static(dist('booking-pristine-e2e3886/app/static'),
   {index:false,redirect:false,dotfiles:'deny'}));
 app.use((req,res,next)=>{
  if(site!=='booking'&&!/^\/(identity|oidc)\//.test(req.url))return next();
  const upstream=http.request({hostname:'127.0.0.1',port:19415,agent,path:req.url,method:req.method,
   headers:{...req.headers,host,'x-forwarded-proto':'https','x-real-ip':'127.0.0.1'}},r=>{
    res.writeHead(r.statusCode,r.headers);r.pipe(res);
   });
  upstream.on('error',()=>res.headersSent?res.end():res.sendStatus(503));
  req.pipe(upstream);
 });
 app.use(express.static(web,{index:false,redirect:false}));
 app.get('/',(_,res)=>res.redirect(303,'/oidc/start'));
 app.get(['/workbenches','/customers/assistant','/customer-workspace/shipments'],(_,res)=>res.sendFile(path.join(web,'index.html')));
 return https.createServer({cert:fs.readFileSync(path.join(state,'localhost.crt')),key:fs.readFileSync(path.join(state,'localhost.key'))},app);
}
async function lab(){
 const state=fs.mkdtempSync(path.join(os.tmpdir(),'lp-identity-contract-')),servers=[],springs=[];
 const users={lp:rows('lp'),drewes:rows('drewes')};
 let op,browser;
 try{
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(state,'localhost.cnf'),'[req]\ndistinguished_name=dn\n[dn]\n');
  execFileSync(process.env.OPENSSL||'openssl',['req','-config','localhost.cnf','-x509','-newkey','rsa:2048','-nodes','-days',live?'7':'1',
   '-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,DNS:drewes.localhost,IP:127.0.0.1',
   '-keyout','localhost.key','-out','localhost.crt'],{cwd:state,windowsHide:true,stdio:'ignore'});
  const cert=new X509Certificate(fs.readFileSync(path.join(state,'localhost.crt')));
  const pin=createHash('sha256').update(cert.publicKey.export({type:'spki',format:'der'})).digest('base64');
  for(const [site,port,ip] of [['lp',19443],['lp',19443,'::1'],['drewes',19445],...legacy?[]:[['booking',19444]]]){
   const proxy=gateway(state,site);await bind(proxy,port,ip);servers.push(proxy);
  }
  const sentinel=http.createServer();await bind(sentinel,19415);await new Promise(r=>sentinel.close(r));
  const env={STATE_DIRECTORY:state,LP_TEST_ONLY:'1',LP_NATIVE_LAB:'1',LP_BOOKING_SHARE_USERNAME:'1',
    ...(legacy?{LP_BOOKING_DEMO_SSO:'1',LP_BOOKING_DIRECT_ENTRY:'1',LP_LOCAL_DUAL:'1'}:{
      LP_BOOKING_MODE:'guarded',LP_BOOKING_UPSTREAM_PORT:'19446',LP_DREWES_ORIGIN:origins.drewes,
      LP_DREWES_DIRECTORY_PORT:'19582',LP_TEST_ARCHIVED_DREWES:'1',
      LP_BOOKING_PREVIEW:'1' // Deliberately leave the obsolete flag on to test isolation.
    })};
  for(const k of ['SystemRoot','WINDIR','PATH','COMSPEC','TEMP','TMP'])if(process.env[k])env[k]=process.env[k];
  op=spawn(process.execPath,[path.join(root,'server.mjs')],{cwd:root,windowsHide:true,env,stdio:['ignore','ignore','inherit']});
  const starts=await Promise.allSettled([startSpring(state,users.lp,{limited:true}),startSpring(state,users.drewes,{drewes:true,limited:true})]);
  for(const r of starts)if(r.status==='fulfilled')springs.push(r.value);
  for(const r of starts)if(r.status==='rejected')throw r.reason;
  assert.equal(op.exitCode,null);
  const {createStore}=await import('../../store.mjs');
  const {federate}=await import('../../booking-sources.mjs');
  const store=createStore(path.join(state,'sessions.db'),Buffer.from(fs.readFileSync(path.join(state,'store.key'),'ascii').trim(),'hex'));
  try{
   for(const u of [...users.lp,...users.drewes]){
    const kind=typeof u.id==='number'?'internal':'customer';
    u.subject=federate({kind,session:{[kind==='customer'?'customer':'user']:{id:u.id}},subject:kind+':'+u.id},u.source).subject;
    if(legacy||u.source!=='lp'||u.id!=='firm-2')store.writeEmail(u.subject,u.email);
    if(!legacy&&u.source==='drewes')store.set('test-drewes-menu',u.subject,
      {role:u.role,enabled:true,revision:1},live?null:Date.now()+3600000);
   }
  }finally{store.close()}
  await withBooking(state,async(sql,proof)=>{
   if(live)return require('./live-host.cjs')({origins,users,proof,pin,labels});
   browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--no-proxy-server','--no-first-run',
    '--host-resolver-rules=MAP drewes.localhost 127.0.0.1','--ignore-certificate-errors-spki-list='+pin]});
   const data={users,origins,labels,out,sql,proof,browser,springs,state};
   if(process.argv.includes('--benchmark')||process.argv.includes('--verify-all')){
    assert(!legacy);
    await require('./bench.cjs')({...data,employee:users.lp.find(u=>u.id===102)});
   }
   if(!process.argv.includes('--benchmark'))await require(legacy?'./walk.cjs':'./after.cjs')(data);
   await browser.close();
  },{guarded:!legacy});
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
lab().catch(e=>{console.error('Local dual-site test failed',e.name,e.stack.split('\n').filter(x=>/^\s+at .*\.cjs:\d+/.test(x)).slice(0,4));process.exitCode=1});
