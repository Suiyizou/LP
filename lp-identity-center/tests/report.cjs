// Portable, offline viewer of the actual screenshots recorded by roles-sso.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const dir=path.resolve(__dirname,'../artifacts/roles');
const result=JSON.parse(fs.readFileSync(path.join(dir,'results.json'),'utf8'));
const labels={admin:'管理员',employee:'员工',customer:'客户'};
const entries=Object.keys(labels).map(role=>{
 const row=result.roles.find(r=>r.lpProfile.role===role);
 assert(row);
 const info=row.firstConsent.userInfo;
 assert.deepEqual(info,row.lpProfile);
 assert.equal(info.email,role+'@example.org');
 assert.equal(info.role,row.firstConsent.bookingAccess.role);
 assert.equal(info.sub,row.firstConsent.bookingAccess.sub);
 assert.deepEqual(row.reusedConsent.userInfo,info);
 assert.equal(row.withoutEmailScope.userInfo.email,undefined);
 assert.equal(row.afterLogout.firstConsent.userInfo,401);
 assert.equal(row.afterLogout.firstConsent.bookingAccess,401);
 const images=['login','email','consent',...(role==='customer'?['mobile']:[])].map(
   step=>'data:image/png;base64,'+fs.readFileSync(path.join(dir,role+'-'+step+'.png'),'base64'));
 return {role,label:labels[role],images,info,lp:row.lpDestination,filled:row.prefilled};
});
const day=new Date(result.checkedAt).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'});
const html=`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'unsafe-inline'">
<title>LP 统一认证中心 · 三角色实测</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f1f5fa;color:#112d4a;font:15px/1.6 'Segoe UI','Microsoft YaHei UI',sans-serif}
main,header>div{width:min(1440px,94vw);margin:auto}header{background:#0a2948;color:#fff}header>div,.line,nav,.steps{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
header>div,.line{justify-content:space-between}header>div{min-height:56px;padding:10px 0}
header span{color:#c9dcf4;font-size:13px}header b{border-left:3px solid #ff953a;padding-left:12px}
h1{font-size:clamp(22px,3vw,30px);margin:0}main{padding:22px 0 34px}.line{margin-bottom:16px}
button{cursor:pointer;font:inherit;border:1px solid #c7d5e5;border-radius:6px;background:white;color:#34516d;padding:7px 20px}
button[aria-pressed=true]{color:white;background:#0759dc;border-color:#0759dc}
button:focus-visible{outline:3px solid orange;outline-offset:3px}.grid{display:grid;grid-template-columns:minmax(0,1fr) 316px;gap:16px}
section,aside{background:white;border:1px solid #d8e1ec;border-radius:10px;overflow:hidden}
.steps{margin:12px;gap:5px}.steps button{font-size:14px;padding:6px 12px;border-color:transparent}
.steps button[aria-pressed=true]{background:#e6f0ff;color:#064abd;font-weight:600}
figure{margin:0;background:#e4ebf3;display:grid;place-items:center}img{display:block;width:100%;height:auto;cursor:zoom-in}
img.mobile{max-height:650px;width:auto;max-width:100%}p{margin:12px 16px;color:#435973;font-size:14px}
aside{padding:20px;align-self:start}h2{margin:0;font-size:18px}dl{margin:14px 0}dt{font-size:13px;color:#55718d}
dd{margin:1px 0 12px;overflow-wrap:anywhere;font-weight:600}ul{list-style:none;margin:17px 0 0;padding:14px 0 0;border-top:1px solid #dce4ed;font-size:14px}
li{margin:8px 0}li:before{content:'✓';color:#0759dc;padding-right:8px;font-weight:700}footer{margin-top:14px;color:#556a81;font-size:13px}
dialog{max-width:97vw;max-height:98vh;padding:0;border:0}dialog::backdrop{background:#06172dcc}dialog img{width:auto;max-width:97vw;max-height:96vh;cursor:zoom-out}
@media(max-width:950px){.grid{grid-template-columns:1fr}.steps button{padding:6px;font-size:13px}main{padding-top:15px}}
</style></head>
<body><header><div><b>LP　统一认证中心</b><span>本地验收　/　Chrome　/　${day}</span></div></header>
<main><div class="line"><h1>订舱单点授权实测</h1><nav aria-label="查看实测角色"></nav></div>
<div class="grid"><section><div class="steps" aria-label="查看截图"></div>
<figure><img id="shot" tabindex="0" role="button" alt="点击查看原图"></figure><p id="caption" aria-live="polite"></p></section>
<aside><h2>接收端核对结果</h2><dl></dl><ul><li>签名和账号标识匹配</li><li>同一会话再次进入免确认</li>
<li>未申请邮箱时不返回地址</li><li>退出后两个接口均返回 401</li></ul></aside></div>
<footer>切换角色仅用于比较截图。实际登录页由 LP 自动识别角色。使用本地模拟账号与 OIDC 测试接收端，未连接线上系统或 Auto-booking。点击图片可放大。</footer></main>
<dialog aria-label="原图"><img alt="原图，点击关闭"></dialog>
<script>
const data=${JSON.stringify(entries).replaceAll('<','\\u003c')};
let index=0,stage=2;
const el=s=>document.querySelector(s);
function buttons(selector,options,selected,change){
 el(selector).replaceChildren(...options.map((name,i)=>{
  const b=document.createElement('button');b.textContent=name;
  b.setAttribute('aria-pressed',i===selected);b.onclick=()=>{change(i);draw();el(selector).children[i].focus({preventScroll:true})};return b;
 }));
}
function draw(){
 const x=data[index];
 buttons('nav',data.map(item=>item.label),index,i=>{index=i;if(stage===3&&i!==2)stage=2});
 const names=['01　登录','02　'+(x.filled?'已填邮箱':'补填邮箱'),'03　授权确认','手机端'].slice(0,x.images.length);
 buttons('.steps',names,stage,i=>stage=i);
 const shot=el('#shot');shot.src=x.images[stage];shot.className=stage===3?'mobile':'';
 shot.alt=x.label+' · '+names[stage]+'，查看原图';
 el('#caption').textContent=stage===0?(x.role==='customer'?'客户需同时填写分配的客户码。':'使用 LP 账号和密码登录，客户码留空。'):
  stage===1?(x.filled?'本地管理员已预填示例邮箱，登录时跳过补填。':'首次登录需填写个人邮箱，保存后才能继续。'):
  '核对姓名、角色和邮箱，选择「授权并进入订舱」。取消后不会签发授权码。';
 const dl=el('dl');dl.replaceChildren();
 for(const [k,v] of [['角色 · role',x.label+' / '+x.info.role],['个人邮箱 · email',x.info.email],['邮箱状态 · email_verified',x.info.email_verified?'已验证':'未验证'],['账号标识 · sub',x.info.sub],['LP 登录落点',x.lp]]){
  for(const [tag,value] of [['dt',k],['dd',v]]){const node=document.createElement(tag);node.textContent=value;dl.append(node)}
 }
}
const dialog=el('dialog');
el('#shot').onclick=()=>{el('dialog img').src=el('#shot').src;dialog.showModal()};
el('#shot').onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();el('#shot').click()}};
dialog.onclick=()=>dialog.close();draw();
</script></body></html>`;
fs.writeFileSync(path.join(dir,'三角色单点授权实测.html'),html);
