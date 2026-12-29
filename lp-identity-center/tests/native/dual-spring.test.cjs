'use strict';
// Run explicitly on the Windows integration host. No connection to a shared database.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const {startSpring}=require('./lp-spring.cjs');

function users(site){
 return [[101,'ADMIN'],[102,'BUSINESS'],[103,'BUSINESS'],['firm-1','SHIPPER'],['firm-2','CONSIGNEE']]
   .map(([id,lp],i)=>({
    id,lp,username:site+i,name:site+' 本机用户 '+i,email:site+i+'@example.org',
    code:String(3100+i),pin:randomBytes(20).toString('hex'),
   }));
}

test('two Spring directories serve separate accounts even when their IDs overlap',async()=>{
 const state=fs.mkdtempSync(path.join(os.tmpdir(),'lp-identity-contract-'));
 const lp=users('lp'),drewes=users('drewes');
 const results=await Promise.allSettled([startSpring(state,lp),startSpring(state,drewes,{drewes:true})]);
 try{
  for(const r of results)if(r.status==='rejected')throw r.reason;
  const [a,b]=results.map(r=>r.value);
  assert.equal(a.sql('SELECT DATABASE()'),'lp_role_lab');
  assert.equal(b.sql('SELECT DATABASE()'),'drewes_role_lab');
  for(const [instance,accounts] of [[a,lp],[b,drewes]]){
   const api='http://127.0.0.1:'+instance.webPort+'/api';
   for(const u of accounts){
    const customer=typeof u.id==='string';
    const response=await fetch(api+(customer?'/public/customers/login':'/auth/login'),{
     method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(8000),
     body:JSON.stringify({username:u.username,password:u.pin,...(customer?{customerCode:u.code}:{deviceId:'dual-spring',deviceName:'local'})})
    });
    assert.equal(response.status,200);
    const session=await response.json();
    const profile=customer?session.customer:session.user;
    assert.equal(profile.id,u.id);
    assert.equal(profile.displayName,u.name);
    assert.equal(customer?profile.partyRole:profile.role,u.lp);
    if(customer)assert.equal(profile.scopeCustomerId,u.id);
    const check=await fetch(api+(customer?'/customer/announcements/today':'/auth/me'),{
     headers:{[customer?'X-Customer-Token':'X-Auth-Token']:session.token},redirect:'error',signal:AbortSignal.timeout(8000)
    });
    assert.equal(check.status,200);
    const data=await check.json();
    assert.equal(customer?data.audience:data.username,customer?'CUSTOMER':u.username);
   }
  }
 }finally{
  await Promise.all(results.filter(r=>r.status==='fulfilled').map(r=>r.value.stop()));
  fs.rmdirSync(state);
 }
});
