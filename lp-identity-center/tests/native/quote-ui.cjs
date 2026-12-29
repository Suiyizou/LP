'use strict';
// Use the original new-task form and compare page. No submission to an external carrier.
const assert=require('node:assert/strict');
const path=require('node:path');
const site='https://127.0.0.1:19444';
const cases={
 admin:['上海至鹿特丹','CNSHA','NLRTM',2180],
 employee:['青岛至汉堡','CNTAO','DEHAM',2250],
 chen:['青岛至新加坡','CNTAO','SGSIN',630],
 customer:['宁波至新加坡','CNNGB','SGSIN',630],
 consignee:['宁波至鹿特丹','CNNGB','NLRTM',2180]
};

async function submitQuote({page,out,role,tag=role}){
 assert.equal(new URL(page.url()).origin,site);
 assert(/^[a-zA-Z0-9_-]{1,40}$/.test(tag));
 const [lane,origin,destination,base]=cases[tag]||cases[role];
 const name='本机模拟 · '+lane+' · 40GP';
 const capture=async key=>{
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:path.join(out,tag+'-'+key+'.png'),animations:'disabled',fullPage:true});
 };
 const isPath=(response,p)=>new URL(response.url()).pathname===p;
 const dialog=async d=>{console.warn('Quote form:',d.message().slice(0,90));await d.dismiss()};
 page.on('dialog',dialog);
 try{
  const entry=page.locator('a[href="/tasks/new"]:visible').first();
  if(await entry.count()) await entry.click();
  else await page.goto(site+'/tasks/new');
  await page.waitForURL(site+'/tasks/new');
  const form=page.locator('form.task-create-form');
  await form.locator('[name=name]').fill(name);
  for(const [field,locode] of [['origin',origin],['dest',destination]]){
   const box=form.locator('#'+field+'_port_query');
   await box.fill(locode);
   await box.press('Enter');
   assert.equal(await form.locator('#'+field+'_locode').inputValue(),locode);
  }
  const min=await form.locator('#etd_from').getAttribute('min');
  const day=n=>new Date(Date.parse(min+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
  await form.locator('#etd_from').fill(day(2));
  await form.locator('#etd_to').fill(day(13));
  await form.locator('#route-fx-status').filter({hasText:'USD'}).waitFor({state:'attached'});
  const submit=form.locator('button[type=submit]:enabled');
  await submit.waitFor();
  for(const c of ['CMA','MAERSK']){
   const option=form.locator('input[name=carriers][value="'+c+'"]');
   assert(await option.isEnabled(),c+' carrier mapping missing');
   if(!(await option.isChecked()))await option.check();
  }
  for(const other of await form.locator('input[name=carriers]:checked:not([value=CMA]):not([value=MAERSK])').all()){
   await other.uncheck();
  }
  assert.equal(await form.locator('input[name=container_codes]:checked').count(),1);
  assert(await form.locator('input[name=container_codes][value="40GP"]').isChecked());
  await capture('quote-form');
  const [submission]=await Promise.all([
   page.waitForResponse(r=>isPath(r,'/tasks/create')&&r.request().method()==='POST'),
   submit.click()
  ]);
  if(submission.status()!==303){
   const request=submission.request();
   console.warn('Native form same-origin', (await request.allHeaders()).origin===site,
     [...new URLSearchParams(request.postData()).keys()].filter(k=>/^\w{1,32}$/.test(k)));
  }
  assert.equal(submission.status(),303,'Native form submission returned '+submission.status());
  const redirect=new URL(submission.headers().location,site);
  assert.equal(redirect.origin,site);
  assert.match(redirect.pathname,/^\/compare\/[1-9]\d*$/);
  const taskId=Number(redirect.pathname.split('/').pop());
  await page.waitForURL(u=>u.origin===site&&u.pathname===redirect.pathname);
  await page.locator('#compare-view').waitFor();
  const prices=[base,base+80];
  const verifyResults=async()=>{
   const view=page.locator('#compare-view');
   await view.waitFor();
   assert.deepEqual(await view.locator('.route-display .port-chip code').allTextContents(),
    [origin,destination],'Different route rendered');
   for(const [index,carrier] of ['CMA','MAERSK'].entries()){
    const row=view.locator('#quote-stream tbody tr').filter({
     has:page.locator('.carrier-badge').filter({hasText:new RegExp('^'+carrier+'$')})
    }).first();
    await row.waitFor({timeout:10000});
    const text=(await row.innerText()).replaceAll(',','').replace(/\s+/g,' ');
    assert.match(text,new RegExp('USD\\s*'+prices[index]+'\\b'),'Missing '+carrier+' local price');
   }
  };
  await verifyResults();
  await capture('quote-results');
  await page.reload({waitUntil:'domcontentloaded'});
  await verifyResults();
  console.log('PASS',tag,'native form → saved task → offline CMA + MAERSK → comparison after reload');
  return {taskId,name,carrier:'CMA,MAERSK',carriers:['CMA','MAERSK'],origin,destination,prices,
   source:'fixture',realForm:true,reloaded:true};
 }catch(error){
  console.warn('Quote check',tag,new URL(page.url()).pathname,error.name,
   error.name==='AssertionError'?error.message.slice(0,120):error.stack?.match(/quote-ui\.cjs:\d+/)?.[0]);
  await capture('quote-diagnostic').catch(()=>{});
  throw error;
 }finally{page.off('dialog',dialog)}
}
module.exports={submitQuote};
