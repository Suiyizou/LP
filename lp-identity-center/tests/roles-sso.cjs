'use strict';
// Local receiver for the booking client's OIDC contract. The callback URL is
// only a value for protocol validation. Nothing listens there or follows it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

require('./lab.cjs').run(async ({root, subjects, state, origin, callback, password, sessions, send, redirect}) => {
  const oidc = await import('openid-client');
  const issuer = origin + '/identity';
  const key = fs.readFileSync(path.join(state, 'booking.key'), 'ascii').trim();
  const client = new oidc.Configuration({
    issuer, authorization_endpoint:issuer + '/auth', token_endpoint:issuer + '/token',
    jwks_uri:issuer + '/jwks', userinfo_endpoint:issuer + '/me',
    id_token_signing_alg_values_supported:['RS256']
  }, 'auto-booking', key, oidc.ClientSecretBasic(key));
  // Isolate back-channel calls from the browser's cookies. lab.send verifies
  // the origin, trusts only the disposable lab setup and never follows 3xx.
  client[oidc.customFetch] = async (url, options) => {
    assert(['/token','/jwks','/me'].some(suffix => url === issuer + suffix));
    const response = await send(url, {
      method:options.method, headers:Object.fromEntries(new Headers(options.headers)),
      data:options.body?.toString()
    });
    return new Response(await response.body(), {status:response.status(), headers:response.headers()});
  };
  oidc.enableNonRepudiationChecks(client);

  const roles = {admin:'管理员', employee:'员工', customer:'客户'};
  const output = path.join(root, 'artifacts', 'roles');
  fs.mkdirSync(output, {recursive:true});
  const browser = await chromium.launch({channel:'chrome', args:[
    '--disable-background-networking','--no-proxy-server','--no-first-run'
  ]});
  const errors = [];
  const actors = [];

  async function open(user) {
    const ctx = await browser.newContext({ignoreHTTPSErrors:true, viewport:{width:1440,height:900},
      locale:'zh-CN', serviceWorkers:'block'});
    await ctx.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) {
        errors.push('non-local request');
        return route.abort();
      }
      if (!route.request().isNavigationRequest()) return route.continue();
      // Check Location before Chrome handles any navigation, including forms.
      const res = await route.fetch({maxRedirects:0});
      if (res.headers().location && new URL(res.headers().location, origin).origin !== origin) {
        errors.push('non-local navigation');
        return route.abort();
      }
      return route.fulfill({response:res});
    });
    const page = await ctx.newPage();
    page.on('pageerror', err => errors.push(err.name));
    page.setDefaultTimeout(8000);
    const request = (target, options = {}) => {
      const url = new URL(target, origin);
      assert.equal(url.origin, origin);
      return ctx.request.fetch(url.href, {...options, maxRedirects:0});
    };
    const snap = async name => {
      assert.equal(new URL(page.url()).origin, origin);
      assert(new URL(page.url()).pathname.startsWith('/identity/'));
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map(image => image.decode()));
        const photo = new Image();
        photo.src = '/identity/vessel';
        await photo.decode();
      });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({path:path.join(output, user.role + '-' + name + '.png'),
        fullPage:true, animations:'disabled'});
    };
    const submit = async () => {
      const [response] = await Promise.all([
        page.waitForNavigation({waitUntil:'load'}), page.locator('button.submit').click()
      ]);
      assert.equal(response.status(), 200);
    };
    const email = user.role + '@example.org';
    const expected = {sub:user.subject, role:user.role, email, email_verified:false};
    return {user, page, request, snap, submit, expected};
  }

  async function identity(actor) {
    const {request, user} = actor;
    const response = await request('/oidc/session');
    assert.equal(response.status(), 200);
    const session = await response.json();
    assert.equal(session.subject, user.subject);
    assert.equal(session.role, user.role);
    assert.equal(session.bookingEnabled, true);
    assert.equal(session.bookingIntent,undefined);
    assert(session.version);
    return session.version;
  }

  async function login(actor) {
    const {page, user, submit, request, expected, snap} = actor;
    await page.goto(origin + '/oidc/start');
    assert.equal(await page.locator('[name=role],select').count(), 0);
    await page.fill('#username', user.username);
    if (user.customer) await page.fill('[name=customerCode]', user.id);
    await snap('login');
    await page.fill('#password', password);
    await submit();
    if(user.role!=='admin'){
      assert(new URL(page.url()).pathname.startsWith('/identity/flow/'));
      assert.equal(await page.inputValue('#email'), '');
      assert(await page.locator('#email').evaluate(field => field.required && field.validity.valueMissing));
      await page.fill('#email', expected.email);
      await snap('email');
      await submit();
    }
    const target = user.customer ? '/customer-workspace/shipments' : '/workbenches';
    assert.equal(new URL(page.url()).pathname, target);
    actor.version = await identity(actor);
    const info = await request('/oidc/userinfo', {headers:{'X-LP-View':actor.version}});
    assert.equal(info.status(), 200);
    const profile = await info.json();
    assert.deepEqual(profile, expected);
    const save = (data, headers={})=>request('/oidc/profile/email',{
      method:'PUT',headers:{Origin:origin, 'X-LP-View':actor.version, ...headers},data});
    const update = {email:'edit-'+expected.email,previousEmail:expected.email};
    assert.equal((await save(update,{Origin:'https://other.invalid'})).status(),403);
    assert.equal((await save(update,{'X-LP-View':'other-session'})).status(),409);
    assert.equal((await save({...update,sub:'internal:1'})).status(),400);
    assert.equal((await save({...update,email:''})).status(),400);
    assert.deepEqual(await (await save(update)).json(),{sub:user.subject,email:update.email,email_verified:false});
    assert.equal((await save(update)).status(),409);
    const changed=await request('/oidc/userinfo',{headers:{'X-LP-View':actor.version}});
    assert.deepEqual(await changed.json(),{...expected,email:update.email});
    assert.equal((await save({email:expected.email,previousEmail:update.email})).status(),200);
    actor.proof = {lpRole:user.lp, lpDestination:target, lpProfile:profile, prefilled:user.role==='admin'};
    if(user.role==='admin'){
      await page.goto(origin+'/identity/profile');
      assert.equal(await page.inputValue('#email'),expected.email);
      await snap('email');
    }
    const entry=await request('/oidc/booking');
    assert.equal(entry.status(),303);
    assert.equal(entry.headers()['referrer-policy'],'no-referrer');
    const launch=redirect(entry);
    if(process.env.LP_BOOKING_PREVIEW==='1'){
      assert.equal(launch.origin,origin);
      assert.equal(launch.pathname,'/identity/auth');
      assert.equal(launch.searchParams.get('client_id'),'lp-booking-preview');
      assert.equal(launch.searchParams.get('scope'),'openid');
      assert.equal(launch.searchParams.get('redirect_uri'),origin+'/oidc/booking/callback');
    }else assert.equal(launch.href,new URL('/',callback).href);
    assert.equal((await request('/oidc/booking',{method:'POST',headers:{Origin:origin},form:{}})).status(),405);
    for(const path of ['/identity/access/booking','/identity/me']){
      assert.equal((await request(path)).status(),401);
      assert.equal((await request(path+'?id='+encodeURIComponent(user.subject))).status(),401);
    }
    actor.proof.bookingEntry=launch.pathname;
  }

  async function bearer(pathname, token, status) {
    const response = await send('/identity/' + pathname, {headers:{Authorization:'Bearer ' + token}});
    assert.equal(response.status(), status);
    if (status === 200) return response.json();
    return response.status();
  }

  async function confirm(actor, url) {
    const {page, user, request, snap, expected} = actor;
    assert.equal(url.origin, origin);
    assert(url.pathname.startsWith('/identity/'));
    assert.equal((await page.goto(url.href)).status(), 200);
    assert.equal(await page.locator('input[type=password], [name=role], select').count(), 0);
    assert.equal(await page.locator('.person span').innerText(), roles[user.role]);
    assert.equal(await page.locator('#lp-username').innerText(),user.username);
    assert.equal(await page.locator('input[name=username], input[name=role]').count(),0);
    assert.equal(await page.locator('#shared-email').innerText(), expected.email);
    assert.equal(await page.locator('#identity-title').innerText(),'用户信息');
    assert.equal(await page.locator('#permission-title').innerText(),'用户权限');
    assert.equal(await page.locator('#permission-name').innerText(),roles[user.role]);
    assert.match(await page.locator('#permission-scope').innerText(),/由 Auto-booking 管理/);
    const allow = page.locator('button.submit[name=decision][value=allow]');
    await allow.waitFor({state:'visible'});
    assert(await page.locator('[name=decision][value=deny]').isVisible());
    await snap('consent');
    if(user.customer){
      await page.setViewportSize({width:390,height:844});
      await snap('mobile');
    }
    const csrf = await page.locator('form:has(button.submit) input[name=csrf]').inputValue();
    assert(csrf);
    let next = redirect(await request(url, {
      method:'POST', headers:{Origin:origin}, form:{csrf, decision:'allow'}
    }));
    // Resume the LP transaction only. The terminal Location is parsed in
    // memory, never routed to a browser page or sent over the network.
    for (let hop = 0; hop < 3 && next.origin === origin; hop++) {
      assert(next.pathname.startsWith('/identity/'));
      next = redirect(await request(next));
    }
    return next;
  }

  async function grant(actor, scope, first = false) {
    const {user, request, expected} = actor;
    const pkceCodeVerifier = oidc.randomPKCECodeVerifier();
    const expectedState = oidc.randomState();
    const expectedNonce = oidc.randomNonce();
    const auth = oidc.buildAuthorizationUrl(client, {
      scope, redirect_uri:callback, response_type:'code', state:expectedState, nonce:expectedNonce,
      code_challenge_method:'S256', code_challenge:await oidc.calculatePKCECodeChallenge(pkceCodeVerifier)
    });
    const next = redirect(await request(auth));
    const destination = first ? await confirm(actor, next) : next;
    assert.equal(destination.origin + destination.pathname, callback);
    const tokenSet = await oidc.authorizationCodeGrant(client, destination, {
      expectedState, expectedNonce, pkceCodeVerifier, idTokenExpected:true
    });
    assert.equal(tokenSet.claims().sub, user.subject);
    const token = tokenSet.access_token;
    const profile = await oidc.fetchUserInfo(client, token, user.subject);
    assert.deepEqual(profile, scope === 'openid' ? {sub:user.subject, role:user.role} : expected);
    const access = await bearer('access/booking', token, 200);
    assert.equal(access.sub, profile.sub);
    assert.equal(access.role, profile.role);
    assert.equal(access.username,user.username);
    assert.equal(access.displayName,{admin:'系统管理员',employee:'周宁',customer:'云谷设备'}[user.role]);
    assert.equal(access.namespace, 'logisticspluscn');
    assert.equal(access.ownerKey, user.owner);
    assert.equal(access.customerId, user.customer ? user.id : null);
    assert(access.expiresIn > 0);
    const label = first ? 'firstConsent' : scope === 'openid' ? 'withoutEmailScope' : 'reusedConsent';
    actor.proof[label] = {scope, idTokenSubject:tokenSet.claims().sub, userInfo:profile,
      bookingAccess:{sub:access.sub, role:access.role, username:access.username, displayName:access.displayName,
        namespace:access.namespace, ownerKey:access.ownerKey, customerId:access.customerId}};
    return token;
  }

  async function logout(actor) {
    const {page, submit, request, proof} = actor;
    await page.goto(issuer + '/logout');
    await submit();
    const session = await request('/oidc/session');
    assert.equal(session.status(), 401);
    proof.afterLogout = {lp:session.status()};
    for (const [scope, token] of actor.tokens) {
      proof.afterLogout[scope] = {userInfo:await bearer('me', token, 401),
        bookingAccess:await bearer('access/booking', token, 401)};
    }
  }

  try {
    for (const role of Object.keys(roles)) {
      const actor = await open(subjects.find(user => user.role === role));
      actors.push(actor);
      await login(actor);
    }
    assert.equal(sessions.size, actors.length);
    for (const actor of actors) {
      const other = actors.find(a => a !== actor);
      const mismatch = await actor.request('/oidc/userinfo', {headers:{'X-LP-View':other.version}});
      assert.equal(mismatch.status(), 409);
      actor.proof.mismatchedLpView = mismatch.status();
      actor.tokens = new Map([['firstConsent', await grant(actor, 'openid email', true)]]);
      for (const scope of ['openid email', 'openid']) {
        actor.tokens.set(scope, await grant(actor, scope));
        assert.equal(await identity(actor), actor.version);
        assert.equal(sessions.size, actors.length);
      }
    }
    for (const [index, actor] of actors.entries()) {
      await logout(actor);
      for (const remaining of actors.slice(index + 1)) {
        assert.equal(await identity(remaining), remaining.version);
        assert.deepEqual(await bearer('me', remaining.tokens.get('openid email'), 200), remaining.expected);
      }
      console.log('PASS', actor.user.role, 'LP, signed ID token, UserInfo, access, scope and logout');
    }
    assert.equal(sessions.size, 0);
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({
      checkedAt:new Date().toISOString(), issuer, browser:browser.version(),
      environment:'Local LP directory fixture, browser login, OIDC test receiver only',
      roles:actors.map(actor => actor.proof)
    }, null, 2) + '\n');
  } catch (error) {
    // Never log browser URLs, credentials, tokens or query strings.
    console.error(error.stack?.match(/roles-sso\.cjs:\d+/)?.[0] || error.name);
    throw error;
  } finally {
    await browser.close();
  }
},{seedAdmin:true,shareUsername:true});
