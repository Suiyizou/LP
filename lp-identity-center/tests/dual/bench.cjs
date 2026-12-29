'use strict';
// Run baseline.cjs --benchmark, then run.cjs --benchmark. No CDP, video or screenshots.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');

module.exports=async function benchmark({browser,employee:u,origins:{lp,booking},proof,sql,out,before=false,snapshot}){
 const variant=before?'before':'after',visits=['first','repeat'];
 const report={when:new Date().toISOString(),variant,snapshot,browser:browser.version(),proof,account:u.tag,
   entry:'menu',recording:false,runs:[],summary:{}};
 assert.equal(u.id,102);
 for(let group=1;group<=5;group++){
  const ctx=await browser.newContext({locale:'zh-CN',viewport:{width:1580,height:940},serviceWorkers:'block'});
  ctx.setDefaultTimeout(14000);
  await ctx.route('**/*',r=>[lp,booking].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
  try{
   const p=await ctx.newPage();
   await p.goto(lp+'/oidc/start');
   await p.fill('#username',u.username);
   await p.fill('#password',u.pin);
   await p.locator('button.submit').click();
   await p.waitForURL(url=>url.origin===lp&&url.pathname==='/workbenches');
   const link=p.locator('a.workspace-navigation__schedules[href="/oidc/booking"]:visible').first();
   await link.waitFor();
   for(const visit of visits){
    await p.bringToFront();
    await link.scrollIntoViewIfNeeded();
    if(visit==='repeat')await delay(1100);
    const steps=[];
    const listener=r=>{
     if(!r.request().isNavigationRequest())return;
     const url=new URL(r.url());
     const route=url.pathname.replace(/^(\/identity\/(?:flow|auth)|\/_lp\/enter)\/.*/,'$1');
     const known=/^\/(?:oidc\/booking(?:\/(?:callback|receipt))?|_lp\/enter|identity\/(?:auth|flow)|sso\/(?:callback|start)|login)?$/;
     steps.push([[lp,booking].includes(url.origin)?url.host:'[other]',known.test(route)?route:'[other]',r.status()]);
    };
    let clicks=0;
    const click=async l=>{await l.click();clicks++};
    ctx.on('response',listener);
    try{
     const started=performance.now();
     const [b]=await Promise.all([ctx.waitForEvent('page'),click(link)]);
     if(before){
      await click(b.locator('a#continue'));
      if(visit==='first'){
       await click(b.locator('a[href="/sso/start"]'));
       await click(b.locator('button[name="decision"][value="allow"]'));
      }
     }
     await b.waitForURL(booking+'/');
     const badge=b.locator('.user-pill');
     await badge.waitFor({state:'visible'});
     const ms=Math.round(performance.now()-started);
     assert.equal(await badge.innerText(),before?u.name:'LP · '+u.name+'（员工）');
     assert.equal(await b.locator('.user-role-pill').innerText(),'公司员工');
     assert.equal(steps.some(([,route])=>route==='/oidc/booking/receipt'),before);
     assert.equal(steps.at(-1)[2],200);
     const redirects=steps.filter(([,,s])=>s>=300&&s<400).length;
     report.runs.push({group,visit,clicks,redirects,ms,steps});
     console.log('LP',variant,group,visit,{clicks,redirects,ms});
     await b.close();
    }catch(e){
     console.warn('Benchmark interrupted',variant,group,visit,steps);
     throw e;
    }finally{ctx.off('response',listener)}
   }
   assert.equal(sql("SELECT lp_username,role FROM app_user WHERE lp_subject='internal:102'"),u.username+'|user');
   await p.goto(lp+'/identity/logout');
   const [exit]=await Promise.all([p.waitForResponse(r=>r.url()===lp+'/identity/logout'&&r.request().method()==='POST'),
    p.locator('button.submit').click()]);
   assert.equal(exit.status(),303);
   assert.equal((await ctx.request.get(lp+'/oidc/session',{ignoreHTTPSErrors:true,maxRedirects:0})).status(),401);
  }finally{await ctx.close()}
 }
 for(const visit of visits){
  const rows=report.runs.filter(r=>r.visit===visit);
  const times=rows.map(r=>r.ms).sort((x,y)=>x-y);
  report.summary[visit]={n:rows.length,medianMs:times[2],minMs:times[0],maxMs:times[4],
   clicks:rows[0].clicks,redirects:rows[0].redirects};
  assert(rows.every(r=>r.clicks===rows[0].clicks&&r.redirects===rows[0].redirects));
 }
 fs.writeFileSync(path.join(out,'bench-'+variant+'.json'),JSON.stringify(report,null,2)+'\n');
};
