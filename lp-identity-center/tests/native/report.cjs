'use strict';
// Reproduce only the unedited Chrome recordings and original page screenshots.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const dir=path.resolve(__dirname,'../../artifacts/native');
const proof=JSON.parse(fs.readFileSync(path.join(dir,'results.json'),'utf8'));
assert.equal(proof.source.verifiedFiles,726);
assert.equal(proof.templatesUnchanged,true);
assert.equal(proof.roles.length,3);
const data=proof.roles.map(r=>{
 const role=r.lpRole;
 assert(['admin','employee','customer'].includes(role));
 assert.equal(r.email,role+'@example.org');
 assert.equal(r.nativeEmail,r.email);
 assert.equal(r.headerEmail,r.email);
 assert.equal(r.afterLpLogout,401);
 assert(r.ownTaskOnly);
 const media=(suffix,mime='image/png')=>'data:'+mime+';base64,'+fs.readFileSync(path.join(dir,role+suffix),'base64');
 return {title:r.lpLabel,email:r.email,nativeEmail:r.nativeEmail,headerEmail:r.headerEmail,nativeLabel:r.headerRole,lp:role,native:r.nativeRole,task:r.sampleTask,
  video:media('.webm','video/webm'),dashboard:media('-dashboard.png'),consent:media('-consent.png'),
  tasks:media('-tasks.png'),login:media('-login.png'),mail:role==='admin'?null:media('-email.png')};
});
const date=new Date(proof.date).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'});
const html=`<!doctype html><html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; media-src data:; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>LP → Auto-booking｜三角色登录实录</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f1f5f9;color:#152f48;font:15px/1.55 "Segoe UI","Microsoft YaHei",sans-serif}
header{background:#0c263e;color:white}header div,main{max-width:1540px;width:94%;margin:auto}
header div,section,nav,.tabs{display:flex;align-items:center;gap:8px;flex-wrap:wrap}header div,section{justify-content:space-between}
header div{min-height:54px;padding:10px 0}header strong{border-left:3px solid #f99d4a;padding-left:12px}header small{color:#cddbea}
main{padding:20px 0 28px}h1{font-size:clamp(21px,2.2vw,30px);line-height:1.45;margin:0}section{margin-bottom:16px}
button{cursor:pointer;font:inherit;padding:8px 18px;color:#234463;background:white;border:1px solid #cbd7e4;border-radius:6px}
button:focus-visible{outline:3px solid #fc912e;outline-offset:2px}nav button[aria-pressed=true]{color:white;background:#105bd4;border-color:#105bd4}
.grid{display:grid;grid-template-columns:minmax(0,1fr) 306px;gap:16px}
article,aside{background:white;border:1px solid #d7e1ed;border-radius:10px;overflow:hidden}
.tabs{padding:10px 12px;gap:4px}.tabs button{font-size:14px;border:none;padding:7px 12px}
.tabs button[aria-pressed=true]{background:#e5efff;color:#054ab6;font-weight:600}
.view{aspect-ratio:1600/970;background:#eff3f8;display:grid;place-items:center}
.view video,.view img{display:block;width:100%;max-height:100%}.view img{cursor:zoom-in}
#caption{font-size:14px;margin:12px 16px;color:#3d5774}
aside{padding:19px;align-self:start}aside h2{font-size:17px;margin:0 0 10px}
aside h3{font-size:13px;color:#586e88;font-weight:500;margin:16px 0 2px}
aside p{margin:0;overflow-wrap:anywhere;font-size:16px;font-weight:600}
.flag{background:#eef5ff;color:#0a51bb;font-size:14px;padding:11px 13px;font-weight:600;border-radius:6px}
ul{border-top:1px solid #d9e3ed;padding:12px 0 0;margin:19px 0 0;list-style:none;font-size:14px}
li{margin:6px 0}li:before{content:'✓';margin-right:8px;color:#1463db;font-weight:bold}
footer{margin-top:15px;color:#536d88;font-size:13px}
dialog{padding:0;border:none;max-width:98vw;max-height:98vh}dialog img{display:block;max-width:98vw;max-height:98vh;cursor:zoom-out}
dialog::backdrop{background:#061729dc}
@media(max-width:970px){.grid{grid-template-columns:minmax(0,1fr)}.tabs{gap:2px;padding:8px}.tabs button{padding:7px 9px}main{padding-top:14px}}
</style></head>
<body><header><div><strong>LP　/　统一认证</strong><small>本地 Chrome 实测　·　${date}　·　原版 ${proof.source.commit.slice(0,7)}</small></div></header>
<main><section><h1>LP 登录中心 → Auto-booking</h1><nav aria-label="选择角色实录"></nav></section>
<div class="grid"><article><div class="tabs" aria-label="查看录屏与截图"></div><div class="view"></div><p id="caption" aria-live="polite"></p></article>
<aside><h2>邮箱核对</h2><div class="flag">三处邮箱一致</div><div id="details"></div>
<ul><li>原版仪表盘和询价页均可打开</li><li>再次进入无需重复登录</li><li>各账号只见自己的演示任务</li><li>退出 LP 后订舱会话失效</li></ul></aside></div>
<footer>切换按钮只用于查看实录。LP 自动识别角色。使用本地演示账号和隔离数据库，邮箱未经收件验证。未连接生产环境，未触发船司查价、下单或支付。</footer></main>
<dialog><img alt="原图，点击关闭"></dialog>
<script>
const data=${JSON.stringify(data).replaceAll('<','\\u003c')};
const steps={video:'登录实录',login:'统一登录',mail:'补填邮箱',consent:'确认授权',dashboard:'原版仪表盘',tasks:'询价任务'};
const notes={video:'点击播放。授权后留意右上角邮箱和角色，片尾再次从 LP 进入订舱。',login:'统一入口由 LP 识别账号身份，客户另填客户码。',mail:'首次登录需要补填个人邮箱。',consent:'核对 LP 提供的身份和邮箱，选择「授权并进入订舱」。',dashboard:'查看右上角的邮箱与角色。此页为 Auto-booking 原版仪表盘，点击图片放大。',tasks:'在原版询价任务页再次核对账号邮箱和任务归属。'};
const $=s=>document.querySelector(s);
let active=0,step='video';
function buttons(where,items,selected,choose){
 $(where).replaceChildren(...items.map(([key,text])=>{
  const el=document.createElement('button');el.textContent=text;el.setAttribute('aria-pressed',selected===key);
  el.onclick=()=>{choose(key);draw();$(where).querySelector('[aria-pressed=true]').focus({preventScroll:true})};return el;
 }));
}
function draw(){
 const x=data[active];
 if(!x[step])step='video';
 buttons('nav',data.map((r,i)=>[i,r.title]),active,i=>active=i);
 buttons('.tabs',Object.entries(steps).filter(([key])=>x[key]),step,key=>step=key);
 $('.view video')?.pause();
 const m=document.createElement(step==='video'?'video':'img');
 if(step==='video'){m.controls=true;m.playsInline=true;m.poster=x.dashboard;m.preload='metadata'}
 else{m.alt=x.title+' '+steps[step];m.tabIndex=0;m.setAttribute('role','button');
 m.onclick=()=>{$('dialog img').src=m.src;$('dialog').showModal()};
 m.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();m.click()}}}
 m.src=x[step];$('.view').replaceChildren(m);$('#caption').textContent=notes[step];
 const details=$('#details');details.replaceChildren();
 for(const [k,v] of [['LP 授权邮箱',x.email],['订舱账号邮箱',x.nativeEmail],['仪表盘右上角',x.headerEmail],['LP 角色 → 订舱角色',x.title+' → '+x.nativeLabel],['询价任务',x.task]]){
  const h=document.createElement('h3'),p=document.createElement('p');h.textContent=k;p.textContent=v;details.append(h,p);
 }
}
$('dialog').onclick=()=>$('dialog').close();draw();
</script></body></html>`;
fs.writeFileSync(path.join(dir,'三角色登录实录.html'),html);
