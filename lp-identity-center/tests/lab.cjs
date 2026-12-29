// Test-only LP directory, HTTPS proxy and disposable issuer. Bind loopback only.
// Only the explicitly selected native lab starts a second loopback origin.
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const {spawn,execFileSync} = require('node:child_process');
const {setTimeout: delay} = require('node:timers/promises');
const {request} = require('playwright');

const root = path.resolve(__dirname, '..');
const center = path.join(root, 'server.mjs');
const origin = 'https://localhost:19443';
const callback = 'https://localhost:19444/sso/callback'; // OIDC redirect URI only, never followed
const nonce = () => crypto.randomBytes(32).toString('base64url');
const password = nonce();
const subjects = [
  {username:'manager', id:101, lp:'ADMIN', role:'admin', owner:null},
  {username:'agent@example.test', id:102, lp:'BUSINESS', role:'employee', owner:'logisticspluscn_staff-102'},
  {username:'sender', id:'firm-1', lp:'SHIPPER', role:'customer', owner:'logisticspluscn_firm-1'},
  {username:'recipient', id:'firm-2', lp:'CONSIGNEE', role:'customer', owner:'logisticspluscn_firm-2'}
];
for (const user of subjects) {
  user.customer = user.role === 'customer';
  user.subject = (user.customer ? 'customer:' : 'internal:') + user.id;
  user.granted = true;
  user.revision = 1;
}

const sessions = new Map();
let trialUsers,workbench,spring;
const directory = http.createServer(async (req, res) => {
  const route = req.url;
  const reply = (obj, status = 200) => {
    res.writeHead(status, {'Content-Type':'application/json'});
    res.end(JSON.stringify(obj));
  };
  if (route === '/api/auth/login' || route === '/api/public/customers/login') {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const input = JSON.parse(raw);
    const user = (trialUsers||subjects).find(u => u.username === input.username);
    if (!user || user.customer !== route.includes('/customers/') ||
        input.password !== (trialUsers ? user.pin : password) ||
        (user.customer && input.customerCode !== (user.code||user.id))) return reply({}, 401);
    const {id, username, lp} = user;
    const displayName = user.name||{admin:'系统管理员',employee:'周宁',customer:'云谷设备'}[user.role];
    const info = {id, username, displayName, status:'ACTIVE', contactEmail:'contact@example.test'};
    const token = nonce();
    const session = {token, expiresAt:new Date(Date.now() + 3600_000).toISOString()};
    if (user.customer) session.customer = {...info, partyRole:lp, scopeCustomerId:id, scopeCustomerPartyRole:lp};
    else session.user = {...info, partyRole:'AGENT', role:lp};
    sessions.set(token, {session, user});
    return reply(session);
  }
  const token = req.headers['x-customer-token'] || req.headers['x-auth-token'];
  const active = sessions.get(token);
  if (!active) return reply({}, 401);
  const {session, user} = active;
  if (user.customer !== route.startsWith('/api/customer/')) return reply({}, 403);
  if (route.endsWith('/logout')) {
    sessions.delete(token);
    return reply({ok:true});
  }
  if (route.endsWith('/menu-permissions')) {
    return reply({subject:user.subject, revision:user.revision,
      permissions:user.granted ? ['business', 'booking'] : ['business']});
  }
  if (route === '/api/auth/me') return reply(session.user);
  if (route === '/api/customer/announcements/today') return reply({audience:'CUSTOMER', items:[]});
  if(workbench && req.method==='GET'){
    if(route.startsWith('/api/customer/shipments'))return reply({items:[],records:[],content:[],total:0,page:1,pageSize:20});
    if(route.startsWith('/api/admin/'))return reply({items:[],total:0});
    return reply([]);
  }
  return reply({}, 404);
});

function createProxy(fixture) { return https.createServer({
  key:fs.readFileSync(path.join(fixture, 'localhost.key')),
  cert:fs.readFileSync(path.join(fixture, 'localhost.crt')),
}, (req, res) => {
  if(workbench && !/^\/(oidc|identity)\//.test(req.url))return workbench(req,res);
  if (['/workbenches','/customer-workspace/shipments','/'].includes(req.url.split('?')[0])) {
    if(trialUsers){
      const hasArrival=new URL(req.url,origin).searchParams.get('lpArrival')==='1';
      res.writeHead(303,{Location:hasArrival?'/identity/profile':'/oidc/start','Cache-Control':'no-store'});
      res.end();return;
    }
    res.writeHead(200, {'Content-Type':'text/plain'});res.end('LP local test completed');return;
  }
  const forwarded = http.request({
    hostname:'127.0.0.1', port:19415, path:req.url, method:req.method,
    headers:{...req.headers, 'x-forwarded-proto':'https','x-real-ip':'127.0.0.1'}
  }, upstream => {
    res.writeHead(upstream.statusCode, upstream.headers);
    upstream.pipe(res);
  });
  forwarded.on('error', () => {
    if (!res.headersSent) res.writeHead(502);
    if (!res.writableEnded) res.end();
  });
  req.pipe(forwarded);
});

}

async function bind(server, port, address='127.0.0.1') {
  await new Promise((resolve, reject) => server.once('error',reject).listen(port,address,resolve));
}
let client, issuer, state, proxy, proxy6;
async function send(target, options = {}) {
  const url = new URL(target, origin);
  assert.equal(url.origin, origin, 'Only the local issuer may receive requests');
  return client.fetch(url.href, {...options, maxRedirects:0});
}
function redirect(response) {
  assert([302,303].includes(response.status()), 'Expected issuer redirect');
  const location = response.headers().location;
  assert(location);
  return new URL(location, origin);
}
async function start(native,preview,passwordOnly,shareUsername,business) {
  assert(fs.existsSync(center), 'Missing center');
  state = fs.mkdtempSync(path.join(os.tmpdir(),'lp-identity-contract-'));
  // One disposable localhost certificate for the isolated test proxy.
  const ssl = process.env.OPENSSL || 'openssl';
  fs.writeFileSync(path.join(state,'localhost.cnf'),'[req]\ndistinguished_name=dn\n[dn]\n');
  execFileSync(ssl,['req','-config','localhost.cnf','-x509','-newkey','rsa:2048','-nodes','-days','1',
    '-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1',
    '-keyout','localhost.key','-out','localhost.crt'],{cwd:state,windowsHide:true,stdio:'ignore'});
  proxy = createProxy(state);
  if(business){
    spring=await require('./native/lp-spring.cjs').startSpring(state,trialUsers);
    fs.writeFileSync(path.join(state,'role-mode'),'loopback',{flag:'wx'});
  }else await bind(directory, 19482);
  await bind(proxy, 19443);
  if (native) {
    // Windows resolves localhost to ::1 first. Both addresses stay loopback.
    proxy6 = createProxy(state);
    await bind(proxy6, 19443, '::1');
  }
  // Reserve the test port before spawning to avoid accidentally exercising another service.
  const probe = http.createServer();
  await bind(probe, 19415);
  await new Promise(resolve => probe.close(resolve));
  issuer = spawn(process.execPath,[center],{cwd:root, windowsHide:true, stdio:'ignore',
    env:{...process.env, LP_TEST_ONLY:'1', LP_NATIVE_LAB:native?'1':'0', LP_DEMO_TRIAL:trialUsers&&!workbench?'1':'0',
      LP_BOOKING_SHARE_USERNAME:native||shareUsername?'1':'0', LP_PREVIEW_NAV:preview?'1':'0',
      LP_BOOKING_DEMO_SSO:native&&!passwordOnly?'1':'0',
      LP_LOCAL_ROLE_TRIAL:business?'1':'0',LP_BOOKING_DIRECT_ENTRY:workbench?'1':'0',STATE_DIRECTORY:state}});
  client = await request.newContext({ignoreHTTPSErrors:true, timeout:8000});
  let ready = false;
  for (let i=0; i<120; i++) {
    if (issuer.exitCode !== null) break;
    if ((await send('/oidc/healthz')).status() === 200) {ready = true; break;}
    await delay(100);
  }
  assert(ready,'Local issuer did not start');

}
async function run(suite, {seedAdmin=false,native=false,trial=false,preview=false,direct=false,passwordOnly=false,shareUsername=false,receiver=false,secondCustomer=false,business=false}={}) {
 try {
  if(receiver)assert(!native&&!trial&&!direct&&!preview&&!passwordOnly);
  if(direct||passwordOnly){
    assert(native&&trial&&!preview&&!(direct&&passwordOnly));
    const express=require('express');
    const dist=path.resolve(root,'../tmp/lp-roles-142-20261216/frontend/dist-direct-20261218');
    assert(fs.existsSync(path.join(dist,'index.html')),'Build the LP workbench first');
    workbench=express();
    workbench.disable('x-powered-by');
    workbench.use(express.static(dist,{index:false,redirect:false}));
    workbench.get(['/workbenches','/customer-workspace/shipments'],(_req,res)=>res.sendFile(path.join(dist,'index.html')));
    workbench.get('/',(_req,res)=>res.redirect(303,'/oidc/start'));
  }
  if(trial){
    assert(native&&!seedAdmin);
    trialUsers=passwordOnly ? subjects.slice(0,3).map(u=>({...u,pin:password,email:u.role+'@example.org'}))
                            : require('./native/trial-profiles.cjs').loadTrialUsers(subjects,direct);
    if(secondCustomer){
      assert(direct&&!passwordOnly);
      trialUsers.push({...subjects[3],pin:nonce().slice(0,16),code:'1002',name:'远航设备',email:'consignee@example.org'});
    }
  }
  assert(!preview || (native && trial));
  if(business){
    assert(native&&trial&&direct&&!secondCustomer);
    trialUsers=require('./native/trial-profiles.cjs').extendBusiness(trialUsers,subjects);
  }
  await start(native||receiver,preview,passwordOnly||receiver,shareUsername,business);
  if(seedAdmin||trial){
    const rows=trialUsers||[{subject:subjects[0].subject,email:require('./local-profile.cjs').seedLocalProfile()}];
    assert(rows[0].email==='admin@example.org','Demo address differs from the synthetic profile');
    const {createStore}=await import('../store.mjs');
    const db = createStore(path.join(state,'sessions.db'), Buffer.from(fs.readFileSync(path.join(state,'store.key'),'ascii').trim(),'hex'));
    try{for(const row of rows)db.writeEmail(row.subject,row.email)}finally{db.close()}
  }
  if(trial)fs.writeFileSync(path.join(state,'trial-mode'),'loopback',{flag:'wx'});
  if(direct)fs.writeFileSync(path.join(state,'direct-entry'),'loopback',{flag:'wx'});
  if(passwordOnly)fs.writeFileSync(path.join(state,'password-only'),'loopback',{flag:'wx'});
  if(preview)fs.writeFileSync(path.join(state,'preview-nav'),'read-only',{flag:'wx'});
  await suite({root,subjects:trialUsers||subjects,state,origin,spring,callback:native||receiver?'https://127.0.0.1:19444/sso/callback':callback,nonce,password,sessions,send,redirect});
  console.log(native?'PASS · LP and original local Auto-booking':'PASS · LP only · no booking connection');
 } catch(error) {
  const at=error.stack?.match(/(lab|identity-contract|identity-visual|identity-receiver|roles-sso|native-sso|booking-direct|booking-login|trial|trial-profiles|launcher|pg)\.cjs:(\d+)/);
  console.error('FAIL',error.code||error.name,at?.[0] || 'setup');
  process.exitCode=1;
 } finally {

  if (issuer && issuer.exitCode === null) {
    await new Promise(resolve => { issuer.once('exit', resolve); issuer.kill(); });
  }
  await client?.dispose();
  for (const server of [proxy6,proxy,directory]) {
    if (!server?.listening) continue;
    server.closeAllConnections();
    server.close();
  }
  if (spring)await spring.stop();
  if (state) {
    const location = fs.realpathSync(state);
    assert.equal(path.dirname(location), fs.realpathSync(os.tmpdir()));
    assert.equal(path.basename(location), path.basename(state));
    assert(/^lp-identity-contract-[A-Za-z0-9]{6}$/.test(path.basename(location)));
    await fs.promises.rm(location, {recursive:true,force:true,maxRetries:8,retryDelay:200});
  }

 }
}
module.exports={run};
