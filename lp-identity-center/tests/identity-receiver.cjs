'use strict';
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {X509Certificate,createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const {setTimeout:delay}=require('node:timers/promises');
const {chromium}=require('playwright');
const {run}=require('./lab.cjs');
const python='D:/AI/auto-booking-ubuntu-review/.venv/Scripts/python.exe';

run(async({root,state,origin,callback,subjects,password})=>{
 const site=new URL(callback).origin;
 assert.equal(site,'https://127.0.0.1:19444');
 const port=net.createServer();
 await new Promise((resolve,reject)=>port.once('error',reject).listen(19444,'127.0.0.1',resolve));
 await new Promise(resolve=>port.close(resolve));
 const env={TEMP:state,TMP:state,LP_RECEIVER_ONLY:'1'};
 for(const k of ['SystemRoot','WINDIR','PATH','COMSPEC','USERPROFILE','LOCALAPPDATA','APPDATA'])
  if(process.env[k])env[k]=process.env[k];
 const proc=spawn(python,['-B','-I','-X','utf8',path.join(__dirname,'identity-receiver.py')],
   {cwd:state,env,windowsHide:true,stdio:['ignore','ignore','pipe']});
 const ended=new Promise(resolve=>proc.once('close',resolve));
 proc.stderr.on('data',chunk=>{
   const frame=chunk.toString().match(/(identity-receiver|lp_identity|client|sessions)\.py", line (\d+)/);
   if(frame)console.warn('Receiver',frame[1],frame[2]);
 });
 const cert=new X509Certificate(fs.readFileSync(path.join(state,'localhost.crt')));
 const pin=createHash('sha256').update(cert.publicKey.export({type:'spki',format:'der'})).digest('base64');
 let b;
 try{
  b=await chromium.launch({channel:'chrome',args:['--disable-background-networking','--no-proxy-server',
   '--ignore-certificate-errors-spki-list='+pin,'--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
  const output=path.join(root,'../output/LP-原生登录与身份接口-20261218');
  fs.mkdirSync(output,{recursive:true});
  const receipts=[];
  for(const u of subjects){
   const ctx=await b.newContext({locale:'zh-CN',viewport:{width:1360,height:860},serviceWorkers:'block'});
   await ctx.route('**/*',r=>[origin,site].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
   const p=await ctx.newPage();
   p.setDefaultTimeout(9000);
   const api=async url=>ctx.request.get(url,{ignoreHTTPSErrors:true,maxRedirects:0});
   for(let i=0;i<50;i++){
    if((await api(site+'/proof').catch(()=>null))?.status()===401)break;
    assert.equal(proc.exitCode,null);
    await delay(100);
   }
   const email=u.role+'-'+u.id+'@example.org';
   await p.goto(origin+'/oidc/start');
   await p.fill('#username',u.username);
   await p.fill('#password',password);
   if(u.customer)await p.fill('#customerCode',u.id);
   await p.locator('button.submit').click();
   await p.fill('#email',email);
   await p.locator('button.submit').click();
   await p.waitForURL(url=>url.origin===origin&&url.pathname===(u.customer?'/customer-workspace/shipments':'/workbenches'));
   const start=async()=>{
     await p.goto(site+'/');
     await p.locator('button').click();
     await p.locator('button[value=allow]').waitFor();
     assert.equal(await p.locator('[type=password]').count(),0);
     assert.equal(await p.locator('#shared-email').innerText(),email);
   };
   if(u.role==='admin'){
    await start();
    const cancel=p.waitForResponse(r=>r.url().startsWith(callback+'?'));
    await p.locator('button[value=deny]').click();
    assert.equal((await cancel).status(),403);
    await p.locator('p').filter({hasText:'Identity unavailable'}).waitFor();
    assert.equal((await api(site+'/proof')).status(),401);
    console.log('PASS denied consent, no identity returned');
   }
   await start();
   if(u.role==='employee'){
    // Rotate only the local receiver session while LP is showing the consent.
    assert.equal((await api(site+'/')).status(),200);
    const stale=p.waitForResponse(r=>r.url().startsWith(callback+'?'));
    await p.locator('button[value=allow]').click();
    assert.equal((await stale).status(),409);
    await p.locator('p').filter({hasText:'Identity unavailable'}).waitFor();
    assert.equal((await api(site+'/proof')).status(),401);
    console.log('PASS receiver session changed during consent, no identity returned');
    await p.goto(site+'/');
    await p.locator('button').click();
   }else{
    await p.locator('button[value=allow]').click();
   }
   await p.waitForURL(site+'/proof');
   const info=JSON.parse(await p.locator('body').innerText());
   assert.equal(info.iss,origin+'/identity');
   assert.equal(info.sub,u.subject);
   assert.equal(info.username,u.username);
   assert.equal(info.email,email);
   assert.equal(info.role,u.role);
   assert.equal(info.customerId,u.customer?u.id:null);
   assert.equal(info.ownerKey,u.owner);
   assert(info.expiresIn>0 && info.expiresIn<=1800);
   assert.deepEqual(Object.keys(info).sort(),['customerId','displayName','email','email_verified','expiresIn','iss','namespace','ownerKey','role','sub','username'].sort());
   assert.equal((await api(site+'/proof')).status(),401);
   receipts.push(info);
   console.log('PASS verified callback, identity and replay rejection',u.role,u.subject);
   await ctx.close();
  }
  assert.equal(new Set(receipts.map(r=>r.sub)).size,4);
  fs.writeFileSync(path.join(output,'接收端实测.json'),JSON.stringify({checkedAt:new Date().toISOString(),
   environment:'loopback only, synthetic LP accounts, Python callback receiver without Booking',
   deniedConsent:403,changedReceiverSession:409,replayedCallbackRejected:true,receipts},null,2));
 }catch(e){
  console.log(e.name,e.stack?.match(/identity-receiver\.cjs:\d+/)?.[0],e.message?.match(/net::[A-Z_]+/)?.[0]);throw e;
 }finally{
  if(proc.exitCode===null)proc.kill();
  await ended;
  await b?.close();
 }
},{receiver:true});
