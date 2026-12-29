import http from 'node:http';
import https from 'node:https';
import {problem} from './ui.mjs';
import {sharedAdminAccess} from './booking-access.mjs';

// Runs on the Booking virtual host only. The RP's cookie stays on this host.
// The store indexes it by HMAC, never by its plaintext value. Only a successful
// response from the fixed RP to a live OP code can establish a binding.
const SID='__Host-ab-lp-session', NATIVE='ab_session';
const opaque=/^[a-zA-Z0-9_-]{43}$/;
const clear={path:'/',httpOnly:true,secure:true,sameSite:'lax'};
const hop=['connection','keep-alive','transfer-encoding','upgrade','te','trailer','proxy-authorization','proxy-authenticate'];
function headers(input) {
  const out={...input};
  for(const k of [...hop,...(input.connection||'').toLowerCase().split(/,\s*/)])delete out[k];
  return out;
}

export function bookingGateway({booking,issuer,provider,store,port,ca,fail,live,limitAdmins=false}) {
  const host=new URL(booking).host;
  // The lab uses a pinned local CA. The deployment variant terminates TLS
  // at the trusted frontend and connects ONLY to the private loopback RP.
  const transport=ca?https:http;
  // Retire idle connections before the default five-second Uvicorn timeout.
  // Avoid opening a fresh TLS connection for each of the dashboard assets.
  const agent=new transport.Agent({keepAlive:true,timeout:2200,maxFreeSockets:8});
  function rememberStart(r,portal){
    if(r.statusCode!==303||!r.headers.location)throw fail(503);
    const url=new URL(r.headers.location),p=url.searchParams;
    if(url.origin+url.pathname!==issuer+'/auth'||p.get('client_id')!=='auto-booking'||
       p.get('redirect_uri')!==booking+'/sso/callback'||p.get('code_challenge_method')!=='S256'||
       !['state','nonce','code_challenge'].every(k=>opaque.test(p.get(k))))throw fail(503);
    store.set('booking-origin',p.get('state'),{portal,nonce:p.get('nonce'),challenge:p.get('code_challenge')},
      Date.now()+300000);
    return p;
  }
  function upstream(req,path,probe=false) {
    const h=headers(req.headers);
    for(const key of Object.keys(h))if(/^(?:forwarded$|x-forwarded-|x-original-|x-rewrite-|proxy-)/.test(key))delete h[key];
    h.host=host;
    h['x-forwarded-proto']='https';
    delete h.referer;
    if(probe){delete h['content-length'];delete h['if-none-match'];delete h['if-modified-since']}
    return new Promise((resolve,reject)=>{
      const request=transport.request({host:'127.0.0.1',port,ca,agent,method:probe?'GET':req.method,
        path,headers:h,timeout:path.startsWith('/sso/')?35000:probe?7000:590000},resolve);
      request.on('timeout',()=>request.destroy()).on('error',e=>{
        if(ca)console.warn('RP transport unavailable',e.code);
        reject(fail(503));
      });
      req.once('aborted',()=>request.destroy());
      if(probe)request.end();else req.pipe(request);
    });
  }
  function stop(res,status) {
    if(status===401||status===403)res.clearCookie(SID,clear);
    return res.status(status).type('html').send(problem(
      status===503?'暂时无法核验订舱身份':'本次订舱登录已失效',
      '请返回当前工作台重新打开订舱，或使用独立账号登录。','/login','返回订舱登录页'));
  }
  function forward(res,r) {
    const h=headers(r.headers);
    if(h['set-cookie']) {
      h['set-cookie']=[].concat(res.getHeader('set-cookie')||[],h['set-cookie']);
    }
    h['cache-control']='private, no-store';
    h['referrer-policy']='no-referrer';
    res.writeHead(r.statusCode,h);
    r.on('error',()=>res.destroy()).pipe(res);
    res.once('close',()=>{if(!r.complete)r.destroy()});
  }
  async function dispatch(req,res) {
    const path=req.path, get=req.method==='GET';
    if(!/^\/(?!\/)/.test(req.url)||/[\\\r\n]/.test(req.url))throw fail(400);
    if(get&&req.url==='/_lp/failed')return stop(res,409);
    if(get&&req.url==='/_lp/unavailable')return stop(res,503);
    const cookies=(req.headers.cookie||'').split(/;\s*/);
    const values=cookies.filter(c=>c.startsWith(SID+'=')).map(c=>c.slice(SID.length+1));
    if(values.length>1||(values.length&&!opaque.test(values[0])))return stop(res,401);
    const sid=values[0], binding=sid&&store.get('booking-sid',sid);
    // Do not forward ambiguous spellings of the RP cookie, or let an
    // independent account become a fallback during a federated request.
    const pending=path.startsWith('/_lp/')||path==='/sso/start'||path==='/sso/callback';
    req.headers.cookie=cookies.filter(c=>c&&(!c.includes(SID)||c===SID+'='+sid)&&
      (!(pending||sid)||!c.startsWith(NATIVE+'='))).join('; ');
    if(path.startsWith('/_lp/')) {
      const id=get&&!req.url.includes('?')&&/^\/_lp\/enter\/([\w-]{43})$/.exec(path)?.[1];
      const entry=id&&store.get('handoff',id);
      if(!entry||!store.del('handoff',id))throw fail(409);
      const u=await live(entry);
      if(binding?.uid===entry.uid&&binding.subject===u.subject&&binding.key===u.key&&
          await live(binding,u).catch(e=>{if(e.status===503)throw e;return false})) {
        // Check the original server too. Its session_version, enabled status,
        // local logout and expiry are authoritative even for a known SID.
        const r=await upstream(req,'/',true);
        r.resume();
        if(r.statusCode===200)return res.redirect(303,'/');
        if(r.statusCode!==303||r.headers.location!=='/login')throw fail(503);
      }
      const r=await upstream(req,'/sso/start');
      try {
        const p=rememberStart(r,true);
        // State comes from the unmodified RP. This record only authorizes the
        // exact transaction if the browser also presents the same OP session.
        store.set('booking-state',p.get('state'),{...entry,nonce:p.get('nonce'),challenge:p.get('code_challenge')},
          Math.min(u.until,Date.now()+30000));
      } catch(e){r.resume();throw e}
      if(sid)store.del('booking-sid',sid);
      res.clearCookie(NATIVE,clear);
      return forward(res,r);
    }
    const callback=get&&path==='/sso/callback';
    const start=get&&path==='/sso/start';
    const localLogin=path==='/login'||path==='/change-password';
    const publicPath=localLogin||start||callback||path==='/healthz'||path.startsWith('/static/');
    if(!publicPath&&sid) {
      if(!binding)throw fail(401);
      const actor=await live(binding);
      if(limitAdmins&&actor.role==='admin'&&!sharedAdminAccess(path)){
        return res.status(403).type('html').send(problem('该功能暂未开放',
          '为保护不同平台的业务资料，统一登录的管理员暂时无法访问共享管理和订单页面。','/','返回订舱首页'));
      }
    }
    // Public paths do not need the LP cookie except for RP session cleanup.
    if(publicPath&&!start&&!callback&&!localLogin)
      req.headers.cookie=cookies.filter(c=>!c.includes(SID)&&!c.includes(NATIVE)).join('; ');
    let code;
    if(callback&&typeof req.query.code==='string'&&req.query.code.length<=512)
      code=await provider.AuthorizationCode.find(req.query.code);
    const r=await upstream(req,req.url);
    try{
      const set=r.headers['set-cookie']||[];
      const line=set.find(c=>c.startsWith(SID+'='));
      const issued=line?.split(';',1)[0].slice(SID.length+1).replace(/^""$/,'');
      if(issued) {
        if(!callback||r.statusCode!==303||r.headers.location!=='/'||!opaque.test(issued)||
           !code?.isValid||code.clientId!=='auto-booking'||code.redirectUri!==booking+'/sso/callback')throw fail(409);
        const record={uid:code.sessionUid,subject:code.accountId,grantId:code.grantId};
        const user=await live(record);
        const age=Number(/;\s*Max-Age=(\d+)/i.exec(line)?.[1]);
        if(!Number.isSafeInteger(age)||age<=0||age>21600)throw fail(503);
        store.set('booking-sid',issued,{...record,key:user.key},Math.min(user.until,Date.now()+age*1000));
      }
      if(sid&&issued!==undefined)store.del('booking-sid',sid);
      if(start&&r.statusCode===303){
        rememberStart(r,false);
        res.clearCookie(NATIVE,clear);
      }
      if(callback&&!issued) {
        r.resume();
        // A failed, late callback must never replace a newer tab's session.
        return res.redirect(303,'/_lp/failed');
      }
      return forward(res,r);
    }catch(e){r.resume();throw e}
  }
  return async (req,res,next)=>{
    if(req.headers.host!==host)return next();
    res.set({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'});
    try{await dispatch(req,res)}
    catch(e){
      if(res.headersSent)return res.destroy();
      if(ca&&(!e.status||e.status===503))console.warn('Gateway unavailable',e.name,
        e.stack?.match(/(?:gateway|server|directory)\.mjs:\d+/)?.[0]);
      if(req.path==='/sso/callback')return res.redirect(303,e.status<500?'/_lp/failed':'/_lp/unavailable');
      const transaction=req.path.startsWith('/_lp/')||req.path==='/sso/callback';
      return stop(res,transaction&&[401,403].includes(e.status)?409:[400,401,403,409].includes(e.status)?e.status:503);
    }
  };
}
