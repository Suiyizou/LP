'use strict';
// Generate a static, offline report only from a completed dual-site run.
// Keep media relative and only interpolate allowlisted evidence fields.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const out = path.resolve(__dirname, '../../../output/playwright/booking-sso');
function read(name) {
  const file = path.join(out, name + '.json');
  assert(fs.existsSync(file), `缺少 ${name}.json，请先完成浏览器验收。`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
const before = read('before'), report = read('after');
const {accounts, proof, exceptions} = report;
const escape = value => String(value).replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const dates = new Intl.DateTimeFormat('zh-CN', {
  dateStyle:'medium', timeStyle:'medium', timeZone:'Asia/Shanghai'
});
const files = new Set();
function media(name) {
  assert(/^[a-z-]+\.(?:png|mp4)$/.test(name), '不支持的媒体名称');
  assert(fs.statSync(path.join(out, name)).size > 0, name);
  files.add(name);
  return './' + name;
}
function link(name, label) {
  return `<a href="${media(name + '.png')}" target="_blank" rel="noopener">${label}</a>`;
}
const stages = {first:'首次进入', repeat:'再次进入'};
const brands = {lp:'LP', drewes:'Drewes'};
const roles = {admin:'admin', employee:'user', customer:'quote_only'};
const entries = {menu:'左侧菜单', card:'首页卡片', customer:'客户工作台'};
const ids = Object.keys(roles).flatMap(role => Object.keys(brands).map(site => site + '-' + role));
const people = ids.map(id => accounts.find(a => a.tag === id));
function run(record, visit) {
  const r = record.runs.find(r => r.visit === visit);
  assert(r && ['ms','clicks','redirects'].every(k => Number.isSafeInteger(r[k]) && r[k] >= 0));
  assert.equal(r.redirects, r.steps.filter(step => step[2] >= 300 && step[2] < 400).length);
  return r;
}
assert(proof.unmodifiedNative && before.proof.unmodifiedNative && proof.app === 'Auto-booking');
assert.equal(proof.manifestSha256, before.proof.manifestSha256);
assert.equal(before.account, 'lp-employee');
assert.equal(accounts.length, ids.length);
assert.equal(new Set(accounts.map(a => a.bookingId)).size, 6);
assert.equal(new Set(accounts.map(a => a.localSubject)).size, 6);
assert.equal(new Set(accounts.map(a => a.taskId)).size, 6);
assert(Array.isArray(exceptions) && exceptions.length, '缺少异常场景报告');
for (const a of people) {
  assert(a && a.role === roles[a.tag.split('-')[1]] && a.status === 'queued' && a.checks);
  for (const visit of Object.keys(stages)) {
    const r = run(a, visit);
    assert(r.clicks === 1 && r.method === 'POST' && r.steps.at(-1)[2] === 200);
    assert(!r.steps.some(([,route]) => ['/oidc/booking/receipt','/login','/identity/flow'].includes(route)));
  }
}
const staff = people.find(a => a.tag === before.account);
const compared=['before','after'].every(id=>fs.existsSync(path.join(out,'bench-'+id+'.json')));
const measurementsByVersion=compared?['before','after'].map(id=>{
  const sample=read('bench-'+id);
  assert(sample.variant===id&&sample.entry==='menu'&&!sample.recording&&sample.browser===report.browser);
  assert(sample.proof.manifestSha256===proof.manifestSha256&&sample.account===staff.tag);
  for(const visit of Object.keys(stages)){
    const rows=sample.runs.filter(r=>r.visit===visit).sort((a,b)=>a.ms-b.ms);
    assert(rows.length===5&&new Set(rows.map(r=>r.group)).size===5);
    assert.equal(rows[2].ms,sample.summary[visit].medianMs);
    for(const row of rows){
      assert.equal(row.clicks,sample.summary[visit].clicks);
      assert.equal(row.redirects,sample.summary[visit].redirects);
      assert.equal(row.redirects,row.steps.filter(s=>s[2]>=300&&s[2]<400).length);
    }
  }
  return sample;
}):[];
function timingDetails(){
  if(!compared)return '';
  return '<details><summary>查看无录屏对照的 20 次计时（毫秒）</summary><div class="table"><table><thead><tr><th>场景</th><th>第 1 组</th><th>第 2 组</th><th>第 3 组</th><th>第 4 组</th><th>第 5 组</th><th>中位数</th></tr></thead><tbody>'+
    Object.entries(stages).map(([visit,name])=>measurementsByVersion.map((sample,i)=>
      '<tr><th>'+name+' · '+(i?'优化后':'优化前')+'</th>'+
      sample.runs.filter(r=>r.visit===visit).map(r=>'<td>'+Number(r.ms)+'</td>').join('')+
      '<td><strong>'+Number(sample.summary[visit].medianMs)+'</strong></td></tr>').join('')).join('')+
    '</tbody></table></div></details>';
}
const metrics = [['clicks','点击','次'], ['redirects','重定向','次'], ['ms','耗时','ms']];
function chart(visit) {
  const [old,now]=compared?measurementsByVersion.map(s=>({...s.summary[visit],ms:s.summary[visit].medianMs})):
    [run(before,visit),run(staff,visit)];
  return `<article class="chart">
    <h3>${stages[visit]}</h3>
    ${metrics.map(([key, title, unit]) => {
      const max = Math.max(old[key], now[key], 1);
      const bar = (r, name) => `<div class="bar ${name}">
        <span>${name === 'new' ? '优化后' : '优化前'}</span>
        <div><b style="width:${(100 * r[key] / max).toFixed(2)}%"></b></div>
        <strong>${r[key]} ${unit}</strong></div>`;
      return `<div class="metric"><h4>${title}</h4><div>${bar(old,'old')}${bar(now,'new')}</div></div>`;
    }).join('')}
  </article>`;
}
function trace(record, visit, caption) {
  const {steps} = run(record, visit);
  return `<div><h4>${caption} · ${stages[visit]}</h4><ol>${steps.map(([,route,status]) => {
    // Only path names, even when the browser used a callback or one-use handoff.
    assert(/^\/[a-z/_-]*$/.test(route) && Number.isInteger(status));
    return `<li><code>${route}</code> <b>${status}</b></li>`;
  }).join('')}</ol></div>`;
}
function videos(a) {
  return Object.entries(stages).map(([visit, title]) => {
    const v = a.videos.find(v => v.visit === visit);
    assert(v && v.seconds > 0 && v.file === a.tag + '-' + visit + '.mp4');
    const file = media(v.file), r = run(a, visit);
    return `<figure><video controls playsinline preload="metadata" src="${file}"
        aria-label="${escape(a.display)}${title}" poster="${media(a.tag + '-workbench.png')}"></video>
      <figcaption><h3>${brands[a.tag.split('-')[0]]} · ${title}</h3>
        <a href="${file}">MP4 · ${v.seconds.toFixed(2)} 秒</a>
        <p>${entries[r.entry]}　/　${r.clicks} 次点击　/　${r.redirects} 次重定向　/　${r.ms} ms</p>
      </figcaption></figure>`;
  }).join('');
}
function screenshots(a) {
  const src = media(a.tag + '-booking.png');
  const extras = a.role === 'admin' ? [['audit','客户询价记录']] :
    a.role === 'quote_only' ? [['form','询价表单']] : [];
  const images = [['workbench','工作台'], ['first','首次进入'], ['booking','再次进入'], ['tasks','本人任务'], ...extras];
  return `<figure><a class="image" href="${src}" target="_blank" rel="noopener">
    <img src="${src}" alt="${escape(a.display)}再次进入 Auto-booking 的完整画面" loading="lazy" width="1580" height="940"></a>
    <figcaption><h3>${escape(a.display)}</h3><code>${a.role}</code>
      <div class="links">${images.map(([id,title]) => link(a.tag + '-' + id, title)).join('')}</div>
    </figcaption></figure>`;
}
function permissions(a) {
  const {own,other,redirect,orders,audit} = a.checks;
  const cell = status => {
    assert([200,303,403].includes(status));
    return `<td>${({200:'可读',303:'跳回',403:'拒绝'})[status]} <small>${status}</small></td>`;
  };
  assert.equal(redirect,'/compare');
  return `<tr><th scope="row">${escape(a.display)}</th><td><code>${a.role}</code></td>
    ${[own,other,orders,audit].map(cell).join('')}</tr>`;
}
function identity(a) {
  return `<tr>${[a.display,a.login,a.email,a.localSubject,a.bookingId].map(v => `<td>${escape(v)}</td>`).join('')}</tr>`;
}
function measurements(a) {
  return `<tr><th scope="row">${escape(a.display)}</th>${Object.keys(stages).map(visit => {
    const r = run(a, visit);
    return `<td>${entries[r.entry]}</td><td>${r.clicks}</td><td>${r.redirects}</td><td>${r.ms}</td>`;
  }).join('')}</tr>`;
}
function exceptionRows() {
  return exceptions.map(({name,result}) => {
    assert(typeof name === 'string' && name.trim() && typeof result === 'string' && result.trim());
    return `<tr><th scope="row">${escape(name)}</th><td>${escape(result)}</td></tr>`;
  }).join('');
}

const html = `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self' file:; media-src 'self' file:; base-uri 'none'; form-action 'none'">
<title>LP 与 Drewes 订舱登录实测</title>
<style>
:root{--ink:#182f46;--muted:#52667b;--line:#d8e1e6;--sea:#006e65;--paper:#f6f9fa;--deep:#10293f}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.7 "Segoe UI","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}
header{color:#fff;background:var(--deep);border-top:5px solid #27b7a5}
.wrap{width:min(1160px,93%);margin:auto}
header .wrap{padding:30px 0 28px}
.top,.head,.links,nav,figcaption{display:flex;align-items:center;gap:8px 20px;flex-wrap:wrap}
.top,.head,figcaption{justify-content:space-between}
.top{color:#c4d7e5;font-size:14px}
.top b{color:#6de6d3;letter-spacing:.04em}
h1,h2,h3,h4,p,figure{margin:0}
h1{font-size:clamp(28px,3.4vw,43px);line-height:1.35;margin:24px 0 10px}
header p{color:#d6e5ee;max-width:56em}
nav{margin-top:22px;gap:8px 28px}
a,summary{color:#005e90;text-decoration-thickness:1px;text-underline-offset:4px}
nav a{color:#fff;font-size:15px;text-decoration-color:#5991a8}
a:hover,summary:hover{color:var(--sea)}
nav a:hover{color:#87f0dc}
:focus-visible{outline:3px solid #de8b18;outline-offset:4px}
section{padding:38px 0;border-bottom:1px solid var(--line)}
h2{font-size:clamp(22px,2.5vw,28px);line-height:1.4}
h2 span{font:600 .74em/1 "Segoe UI",sans-serif;color:var(--sea);margin-right:.8em}
h3{font-size:18px}h4{font-size:15px}
p{color:var(--muted);margin:8px 0 0}
.head p,.head a{font-size:14px;margin:0}
.grid,.split,.traces{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;margin-top:20px}
article,figure,.table,details,.flow{border:1px solid var(--line);background:white;border-radius:9px}
.chart{padding:20px 24px}
.metric{display:grid;grid-template-columns:4.5em 1fr;gap:8px;align-items:center;margin-top:15px}
.bar{display:grid;grid-template-columns:3.5em 1fr 5em;gap:10px;font-size:14px;align-items:center;color:var(--muted)}
.bar strong{text-align:right}
.bar div{background:#edf1f3}
.bar div,.bar b{height:12px;border-radius:2px}
.bar b{display:block;background:#9aabbd}
.new{color:var(--sea)}.new b{background:var(--sea)}
.note,small,figcaption p{font-size:14px;color:var(--muted)}
.note{margin-top:14px}
details{margin-top:16px}
summary{cursor:pointer;padding:12px 18px;font-weight:600}
.traces{grid-template-columns:repeat(4,minmax(0,1fr));margin:0;padding:10px 20px 16px;gap:18px}
ol{padding-left:20px;margin:8px 0}
.traces li{font-size:13px;padding:2px 0;overflow-wrap:anywhere}
.traces code{color:var(--muted);font-size:12px}
.traces b{color:var(--sea)}
figure{overflow:hidden}
video,img{display:block;width:100%;height:auto;aspect-ratio:1580/940;object-fit:contain;background:#e8eef2;border-bottom:1px solid var(--line)}
.image{display:block;cursor:zoom-in}
.image:hover,.image:focus-visible{outline:3px solid var(--sea);outline-offset:-3px}
figcaption{padding:15px 18px 16px;gap:4px 12px}
figcaption p,figcaption .links{width:100%;margin:2px 0 0}
.links,figcaption a{font-size:14px}
code{font: .92em/1.5 Consolas,monospace;color:var(--sea);overflow-wrap:anywhere}
.table{margin-top:16px;overflow:auto}
details .table{border:0;margin:0}
table{border-collapse:collapse;width:100%;white-space:nowrap;text-align:left;font-size:15px}
th,td{padding:12px 16px;border-bottom:1px solid #e4ebef}
thead th{background:#eaf1f4;color:#294861;font-size:14px}
tbody tr:last-child>*{border:0}
tbody tr:hover{background:#f4f9fb}
.identity td:nth-child(4){white-space:normal;overflow-wrap:anywhere;min-width:190px;max-width:245px;font:13px Consolas,monospace}
.exceptions{white-space:normal;overflow-wrap:anywhere}
.exceptions th{width:26%;vertical-align:top}
.exceptions td{color:#344e64}
aside{padding:14px 18px;font-size:15px;margin-top:16px;background:#fff4dd;border-left:4px solid #d39421;color:#694600}
.flow{padding:24px;margin-top:20px}
.step{padding:15px 20px;background:#eff4f7;max-width:850px;margin:auto;text-align:center;border-radius:6px}
.step p,.lane p{font-size:15px;margin-top:4px}
.arrow{text-align:center;color:var(--sea);font-size:22px;line-height:1.6}
.split{margin:0}
.lane{padding:16px 20px;border:1px solid var(--line);border-top:3px solid #3778a4;border-radius:6px}
.lane h4{color:#14517d;margin-bottom:7px;font-size:16px}
.lane + .lane{border-top-color:var(--sea)}
.lane + .lane h4{color:var(--sea)}
.lane li{padding:2px 0;font-size:15px}
.end{background:#e0f5f0;color:#00564e}
footer{padding:25px 0 40px}
footer p{font-size:14px}footer .links{margin-top:12px}
@media(max-width:970px){.traces{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:780px){
  .grid,.split{grid-template-columns:minmax(0,1fr);gap:14px}
  .wrap{width:92%}.chart,.flow{padding:14px}
  section{padding:28px 0}.metric{grid-template-columns:3.6em 1fr}
  .bar{gap:6px;font-size:13px}nav{gap:8px 18px}
  th,td{padding:10px;font-size:14px}
  .step,.lane{padding:12px}.links{gap:6px 14px}
}
@media(max-width:530px){.traces{grid-template-columns:1fr}}
@media print{
  body{background:white;font-size:12px}
  header,.top,.top b,header p{background:white;color:#111}
  section{padding:14px 0}nav{display:none}.wrap{width:100%}
  article,figure,tr,.lane,.step{break-inside:avoid}
  .table{overflow:visible}th,td{font-size:11px;padding:6px}
}
</style></head>
<body>
<header><div class="wrap">
  <div class="top"><b>LP　 /　 Drewes　 /　 Auto-booking</b><span>本机浏览器验收　·　${dates.format(new Date(report.when))} 北京时间</span></div>
  <h1>两站六个账号，首次和再次进入都只需一次点击</h1>
  <p>从已登录的工作台点击「订舱平台」，新标签页直接显示原版 Booking 首页。六个账号共 ${people.length * 2} 次进入，均未显示联调回执、原生登录页或授权确认页。</p>
  <nav aria-label="报告目录">
    <a href="#delta">前后对比</a><a href="#video">浏览器录屏</a><a href="#gallery">六人实拍</a>
    <a href="#access">权限核对</a><a href="#flow">登录流程</a><a href="#edge">异常场景</a>
  </nav>
</div></header>
<main class="wrap">
<section id="delta">
  <div class="head"><h2><span>01</span>LP 员工进入 Booking 的前后对比</h2><p>${escape(staff.display)}　·　同一版本 Booking</p></div>
  <p>旧入口先用联调客户端兑换一次授权码，再显示回执。点「继续」只会打开 Booking 根地址，首次进入还要选择 LP 登录并授权。新入口直接启动正式登录或复用已核验的会话。</p>
  <div class="grid">${chart('first')}${chart('repeat')}</div>
  <p class="note">从点击工作台入口开始计时，到首页账号标签可见为止。点击次数包含入口，重定向只统计浏览器页面导航中的 HTTP 3xx。脚本自动点击，不计人工阅读时间。旧版仅实测 LP 员工。${compared?'图中耗时为两版分别使用左侧菜单、关闭录屏后各 5 组的中位数。每组使用新浏览器上下文，首入后关掉订舱标签再进入，组末实际退出。下方录屏和六人实拍为独立单次计时。':'每个场景各测一次。'}</p>
  ${timingDetails()}
  <details><summary>查看 LP 员工四次导航的路径和响应码</summary>
    <div class="traces">${Object.keys(stages).map(visit => trace(before, visit, '优化前') + trace(staff, visit, '优化后')).join('')}</div>
  </details>
  <details><summary>查看六个账号的入口、点击、重定向和耗时</summary>
    <div class="table"><table><thead><tr><th rowspan="2">来源与身份</th>
      <th colspan="4">首次进入</th><th colspan="4">再次进入</th></tr>
      <tr>${'<th>入口</th><th>点击</th><th>重定向</th><th>毫秒</th>'.repeat(2)}</tr></thead>
      <tbody>${people.map(measurements).join('')}</tbody></table></div>
  </details>
</section>
<section id="video">
  <h2><span>02</span>从工作台到订舱首页的四段录屏</h2>
  <p>两站员工首次从左侧菜单进入，关闭订舱标签页后再从首页卡片进入。录屏保留点击前和到达后的停留时间，页面加载耗时单独标在视频下方。</p>
  <div class="grid">${people.filter(a => a.role === 'user').map(videos).join('')}</div>
</section>
<section id="gallery">
  <div class="head"><h2><span>03</span>六个账号的原版 Booking 首页</h2>
    <div class="links">${link('lp-login','LP 登录页')}${link('drewes-login','Drewes 登录页')}</div></div>
  <p>点击截图查看再次进入时的原图。图下方可分别打开工作台、首次进入和询价任务的截图。</p>
  <div class="grid">${people.map(screenshots).join('')}</div>
</section>
<section id="access">
  <h2><span>04</span>原生角色与数据访问权限</h2>
  <p>两站同角色使用相同的登录名和站内编号。认证中心分配独立主体，Booking 用签发方和主体标识识别账号。六人分别提交一条本地询价，任务列表各自仅显示本人任务。</p>
  <div class="table"><table><thead><tr>
    <th>来源与身份</th><th>Booking 角色</th><th>本人任务</th><th>另一站同角色任务</th><th>订单</th><th>客户询价记录</th>
  </tr></thead><tbody>${people.map(permissions).join('')}</tbody></table></div>
  <p class="note">数字为直接请求原版业务页面得到的 HTTP 状态码。303 表示返回自己的比价页，无法查看另一站同角色账号的任务详情。</p>
  <aside><strong>管理员权限边界</strong>　LP 与 Drewes 的普通管理员均能看到两站客户的询价记录。此项沿用原版 Booking 权限，仍需业务方确认是否接受跨站可见。</aside>
  <details><summary>核对登录名、测试邮箱、主体标识与 Booking 账号编号</summary>
    <div class="table"><table class="identity"><thead><tr>
      <th>来源与身份</th><th>登录名</th><th>邮箱</th><th>认证中心主体</th><th>Booking 编号</th>
    </tr></thead><tbody>${people.map(identity).join('')}</tbody></table></div>
  </details>
  <p>Booking 原生超级管理员以独立身份登录，可查看全部六条本地任务。两站的单点登录均不授予 <code>super_admin</code>。</p>
  <div class="links">${link('native-login','原生账号登录页')}${link('super-admin','超级管理员任务列表')}</div>
</section>
<section id="flow">
  <h2><span>05</span>工作台登录流程</h2>
  <p>两站使用各自的用户目录和登录会话。认证中心向同一套原版 Booking 提供身份，入口网关负责确认浏览器的订舱会话属于当前用户。</p>
  <div class="flow">
    <div class="step"><h3>LP 或 Drewes 工作台 → 点击「订舱平台」</h3>
      <p>同源提交 <code>POST /oidc/booking</code>。核对工作台会话、页面版本、资料共享范围和最新订舱权限。</p></div>
    <div class="arrow" aria-hidden="true">↓</div>
    <div class="step"><h3>Booking 同域网关接收一次性入口请求</h3>
      <p>在 <code>/_lp/enter</code> 校验来源、登录主体、中心会话与授权。若存在订舱会话，还需核对服务端绑定并向原版应用确认会话有效。</p></div>
    <div class="arrow" aria-hidden="true">↓</div>
    <div class="split">
      <div class="lane"><h4>首次进入、订舱会话失效或需重建</h4>
        <ol><li>网关在服务端调用 Booking 的 <code>/sso/start</code>，替换旧会话，登记本次登录请求。</li>
          <li>浏览器跳到 <code>/identity/auth</code>。认证中心核对当前账号、请求参数和本次工作台授权，再签发一次性授权码。</li>
          <li>原版 <code>/sso/callback</code> 验证 state，用 PKCE 换取令牌，核验签名、签发方、受众和 nonce，并比对用户资料与订舱权限。</li>
          <li>Booking 同步角色并建立独立会话。网关将新会话与当前主体及授权绑定。</li></ol>
      </div>
      <div class="lane"><h4>再次进入，双方会话有效且主体一致</h4>
        <ol><li>网关对照主体标识、中心会话及授权记录，核对账号状态、角色和权限版本。</li>
          <li>原版 Booking 确认该会话仍有效，账号可用且会话版本一致。</li>
          <li>复用已确认的会话，跳过授权码交换。仅凭浏览器存在 Cookie 无法进入此分支。</li></ol>
      </div>
    </div>
    <div class="arrow" aria-hidden="true">↓</div>
    <div class="step end"><h3>打开原版 Auto-booking 首页</h3>
      <p>后续携带统一登录会话的受保护请求继续核对中心授权，Booking 负责原生角色和业务数据权限。</p></div>
  </div>
  <p><strong>需要交互时</strong>　工作台会话失效时尝试一次登录恢复。缺少登录状态、资料或必要授权时才进入相应页面。身份冲突、撤权、回调失效或认证异常时中止请求，用户可从当前工作台重新进入。</p>
  <p><strong>直接访问 Booking</strong>　原生账号保留独立登录。直接发起的 OIDC 登录按现有授权处理，不会因访问网址自动取得首次授权。</p>
</section>
<section id="edge">
  <h2><span>06</span>账号切换与异常场景</h2>
  <p>同一浏览器从 LP 员工切换到 Drewes 客户后，旧工作台会话返回 401。刷新原 Booking 标签页后显示新客户身份，订单入口消失。</p>
  <div class="table"><table class="exceptions"><thead><tr><th>测试场景</th><th>本轮观察结果</th></tr></thead>
    <tbody>${exceptionRows()}</tbody></table></div>
  <aside><strong>本地验证范围</strong>　Drewes 归档后端缺少菜单权限接口，本轮为测试账号另配权限。正式接入须验证真实权限数据源。现有方案保留 Booking 源码，需要在 Booking 域部署同域网关并限制对原版服务的直接访问。已打开的页面可能保留原画面，服务端在下次请求时重新校验权限。</aside>
  <p>本轮使用虚构账号和隔离数据库。询价任务只写入本地队列，未连接船司、下单或支付。没有在生产环境执行本次测试。</p>
</section>
</main>
<footer class="wrap">
  <b>验收数据与版本</b>
  <p>原版 Auto-booking ${escape(proof.commit)}　·　数据库 ${escape(proof.schema)}　·　已核对 ${proof.verifiedFiles} 个文件　·　Chrome ${escape(report.browser)}</p>
  <p>优化前使用 ${escape(before.snapshot)}，采集于 ${dates.format(new Date(before.when))}。优化后采集于 ${dates.format(new Date(report.when))}。均为北京时间。</p>
  <div class="links"><a href="./before.json">旧流程记录</a><a href="./after.json">双站记录</a>${compared?'<a href="./bench-before.json">旧版五组</a><a href="./bench-after.json">新版五组</a>':''}<a href="./交付与回滚.md">交付与回滚</a><a href="#delta">返回对比</a></div>
</footer></body></html>`;

fs.writeFileSync(path.join(out, '实拍验收.html'), html, 'utf8');
console.log('实拍验收.html 已生成，关联媒体', files.size, '个');
