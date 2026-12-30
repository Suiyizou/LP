import { isIP } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

// Adapter for the LP deployment whose authentication endpoints predate
// enterprise members. No access to the application DB or password hashes.
const roles = new Map([['ADMIN', 'admin'], ['BUSINESS', 'employee'], ['OVERSEA_AGENT', 'employee']]);
const namespace = 'logisticspluscn';
const fail = status => Object.assign(new Error('Identity service unavailable'), { status });
const text = value => typeof value === 'string' && !!value.trim() && !/[\p{Cc}]/u.test(value);
const validToken = token => typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);

// The legacy directory cleans expired sessions on each read. Concurrent
// cleanups can briefly contend for the same row. Retry a 500 just once,
// using the original deadline. Never retry credentials, denials or writes.
export async function directoryRead(url, headers) {
  const deadline=Date.now()+4500;
  const left=()=>deadline-Date.now();
  const attempt=async()=>{
    const ms=left();
    if(ms<1)throw Object.assign(new Error('Directory read timed out'),{name:'TimeoutError'});
    return fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(ms)});
  };
  for(let n=0;;n++){
    let response;
    try{response=await attempt()}
    catch(error){
      if(n>=1||left()<250)throw error;
      await delay(40,undefined,{signal:AbortSignal.timeout(Math.max(1,left()))});
      continue;
    }
    if(![500,502,503,504].includes(response.status))return response;
    await response.body?.cancel().catch(()=>{});
    if(n>=1||left()<250)return response;
    await delay(40,undefined,{signal:AbortSignal.timeout(Math.max(1,left()))});
  }
}

// Legacy accounts may need to complete their profile after authenticating.
// Only a personal address saved for this subject can populate the claim.
export function profileEmail(value) {
  if (typeof value !== 'string' || /\p{C}/u.test(value)) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 254) return null;
  const [local, domain, ...more] = trimmed.split('@');
  if (more.length || !local || local.length > 64 || /[^\x21-\x7e]|[<>",:;()[\]\\]/.test(local) ||
      local.startsWith('.') || local.endsWith('.') || local.includes('..') ||
      !domain?.includes('.') || !domain.split('.').every(part =>
        /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))) return null;
  return local + '@' + domain.toLowerCase();
}

export function normalizeEmail(value) {
  const email = profileEmail(value);
  if (!email) throw fail(400);
  return email;
}

// Always derive the visible LP login from the authenticated directory record.
// Customer display names can be company names, and a login may differ from email.
export function loginName(user) {
  const row = user.kind === 'customer' ? user.session.customer : user.session.user;
  if (!text(row?.username)) throw fail(403);
  return row.username;
}

function identify(kind, session, allowAgent=false) {
  const internal = kind === 'internal';
  const u = internal ? session.user : session.customer;
  if (!u || u.status !== 'ACTIVE' || !text(u.username) || !text(u.displayName)) throw fail(403);
  if (internal && u.role==='OVERSEA_AGENT' && !allowAgent) throw fail(403);
  const role = internal ? roles.get(u.role) : 'customer';
  if (internal) {
    if (!role || !Number.isSafeInteger(u.id) || u.id < 1) throw fail(403);
  } else {
    if (kind !== 'customer' || !['SHIPPER', 'CONSIGNEE'].includes(u.partyRole) ||
        typeof u.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(u.id) ||
        u.scopeCustomerId !== u.id || u.scopeCustomerPartyRole !== u.partyRole) throw fail(403);
  }
  // Keep only the public fields of this version of LP's login contract.
  const { id, username, displayName, partyRole, status } = u;
  const common = { id, username, displayName, partyRole, status };
  const safe = { token: session.token, expiresAt: session.expiresAt };
  if (internal) {
    safe.user = { ...common, role: u.role };
    safe.deviceLimit = session.deviceLimit;
  } else {
    safe.customer = { ...common, scopeCustomerId: id, scopeCustomerPartyRole: partyRole,
      scopeCustomerDisplayName: u.scopeCustomerDisplayName || displayName };
  }
  return { kind, subject: kind + ':' + id, role, displayName, session: safe, namespace,
    mustChange: false, bookingEnabled: false, customerId: internal ? null : id,
    ownerKey: null, email: null, emailVerified: false };
}

export function createDirectory({ base, readEmail, writeEmail, mapIdentity = x => x, allowWorkbench=false, allowAgent=false }) {
  let api;
  try { api = new URL(base); } catch { throw fail(503); }
  if (api.protocol !== 'http:' || api.hostname !== '127.0.0.1' || api.username || api.password ||
      api.search || api.hash || !/^\/api\/?$/.test(api.pathname) ||
      typeof readEmail !== 'function' || typeof writeEmail !== 'function') throw fail(503);
  const endpoint = api.origin + '/api';
  async function call(path, method, headers, data) {
    let response;
    try {
      response = method==='GET' ? await directoryRead(endpoint+path,{Accept:'application/json',...headers}) : await fetch(endpoint + path, {
        method, headers: { Accept: 'application/json', ...headers,
          ...(data ? { 'Content-Type': 'application/json' } : {}) },
        body: data ? JSON.stringify(data) : undefined,
        redirect: 'error', signal: AbortSignal.timeout(4500),
      });
    } catch (e) {
      if (process.env.LP_TEST_ONLY==='1') console.warn('Directory unavailable',api.port,e.cause?.code||e.name);
      throw fail(503);
    }
    if (response.status !== 200 || !/^application\/json\b/i.test(response.headers.get('content-type') || '')) {
      await response.body?.cancel().catch(() => {});
      const code = response.status;
      if (process.env.LP_TEST_ONLY==='1' && code>=500) console.warn('Directory returned',api.port,code);
      throw fail([400, 401, 403, 422, 429].includes(code) ? code : 503);
    }
    try {
      const value = await response.json();
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw fail(503);
      return value;
    } catch { throw fail(503); }
  }
  const logout = (kind, headers) => call(kind === 'customer' ? '/customer/logout' : '/auth/logout', 'POST', headers);
  const sessionHeaders = (kind, token, ip) => ({
    [kind === 'customer' ? 'X-Customer-Token' : 'X-Auth-Token']: token,
    ...(ip ? { 'X-Forwarded-For': ip } : {}),
  });
  async function profile(identity, update) {
    try {
      if (update !== undefined) await writeEmail(identity.subject, update);
      identity.email = profileEmail(await readEmail(identity.subject));
      if (update !== undefined && identity.email !== update) throw fail(503);
      return identity;
    } catch { throw fail(503); }
  }
  return async (path, body) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail(400);
    const { ip } = body;
    if (ip != null && (typeof ip !== 'string' || !isIP(ip))) throw fail(400);
    // The original Drewes workstation has a directory session, not an OIDC
    // session. Resolve it at the issuing directory. /me does not return its
    // expiry, so use a local upper bound and recheck /me on every use.
    if (path === 'workbench' && allowWorkbench) {
      if (!validToken(body.token)) throw fail(401);
      const user = await call('/auth/me','GET',sessionHeaders('internal',body.token,ip));
      const expiresAt = new Date(Date.now()+21600000).toISOString();
      return profile(mapIdentity(identify('internal',{user,token:body.token,expiresAt})));
    }
    if (path === 'login') {
      const { username, password, deviceName, deviceId, customerCode, accountType } = body;
      if (!text(username) || !text(password) || (customerCode != null && typeof customerCode !== 'string')) throw fail(400);
      const code = customerCode?.trim() || '';
      // Account type selects exactly one directory. Roles and scope come only from that directory.
      const kind = accountType === undefined ? (code ? 'customer' : 'internal') : accountType;
      if (!['customer','internal'].includes(kind) ||
          (code && (kind !== 'customer' || code.length < 4 || !text(code))) ||
          (kind === 'internal' && (!text(deviceId) || deviceId.length > 128))) throw fail(400);
      const credentials = { username: username.trim(), password };
      const result = await call(kind === 'customer' ? '/public/customers/login' : '/auth/login', 'POST',
        ip ? { 'X-Forwarded-For': ip } : {},
        kind === 'internal' ? { ...credentials, deviceId, deviceName } :
          code ? { ...credentials, customerCode: code } : credentials);
      if (!validToken(result.token)) throw fail(503);
      try {
        if (typeof result.expiresAt !== 'string' || !(Date.parse(result.expiresAt) > Date.now())) throw fail(401);
        const identity = mapIdentity(identify(kind, result, allowAgent));
        if ((identity.session.user || identity.session.customer).username.toLowerCase() !==
            credentials.username.toLowerCase()) throw fail(403);
        return await profile(identity);
      } catch (error) {
        // Release any upstream device slot if the OP cannot finish login.
        await logout(kind, sessionHeaders(kind, result.token, ip)).catch(() => {});
        throw error;
      }
    }
    if (!['check', 'email', 'logout'].includes(path)) throw fail(403);
    const { kind, token, prior } = body;
    if (!['internal', 'customer'].includes(kind) || !validToken(token) ||
        prior?.kind !== kind || prior.session?.token !== token) throw fail(401);
    const headers = sessionHeaders(kind, token, ip);
    if (path === 'logout') {
      await logout(kind, headers);
      return null;
    }
    if (prior.ended || !(Date.parse(prior.session.expiresAt) > Date.now())) throw fail(401);
    const session = { ...prior.session };
    if (kind === 'internal') {
      session.user = await call('/auth/me', 'GET', headers);
    } else {
      // This LP version has no customer /me. CustomerAuthInterceptor validates
      // token, active account, customer scope and expiry on this read-only GET.
      // Recover only the profile bound to that exact server-held login token.
      const data = await call('/customer/announcements/today', 'GET', headers);
      if (data.audience !== 'CUSTOMER' || !Array.isArray(data.items)) throw fail(503);
    }
    const identity = mapIdentity(identify(kind, session, allowAgent));
    if (prior.ended || identity.subject !== prior.subject || identity.role !== prior.role ||
        (kind === 'internal' && identity.session.user.role !== prior.session.user.role) ||
        identity.namespace !== prior.namespace || identity.customerId !== prior.customerId) throw fail(401);
    if (path === 'email' && Object.keys(body).some(key => !['kind', 'token', 'prior', 'email', 'ip'].includes(key)))
      throw fail(400);
    return profile(identity, path === 'email' ? normalizeEmail(body.email) : undefined);
  };
}
