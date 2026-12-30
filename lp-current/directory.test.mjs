import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createDirectory } from './center/directory.mjs';

const token = 'j'.repeat(43);
const expiresAt = new Date(Date.now() + 3600000).toISOString();
const actor = { id: 7, username: 'staff', displayName: 'Office user', status: 'ACTIVE', role: 'BUSINESS', partyRole: 'AGENT' };
const customer = { id: 'org-1', username: 'buyer', displayName: 'Enterprise', status: 'ACTIVE', partyRole: 'SHIPPER',
  scopeCustomerId: 'org-1', scopeCustomerDisplayName: 'Enterprise', scopeCustomerPartyRole: 'SHIPPER' };
const login = { username: actor.username, password: ' test-only ', deviceName: 'LP site', deviceId: 'test-device', ip: '192.0.2.10' };
const buyer = { ...login, username: customer.username, accountType: 'customer' };
const req = prior => ({ prior, kind: prior.kind, token: prior.session.token });
const fail = (p,status) => assert.rejects(p, err => err.status === status && err.message === 'Identity service unavailable');
const defaults = {
  '/api/auth/login': { user: actor, token, expiresAt, deviceLimit: 5 },
  '/api/auth/me': actor, '/api/auth/logout': { ok:true },
  '/api/public/customers/login': { customer, token, expiresAt },
  '/api/customer/announcements/today': { audience:'CUSTOMER',items:[] },
  '/api/customer/logout': { loggedOut:true }
};
async function mock(t, overrides = {}) {
  const calls=[], emails=new Map(), replies=structuredClone(defaults);
  const server=createServer(async (request, response)=>{
    let raw='';
    for await(const chunk of request)raw+=chunk;
    calls.push({url:request.url, method:request.method, headers:request.headers, body:raw?JSON.parse(raw):null});
    const data=replies[request.url] || { errorStatus:404 };
    if(data.redirect){
      response.writeHead(307, {Location:data.redirect}); response.end(); return;
    }
    response.writeHead(data.errorStatus || 200, {'Content-Type':data.contentType || 'application/json;charset=UTF-8'});
    response.end(data.raw || JSON.stringify(data));
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();server.close()});
  const base='http://127.0.0.1:'+server.address().port+'/api';
  const service=createDirectory({allowAgent:true,base,readEmail:async key=>emails.get(key),
    writeEmail:async(key,value)=>value?emails.set(key,value):emails.delete(key), ...overrides});
  return { calls, emails, replies, service };
}

for(const [role,mapped] of [['ADMIN','admin'],['BUSINESS','employee'],['OVERSEA_AGENT','employee']]){
 test('Internal profile with '+role+' retains server role only', async t=>{
   const {service,replies,calls}=await mock(t);
   replies['/api/auth/login'].user={...actor,role,contactEmail:'enterprise@example.test'};
   replies['/api/auth/me']={...actor,role,displayName:'Updated'};
   const u=await service('login',{...login,role:'admin',customerCode:'',email:'forged@example.test'});
   assert.equal(u.subject,'internal:7');assert.equal(u.role,mapped);assert.equal(u.kind,'internal');
   assert.equal(u.bookingEnabled,false);assert.equal(u.ownerKey,null);assert.equal(u.email,null);
   assert.equal(u.session.user.contactEmail,undefined);assert.equal(u.session.user.role,role);
   assert.equal(calls[0].url,'/api/auth/login');assert.equal(calls[0].headers['x-forwarded-for'],login.ip);
   assert.deepEqual(calls[0].body,{username:actor.username,password:login.password,deviceId:login.deviceId,deviceName:login.deviceName});
   const checked=await service('check',{...req(u),ip:login.ip});assert.equal(checked.displayName,'Updated');
   assert.equal(calls[1].headers['x-forwarded-for'],login.ip);
   assert.equal(checked.session.token,u.session.token);
   await service('logout',req(checked));
   assert.deepEqual(calls.map(c=>c.method+' '+c.url),['POST /api/auth/login','GET /api/auth/me','POST /api/auth/logout']);
   for(const c of calls.slice(1)){assert.equal(c.headers['x-auth-token'],token);assert.equal(c.headers['x-customer-token'],undefined)}
 });
}
for(const party of ['SHIPPER','CONSIGNEE']){
 test('Customer '+party+' is authenticated by password with own scope only', async t=>{
   const {service,replies,calls}=await mock(t);
   replies['/api/public/customers/login'].customer={...customer,partyRole:party,scopeCustomerPartyRole:party};
   const u=await service('login',buyer);
   assert.equal(u.kind,'customer');assert.equal(u.role,'customer');assert.equal(u.subject,'customer:org-1');
   assert.equal(u.customerId,'org-1');assert.equal(u.bookingEnabled,false);
   assert.deepEqual(calls[0].body,{username:buyer.username,password:login.password});
   assert.equal(calls[0].headers['x-forwarded-for'],login.ip);
   const checked=await service('check',req(u));
   assert.deepEqual(checked.session.customer,u.session.customer);
   assert.equal((await service('logout',req(checked))),null);
   assert.deepEqual(calls.map(c=>c.method+' '+c.url),['POST /api/public/customers/login','GET /api/customer/announcements/today','POST /api/customer/logout']);
   for(const c of calls.slice(1)){assert.equal(c.headers['x-customer-token'],token);assert.equal(c.headers['x-auth-token'],undefined)}
 });
}
test('Customer and internal login failures never fall back to the other realm',async t=>{
 const {service,replies,calls}=await mock(t);
 replies['/api/public/customers/login']={errorStatus:401};
 replies['/api/auth/login']={errorStatus:429};
 await fail(service('login',buyer),401);await fail(service('login',login),429);
 assert.deepEqual(calls.map(c=>c.url),['/api/public/customers/login','/api/auth/login']);
});
test('Reject malformed credentials and proxy IP before sending anything', async t=>{
 const {service,calls}=await mock(t);
 for (const input of [{accountType:'manager'},{accountType:['customer']},{accountType:'internal',customerCode:'test-code'},{customerCode:[]},{customerCode:'x'},{ip:'a, b'},{username:' '},{deviceId:''},{password:''}])
   await fail(service('login',{...login,...input}),400);
 assert.equal(calls.length,0);
});
test('Reject inactive, malformed and unrecognized internal accounts and release upstream slot',async t=>{
 const {service,replies,calls}=await mock(t);
 for(const input of [{id:0},{role:'UNKNOWN'},{role:'constructor'},{status:'DISABLED'},{username:'unrelated'}]){
  replies['/api/auth/login'].user={...actor,...input};
  await fail(service('login',login),403);
  assert.equal(calls.at(-1).url,'/api/auth/logout');
 }
});
test('Reject cross-company scopes, unscoped customer agents, and unexpected customer categories',async t=>{
 const {service,replies,calls}=await mock(t);
 for (const input of [{scopeCustomerId:'other'},{scopeCustomerId:null},{scopeCustomerPartyRole:'CONSIGNEE'},
    {partyRole:'OVERSEA_AGENT',scopeCustomerId:null},{partyRole:'UNKNOWN'},{status:'DISABLED'}]){
  replies['/api/public/customers/login'].customer={...customer,...input};
  await fail(service('login',buyer),403);
  assert.equal(calls.at(-1).url,'/api/customer/logout');
 }
});
test('Email writes require live matching sessions and never accept caller authority',async t=>{
 const {service,replies,emails}=await mock(t);
 const u=await service('login',login), c=await service('login',buyer);
 await fail(service('email',{...req(c),subject:u.subject,email:'buyer@example.test'}),400);
 await fail(service('email',{...req(c),emailVerified:true,email:'buyer@example.test'}),400);
 await fail(service('email',{...req(c),token:'a'.repeat(43),email:'buyer@example.test'}),401);
 await fail(service('email',{...req(c),kind:'internal',email:'buyer@example.test'}),401);
 assert.equal(emails.size,0);
 const saved=await service('email',{...req(c),email:' buyer+test@example.test '});
 assert.equal(saved.email,'buyer+test@example.test');assert.equal(saved.emailVerified,false);
 assert.equal((await service('check',req(c))).email,saved.email);
 assert.equal((await service('check',req(u))).email,null);
 await fail(service('email',{...req(c),email:''}),400);
 assert.equal((await service('check',req(c))).email,saved.email);
 assert.equal(emails.size,1);
 replies['/api/customer/announcements/today']={errorStatus:401};
 await fail(service('email',{...req(c),email:'buyer@example.test'}),401);
 replies['/api/auth/me']={...actor,role:'ADMIN'};
 await fail(service('email',{...req(u),email:'buyer@example.test'}),401);
 assert.equal(emails.size,1);
 assert.equal(emails.get(c.subject),saved.email);
});
test('Malformed, multiline, and overlength addresses are rejected before storage',async t=>{
 const {service,emails}=await mock(t);const u=await service('login',login);
 for(const email of [undefined,null,{},'a@b','@x.com','a@example.test\n','a@@example.test','a..b@example.test',
   'a@example-.test','a@example..test','x@y .test','hello<>@example.test','a'.repeat(255)+'@example.test']){
  await fail(service('email',{...req(u),email}),400);
 }
 assert.equal(emails.size,0);
});
test('Refuse stale or missing bindings, framework failures and malformed responses',async t=>{
 const {service,replies}=await mock(t);
 const c=await service('login',buyer);
 for(const prior of [null,{...c,ended:true},{...c,customerId:'other'},{...c,subject:'customer:other'},
  {...c,session:{...c.session,expiresAt:'2000-01-01T00:00:00Z'}}])
   await fail(service('check',{...req(c),prior}),401);
 replies['/api/customer/announcements/today']={audience:'EMPLOYEE',items:[]};
 await fail(service('check',req(c)),503);
 for(const data of [{errorStatus:500},{contentType:'text/html'},{raw:'not JSON'},{token:'bad'}]){
   replies['/api/auth/login']=data;await fail(service('login',login),503);
 }
 await fail(service('password',login),403);
});
test('No credential forwarding on HTTP redirects and no sensitive exception propagation',async t=>{
 const {service,replies,calls}=await mock(t);
 replies['/api/auth/login']={redirect:'/should-not-see-request'};
 await fail(service('login',login),503);
 assert.equal(calls.length,1);
});
test('Profile store failures release the device slot and suppress messages from the store',async t=>{
 const {service,calls}=await mock(t,{readEmail:()=>{throw Error('sensitive')}});await fail(service('login',login),503);
 assert.equal(calls.at(-1).url,'/api/auth/logout');
});
test('Only the designated local API route is accepted as a directory',()=>{
 for(const base of ['malformed','https://example.test/api','http://127.0.0.1:8000/api?other=foo','http://127.0.0.1:8000/not-api'])
   assert.throws(()=>createDirectory({allowAgent:true,base,readEmail(){},writeEmail(){}}),{status:503});
});

test('Reject changes from overseas agent to sales staff within the same employee login',async t=>{
 const {service,replies}=await mock(t);
 replies['/api/auth/login'].user={...actor,role:'OVERSEA_AGENT'};
 const active=await service('login',login);
 assert.equal(active.role,'employee');
 assert.equal(active.session.user.role,'OVERSEA_AGENT');
 replies['/api/auth/me']=actor;
 await fail(service('check',req(active)),401);
});

test('Legacy customer form still selects customer only and forwards the supplied code',async t=>{
 const {service,calls}=await mock(t)
 const prior=await service('login',{...login,username:customer.username,customerCode:' TEST-ONLY '})
 assert.equal(prior.kind,'customer')
 assert.equal(calls[0].url,'/api/public/customers/login')
 assert.equal(calls[0].body.customerCode,'TEST-ONLY')
})
test('Identical usernames go only to the selected directory even on denial',async t=>{
 const {service,replies,calls}=await mock(t)
 for (const url of ['/api/public/customers/login','/api/auth/login'])replies[url]={errorStatus:401}
 for(const accountType of ['customer','internal'])await fail(service('login',{...login,accountType}),401)
 assert.deepEqual(calls.map(c=>c.url),['/api/public/customers/login','/api/auth/login'])
})
