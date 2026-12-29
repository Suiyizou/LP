'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {X509Certificate,createHash}=require('node:crypto');
const {chromium}=require('playwright');
const {run}=require('./lab.cjs');
const {withNative}=require('./native/launcher.cjs');
const verify=process.argv.includes('--check');
const preview=process.argv.includes('--preview');
const booking='https://127.0.0.1:19444';
const home=path.resolve(__dirname,'..');
const mode=preview?'preview':'trial';
const out=path.join(home,'artifacts',mode);

async function check(page,origin,subjects){
 fs.mkdirSync(out,{recursive:true});
 const results=[];
 const seenTasks=new Set();
 const seenAccounts=new Set();
 // This Node test client is separate from Chrome's local certificate pin.
 const localSession=()=>page.request.get(booking+'/sso/session',{maxRedirects:0,ignoreHTTPSErrors:true});
 const click=async selector=>{
  const [r]=await Promise.all([page.waitForNavigation({waitUntil:'load'}),page.locator(selector).click()]);
  assert.equal(r.status(),200);
 };
 const snap=async name=>{
  await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()));
   if(document.querySelector('.seascape')){const img=new Image();img.src='/identity/vessel';await img.decode()}});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:path.join(out,name+'.png'),fullPage:true,animations:'disabled'});
 };
 const person=async user=>{
  assert.equal(await page.locator('#lp-username').innerText(),user.username);
  assert.equal(await page.locator('#lp-name').innerText(),user.name);
  assert.equal(await page.locator('.person span').innerText(),user.label);
  assert.equal(await page.locator('input[name=role],input[name=username],input[type=password]').count(),0);
 };
 for(const [index,user] of subjects.entries()){
  assert.equal(new URL(page.url()).origin,origin);
  const {role,email,username,code,pin}=user;
  await page.fill('#username',username);
  if(code)await page.fill('#customerCode',code);
  if(index===0)await snap('login');
  await page.fill('#password',pin);
  await click('button.submit');
  assert.equal(page.url(),origin+'/identity/profile');
  await person(user);
  assert.equal(await page.inputValue('#email'),email);
  await snap(role+'-profile');
  if(index===1){
   await page.setViewportSize({width:390,height:844});await snap('mobile-profile');
   await page.setViewportSize({width:1440,height:900});
  }
  await click('[name=next][value=booking]');
  await person(user);
  assert.equal(await page.locator('#shared-email').innerText(),email);
  assert.match(await page.locator('.smallprint').innerText(),/共享 LP 用户名/);
  if(preview)assert.equal(await page.innerText('#permission-name'),'本机只读联调');
  await snap(role+'-consent');
  if(index===1){
   await page.setViewportSize({width:390,height:844});await snap('mobile-consent');
   await page.setViewportSize({width:1440,height:900});
   await click('[value=deny]');
   assert.equal(page.url(),origin+'/identity/profile');
   await click('[name=next][value=booking]');
   await person(user);
  }
  await click('[value=allow]');
  assert.equal(page.url(),booking+'/');
  const badge=await page.locator('.user-role-pill').innerText();
  if(preview){
   assert(badge.includes('LP '+user.label)&&badge.includes('本机只读')&&badge.includes(username)&&badge.includes(user.name));
  }else assert.equal(badge,['管理员','公司员工','仅询价'][index]);
  assert.equal(await page.locator('.user-pill').innerText(),email);
  await snap(role+'-booking');
  const info=await localSession();
  const profile=await info.json();
  assert.equal(profile.sub,user.subject);
  assert.equal(profile.lpRole,role);
  assert.equal(profile.role,role);
  assert.equal(profile.username,username);
  assert.equal(profile.displayName,user.name);
  assert.equal(profile.email,email);
  assert.equal(profile.preview,preview);
  assert.equal(profile.nativeEmail,email);
  const record={username,name:user.name,displayName:profile.displayName,role,lpLabel:user.label,bookingLabel:badge,email};
  results.push(record);
  if(preview){
   assert.equal(profile.nativeRole,'user');
   assert(!seenAccounts.has(profile.nativeId));
   seenAccounts.add(profile.nativeId);
   assert(!seenTasks.has(profile.sampleTask));
   record.menus=await page.locator('nav.nav a').evaluateAll(items=>items.map(i=>i.getAttribute('href')));
   assert.deepEqual(record.menus,['/','/tasks','/compare','/bookings','/settings/master-data']);
   for (const [route,id] of [['/tasks','tasks'],['/compare','compare'],['/bookings','orders'],['/settings/master-data','settings'],['/','home']]){
    console.log('view',role,route);
    await click('nav.nav a[href="'+route+'"]');
    assert.equal(new URL(page.url()).pathname,route);
    assert.equal(await page.innerText('.user-role-pill'),badge);
    assert.equal(await page.innerText('.user-pill'),email);
    const body=await page.innerText('main.content');
    if(route==='/tasks'||route==='/')assert(body.includes(profile.sampleTask));
    for(const other of seenTasks)assert(!body.includes(other));
    if(route!=='/')await snap(role+'-'+id);
    if(route==='/bookings'){
     const order=['DEMO-CNSHA-01','DEMO-CNTAO-01','DEMO-CNNGB-01'][index];
     assert.deepEqual(await page.locator('.order-no').allTextContents(),[order]);
     record.sampleOrder=order;
     await click('#list-rows a[href^="/bookings/"]');
     assert.match(new URL(page.url()).pathname,/^\/bookings\/\d+$/);
     assert.equal(await page.innerText('.user-role-pill'),badge);
     await snap(role+'-order-detail');
    }
   }
   seenTasks.add(profile.sampleTask);
   for(const route of ['/tasks/create','/tasks/delete','/bookings','/bookings/1/consent/payment','/settings/master-data']){
    const blocked=await page.request.post(booking+route,{maxRedirects:0,ignoreHTTPSErrors:true});
    assert.equal(blocked.status(),403);
   }
   const denied=await page.request.get(booking+'/settings/users',{maxRedirects:0,ignoreHTTPSErrors:true});
   assert.equal(denied.status(),403);
   record.readOnly=true;
   record.sample=profile.sampleTask;
  }
  if(index===2){
   // A profile edit must be authorized again; never let an old login see it.
   await page.goto(origin+'/identity/profile');
   await page.fill('#email','yun.new@example.org');
   await click('.trial-actions button:first-child');
   assert.equal(await page.inputValue('#email'),'yun.new@example.org');
   assert.equal((await localSession()).status(),403);
   await page.fill('#email','yun.updated@example.org');
   await click('[name=next][value=booking]');
   assert.equal(await page.locator('#shared-email').innerText(),'yun.updated@example.org');
   await click('[value=allow]');
   assert.equal(await page.locator('.user-pill').innerText(),'yun.updated@example.org');
  }
  await click('form[action="/logout"] button');
  assert.equal(page.url(),origin+'/identity/switch');
  await person(user);
  await click('button.submit');
  assert.equal(await page.inputValue('#username'),'');
  assert.equal((await localSession()).status(),401);
  console.log('PASS',role,'profile, confirmation, original dashboard, switch');
 }
 fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(results,null,2));
}

async function main({origin,subjects,state}){
 const cert=new X509Certificate(fs.readFileSync(path.join(state,'localhost.crt')));
 const fingerprint=createHash('sha256').update(cert.publicKey.export({type:'spki',format:'der'})).digest('base64');
 await withNative(state,async (_source,stopped)=>{
  const browser=await chromium.launch({channel:'chrome',headless:verify,args:[
   '--disable-background-networking','--no-proxy-server','--no-first-run','--disable-save-password-bubble',
   '--ignore-certificate-errors-spki-list='+fingerprint
  ]});
  const close=()=>void browser.close().catch(()=>{});
  stopped.addEventListener('abort',close,{once:true});
  process.once('SIGINT',close);
  try{
   const ctx=await browser.newContext({locale:'zh-CN',serviceWorkers:'block',
    viewport:verify?{width:1440,height:900}:null});
   await ctx.route('**/*',route=>[origin,booking].includes(new URL(route.request().url()).origin)?route.continue():route.abort());
   const page=await ctx.newPage();
   page.setDefaultTimeout(15000);
   await page.goto(origin+'/oidc/start');
   await page.locator('#username').waitFor();
   if(verify)return await check(page,origin,subjects);
   if(preview) console.log('原版五菜单联调 · 仅本机 · 独立样例 · 业务操作只读');
   console.log('请在打开的 Chrome 窗口中试用。关闭这个窗口后，本次演示数据将自动清除。');
   console.log('账号单保存在当前项目的 .local-demo 文件夹中。');
   await new Promise(resolve=>{
    ctx.on('page',p=>p.on('close',()=>{if(!ctx.pages().length)resolve()}));
    page.once('close',()=>{if(!ctx.pages().length)resolve()});
    browser.once('disconnected',resolve);
   });
  }finally{
   stopped.removeEventListener('abort',close);
   process.removeListener('SIGINT',close);
   await browser.close();
  }
 });
}
console.log('LP · 正在启动本机试用环境，请稍候…');
run(main,{native:true,trial:true,preview});
