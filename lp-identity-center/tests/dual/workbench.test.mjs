import assert from 'node:assert/strict';
import {test} from 'node:test';
import {installWorkbench} from '../../workbench.mjs';

// Only exercise the installed handlers. No real account, network, provider or persistent store.
const lp='https://workbench.example.test', issuer='https://center.example.test/identity';
const name='__Secure-lp_app', link='__Secure-dws_booking', token='t'.repeat(43);
const fail=status=>Object.assign(new Error('Check refused'),{status});
const browser=()=>({app:new Map(),op:new Map()});
const headers={
  origin:lp,'sec-fetch-site':'same-origin','x-booking-entry':'workbench',
  'content-type':'application/json','x-auth-token':token
};
function request(jar,options={}) {
  const fields={...headers,...options.headers};
  return {jar:new Map(jar),query:options.query||{},body:options.body,originalUrl:options.url,
    get:key=>fields[key.toLowerCase()],is:type=>fields['content-type']===type};
}
function response(jar) {
  return {
    statusCode:200, cookies:[],
    status(code){this.statusCode=code;return this},
    json(body){this.body=body;return this},
    redirect(code,url){this.statusCode=code;this.location=url;return this},
    cookie(key,value,options){this.cookies.push({key,options});jar.set(key,value);return this},
    clearCookie(key){jar.delete(key);return this}
  };
}
function fixture(t) {
  let clock=1_800_000_000_000, serial=0;
  t.mock.method(Date,'now',()=>clock);
  const random=()=>String(++serial).padStart(43,'v');
  const txs=new Map(), links=new Map(), routes=new Map(), launches=[];
  const app={post:(path,fn)=>routes.set('POST '+path,fn), get:(path,fn)=>routes.set('GET '+path,fn)};
  const config={ready:true,patch:{},reads:0};
  function user() {
    return {
      kind:'internal', source:'drewes', directorySubject:'internal:9',
      subject:'internal:8000000000000000009', role:'admin', revision:4,
      namespace:'logisticspluscn', ownerKey:null, permissions:['booking'],
      displayName:'测试管理员', email:'pilot@example.test', bookingEnabled:true, workstation:true,
      session:{token,user:{id:9,username:'local-fixture',role:'ADMIN',status:'ACTIVE'}},
      until:Date.now()+3_600_000, ...config.patch
    };
  }
  const bridge=installWorkbench({
    app,issuer,lp,name,txs,random,fail,cookie:(req,key)=>req.jar.get(key),
    bookingReady:()=>config.ready, loginName:u=>u.session.user.username,
    async resolveNative(value) {
      config.reads++;
      assert.equal(value,token);
      if(config.error)throw fail(config.error);
      return user();
    },
    async resolveLink(id){return links.get(id)},
    launch(req,res,uid,actor){
      launches.push({uid,actor});
      res.redirect(303,'https://booking.example.test/');
    },
    begin(req,res,target,recover,native){
      // Mirror the portal's transaction fields, including its original, immutable disclosure.
      const state=random(), tag=random();
      native.request='/identity/auth?client_id=drewes-portal&state='+state;
      txs.set(state,{target,recover,native,tag,old:req.jar.get(name),until:Date.now()+120_000});
      res.cookie('__Secure-lp_tx_'+state,tag,{path:'/oidc'}).redirect(303,new URL(issuer).origin+native.request);
    }
  });
  t.after(()=>bridge.close());
  const client=browser();
  async function check(options={},b=client) {
    const res=response(b.app);
    await routes.get('POST /oidc/workbench/check')(request(b.app,options),res);
    return res;
  }
  async function start(view,b=client,options={}) {
    const res=response(b.app);
    const req=request(b.app,{body:{view},...options,headers:{'content-type':'application/x-www-form-urlencoded',...options.headers}});
    await bridge.start(req,res);
    return res;
  }
  async function begin() {
    const {body:{view}}=await check();
    const res=await start(view);
    const url=new URL(res.location), params=Object.fromEntries(url.searchParams);
    const {state}=params, tx=txs.get(state);
    assert.equal(url.origin,new URL(issuer).origin);
    assert.equal(tx.target,'/oidc/booking');
    assert.equal(tx.recover.subject,tx.native.user.subject);
    assert.ok(!Object.hasOwn(tx.recover,'session'));
    const opRequest=(b=client)=>request(b.op,{url:url.pathname+url.search,query:params});
    return {
      state,tx,params,
      bind(b=client,reply=response(b.op)){return bridge.bind(opRequest(b),reply)},
      proof(b=client){
        const r=response(b.app);
        routes.get('GET /oidc/workbench/proof')(request(b.app,{query:{state}}),r);
        return r;
      },
      login(b=client){return bridge.login(params,opRequest(b))},
      complete(actor,save=()=>{}){
        const reply=response(client.app);
        bridge.complete(reply,state,tx,actor,'session-A',save);
        return reply;
      }
    };
  }
  return {bridge,client,config,check,start,begin,txs,links,launches,user,random,advance:ms=>clock+=ms};
}

test('workbench check returns a short-lived view and a separate host-only browser proof',async t=>{
  const f=fixture(t);
  const res=await f.check();
  assert.equal(res.statusCode,200);
  assert.deepEqual(Object.keys(res.body),['view']);
  assert.match(res.body.view,/^[a-zA-Z0-9_-]{43}$/);
  assert.notEqual(res.body.view,token);
  const key='__Secure-dws_view_'+res.body.view;
  assert.deepEqual(res.cookies,[{key,options:{secure:true,httpOnly:true,sameSite:'lax',path:'/oidc',maxAge:60000}}]);
  assert.notEqual(f.client.app.get(key),res.body.view);
  const opened=await f.start(res.body.view);
  assert.equal(opened.statusCode,303);
  assert.equal(f.client.app.has(key),false);
  assert.equal(opened.location.includes(token),false);
  assert.equal(f.launches.length,0);
});

test('check and open require the Drewes origin, same-origin navigation and canonical parameters',async t=>{
  const f=fixture(t);
  for(const options of [
    {headers:{origin:new URL(issuer).origin}},
    {headers:{'sec-fetch-site':'same-site'}},
    {headers:{'sec-fetch-site':undefined}},
    {query:{target:'/workbenches'}},
    {headers:{'x-booking-entry':undefined}},
    {headers:{'content-type':'text/plain'}}
  ]) {
    const res=await f.check(options);
    assert.equal(res.statusCode,403);
    assert.deepEqual(res.body,{ok:false});
    assert.equal(res.cookies.length,0);
  }
  assert.equal((await f.check({headers:{'x-auth-token':undefined}})).statusCode,401);
  assert.equal(f.config.reads,0);
  const {body:{view}}=await f.check();
  for(const options of [{headers:{origin:new URL(issuer).origin}},{headers:{'sec-fetch-site':'cross-site'}},
    {query:{retry:'1'}},{body:{view,role:'admin'}},{body:{}}]) {
    await assert.rejects(f.start(view,f.client,options),{status:403});
  }
  assert.equal(f.txs.size,0);
  assert.equal((await f.start(view)).statusCode,303);
});

test('inactive permission, missing email and directory errors do not create a view',async t=>{
  const f=fixture(t);
  for(const [patch,error,status] of [[{bookingEnabled:false},0,403],[{email:null},0,403],
    [{},401,401],[{},403,403],[{},429,429],[{},500,503]]) {
    Object.assign(f.config,{patch,error});
    const res=await f.check();
    assert.equal(res.statusCode,status);
    assert.deepEqual(res.body,{ok:false});
    assert.equal(res.cookies.length,0);
  }
  f.config.ready=false;
  assert.equal((await f.check()).statusCode,503);
  assert.equal(f.config.reads,6);
  assert.equal(f.client.app.size,0);
});

test('view is bound to the issuing browser and previous portal session, and consumed once',async t=>{
  const f=fixture(t);
  f.client.app.set(name,'previous');
  const {body:{view}}=await f.check();
  const other=browser();
  other.app.set(name,'previous');
  await assert.rejects(f.start(view,other),{status:409});
  f.client.app.set(name,'changed');
  await assert.rejects(f.start(view),{status:409});
  f.client.app.set(name,'previous');
  const outcomes=await Promise.allSettled([f.start(view),f.start(view)]);
  assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(outcomes.find(r=>r.status==='rejected').reason.status,409);
  assert.equal(f.txs.size,1);
  await assert.rejects(f.start(view),{status:409});
});

test('browser proof, issuer binding and the native login are distinct single-use steps',async t=>{
  const f=fixture(t), tx=await f.begin(), other=browser();
  assert.throws(()=>tx.proof(),{status:409});
  assert.throws(()=>tx.login(),{status:409});
  const res=response(f.client.op);
  assert.deepEqual(tx.bind(f.client,res),{redirect:true});
  assert.equal(res.statusCode,303);
  assert.equal(res.location,lp+'/oidc/workbench/proof?state='+tx.state);
  assert.deepEqual(res.cookies[0].options,{secure:true,httpOnly:true,sameSite:'lax',path:'/identity',maxAge:120000});
  assert.throws(()=>tx.bind(),{status:409});
  assert.throws(()=>tx.proof(other),{status:409});
  f.client.app.set(name,'changed');
  assert.throws(()=>tx.proof(),{status:409});
  f.client.app.delete(name);
  const proof=tx.proof();
  assert.equal(proof.location,new URL(issuer).origin+tx.tx.native.request);
  assert.throws(()=>tx.proof(),{status:409});
  assert.throws(()=>tx.bind(other),{status:409});
  assert.equal(tx.bind().user,tx.tx.native.user);
  assert.throws(()=>tx.bind(),{status:409});
  assert.throws(()=>tx.login(other),{status:409});
  assert.equal(tx.login(),tx.tx.native.user);
  assert.throws(()=>tx.login(),{status:409});
});

test('only the registered Drewes authorization request enters the workbench flow',async t=>{
  const f=fixture(t), tx=await f.begin();
  for(const params of [{...tx.params,client_id:'lp-portal'},{...tx.params,state:f.random()}]) {
    const req=request(f.client.op,{query:params});
    assert.equal(f.bridge.bind(req,response(f.client.op)),undefined);
    assert.equal(f.bridge.login(params,req),undefined);
  }
  const changed=request(f.client.op,{query:tx.params,url:tx.tx.native.request+'&prompt=login'});
  assert.throws(()=>f.bridge.bind(changed,response(f.client.op)),{status:409});
  assert.equal(f.client.op.size,0);
});

test('view and native authorization expire at server deadlines without a browser timer',async t=>{
  const f=fixture(t);
  const {body:{view}}=await f.check();
  f.advance(60000);
  await assert.rejects(f.start(view),{status:409});
  const first=await f.begin(),second=await f.begin(),third=await f.begin();
  second.bind();
  third.bind();third.proof();third.bind();
  f.advance(120000);
  assert.throws(()=>first.bind(),{status:409});
  assert.throws(()=>second.proof(),{status:409});
  assert.throws(()=>third.login(),{status:409});
});

test('completion stores only an opaque link and permits same-user re-entry with a fresh view',async t=>{
  const f=fixture(t), tx=await f.begin();
  const user={...f.user(),key:'center-key'};
  assert.throws(()=>tx.complete(user),{status:409});
  tx.bind();tx.proof();tx.bind();tx.login();
  const saved=[];
  const res=tx.complete(user,(id,record,until)=>saved.push({id,record,until}));
  const id=f.client.app.get(link);
  assert.deepEqual(saved,[{id,record:{key:user.key,uid:'session-A',subject:user.subject},until:user.until}]);
  assert.deepEqual(res.cookies,[{key:link,options:{secure:true,httpOnly:true,sameSite:'lax',path:'/oidc',maxAge:3600000}}]);
  assert.equal(f.client.app.has(name),false);
  f.links.set(id,{uid:'session-A',user});
  const {body:{view}}=await f.check();
  assert.equal((await f.start(view)).location,'https://booking.example.test/');
  assert.equal(f.launches.length,1);
  assert.equal(f.launches[0].actor,user);
  assert.equal(f.launches[0].uid,'session-A');
  await assert.rejects(f.start(view),{status:409});
  assert.equal(f.launches.length,1);
});

test('account, source, role, disclosure or native session changes cannot reuse a previous link',async t=>{
  const f=fixture(t), id=f.random();
  f.client.app.set(link,id);
  for(const patch of [null,{source:'lp'},{subject:'internal:9'},{role:'employee'},
    {revision:5},{email:'new@example.test'},{displayName:'另一位测试人员'},
    {ownerKey:'different'},{namespace:'different'},
    {session:{...f.user().session,token:f.random()}},
    {session:{token,user:{...f.user().session.user,username:'second-fixture'}}}]) {
    if(patch)f.links.set(id,{uid:'previous',user:{...f.user(),...patch}});
    await f.begin();
    assert.equal(f.launches.length,0);
  }
});

test('completion rejects an ended identity and changes since the initial disclosure',async t=>{
  const f=fixture(t), tx=await f.begin();
  tx.bind();tx.proof();tx.bind();tx.login();
  for(const patch of [{ended:true},{subject:'internal:9'},{role:'employee'},{source:'lp'},
    {session:{...f.user().session,token:f.random()}}]) {
    assert.throws(()=>tx.complete({...f.user(),...patch}),{status:409});
  }
  // Directory refresh updates the user object in place. The original disclosure must survive.
  const live=tx.tx.native.user;
  Object.assign(live,{revision:5,email:'changed@example.test'});
  assert.throws(()=>tx.complete({...live}),{status:409});
  assert.equal(f.client.app.has(link),false);
});
