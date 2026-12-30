import Provider from 'oidc-provider';
import {createBookingPreview} from './booking-preview.mjs';
import {bookingConfig} from './booking-config.mjs';
import {bookingGateway} from './booking-gateway.mjs';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {randomBytes,generateKeyPairSync,createHmac} from 'node:crypto';
import express from 'express';
import {login,profile,completeEmail,approval,sessionPrompt,problem} from './ui.mjs';
import {installPortal} from './portal.mjs';

import {createStore} from './store.mjs';
import {createDirectory,directoryRead,normalizeEmail,loginName} from './directory.mjs';
import {federate,ownerFor,bookingName} from './booking-sources.mjs';
import {drewesAccess} from './booking-access.mjs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const test=process.env.LP_TEST_ONLY==='1';
const trial=test&&process.env.LP_NATIVE_LAB==='1'&&process.env.LP_DEMO_TRIAL==='1';
const preview=trial&&process.env.LP_PREVIEW_NAV==='1';
const origin=test?'https://localhost:19443':'https://www.logisticspluscn.com';
const issuer=origin+'/identity',lp=origin,port=test?19415:18915,backendPort=test?19482:18082;
const booking=test?(process.env.LP_NATIVE_LAB==='1'?'https://127.0.0.1:19444':'https://localhost:19444'):'https://booking.logisticspluscn.com';
const settings=bookingConfig(process.env,{test,nativeLab:process.env.LP_NATIVE_LAB==='1',lp,booking});
const {share:shareBookingUsername,direct:directBooking,drewes,drewesPort,guarded}=settings;
const dual=!!drewes, federated=dual||settings.enabled;
const pilot=process.env.LP_DREWES_ACCESS==='registered-admin';
const limitAdmins=process.env.LP_BOOKING_LIMIT_ADMINS==='1';
if(pilot&&(!dual||!guarded||!limitAdmins||settings.archivedDirectory))throw Error('Invalid Drewes pilot configuration');
function registeredAdmin(user){
 let grant;
 try{grant=JSON.parse(readFileSync(new URL('./drewes-access.json',import.meta.url),'utf8'))}
 catch{throw fail(503)}
 return drewesAccess(user,grant);
}
const demoSso=settings.legacyDemo||settings.enabled;
const roleTrial=settings.legacyDemo&&directBooking&&process.env.LP_LOCAL_ROLE_TRIAL==='1';
const portalClient=id=>id==='lp-portal'||(dual&&id==='drewes-portal');
const host=new URL(origin).host;
const base=process.env.STATE_DIRECTORY;
if(!base||(!test&&base!=='/var/lib/lp-oidc'))throw Error('Missing private state directory');
const app=express(), random=()=>randomBytes(32).toString('base64url');
const keyPath=resolve(base,'signing.json');
const secret=name=>{
 const file=resolve(base,name+'.key');
 if(!existsSync(file)){
  if(existsSync(resolve(base,'sessions.db')))throw Error('Refusing to replace missing key');
  writeFileSync(file,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});
 }
 const value=readFileSync(file,'ascii').trim();
 if(!/^[0-9a-f]{64}$/.test(value))throw Error('Invalid private key');
 return value;
};
if(!existsSync(keyPath)){
 if(existsSync(resolve(base,'sessions.db')))throw Error('Missing signing key');
 const key=generateKeyPairSync('rsa',{modulusLength:3072}).privateKey.export({format:'jwk'});
 writeFileSync(keyPath,JSON.stringify({...key,kid:random(),use:'sig',alg:'RS256'}),{flag:'wx',mode:0o600});
}
for(const name of ['portal','cookie','store','booking'])secret(name);
if(dual)secret('drewes-portal');
const store=createStore(resolve(base,'sessions.db'),Buffer.from(secret('store'),'hex'));
const connectDirectory=(port,source)=>createDirectory({
 base:'http://127.0.0.1:'+port+'/api',readEmail:store.readEmail,writeEmail:store.writeEmail,
 mapIdentity:federated?u=>federate(u,source):undefined,
 allowWorkbench:pilot&&source==='drewes', allowAgent:source==='lp'
});
const primaryDirectory=connectDirectory(backendPort,'lp');
const drewesDirectory=dual&&connectDirectory(drewesPort,'drewes');
function directory(action,data){
 const source=action==='login'?data.source:data.prior?.source;
 if(dual&&source==='drewes')return drewesDirectory(action,data);
 if(federated&&source!=='lp')throw fail(403);
 return primaryDirectory(action,data);
}
const bookingReady=()=>test||existsSync(resolve(base,'booking-ready'));
const client=(id,key,url)=>({client_id:id,client_secret:secret(key),redirect_uris:[url],response_types:['code'],grant_types:['authorization_code'],token_endpoint_auth_method:'client_secret_basic',id_token_signed_response_alg:'RS256'});
const cookie=(req,name)=>req.headers.cookie?.split(/;\s*/).find(p=>p.startsWith(name+'='))?.slice(name.length+1);
const flows=new Map(),choices=new Map(),cache=new Map();
function active(id){
 if(!id||!/^[\w-]{43}$/.test(id))return;
 if(cache.has(id))return cache.get(id);
 const u=store.get('user',id);
 if(u)cache.set(id,u);
 return u;
}
const byUid=uid=>uid?active(store.get('idmap',uid)):undefined;
const hubName='__Secure-lp_center', browserName='__Secure-lp_device';
const hubOptions={path:'/identity',httpOnly:true,secure:true,sameSite:'lax'};
const deviceOptions={...hubOptions,maxAge:365*24*60*60*1000};
const current=req=>active(cookie(req,hubName));
const fail=status=>Object.assign(new Error('Access unavailable'),{status});
const credential=u=>({kind:u.kind,token:u.session.token,prior:u,ip:u.sourceIp});
async function end(user){
 if(!user||user.ended)return;
 user.ended=true;cache.delete(user.key);store.del('user',user.key);
 for(const uid of user.uids||[]){
  store.del('idmap',uid);
  await (await provider.Session.findByUid(uid))?.destroy();
 }
 // An imported session is owned by the existing workstation. Its normal
 // logout invalidates /auth/me, which is rechecked for every Booking request.
 if(!user.workstation)await directory('logout',credential(user)).catch(()=>{});
}
async function effectiveMenus(user){
 // The archived Drewes server predates menu-permissions. This local policy
 // applies only after its own directory has revalidated the live account.
 const external=user.source==='drewes';
 if(external&&pilot)return registeredAdmin(user);
 if(external&&settings.archivedDirectory){
  if(!['admin','employee','customer'].includes(user.role))throw fail(403);
  if(settings.enabled){
   const record=store.get('test-drewes-menu',user.subject);
   if(!record||record.role!==user.role)return {permissions:['business'],revision:0};
   return {permissions:record.enabled?['business','booking']:['business'],revision:record.revision};
  }
  return {permissions:['business','booking'],revision:1};
 }
 const isCustomer=user.kind==='customer';
 const path=isCustomer?'customer':'auth';
 const allowed=isCustomer?['business','booking']:['schedules','forecast','tracking','packing','rail','business','booking'];
 let r;
 const menuHeaders={[isCustomer?'X-Customer-Token':'X-Auth-Token']:user.session.token};
 if(user.sourceIp)menuHeaders['X-Forwarded-For']=user.sourceIp;
 try{r=await directoryRead('http://127.0.0.1:'+(external?drewesPort:backendPort)+'/api/'+path+'/menu-permissions',menuHeaders)}
 catch{throw fail(503)}
 if(!r.ok){await r.body?.cancel();throw fail([401,403].includes(r.status)?401:503)}
 const data=await r.json().catch(()=>null);
 if(!data||data.subject!==(user.directorySubject||user.subject)||!Array.isArray(data.permissions)||!data.permissions.every(k=>allowed.includes(k))||
    !Number.isSafeInteger(data.revision)||data.revision<0)throw fail(503);
 return data;
}
// Share only an unfinished validation for the very same login. No completed
// permission result is cached between requests.
const validating=new WeakMap();
async function check(user){
 if(!user || user.ended || user.until<=Date.now()){await end(user);throw fail(401)}
 if(!validating.has(user)){
  validating.set(user,revalidate(user).finally(()=>validating.delete(user)));
 }
 const current=await validating.get(user);
 if(current.ended||current.until<=Date.now())throw fail(401);
 return current;
}
async function revalidate(user){
 let live;
 try{live=await directory('check',credential(user))}catch(e){
  if(e.status===503)throw e;
  await end(user);throw fail(401);
 }
 if(user.ended || user.until<=Date.now() || live.subject!==user.subject || live.kind!==user.kind || live.role!==user.role || live.mustChange || (live.namespace!==user.namespace&&user.namespace!=='lp-production')){
  await end(user);throw fail(401)
 }
 const session={...user.session,...live.session};
 let menus;
 try{menus=await effectiveMenus(live)}catch(e){
  if(e.status===401)await end(user);
  throw e;
 }
 const {permissions,revision}=menus;
 if(user.ended)throw fail(401);
 const bookingEnabled=permissions.includes('booking');
 const ownerKey=ownerFor(live);
 return Object.assign(user,live,{session,permissions,revision,bookingEnabled,ownerKey});
}
// A booking grant is specific to the LP session and to the information shown
// on its confirmation screen. Never reuse legacy, automatically issued grants.
function matchesApproval(saved,uid,user){
 return !!(saved && user.email && user.bookingEnabled && bookingReady() &&
  saved.uid===uid && saved.subject===user.subject && saved.role===user.role &&
  (!settings.enabled || (saved.source===user.source && saved.scope && saved.email===user.email)) &&
  saved.revision===user.revision && saved.displayName===user.displayName &&
  (saved.username??null)===(shareBookingUsername?loginName(user):null) &&
  (saved.email===null || saved.email===user.email) &&
  (!saved.scope || saved.scope===JSON.stringify([user.namespace,user.customerId,user.ownerKey])));
}
function approved(id,uid,user){
 return matchesApproval(id&&store.get('booking-consent',id),uid,user);
}
// One user gesture on the LP workbench replaces the separate approval page.
// A signed view binds the fields the user agreed to share. It is not a login token.
const launchKey=createHmac('sha256',secret('cookie')).update('LP/booking-view/v1').digest();
const launchName='__Secure-lp_booking_entry';
const launchOptions={path:'/identity/auth',secure:true,httpOnly:true,sameSite:'lax'};
function bookingApproval(uid,u){
 return {uid,source:u.source,subject:u.subject,role:u.role,displayName:u.displayName,username:loginName(u),
  email:u.email,revision:u.revision,scope:JSON.stringify([u.namespace,u.customerId,u.ownerKey])};
}
function bookingIntent(view,uid,u){
 if(!directBooking||!uid||!u.bookingEnabled||!bookingReady()||!u.email||!loginName(u))return;
 return createHmac('sha256',launchKey).update(JSON.stringify([view,bookingApproval(uid,u)])).digest('base64url');
}
function allowFromPortal(res,uid,u){
 const id=random(),until=Math.min(Date.now()+30000,u.until);
 store.set('booking-entry',id,bookingApproval(uid,u),until);
 res.cookie(launchName,id,{...launchOptions,maxAge:until-Date.now()});
}
function consumeEntry(ctx,uid,u){
 if(!directBooking||ctx.oidc.route!=='authorization')return;
 const params=ctx.oidc.params;
 if(guarded){
  const state=params.state;
  const record=state&&store.get('booking-state',state);
  if(!record){
   if(ctx.req.bookingHandoff)throw fail(409);
   return;
  }
  if(!store.del('booking-state',state)||record.key!==u.key||record.uid!==uid||
    record.nonce!==params.nonce||record.challenge!==params.code_challenge||
    params.prompt||params.scope!=='openid email'||params.response_type!=='code'||
    params.redirect_uri!==booking+'/sso/callback'||!matchesApproval(record.approval,uid,u))throw fail(409);
  return record.approval;
 }
 const id=cookie(ctx.req,launchName);
 if(!id||!/^[\w-]{43}$/.test(id))return;
 const approval=store.get('booking-entry',id);
 if(!approval||!store.del('booking-entry',id))return;
 if(!matchesApproval(approval,uid,u))throw fail(409);
 if(params.prompt || params.scope!=='openid email' || params.response_type!=='code' ||
    params.redirect_uri!==booking+'/sso/callback')return;
 return approval;
}
const bookingProbe=settings.preview?createBookingPreview(lp):null;
const provider=new Provider(issuer,{
 adapter:store.Adapter,
 clients:[client('lp-portal','portal',lp+'/oidc/callback'),client('auto-booking','booking',booking+'/sso/callback'),
  ...(dual?[client('drewes-portal','drewes-portal',drewes+'/oidc/callback')]:[]),...(bookingProbe?[bookingProbe.registration]:[])],
 jwks:{keys:[JSON.parse(readFileSync(keyPath,'utf8'))]},
 cookies:{keys:[secret('cookie')],names:{session:'__Secure-lp_op',interaction:'__Secure-lp_flow',resume:'__Secure-lp_resume'},
 long:{signed:true,secure:true,sameSite:'lax',path:'/identity'},short:{signed:true,secure:true,sameSite:'lax'}},
 features:{
  devInteractions:{enabled:false},userinfo:{enabled:true},
  revocation:{enabled:true,async allowedPolicy(_ctx,client,token){
   if(!token||token.kind!=='AccessToken'||token.clientId!==client.clientId)return false;
   if(client.clientId!=='auto-booking')return true;
   await token.destroy();return false;
  }}
 },
 scopes:['openid','email'],claims:{openid:['sub','role'],email:['email','email_verified']},
 routes:{revocation:'/revocation',userinfo:'/me'},responseTypes:['code'],pkce:{required:()=>true},
 ttl:{AccessToken:21600,Session:21600,Grant:21600,AuthorizationCode:60,Interaction:600,IdToken:600},
 interactions:{url:(_,tx)=>'/identity/flow/'+tx.uid},
 async findAccount(ctx,sub,token){
  const u=token?.sessionUid?byUid(token.sessionUid):current(ctx.req);
  if(!u||u.ended||u.until<=Date.now()||u.subject!==sub)return;
  if(ctx.oidc.route==='userinfo'){
   if(!token?.sessionUid||!(await provider.Session.findByUid(token.sessionUid)))return;
   try{await check(u)}catch(e){if(e.status===503)throw e;return}
   if(!u.email)return;
  }
  return {accountId:sub,async claims(use,scope){
   // Only the authenticated account can supply its email. Do not fall back
   // to the company contact, username, or a value sent by the client.
   if(use!=='userinfo'||u.ended||!['admin','employee','customer'].includes(u.role))return {sub};
   if(bookingProbe && token?.clientId===bookingProbe.registration.client_id)return {sub,role:u.role};
   if(!token||(!portalClient(token.clientId)&&token.clientId!=='auto-booking'))return {sub};
   if(token.clientId==='auto-booking'&&!approved(token.grantId,token.sessionUid,u))return {sub};
   const result={sub,role:u.role};
   if(scope.split(' ').includes('email')&&u.email){
    result.email=u.email;
    result.email_verified=u.emailVerified===true;
   }
   return result;
  }};
 },
 async loadExistingGrant(ctx){
  const {client,session}=ctx.oidc, u=current(ctx.req);
  if(!u||u.ended||u.subject!==session.accountId||u.until<=Date.now())throw fail(401);
  if(byUid(session.uid)&&byUid(session.uid)!==u)throw fail(401);
  // /auth checks existing sessions. Resume after a password or a consent
  // submission must also use the live directory and the current menu grant.
  if(ctx.oidc.route!=='authorization')await check(u);
  if(!u.uids.includes(session.uid)){
   u.uids.push(session.uid);
   store.set('user',u.key,u,u.until);
   store.set('idmap',session.uid,u.key,u.until);
  }
  if(!u.email)return; // the native consent step collects a required address
  const id=ctx.oidc.result?.consent?.grantId||session.grantIdFor(client.clientId);
  if(client.clientId==='auto-booking'){
   const entry=consumeEntry(ctx,session.uid,u);
   if(approved(id,session.uid,u)){
    const existing=await provider.Grant.find(id);
    if(existing)return existing;
   }
   if(!entry)return;
   const grant=new provider.Grant({clientId:client.clientId,accountId:u.subject});
   grant.addOIDCScope('openid email');
   const grantId=await grant.save();
   if(u.ended||!matchesApproval(entry,session.uid,u))throw fail(409);
   store.set('booking-consent',grantId,entry,u.until);
   return grant;
  }
  const checking=bookingProbe && client.clientId===bookingProbe.registration.client_id;
  if(checking ? !bookingProbe.allowed(ctx.oidc.params,u) : !portalClient(client.clientId))throw fail(403);
  if(dual&&portalClient(client.clientId)&&(u.source==='drewes')!==(client.clientId==='drewes-portal'))throw fail(403);
  if(id){const grant=await provider.Grant.find(id);if(grant)return grant}
  const grant=new provider.Grant({clientId:client.clientId,accountId:u.subject});
  grant.addOIDCScope(checking?'openid':'openid email');await grant.save();return grant;
 },
 async renderError(ctx){
  ctx.type='html';ctx.body=problem('登录请求已失效','请从原系统重新进入。');
 }
});
provider.proxy=true;
provider.on('server_error',(_ctx,err)=>console.warn('Provider error',err.name));
async function access(raw,clientId){
 if(!raw)throw fail(401);
 const token=await provider.AccessToken.find(raw);
 if(!token || token.clientId!==clientId || !token.sessionUid || token.exp*1000<=Date.now())throw fail(401);
 const user=byUid(token.sessionUid);
 if(!user || user.subject!==token.accountId || !(await provider.Session.findByUid(token.sessionUid)) || !(await provider.Grant.find(token.grantId)))throw fail(401);
 await check(user);
 if(dual&&portalClient(clientId)&&(user.source==='drewes')!==(clientId==='drewes-portal'))throw fail(403);
 if(!user.email)throw fail(401);
 if(clientId==='auto-booking'&&!approved(token.grantId,token.sessionUid,user))throw fail(403);
 const expiresIn=Math.floor((Math.min(user.until,token.exp*1000)-Date.now())/1000);
 if(expiresIn<=0)throw fail(401);
 return {user,expiresIn,uid:token.sessionUid};
}
app.disable('x-powered-by');
async function liveBooking(record,checked){
 const {uid,subject,key,grantId,approval}=record;
 const u=byUid(uid);
 if(!u||u.subject!==subject||(key&&key!==u.key)||u.ended||u.until<=Date.now())throw fail(401);
 if(!checked){
  const session=await provider.Session.findByUid(uid);
  if(session?.accountId!==subject)throw fail(401);
  await check(u);
 }else if(checked!==u)throw fail(409);
 if(approval?!matchesApproval(approval,uid,u):
   (!grantId||!approved(grantId,uid,u)||!(await provider.Grant.find(grantId))))throw fail(403);
 if(u.ended||byUid(uid)!==u)throw fail(401);
 return u;
}
if(guarded)app.use(bookingGateway({booking,issuer,provider,store,port:settings.upstreamPort,limitAdmins,
 ca:test?readFileSync(resolve(base,'localhost.crt')):null,fail,live:liveBooking}));
const drewesRouter=express.Router();
if(dual)app.use((req,res,next)=>{
 if(req.headers.host!==new URL(drewes).host)return next();
 res.set({'Cache-Control':'no-store','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'});
 return drewesRouter(req,res,err=>err?next(err):res.sendStatus(404));
});
app.use((req,res,next)=>{
 // Only nginx and the local OIDC client can reach this loopback listener.
 if(req.headers.host==='127.0.0.1:'+port&&['/identity/token','/identity/me','/identity/jwks'].includes(req.path)){
  req.headers.host=host;req.headers['x-forwarded-proto']='https';
 }
 if(req.headers.host!==host)return res.sendStatus(400);
 delete req.headers['x-forwarded-host'];
 res.set({'Cache-Control':'no-store','Referrer-Policy':req.path.startsWith('/identity/')?'same-origin':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'});
 if(req.path.startsWith('/identity/'))res.set('Content-Security-Policy',"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' "+booking+(dual?' '+drewes:''));
 next();
});
app.get('/oidc/healthz',(_,res)=>res.json({status:'ok'}));
const asset=name=>fileURLToPath(new URL('./'+name,import.meta.url));
app.get('/identity/harbour',(_,res)=>res.sendFile(asset('terminal.webp')));
app.get('/identity/vessel',(_,res)=>res.sendFile(asset('vessel.webp')));
app.get('/identity/brand',(_,res)=>res.sendFile(asset('logistics-plus.png')));
// The authenticated LP directory, not a browser parameter or an email, determines delegated reads.
async function assignedCompanies(user) {
 if(user.role!=='employee'||!user.permissions.includes('business'))return [];
 const r=await fetch('http://127.0.0.1:'+backendPort+'/api/business/customers',{
   headers:{'X-Auth-Token':user.session.token},redirect:'error',signal:AbortSignal.timeout(4000)});
 if(!r.ok){await r.body?.cancel();throw fail(r.status===401?401:503)}
 const {items,total}=await r.json();
 if(!Array.isArray(items)||items.length!==total||total>10000)throw fail(503);
 const ids=new Set();
 for(const row of items){
  if(row.status!=='ACTIVE'||row.responsibleAgentId!==user.session.user.id||
     !['SHIPPER','CONSIGNEE'].includes(row.partyRole))continue;
  if(typeof row.id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(row.id))throw fail(503);
  ids.add(row.id);
 }
 return [...ids].sort();
}
app.get('/identity/access/booking',async(req,res)=>{
 try{
  const token=req.get('Authorization')?.match(/^Bearer ([\w.-]+)$/i)?.[1];
  const {user,expiresIn}=await access(token,'auto-booking');
  const {role,subject,namespace,customerId,ownerKey,displayName,bookingEnabled}=user;
  if(!bookingReady()||!bookingEnabled||!['admin','employee','customer'].includes(role))throw fail(403);
  const scope=roleTrial?{assignedCustomerIds:await assignedCompanies(user)}:{};
  res.json({sub:subject,role,namespace,ownerKey,customerId,displayName:federated?bookingName(user):displayName,expiresIn,...scope,
   ...(federated?{source:user.source}:{}),
   ...(shareBookingUsername?{username:loginName(user)}:{})});
 }catch(e){res.status([401,403].includes(e.status)?e.status:503).json({error:'access_unavailable'})}
});
app.get('/identity/auth',async(req,res,next)=>{
 if(req.query.client_id==='auto-booking'&&cookie(req,launchName))res.clearCookie(launchName,launchOptions);
 const session=await provider.Session.get({req,res}), u=current(req);
 if(dual&&portalClient(req.query.client_id)){
  if(!portalTarget(req.query))throw fail(409);
  const bridge=pilot&&drewesTarget.workstation.bind(req,res);
  if(bridge?.redirect)return;
  if(bridge?.user){
   await check(bridge.user);
   if(u&&(u.source!=='drewes'||u.session.token!==bridge.user.session.token)){
    await end(u);
    res.clearCookie('__Secure-lp_app',{path:'/oidc',secure:true,httpOnly:true,sameSite:'lax'});
   }
  }
  const recovering=portalRecovery(req.query);
  if(recovering&&u&&!u.ended&&(u.subject!==recovering.subject||u.source!==recovering.source))throw fail(409);
  if(u&&(u.source==='drewes')!==(req.query.client_id==='drewes-portal')){
   await end(u);
   res.clearCookie('__Secure-lp_app',{path:'/oidc',secure:true,httpOnly:true,sameSite:'lax'});
  }
 }
 if(u){
  try{await check(u);if(session.accountId!==u.subject||byUid(session.uid)!==u)await end(u)}
  catch(e){if(!u.ended||e.status!==401)throw e}
 }
 if(!u||u.ended){
  if(session.accountId)await session.destroy();
  res.clearCookie(hubName,hubOptions);
 }
 if(guarded&&req.query.client_id==='auto-booking'){
  const state=req.query.state;
  const source=typeof state==='string'&&store.get('booking-origin',state);
  if(!source||!store.del('booking-origin',state)||source.nonce!==req.query.nonce||
    source.challenge!==req.query.code_challenge)throw fail(409);
  if(source.portal){
   req.bookingHandoff=true;
   const record=store.get('booking-state',state);
   if(!record||!u||u.ended||record.key!==u.key||record.uid!==session.uid||
      !matchesApproval(record.approval,session.uid,u))throw fail(409);
  }
 }
 if(bookingProbe && req.query.client_id===bookingProbe.registration.client_id && !bookingProbe.allowed(req.query,u))throw fail(403);
 if(!cookie(req,browserName))res.cookie(browserName,random(),deviceOptions);
 next();
});
const parse=express.urlencoded({limit:'4kb',extended:false,parameterLimit:8});
const guard=(req,_res,next)=>req.get('origin')===origin && req.is('application/x-www-form-urlencoded')?next():next(fail(403));
async function saveEmail(u,value){
 const email=normalizeEmail(value);
 if(trial&&!/^[a-z0-9_.+-]+@example\.org$/i.test(email))throw fail(400);
 const updated=await directory('email',{...credential(u),email});
 if(u.ended||updated.subject!==u.subject||updated.kind!==u.kind||updated.role!==u.role||updated.mustChange)throw fail(409);
 await check(u);
 if(u.email!==email)throw fail(409);
}
async function interactionUser(req,t,tx){
 const u=current(req);
 if(!u||t.session?.accountId!==u.subject||byUid(t.session.uid)!==u||
    (tx.key&&tx.key!==u.key)||tx.client!==t.params.client_id)throw fail(409);
 await check(u);
 if(tx.client==='auto-booking'&&(!u.bookingEnabled||!bookingReady()))throw fail(403);
 return u;
}
function showConsent(res,tx,u,error=''){
 Object.assign(tx,{key:u.key,csrf:random(),email:u.email,revision:u.revision,
  loginName:loginName(u),displayName:u.displayName,
  step:!u.email?'email':tx.client==='auto-booking'?'booking':'lp'});
 res.status(error?400:200).send(tx.step==='email'?completeEmail(u,tx,error):approval(u,tx));
}
async function finishConsent(req,res,t,tx){
 const user=await interactionUser(req,t,tx);
 if(tx.key!==user.key||tx.email!==user.email||tx.revision!==user.revision||
    tx.loginName!==loginName(user)||tx.displayName!==user.displayName)throw fail(409);
 if(tx.step==='email'){
  try{await saveEmail(user,req.body.email)}
  catch(e){
   if([400,422].includes(e.status))return showConsent(res,tx,user,'请填写有效的个人邮箱。');
   throw e;
  }
  if(tx.client==='auto-booking'){
   tx.csrf=random();
   return res.redirect(303,'/identity/flow/'+encodeURIComponent(t.uid));
  }
 }else if(tx.step==='booking'||tx.step==='lp'){
  if(req.body.decision==='deny'){
   flows.delete(t.uid);
   return provider.interactionFinished(req,res,{error:'access_denied',error_description:'Authorization declined'},{mergeWithLastSubmission:false});
  }
  if(req.body.decision!=='allow')throw fail(400);
 }else throw fail(409);
 if(!user.email||user.ended)throw fail(409);
 const grant=new provider.Grant({clientId:tx.client,accountId:user.subject});
 grant.addOIDCScope(tx.shareEmail?'openid email':'openid');
 const grantId=await grant.save();
 if(tx.client==='auto-booking'){
  store.set('booking-consent',grantId,{...bookingApproval(t.session.uid,user),
   revision:user.revision,email:tx.shareEmail?user.email:null,username:tx.shareUsername?tx.loginName:null},user.until);
 }
 flows.delete(t.uid);
 return provider.interactionFinished(req,res,{consent:{grantId}},{mergeWithLastSubmission:true});
}
app.get('/identity/flow/:uid',async(req,res)=>{
 const t=await provider.interactionDetails(req,res);
 if(flows.size>=1000)throw fail(429);
 if(t.uid!==req.params.uid || !['login','consent'].includes(t.prompt.name))throw fail(409);
 const device=cookie(req,browserName);
 if(!device)throw fail(400);
 const tx=flows.get(t.uid)||{
  csrf:random(),device,client:t.params.client_id,until:Date.now()+600000,
  bookingDestination:portalTarget(t.params)==='/oidc/booking',demoSso,
  accountType:/^\/customer-workspace(?:[/?]|$)/.test(portalTarget(t.params)||'')?'customer':'internal',
  profileDestination:portalTarget(t.params)==='/identity/profile',trial,
  preview,shareUsername:t.params.client_id==='auto-booking'&&shareBookingUsername,
  shareEmail:String(t.params.scope||'').split(' ').includes('email')
 };
 if(device!==tx.device||tx.until<=Date.now())throw fail(409);
 const selected=['en','zh'].includes(req.query.lang)?req.query.lang:null;
 const stored=cookie(req,'lp_ui_lang');
 tx.lang=selected || (['en','zh'].includes(stored)?stored:(/^en\b/i.test(req.get('accept-language')||'')?'en':'zh'));
 if(selected)res.cookie('lp_ui_lang',selected,{path:'/',secure:true,sameSite:'lax',maxAge:31536000000});
 if(t.prompt.name==='consent'){
  const u=await interactionUser(req,t,tx);
  flows.set(t.uid,tx);
  return showConsent(res,tx,u);
 }
 if(current(req))throw fail(409);
 const native=pilot&&drewesTarget.workstation.login(t.params,req);
 if(native){
  if(signing.has(device))throw fail(409);
  signing.add(device);
  try{
   const user=await check(native);
   if(!user.workstation||!user.email||!user.bookingEnabled)throw fail(403);
   return await completeLogin(req,res,tx,user,user.sourceIp);
  }finally{signing.delete(device)}
 }
 flows.set(t.uid,tx);res.send(login(tx));
});
async function completeLogin(req,res,tx,u,ip){
 if(!u.session?.token||!u.subject||!['customer','employee','admin'].includes(u.role)||u.ended)throw fail(403);
 const key=random(),expires=Date.parse(u.session.expiresAt);
 const until=Math.min(Date.now()+21600000,expires);
 if(!Number.isFinite(until)||until<=Date.now())throw fail(401);
 for(const [id,other] of flows)if(other.device===tx.device)flows.delete(id);
 const record={...u,key,until,uids:[],sourceIp:ip};
 store.set('user',key,record,until);cache.set(key,record);
 res.cookie(hubName,key,{...hubOptions,maxAge:until-Date.now()});
 await provider.interactionFinished(req,res,{login:{accountId:u.subject,remember:true}},{mergeWithLastSubmission:false});
}
const signing=new Set();
app.post('/identity/flow/:uid',guard,parse,async(req,res)=>{
 const t=await provider.interactionDetails(req,res),tx=flows.get(t.uid);
 if(!tx || t.uid!==req.params.uid || tx.csrf!==req.body.csrf || tx.until<=Date.now() || tx.device!==cookie(req,browserName)||signing.has(tx.device))throw fail(409);
 signing.add(tx.device);
 try{
  if(t.prompt.name==='consent')return await finishConsent(req,res,t,tx);
  if(t.prompt.name!=='login'||current(req))throw fail(409);
  const {username,password,customerCode,accountType}=req.body;
  const ip=req.get('X-Real-IP')||'127.0.0.1';
  if(typeof username!=='string'||typeof password!=='string'||!username.trim()||!password)throw fail(400);
  const source=tx.client==='drewes-portal'?'drewes':'lp';
  if(customerCode!=null&&typeof customerCode!=='string')throw fail(400);
  const kind=accountType===undefined?(customerCode?.trim()?'customer':'internal'):accountType;
  if(!['internal','customer'].includes(kind))throw fail(400);
  if(source==='drewes'&&(accountType!==undefined||(pilot&&kind==='customer')))throw fail(403);
  tx.accountType=kind;
  const u=await directory('login',{source,username:username.trim(),password,customerCode,accountType:kind,deviceId:tx.device,deviceName:'LP 统一认证中心',ip});
  if(pilot&&source==='drewes'){
   try{registeredAdmin(u)}catch(e){await directory('logout',credential(u)).catch(()=>{});throw e}
  }
  await completeLogin(req,res,tx,u,ip);
 }catch(e){
  if(t.prompt.name!=='login')throw e;
  if(![400,401,403,422,429].includes(e.status))throw e;
  res.status(e.status).send(login(tx,e.status===429?'当前登录已受限，请退出其他设备或联系管理员核对在线设备。':tx.client==='drewes-portal'?'无法登录，请核对账号、密码及客户码。':'无法登录，请核对登录身份、账号和密码。'));
 }finally{signing.delete(tx.device)}
});
// The subject is resolved by the directory from the signed-in session.
function renderProfile(res,user,dest,status=200,message=''){
 const csrf=random();
 if(choices.size>=1000)throw fail(429);choices.set(csrf,{action:'profile',dest,user,until:Date.now()+300000});
 const back=(dual&&user.source==='drewes'?drewes:lp)+(user.role==='customer'?'/customer-workspace/shipments':'/workbenches');
 res.status(status).send(profile({user,csrf,back,message,error:status>=400,trial}));
}
app.get('/identity/profile',async(req,res)=>{
 const dest='lp';
 const u=current(req);
 try{await check(u)}catch(e){
  if(e.status!==401)throw e;
  return res.redirect(303,'/oidc/start?target=%2Fidentity%2Fprofile');
 }
 const saved=u.profileSavedUntil>Date.now();
 delete u.profileSavedUntil;
 renderProfile(res,u,dest,200,saved?'个人邮箱已保存。':'');
});
app.post('/identity/profile',guard,parse,async(req,res)=>{
 const t=choices.get(req.body.csrf);choices.delete(req.body.csrf);
 if(!t||t.action!=='profile'||t.until<=Date.now()||t.user!==current(req))throw fail(409);
 const u=await check(t.user);
 try{
  if(normalizeEmail(req.body.email)!==u.email)await saveEmail(u,req.body.email);
 }
 catch(e){
  if([400,422].includes(e.status))return renderProfile(res,u,t.dest,400,trial?'试用时请使用以 @example.org 结尾的示例邮箱。':'个人邮箱为必填项，请填写有效地址。');
  throw e;
 }
 if(req.body.next==='booking'&&u.bookingEnabled){
  if(!federated)return res.redirect(303,'/oidc/booking');
  const session=await provider.Session.get({req,res});
  if(session.accountId!==u.subject||byUid(session.uid)!==u||!bookingReady()||!u.email)throw fail(409);
  if(guarded)return launch(req,res,session.uid,u);
  allowFromPortal(res,session.uid,u);
  return res.set('Referrer-Policy','no-referrer').redirect(303,booking+'/sso/start');
 }
 u.profileSavedUntil=Date.now()+10000;
 return res.redirect(303,'/identity/profile');
});
for(const action of ['switch','logout']){
 const change=action==='switch',path='/identity/'+action;
 app.get(path,(req,res)=>{
  const user=current(req),csrf=random(),dest=dual&&(user?user.source==='drewes':req.query.app==='drewes')?'drewes':'lp';
  if(!cookie(req,browserName))res.cookie(browserName,random(),deviceOptions);
  if(choices.size>=1000)throw fail(429);choices.set(csrf,{dest,user,action,until:Date.now()+180000});
  const back=dual&&user?(dest==='drewes'?drewes:lp)+(user.role==='customer'?'/customer-workspace/shipments':'/workbenches'):null;
  res.send(sessionPrompt({user,change,csrf,back,guarded}));
 });
 app.post(path,guard,parse,async(req,res)=>{
  const choice=choices.get(req.body.csrf);choices.delete(req.body.csrf);
  if(!choice || choice.until<Date.now() || choice.user!==current(req) || choice.action!==action)throw fail(409);
  await end(choice.user);
  const device=cookie(req,browserName);
  for(const [id,t] of flows)if(t.device===device)flows.delete(id);
  res.clearCookie(hubName,hubOptions);
  res.clearCookie(launchName,launchOptions);
  for(const name of ['__Secure-lp_op','__Secure-lp_op.sig'])res.clearCookie(name,hubOptions);
  res.clearCookie('__Secure-lp_app',{path:'/oidc',secure:true,httpOnly:true,sameSite:'lax'});
  res.clearCookie('__Host-lp_mode',{path:'/',secure:true,httpOnly:true,sameSite:'lax'});
  res.redirect(303,(choice.dest==='drewes'?drewes:lp)+(change?'/oidc/start':pilot&&choice.dest==='drewes'?'/oidc/signed-out':'/'));
 });
}
// Browser hops from either workbench carry only a short-lived handle.
// The issuer consumes it once, bound to this browser's live session.
function launch(req,res,uid,user){
 if(!bookingReady())throw fail(503);
 if(!user.email||!uid||!user.bookingEnabled||byUid(uid)!==user||user.ended)throw fail(403);
 const id=random();
 store.set('handoff',id,{key:user.key,uid,subject:user.subject,approval:bookingApproval(uid,user)},Math.min(user.until,Date.now()+30000));
 return res.set('Referrer-Policy','no-referrer').redirect(303,(guarded?booking+'/_lp/enter/':issuer+'/entry/')+id);
}
if(federated&&!guarded)app.get('/identity/entry/:id',async(req,res)=>{
 const id=req.params.id,u=current(req);
 const proof=/^[\w-]{43}$/.test(id)&&store.get('handoff',id);
 if(!u||!proof||proof.key!==u.key||!store.del('handoff',id))throw fail(409);
 const session=await provider.Session.get({req,res});
 await check(u);
 if(byUid(session.uid)!==u||!matchesApproval(proof.approval,session.uid,u))throw fail(409);
 allowFromPortal(res,session.uid,u);
 return res.set('Referrer-Policy','no-referrer').redirect(303,booking+'/sso/start');
});
const portalOptions={issuer,lp,bookingProbe,provider,access,cookie,random,secret,fail,store,port,backendPort,booking,bookingReady,saveEmail,bookingIntent,allowFromPortal,demoSso,launch:federated?launch:null,integrated:settings.enabled};
const lpTarget=installPortal(app,portalOptions);
const nativeWorkbench=pilot&&{
 async resolveNative(token,req){
  const ip=req.get('X-Real-IP')||'127.0.0.1';
  const user=await drewesDirectory('workbench',{token,ip});
  const {permissions,revision}=registeredAdmin(user);
  return {...user,permissions,revision,sourceIp:ip,workstation:true,
   until:Date.parse(user.session.expiresAt),bookingEnabled:permissions.includes('booking'),ownerKey:ownerFor(user)};
 },
 async resolveLink(id){
  const record=store.get('workbench-link',id);
  if(!record)return;
  const user=byUid(record.uid);
  if(!user||user.ended||user.key!==record.key||user.subject!==record.subject||user.until<=Date.now())return;
  const session=await provider.Session.findByUid(record.uid);
  if(session?.accountId!==user.subject)return;
  return {user,uid:record.uid};
 }
};
const drewesTarget=dual&&installPortal(drewesRouter,{...portalOptions,client:'drewes-portal',lp:drewes,backendPort:drewesPort,bookingProbe:null,externalPilot:pilot,nativeWorkbench});
const portalTarget=params=>dual&&params.client_id==='drewes-portal'?drewesTarget(params):lpTarget(params);
const portalRecovery=params=>(dual&&params.client_id==='drewes-portal'?drewesTarget:lpTarget).recovery(params);
app.use('/identity',provider.callback());
app.use((e,req,res,_next)=>{
 if(res.headersSent)return res.end();
 const status=[400,401,403,409,429,503].includes(e.status)?e.status:400;
 if(req.path==='/oidc/callback'&&req.originalUrl.includes('?'))
  return res.set('Referrer-Policy','no-referrer').redirect(303,'/oidc/error');
 if(!e.status)console.warn('Request stopped',e.name);
 res.status(status).send(problem(status===503?'暂时无法核验身份':'登录请求已失效','请返回原系统重新进入。'));
});
setInterval(()=>{
 for(const m of [flows,choices])for(const [k,v] of m)if(v.until<=Date.now()){m.delete(k);if(v.pending)void end(v.pending)}
 for(const u of cache.values())if(u.until<=Date.now())void end(u).catch(()=>{});
 store.prune();
},30000).unref();
app.listen(port,'127.0.0.1');

