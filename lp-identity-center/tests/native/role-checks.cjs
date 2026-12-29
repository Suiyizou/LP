'use strict';
const assert=require('node:assert/strict');

// Test our own five temporary subjects against their actual, newly issued Booking task ids.
async function verify({actors,report,site,origin,sql,spring,fallback,shot}){
 const [admin,zhou,first,,chen]=actors;
 const scope=[[0,1,2,3,4],[1,2],[2],[3],[4,3]];
 const getId=a=>a.info.proof.taskId;
 const view=async a=>JSON.parse(await a.ab.locator('#lp-booking-view').textContent());
 const submit=(a,route,key,fields={})=>a.api(route,{method:'POST',headers:{Origin:site},form:{lp_view_key:key,...fields}});
 const expect=async(response,status,label)=>{
  const r=await response;
  assert.equal(r.status(),status,label+' got '+r.status());
  return r;
 };
 const counts=()=>sql('SELECT (SELECT count(*) FROM quote_task),(SELECT count(*) FROM lp_booking_task),'+
  '(SELECT count(*) FROM quote_run),(SELECT count(*) FROM quote),(SELECT count(*) FROM booking),'+
  "(SELECT count(*) FROM task_payment_authorization),(SELECT count(*) FROM quote_watch WHERE enabled OR auto_book OR auto_pay OR state<>'disabled' OR next_run_at IS NOT NULL);");
 assert.equal(sql('SELECT count(*) FROM quote_watch;'),'5'); // Stored, disabled settings per new task.
 console.log('Booking tables',counts());
 assert.equal(counts(),'12|10|5|10|0|0|0');
 const privateIds=sql('SELECT id FROM quote_task WHERE id NOT IN (SELECT task_id FROM lp_booking_task) ORDER BY id').split(/\s+/).map(Number);
 assert.equal(privateIds.length,2);
 assert(privateIds.every(id=>id>0));
 async function listing(a,indices){
  await expect(a.ab.goto(site+'/tasks'),200,a.tag+' list');
  const names=await a.ab.locator('.task-name-cell strong').allTextContents();
  assert.equal(names.length,indices.length*2,a.tag+' count');
  assert(!names.some(n=>/原生历史|外部来源/.test(n)));
  assert.equal(await a.ab.locator('.lp-owner-self').count(),2);
  const owners=await a.ab.locator('td.lp-owner').allTextContents();
  assert.deepEqual(owners.map(n=>n.trim()).sort(),indices.flatMap(i=>Array(2).fill(i===a.index?'本人':actors[i].info.name)).sort());
  for(const a2 of actors)assert.equal(names.includes(a2.info.proof.name),indices.includes(a2.index),a.tag+' list '+a2.tag);
  return names.length;
 }
 report.access=[];
 for(const a of actors){
  const indices=scope[a.index];
  await expect(a.ab.goto(site+'/'),200,'home');
  await a.ab.locator('.user-role-pill').waitFor();
  assert(!/原生历史|外部来源/.test(await a.ab.innerText('body')));
  await shot(a.ab,a.tag+'-dashboard');
  a.info.visibleCount=await listing(a,indices);
  await shot(a.ab,a.tag+'-tasks');
  const key=await view(a);
  for(const target of actors){
   const own=a===target,id=getId(target),allowed=indices.includes(target.index);
   const expected=allowed?200:404;
   for(const section of ['tasks','compare']){
    const r=await expect(a.api('/'+section+'/'+id),expected,a.tag+' → '+target.tag+' '+section);
    if(allowed){
     const html=await r.text();
     assert(html.includes(target.info.proof.name),a.tag+' detail '+section);
     if(!own){
      assert(html.includes('仅查看'),a.tag+' read only '+section);
      assert(!html.includes('hx-post="/compare/'+id+'/refresh')&&!html.includes('action="/tasks/'+id+'/quote"'));
     }
    }
   }
   if(!own)await expect(submit(a,'/tasks/'+id+'/quote',key),403,'no other-owner quote');
   report.access.push({viewer:a.tag,owner:target.tag,task:expected,compare:expected});
  }
  for(const id of privateIds)for(const section of ['tasks','compare'])
    await expect(a.api('/'+section+'/'+id),404,'non-LP '+section);
  for(const route of ['/bookings','/settings'])await expect(a.api(route),403,route);
  for(const route of ['/bookings/confirm','/bookings/1/consent/payment','/tasks/'+getId(a)+'/delete','/tasks/'+getId(a)+'/auto-pay'])
    await expect(submit(a,route,key),403,route);
  for(const field of ['auto_book','auto_pay','polling_enabled','manual_exchange_rates'])
    await expect(submit(a,'/tasks/create',key,{[field]:'1'}),403,field);
  await expect(submit(a,'/tasks/create',''),409,'missing view');
  console.log('PASS',a.tag,a.info.visibleCount,'visible tasks, details & comparison, no cross-owner writes, bookings or payments');
 }
 assert.equal(counts(),'12|10|5|10|0|0|0');
 report.beforeRefresh={lpTasks:10,otherTasks:2,runs:5,quotes:10,bookings:0,payments:0};
 const restore=(a,key)=>a.api('/tasks',{headers:{'X-LP-Booking-View':key,'X-LP-Restore':'1'}});
 const before=await expect(restore(zhou,await view(zhou)),204,'return to tab');
 assert.match(before.headers()['x-lp-scope'],/^[0-9a-f]{64}$/);
 const update=id=>spring.sql('UPDATE cp_customers SET responsible_agent_id='+id+" WHERE public_id='firm-1'");
 try{
  update(103);
  const changed=await expect(restore(zhou,await view(zhou)),204,'changed tab');
  assert.notEqual(changed.headers()['x-lp-scope'],before.headers()['x-lp-scope']);
  for(const section of ['tasks','compare']){
   await expect(zhou.api('/'+section+'/'+getId(first)),404,'former employee');
   await expect(chen.api('/'+section+'/'+getId(first)),200,'new employee');
  }
  const oldCount=await listing(zhou,[1]);
  await shot(zhou.ab,'handover-zhou');
  const newCount=await listing(chen,[4,2,3]);
  await shot(chen.ab,'handover-chen');
  report.handover={zhou:[4,oldCount],chen:[4,newCount]};
 }finally{update(102)}
 await expect(zhou.api('/tasks/'+getId(first)),200,'reassigned back');
 await expect(chen.api('/tasks/'+getId(first)),404,'reassigned back');
 console.log('PASS reassignment of firm-1, prior sessions, grant/revoke and restoration');
 const key=await view(first);
 await expect(submit(first,'/tasks/'+getId(first)+'/quote',key),303,'own requote');
 assert.equal(counts(),'12|10|6|12|0|0|0');
 await first.ab.goto(site+'/compare/'+getId(first));
 const refresh=first.ab.waitForResponse(r=>r.request().method()==='POST'&&
  new URL(r.url()).pathname==='/compare/'+getId(first)+'/refresh');
 await first.ab.locator('#btn-requote').click();
 await expect(refresh,200,'native compare refresh');
 await first.ab.locator('#quote-stream .carrier-badge').first().waitFor();
 assert.equal(counts(),'12|10|7|14|0|0|0');
 report.requote=true;
 const old=await view(admin);
 const local=await admin.c.newPage();
 await local.goto(site+'/login');
 const login=local.locator('form[action="/login"]');
 await login.locator('input[name=identifier]').fill('native@example.org');
 await login.locator('input[name=password]').fill(fallback);
 await login.locator('button[type=submit]').click();
 await local.waitForURL(site+'/');
 assert.equal(await local.locator('.user-pill').innerText(),'native@example.org');
 assert.equal(await local.locator('.lp-session').count(),0);
 await expect(submit(admin,'/tasks/create',old),409,'old LP form in native session');
 await expect(restore(admin,old),409,'LP tab changed to native');
 await local.goto(site+'/tasks');
 const nativeNames=await local.locator('.task-name-cell strong').allTextContents();
 assert.deepEqual(nativeNames,['外部来源 · 独立账号']);
 await shot(local,'native-only');
 const next=admin.c.waitForEvent('page');
 await admin.p.locator('a[href="/oidc/booking"]:visible').first().click();
 const again=await next;
 await again.waitForURL(site+'/');
 assert.equal(await again.locator('.user-pill').innerText(),admin.user.email);
 await expect(submit(admin,'/tasks/create',old),409,'stale LP form in new session');
 await admin.p.goto(origin+'/identity/logout');
 await admin.p.locator('button.submit').click();
 await expect(admin.api('/'),401,'LP logout');
 await expect(admin.api('/'),303,'no fallback to native');
 await admin.p.fill('#username',first.user.username);
 await admin.p.fill('#customerCode',first.user.code);
 await admin.p.fill('#password',first.user.pin);
 await admin.p.locator('button.submit').click();
 await admin.p.waitForURL(origin+'/customer-workspace/shipments');
 const switched=admin.c.waitForEvent('page');
 await admin.p.locator('a[href="/oidc/booking"]:visible').first().click();
 const customer=await switched;
 await customer.waitForURL(site+'/');
 assert.equal(await customer.locator('.user-pill').innerText(),first.user.email);
 await expect(restore(admin,old),409,'old admin tab now customer');
 await expect(admin.api('/tasks/'+getId(admin)),404,'customer cannot open old admin task');
 await expect(submit(admin,'/tasks/'+getId(first)+'/quote',old),409,'old form now customer');
 await listing({...first,ab:customer},[2]);
 await shot(customer,'switch-admin-customer');
 assert.equal(counts(),'12|10|7|14|0|0|0');
 report.sameBrowser=['admin','native','admin','customer'];
 report.finalCounts={runs:7,quotes:14,bookings:0,paymentAuthorizations:0,scheduled:0};
 report.nativeLogin=true;
 report.staleViewsBlocked=true;
 report.lpLogout=true;
 console.log('PASS re-quote, native login, stale forms, renewed SSO, sign out');
}
module.exports={verify};
