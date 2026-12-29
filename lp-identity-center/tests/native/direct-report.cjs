'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=path.resolve(__dirname,'../../../output/LP-订舱直达-20261218');
const data=JSON.parse(fs.readFileSync(path.join(dir,'result.json'),'utf8'));
assert(data.nativeLoginUnchanged && data.sameBrowserSwitch.oldSession===401 && data.sameBrowserSwitch.staleSubmit===409);
assert(data.templatesUnchanged && data.unboundStatus===403 && data.bookingLogoutKeepsLP && data.roles.length===3);
assert.deepEqual(data.taskScope,{own:4,othersDenied:12,crossCompanyDenied:2});
assert(data.passwordLogin.beforeSSO && data.passwordLogin.afterSSO && data.passwordLogin.wrongOwnerBlocked);
assert(data.expiry.old===401 && data.expiry.reentryWithoutPassword && data.disabled===403 && data.roleMismatch===403);
const titles={admin:'管理员',employee:'员工',customer:'客户 A',consignee:'客户 B'};
const people=[...data.roles.map(row=>({...row,id:row.role})),{...data.secondCustomer,id:'consignee'}];
const views=['LP','Auto-booking','tasks'];
const labels=['LP 工作台','原版仪表盘','询价任务'];
const buttons=people.map(({id})=>`<button type="button" data-role="${id}">${titles[id]}</button>`).join('');
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const shots=people.map(({role,id,first,repeat,received,nativeRole,ownTaskOnly,nativePasswordCookie,repeatedCallback})=>{
 assert(repeatedCallback===409 && (id!=='consignee'||role==='customer'));
 assert(Object.hasOwn(titles,role) && received.role===role && nativeRole===(role==='customer'?'quote_only':'user'));
 assert(ownTaskOnly && nativePasswordCookie===false && received.email.endsWith('@example.org'));
 for(const trip of [first,repeat])assert.deepEqual(trip.filter(x=>x[2]===200),[['GET','AB/',200]]);
 return `<section id="${id}" hidden>
 <div class="receipt"><h2>Booking 后端收到的 LP 身份</h2>
 <div class="grid"><div>姓名或企业<strong>${esc(received.displayName)}</strong></div>
 <div>用户名<strong>${esc(received.username)}</strong></div>
 <div>个人邮箱<strong>${esc(received.email)}</strong></div>
 <div>LP 角色<strong>${titles[id]} · ${esc(received.role)}</strong></div></div>
 <p>本机试行 · Booking 识别为「${nativeRole==='quote_only'?'仅询价':'公司员工'}」。LP 管理员和员工各用独立普通账号，客户只看自己的询价。只读验收，不会发起真实查价或订单。</p></div>`+views.map((view,i)=>{
 const raw=fs.readFileSync(path.join(dir,id+'-'+view+'.png'));
 assert.equal(raw[0],137);
 const desc=titles[id]+' · '+labels[i];
 return `<figure><figcaption><b>0${i+1}</b> ${desc}</figcaption><img alt="${desc}" src="data:image/png;base64,${raw.toString('base64')}"></figure>`;
 }).join('')+'</section>';
}).join('');
fs.writeFileSync(path.join(dir,'三角色实测.html'),`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>LP 工作台进入 Auto-booking · 本机实测</title>
<style>
*{box-sizing:border-box} body{margin:0 auto;max-width:1280px;font:16px/1.7 "Microsoft YaHei UI",sans-serif;color:#132c4a;background:#f2f5f9;padding:4vw 3vw 50px}
header{font-size:13px;letter-spacing:1px;font-weight:700;color:#1764b7}h1{font-size:clamp(23px,3.2vw,38px);margin:7px 0;line-height:1.35}p{margin:8px 0 18px;color:#415976}
nav{position:sticky;top:0;background:#f2f5f9;padding:10px 0;border-bottom:1px solid #d7e0ed;display:flex;gap:6px;z-index:1}
button{font:inherit;padding:7px 23px;border:1px solid #cedbe9;background:white;color:#153761;cursor:pointer;border-radius:6px}
button[aria-pressed=true]{background:#0a58ba;color:white;border-color:#0a58ba}
figure{margin:20px 0 32px}img{display:block;width:100%;border:1px solid #ccd8e5;box-shadow:0 5px 18px #17385f0a}
figcaption{font-weight:600;margin:0 0 10px}b{color:#1264ce;margin-right:8px}footer{font-size:14px;border-left:3px solid #1966bf;padding-left:15px}
.receipt{padding:18px 22px;background:white;border:1px solid #d4e0ec;margin:18px 0 28px}.receipt h2{font-size:17px;margin:0 0 10px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;font-size:14px;color:#62768c}
.grid strong{display:block;color:#123559;font-size:17px}.receipt p{font-size:14px;margin:12px 0 0}
@media(max-width:560px){button{flex:1 1 auto;white-space:nowrap;padding:8px 5px;font-size:14px}h1{line-height:1.5}.receipt{padding:14px}}
</style>
<header>LOGISTICS PLUS　/　2026.12.18　/　本机浏览器实测</header>
<h1>登录 LP，点一次订舱，进入原版仪表盘</h1>
<p>选一个角色查看实拍。4 个账号首次和再次进入都直接打开仪表盘。各自能查到自己的测试任务，12 次跨账号查看均被拦截，包括两家客户互查。</p>
<nav aria-label="查看不同角色">${buttons}</nav>${shots}
<footer>本机隔离环境使用虚构账号及临时询价样例。Auto-booking 基于 ${data.commit.slice(0,7)}，仅接入后端认证，原版页面模板保持不变。<br>管理员切换为员工后旧会话失效。未绑定、停用、角色不符均被拒绝。直接访问无订舱会话的首页仍转到原版登录页。线上订舱未切换到本机版本。</footer>
<script>
function show(id){
 for(const b of document.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.role===id))
 for(const s of document.querySelectorAll('section'))s.hidden=s.id!==id
 window.scrollTo(0,0)
}
for(const b of document.querySelectorAll('button'))b.onclick=()=>show(b.dataset.role)
show('employee')
</script></html>`);
