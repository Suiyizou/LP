'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const crypto=require('node:crypto');
const path=require('node:path');
require('./lab.cjs').run(async ({subjects,state,origin,callback,nonce,password,sessions,send,redirect})=>{
async function form(url, fields) {
  const page = await send(url);
  assert.equal(page.status(), 200);
  const tag = (await page.text()).match(/<input\b[^>]*\bname=["']csrf["'][^>]*>/i)?.[0];
  const csrf = tag?.match(/\bvalue=["']([^"']+)["']/i)?.[1];
  assert(csrf, 'Expected CSRF input');
  return send(url, {method:'POST', headers:{Origin:origin}, form:{csrf,...fields}});
}

async function begin(scope, prompt) {
  const verifier = nonce(), expectedState = nonce();
  const params = new URLSearchParams({
    client_id:'auto-booking', redirect_uri:callback, response_type:'code', scope,
    state:expectedState, nonce:nonce(), code_challenge_method:'S256',
    code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url')
  });
  if(prompt)params.set('prompt',prompt);
  return {next:redirect(await send('/identity/auth?' + params)),expectedState,verifier};
}
async function exchange({next,expectedState,verifier}) {
  assert.equal(next.origin + next.pathname, callback);
  assert(next.searchParams.get('state') === expectedState);
  const code = next.searchParams.get('code');
  assert(code, 'Authorization code missing');
  const secret = fs.readFileSync(path.join(state, 'booking.key'), 'ascii').trim();
  const tokenResponse = await send('/identity/token', {
    method:'POST', headers:{Authorization:'Basic ' + Buffer.from('auto-booking:' + secret).toString('base64')},
    form:{grant_type:'authorization_code', redirect_uri:callback, code, code_verifier:verifier}
  });
  assert.equal(tokenResponse.status(), 200);
  const token = (await tokenResponse.json()).access_token;
  assert(token, 'Expected access token');
  return token;
}

async function login(user, needsEmail){
  const request = await begin('openid email');
  assert(request.next.pathname.startsWith('/identity/flow/'));
  const posted = await form(request.next, {username:user.username, password, customerCode:user.customer ? user.id : ''});
  request.next = redirect(await send(redirect(posted)));
  assert(request.next.pathname.startsWith('/identity/flow/'));
  const html=await (await send(request.next)).text();
  assert.equal(html.includes('id="email"'),needsEmail);
  assert(!html.includes('id="password"'));
  if(needsEmail){
    assert(!html.includes('name="decision"'));
    for(const invalid of [{},{email:''},{email:'foo@localhost'},{decision:'allow'}]){
      const blocked=await form(request.next,invalid);
      assert.equal(blocked.status(),400);
      assert((await blocked.text()).includes('id="email"'));
    }
    const filled=await form(request.next,{email:user.email});
    request.next=redirect(filled);
  }
  return request;
}

async function decision(request,user,allow=true,shareEmail=true){
  const page=await send(request.next);
  assert.equal(page.status(),200);
  const html=await page.text();
  if(shareEmail)assert(html.includes('id="shared-email">'+user.email+'<'));
  else assert(!html.includes('id="shared-email"')&&!html.includes(user.email));
  assert(!html.includes('id="password"'));
  assert(!html.includes('name="role"'));
  // Fields not designated by this interaction cannot set identity or claims.
  const result=await form(request.next,{decision:allow?'allow':'deny',role:'admin',email:'other@example.org'});
  request.next=redirect(await send(redirect(result)));
  if(allow)return exchange(request);
  assert.equal(request.next.origin+request.next.pathname,callback);
  assert.equal(request.next.searchParams.get('state'),request.expectedState);
  assert.equal(request.next.searchParams.get('error'),'access_denied');
  assert(!request.next.searchParams.has('code'));
}

async function read(endpoint, token, status = 200) {
  const response = await send('/identity/' + endpoint, {headers:{Authorization:'Bearer ' + token}});
  assert.equal(response.status(), status, 'Unexpected response from ' + endpoint);
  return status === 200 ? response.json() : undefined;
}
async function verify(user, token, email) {
  const access = await read('access/booking', token);
  const info = await read('me', token);
  assert.deepEqual(info, {sub:user.subject, role:user.role, ...(email ? {email,email_verified:false} : {})});
  assert.equal(access.sub, info.sub);
  assert.equal('username' in access, false, 'No login name without sharing enabled');
  assert.equal(access.role, info.role);
  assert.equal(access.namespace, 'logisticspluscn');
  assert.equal(access.ownerKey, user.owner);
  assert.equal(access.customerId, user.customer ? user.id : null);
  assert(access.expiresIn > 0);
}

async function check(user) {
  user.email='person-'+user.id+'@example.org';
  const first=await login(user,true);
  await decision(first,user,false);
  const silent=await begin('openid email','none');
  assert.equal(silent.next.origin+silent.next.pathname,callback);
  assert.equal(silent.next.searchParams.get('error'),'consent_required');
  assert(!silent.next.searchParams.has('code'));
  const minimal=await decision(await begin('openid'),user,true,false);
  await verify(user,minimal,null);
  const extraScope=await begin('openid email','none');
  assert.equal(extraScope.next.searchParams.get('error'),'consent_required');
  assert(!extraScope.next.searchParams.has('code'));
  const token=await decision(await begin('openid email'), user);
  await verify(user, token, user.email);
  const reduced = await exchange(await begin('openid','none'));
  await verify(user, reduced, null);
  for(const invalid of [{},{email:' '},{email:'broken'}])
    assert.equal((await form('/identity/profile',invalid)).status(),400);
  await verify(user, token, user.email);
  const stale=await begin('openid email','consent');
  const approval=await (await send(stale.next)).text();
  const csrf=approval.match(/name="csrf" value="([^"]+)"/)?.[1];
  assert(csrf);
  user.email='updated-'+user.id+'@example.org';
  assert.equal((await form('/identity/profile',{email:user.email})).status(),303);
  const oldPost=await send(stale.next,{method:'POST',headers:{Origin:origin},form:{csrf,decision:'allow'}});
  assert.equal(oldPost.status(),409);
  await read('access/booking',token,403);
  assert.deepEqual(await read('me',token),{sub:user.subject});
  const refreshed=await decision(await begin('openid email'),user);
  await verify(user,refreshed,user.email);
  user.granted = false;
  user.revision++;
  await read('access/booking', refreshed, 403);
  assert.deepEqual(await read('me', refreshed), {sub:user.subject});
  const noAccess=await begin('openid email');
  assert.equal((await send(noAccess.next)).status(),403);
  user.granted = true;
  user.revision++;
  await read('access/booking',refreshed,403);
  const restored=await decision(await begin('openid email'),user);
  await verify(user,restored,user.email);
  assert.equal((await form('/identity/logout', {})).status(), 303);
  assert.equal(sessions.size, 0);
  for (const bearer of [minimal, token, reduced, refreshed, restored]) {
    for (const endpoint of ['access/booking', 'me']) await read(endpoint, bearer, 401);
  }
  const relogin=await decision(await login(user,false),user);
  await verify(user,relogin,user.email);
  assert.equal((await form('/identity/logout', {})).status(),303);
  assert.equal(sessions.size,0);
  console.log('PASS',user.lp,'->',user.role,'| required mail, cancel, SSO, scope, stale consent, revoke, restore, logout, saved profile');
}


for (const user of subjects) await check(user);
});
