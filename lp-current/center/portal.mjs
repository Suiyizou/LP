import {problem} from './ui.mjs';
import {profileEmail,loginName} from './directory.mjs';
import * as oidc from 'openid-client';
import http from 'node:http';
import express from 'express';
import {installWorkbench} from './workbench.mjs';


export function installPortal(app,{issuer,lp,bookingProbe,provider,access,cookie,random,secret,fail,store,port,backendPort,booking,bookingReady,saveEmail,bookingIntent,allowFromPortal,demoSso=false,client='lp-portal',launch,integrated=false,externalPilot=false,nativeWorkbench}){
 const key=secret(client==='lp-portal'?'portal':'drewes-portal'), callback=lp+'/oidc/callback';
 const conf=new oidc.Configuration({issuer,authorization_endpoint:issuer+'/auth',token_endpoint:issuer+'/token',
  userinfo_endpoint:issuer+'/me',jwks_uri:issuer+'/jwks',id_token_signing_alg_values_supported:['RS256']},client,key,oidc.ClientSecretBasic(key));
 // Only the fixed loopback issuer endpoints are used for back-channel calls.
 conf[oidc.customFetch]=(url,options)=>{
  const target=new URL(url);
  if(![issuer+'/token',issuer+'/jwks',issuer+'/me'].includes(target.href))throw fail(503);
  return fetch('http://127.0.0.1:'+port+target.pathname,{...options,redirect:'error',signal:AbortSignal.timeout(7000)});
 };
 oidc.enableNonRepudiationChecks(conf);
 const options={path:'/oidc',httpOnly:true,secure:true,sameSite:'lax'},txOptions={...options,path:'/oidc'};
 const sessions={
  get:id=>id&&store.get('portal',id),
  set:(id,value)=>store.set('portal',id,value,value.until),
  delete:id=>id&&store.del('portal',id)
 };
 const txs=new Map(),name='__Secure-lp_app';
 const safeTarget=target=>{
  if(target==='/oidc/booking'||target==='/identity/profile')return target;
  if(typeof target!=='string'||!/^\/(workbenches|operations|algorithm|excel|customers|customer-workspace|admin|workspace|planner|home|containers|smart-import)(\/[a-zA-Z0-9_-]+)*\/?(\?[^#]*)?$/.test(target))return '/workbenches';
  const url=new URL(target,lp);
  const params=new URLSearchParams();
  for(const [k,v] of url.searchParams)if(['id','tab','page','orderId','taskId'].includes(k)&&/^[a-zA-Z0-9_-]{1,80}$/.test(v))params.set(k,v);
  if(url.pathname==='/admin/booking-settings'&&['employees','customers'].includes(url.searchParams.get('bookingPanel')))
   params.set('bookingPanel',url.searchParams.get('bookingPanel'));
  if(url.pathname.startsWith('/workspace/tracking/')){
   for(const k of ['carrier','type','number']){
    const v=url.searchParams.get(k);
    if(v&&/^[A-Za-z0-9_. -]{1,80}$/.test(v))params.set(k,v);
   }
  }
  if(/^\/smart-import(\/|$)/.test(url.pathname)&&['excel','text','image'].includes(url.searchParams.get('source')))
   params.set('source',url.searchParams.get('source'));
  return url.pathname+(params.size?'?'+params:'');
 };
 async function begin(req,res,target,recover,native){
  if(txs.size>=1000)throw fail(429);
  const state=oidc.randomState(),nonce=oidc.randomNonce(),verifier=oidc.randomPKCECodeVerifier();
  const tag=random(),old=cookie(req,name);
  txs.set(state,{nonce,verifier,tag,target,old,recover,native,until:Date.now()+900000});
  res.cookie('__Secure-lp_tx_'+state,tag,{...txOptions,maxAge:900000});
  const url=oidc.buildAuthorizationUrl(conf,{scope:'openid email',redirect_uri:callback,response_type:'code',state,nonce,code_challenge_method:'S256',code_challenge:await oidc.calculatePKCECodeChallenge(verifier)});
  if(native)native.request=url.pathname+url.search;
  res.redirect(303,url.href);
 }
 const workstation=externalPilot&&nativeWorkbench&&installWorkbench({app,issuer,lp,cookie,random,fail,begin,txs,name,
   launch,bookingReady,loginName,...nativeWorkbench});
 if(workstation)app.post('/oidc/workbench/open',express.urlencoded({extended:false,limit:'1kb',parameterLimit:1}),workstation.start);
 app.get('/oidc/start',(req,res)=>begin(req,res,safeTarget(req.query.target)));
 if(externalPilot)app.get('/oidc/signed-out',async(req,res)=>{
  try{await resolve(req);return res.redirect(303,'/workbenches')}
  catch(e){if(e.status!==401)return unavailable(res,e)}
  res.clearCookie(name,options);
  res.clearCookie('__Host-lp_mode',{...options,path:'/'});
  return res.redirect(303,'/');
 });
 app.get('/oidc/error',(_req,res)=>res.status(409).type('html').send(
   problem('登录请求已失效','请从工作台重新进入。','/workbenches','返回工作台')));
 async function readUserInfo(token,subject,role){
  let profile;
  try{profile=await oidc.fetchUserInfo(conf,token,subject)}catch(e){
   if(e.code==='OAUTH_JWT_CLAIM_COMPARISON_FAILED'||e.cause?.status===401)throw fail(401);
   throw fail(503);
  }
  if(profile.sub!==subject||profile.role!==role)throw fail(403);
  const email=profileEmail(profile.email);
  if(!email||typeof profile.email_verified!=='boolean')throw fail(403);
  return {sub:subject,role,email,email_verified:profile.email_verified};
 }
 app.get('/oidc/callback',async(req,res)=>{
  const state=req.query.state,t=txs.get(state);
  if(!t||t.tag!==cookie(req,'__Secure-lp_tx_'+state)||t.until<Date.now())throw fail(409);
  txs.delete(state);res.clearCookie('__Secure-lp_tx_'+state,txOptions);
  const tokens=await oidc.authorizationCodeGrant(conf,new URL(req.originalUrl,lp),{pkceCodeVerifier:t.verifier,expectedState:state,expectedNonce:t.nonce,idTokenExpected:true});
  const {user,expiresIn,uid}=await access(tokens.access_token,client);
  if(tokens.claims()?.sub!==user.subject)throw fail(403);
  // The signed ID token and live directory must agree with UserInfo before a session is issued.
  await readUserInfo(tokens.access_token,user.subject,user.role);
  if(user.ended)throw fail(401);
  const prior=sessions.get(t.old);
  if(t.recover&&t.recover.subject!==user.subject)throw fail(409);
  if(t.native){
   // Leave the normal workstation signed in with its original permissions.
   // Do not switch SPA bundles or issue a second general-purpose portal cookie.
   workstation.complete(res,state,t,user,uid,(id,record,until)=>store.set('workbench-link',id,record,until));
   return launch(req,res,uid,user);
  }
  if(prior&&prior.subject!==user.subject)t.target='/workbenches';
  const existingId=cookie(req,name);
  const existing=existingId&&existingId!==t.old?sessions.get(existingId):undefined;
  const reuse=!!(existing&&existing.until>Date.now()&&existing.subject===user.subject);
  if(reuse){
   if(t.old&&t.old!==existingId)sessions.delete(t.old);
   res.cookie(name,existingId,{...options,maxAge:Math.max(1000,existing.until-Date.now())});
  }else{
   if(existingId&&existingId!==t.old&&existing)sessions.delete(existingId);
   sessions.delete(t.old);
   const id=random(),versionKey=client+':'+user.subject;
   let version=store.get('portal-version',versionKey);
   if(typeof version!=='string'||!/^[\w-]{43}$/.test(version))version=random();
   store.set('portal-version',versionKey,version,Date.now()+30*24*3600*1000);
   sessions.set(id,{access:tokens.access_token,subject:user.subject,version,until:Date.now()+expiresIn*1000});
   res.cookie(name,id,{...options,maxAge:expiresIn*1000});
  }
  res.cookie('__Host-lp_mode','1',{...options,path:'/',maxAge:21600000});
  // A single recovery transaction terminates here, even if cookies are
  // blocked. Never bounce back through the expired entry handler.
  if(integrated&&t.target==='/oidc/booking'){
   if(!user.bookingEnabled)throw fail(403);
   if(!bookingReady())throw fail(503);
   if(t.recover&&t.recover.role===user.role&&t.recover.source===user.source&&
      t.recover.revision===user.revision&&t.recover.email===user.email&&
      t.recover.username===loginName(user)&&t.recover.displayName===user.displayName&&
      t.recover.ownerKey===user.ownerKey&&t.recover.namespace===user.namespace)
     return launch(req,res,uid,user);
   return res.redirect(303,booking+'/sso/start');
  }
  if(t.target==='/identity/profile'&&client==='drewes-portal')return res.redirect(303,issuer+'/profile');
  if(t.target==='/oidc/booking'||t.target==='/identity/profile')return res.redirect(303,t.target);
  if(user.role==='customer'&&!t.target.startsWith('/customer-workspace/'))t.target='/customer-workspace/shipments';
  if(user.role!=='customer'&&t.target.startsWith('/customer-workspace/'))t.target='/workbenches';
  if(user.role!=='admin'&&t.target.startsWith('/admin/'))t.target='/workbenches';
  const url=new URL(t.target,lp);
  url.searchParams.set('lpArrival','1');
  res.redirect(303,url.pathname+url.search);
 });
 function unavailable(res,e){
  const status=[401,403,409].includes(e.status)?e.status:503;
  const kind=({503:'unavailable',409:'changed'})[status]||'invalid';
  return res.status(status).set('X-LP-Session-Status',kind).json({message:'请重新核验当前账号',code:kind});
 }
 async function resolve(req){
  const s=sessions.get(cookie(req,name));
  if(!s||s.until<=Date.now())throw fail(401);
  const {user,uid}=await access(s.access,client);
  if(user.subject!==s.subject||!sessions.get(cookie(req,name)))throw fail(409);
  return {s,user,uid};
 }
 app.get('/oidc/userinfo',async(req,res)=>{
  try{
   const {s,user}=await resolve(req);
   if(!req.get('X-LP-View')||req.get('X-LP-View')!==s.version)throw fail(409);
   const info=await readUserInfo(s.access,s.subject,user.role);
   if(user.ended)throw fail(401);
   res.json(info);
  }catch(e){unavailable(res,e)}
 });
 // Workbench profile and the centre's profile page share one per-subject email.
 // Resolve the subject from the application session, never from the request body.
 app.put('/oidc/profile/email',express.json({limit:'2kb'}),async(req,res)=>{
  if(req.get('Origin')!==lp || !req.is('application/json'))return res.sendStatus(403);
  const body=req.body;
  if(!body || typeof body.email!=='string' || typeof body.previousEmail!=='string' ||
     Object.keys(body).some(key=>!['email','previousEmail'].includes(key)))return res.sendStatus(400);
  try{
   const {s,user}=await resolve(req);
   if(req.get('X-LP-View')!==s.version)throw fail(409);
   if(body.previousEmail!==user.email)return res.status(409).json({code:'PROFILE_CHANGED'});
   if(body.email!==user.email)await saveEmail(user,body.email);
   if(user.ended||!sessions.get(cookie(req,name)))throw fail(401);
   res.json({sub:user.subject,email:user.email,email_verified:user.emailVerified===true});
  }catch(e){
   if([400,422].includes(e.status))return res.status(400).json({code:'INVALID_EMAIL'});
   unavailable(res,e);
  }
 });
 app.get('/oidc/session',async(req,res)=>{
  try{
   const {s:{version},user,uid}=await resolve(req);
   const {kind,subject,role,displayName,bookingEnabled}=user;
   const intent=bookingIntent(version,uid,user);
   if(integrated&&intent){
    // Retain the disclosure binding beyond the 30 minute portal cookie.
    // It is never a credential. Recovery still requires a fresh OIDC login.
    const previous=store.get('booking-view',version);
    if(previous?.intent!==intent)store.set('booking-view',version,
      {client,intent,subject,role,source:user.source,revision:user.revision,email:user.email,
       username:loginName(user),displayName:user.displayName,ownerKey:user.ownerKey,namespace:user.namespace},user.until+300000);
   }
   res.json({version,kind,subject,role,displayName,bookingEnabled,bookingIntent:intent,
    permissions:user.permissions,revision:user.revision,session:{...user.session,token:version}});
  }catch(e){unavailable(res,e)}
 });
 // All workbench links use the same disclosed, same-origin form.
 app.post('/oidc/booking',express.urlencoded({extended:false,limit:'1kb',parameterLimit:3}),async(req,res)=>{
  if(!demoSso)return res.set('Allow','GET').sendStatus(405);
  if(req.get('Origin')!==lp || !req.is('application/x-www-form-urlencoded') ||
     (req.get('Sec-Fetch-Site') && req.get('Sec-Fetch-Site')!=='same-origin'))return res.sendStatus(403);
  if(Object.keys(req.query).length||Object.keys(req.body||{}).length!==2||
     typeof req.body?.view!=='string'||typeof req.body?.intent!=='string')return res.sendStatus(400);
  try{
   const {s,user,uid}=await resolve(req);
   if(!user.bookingEnabled)throw fail(403);
   if(!bookingReady())throw fail(503);
   if(!uid||s.version!==req.body.view||bookingIntent(s.version,uid,user)!==req.body.intent)throw fail(409);
   if(launch)return launch(req,res,uid,user);
   allowFromPortal(res,uid,user);
   res.redirect(303,booking+'/sso/start');
  }catch(e){
   if(integrated&&e.status===401){
    const prior=store.get('booking-view',req.body.view);
    if(prior?.client===client&&prior.intent===req.body.intent)
      return begin(req,res,'/oidc/booking',prior);
   }
   const status=[401,403,409].includes(e.status)?e.status:503;
   return res.status(status).type('html').send(problem(status===403?'暂无订舱权限':status===503?'暂时无法核验身份':'登录或个人资料已更新',
    '请返回当前工作台，刷新后重新进入。','/workbenches','返回工作台'));
  }
 });
 const previewBooking=bookingProbe?.install(app,{issuer,provider,transport:conf[oidc.customFetch],resolve,cookie,booking,fail});
 if(!previewBooking)app.all(['/oidc/booking/callback','/oidc/booking/receipt'],(_req,res)=>
   res.status(410).type('html').send(problem('旧入口已停用','请从工作台重新打开订舱。','/workbenches','返回工作台')));
 app.get('/oidc/booking',async(req,res)=>{
  try{
   if(integrated&&(req.method!=='GET'||Object.keys(req.query).length))throw fail(400);
   const {s,user,uid}=await resolve(req);
   if(!user.bookingEnabled)return res.status(403).type('html').send(problem('暂未开通订舱权限','如需使用海运订舱，请联系管理员开通。'));
   if(launch&&!integrated){
    if(req.get('Sec-Fetch-Site')!=='same-origin'||req.get('Sec-Fetch-Mode')!=='navigate'||Object.keys(req.query).length)throw fail(403);
    return launch(req,res,uid,user);
   }
   // A bookmark has no signed view. It may reuse an existing OIDC grant,
   // but must never mint a first consent on behalf of the user.
   if(previewBooking)return await previewBooking(req,res,{s,user});
   // Booking decides whether it has a valid native login. No identity, token
   // or return URL is attached, and opening the site grants no OIDC consent.
   if(!demoSso)return res.set('Referrer-Policy','no-referrer').redirect(303,booking+'/');
   if(!bookingReady())return res.status(503).type('html').send(problem('暂时无法登录订舱平台','请稍后重试，或使用原订舱账号登录。',booking+'/login','使用原订舱账号登录'));
   res.redirect(303,booking+'/sso/start');
  }catch(e){
   if(e.status===401)return res.redirect(303,'/oidc/start?target=%2Foidc%2Fbooking');
   if(integrated)return res.status([400,403,409].includes(e.status)?e.status:503).type('html')
     .send(problem('暂时无法进入订舱','请返回工作台后重试。','/workbenches','返回工作台'));
   return unavailable(res,e);
  }
 });
 app.use(['/oidc/api','/oidc/forecast','/oidc/manage/users'],async(req,res)=>{
  const manage=req.originalUrl==='/oidc/manage/users';
  if(manage&&!['GET','PUT'].includes(req.method))return res.sendStatus(405);
  const path=manage?'/api/admin/menu-permissions':req.originalUrl.slice('/oidc'.length);
  let raw=path.split('?')[0], clean;
  try{clean=decodeURIComponent(raw)}catch{return res.sendStatus(400)}
  if(!/^\/(api|forecast)\//.test(raw)||/[\x00-\x1f\\;%#?]|\/\/|(?:^|\/)\.{1,2}(?:\/|$)/.test(clean)||/%2f/i.test(raw))
   return res.sendStatus(404);
  const forecast=clean.startsWith('/forecast/');
  const read=['GET','HEAD'].includes(req.method);
  if(forecast&&(!read||!/^\/forecast\/(?:api\/(?:market|rates|research)|health)$/.test(clean)))return res.sendStatus(404);
  if(!read&&(!['POST','PUT','DELETE','PATCH'].includes(req.method)||req.get('Origin')!==lp))return res.sendStatus(403);
  if(/^\/api\/(?:identity|sso|internal|auth\/(?:login|logout)|public\/customers\/login|customer\/logout|customer\/booking\/embed)(\/|$)/i.test(clean))return res.sendStatus(404);
  const headers={};
  const stamps=['x-lp-view','x-auth-token','x-customer-token'].map(k=>req.headers[k]).filter(Boolean);
  if(!req.get('X-LP-View'))return unavailable(res,fail(401));
  try{
   const {s,user}=await resolve(req);
   const customer=user.kind==='customer';
   if(stamps.some(v=>v!==s.version)||req.headers[customer?'x-auth-token':'x-customer-token'])throw fail(409);
   const publicTrack=req.method==="POST"&&/^\/api\/public\/shipments\/(?:track|[a-zA-Z0-9_-]{1,128}\/supplemental-details)$/.test(clean); if((customer&&!publicTrack&&!/^\/api\/customer\//.test(clean))||(!customer&&/^\/api\/customer\//.test(clean))||
     (user.role!=='admin'&&/^\/api\/admin(?:\/|$)/i.test(clean))||
     (forecast&&(!['admin','employee'].includes(user.role)||!user.permissions.includes('forecast')))||
     (/^\/api\/customer\/booking(?:\/|$)/.test(clean)&&!user.bookingEnabled)||
     (/^\/api\/public\/sailing-schedules(?:\/|$)/.test(clean)&&!user.permissions.includes('schedules')))
     return res.status(403).json({code:'FORBIDDEN',message:'当前账号无权访问这个页面'});
   if(!forecast){
    headers[customer?'X-Customer-Token':'X-Auth-Token']=user.session.token;
    headers['X-Forwarded-For']=req.get('X-Real-IP')||'127.0.0.1';
    for(const h of ['accept','content-type','content-length','range','if-match','if-none-match','accept-language','last-event-id','x-request-id'])if(req.headers[h])headers[h]=req.headers[h];
   }
  }catch(e){return unavailable(res,e)}
  const upstream=http.request({hostname:'127.0.0.1',port:forecast&&!externalPilot?18636:backendPort,path,method:req.method,headers,timeout:590000},response=>{
   if(response.statusCode>=300&&response.statusCode<400&&response.statusCode!==304){
    response.resume();return unavailable(res,fail(503));
   }
   for(const h of ['content-type','content-disposition','content-length','content-range','accept-ranges','etag','retry-after'])if(response.headers[h])res.set(h,response.headers[h]);
   res.set('Content-Security-Policy',"default-src 'none'; sandbox");
   res.status(response.statusCode);
   response.pipe(res);
  });
  upstream.on('error',()=>res.headersSent?res.end():unavailable(res,fail(503)));
  upstream.on('timeout',()=>upstream.destroy());
  res.on('close',()=>upstream.destroy());
  req.pipe(upstream);
 });
 setInterval(()=>{for(const map of [txs])for(const [id,t] of map)if(t.until<Date.now())map.delete(id)},30000).unref();

 // Presentation hint for a known LP transaction. Only the callback may authorize a redirect.
 function target(params){
  if(params.client_id!==client)return;
  const tx=txs.get(params.state);
  if(tx?.until>Date.now())return tx.target;
 }
 target.recovery=params=>target(params)&&txs.get(params.state)?.recover;
 target.workstation=workstation;
 return target;
}
