'use strict';
// Static gallery. Only the latest browser run and its local images are used.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const dir = path.resolve(__dirname, '../../../output/playwright/booking-live');
const {when,browser,accounts,switches,crossPlatform} = JSON.parse(fs.readFileSync(path.join(dir,'live-results.json'),'utf8'));
const date = new Intl.DateTimeFormat('zh-CN', {
  timeZone:'Asia/Shanghai',dateStyle:'medium',timeStyle:'medium'
}).format(new Date(when));
function label(s) {
  assert(typeof s==='string' && s.length<=100 && !/(?:https?:|token|password|[a-z0-9_-]{30,})/i.test(s));
  return s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
}
function count(n) {
  assert(Number.isFinite(n) && n>=0);
  return n;
}
function shot(image,title,stats) {
  assert(/^[a-z0-9_-]{1,50}\.png$/i.test(image) && fs.statSync(path.join(dir,image)).size>0);
  return `<figure><a href="./${image}" target="_blank" rel="noopener">
    <img src="./${image}" alt="${title}" loading="lazy"></a>
    <figcaption><b>${title}</b>${stats ? `<span>${stats}</span>` : ''}</figcaption></figure>`;
}
const names = new Map(accounts.map(a=>[a.tag,a.display]));
assert(accounts.length===6 && names.size===6 && switches.length===2);
const person = value => label(names.get(value) || value);
const metrics = r => `${count(r.clicks)} 次点击　${count(r.redirects)} 次重定向　${count(r.ms)} ms`;
const rows = accounts.map(a=>{
  assert(/^(lp|drewes)-(admin|employee|customer)$/.test(a.tag));
  return `<section><h2>${label(a.display)} <code>${label(a.role)}</code></h2>
    <div>${shot(a.tag+'-workbench.png','工作台')}
    ${shot(a.tag+'-first.png','首次进入',metrics(a.first))}
    ${shot(a.tag+'-repeat.png','再次进入',metrics(a.repeat))}</div></section>`;
}).join('');
const changes = switches.map(s=>shot(s.image,person(s.from)+' → '+person(s.to),
  `旧会话 ${count(s.oldStatus)}　订单 ${count(s.orders)}　询价审计 ${count(s.audit)}`)).join('');
assert(crossPlatform.differentSession && accounts.every(a=>a.sameSession));
const cross = shot(crossPlatform.image,person(crossPlatform.from)+' → '+person(crossPlatform.to),
  '同名 staff 跨站登录后更换会话，原标签刷新显示 Drewes 员工');
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self' file:; base-uri 'none'">
<title>本轮实拍 · LP 与 Drewes 订舱登录</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f4f7fa;color:#152f48;font:16px/1.6 "Segoe UI","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}
main{width:min(94%,1580px);margin:auto;padding:34px 0}
header,h2,figcaption{display:flex;align-items:center;gap:6px 14px;flex-wrap:wrap}
header{justify-content:space-between;border-bottom:2px solid #123957;padding-bottom:18px}
h1,h2,figure{margin:0}
h1{font-size:clamp(23px,2.5vw,34px)}
h2{font-size:20px;margin:26px 0 12px}
code{font-size:15px;color:#00665d;background:#d8f0ec;padding:2px 9px;border-radius:5px}
div{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
figure{background:white;border:1px solid #d8e1e9;border-radius:9px;overflow:hidden}
img,a{display:block;width:100%}
a{cursor:zoom-in}
a:hover,a:focus-visible{outline:3px solid #058672;outline-offset:-3px}
figcaption{padding:11px 14px;border-top:1px solid #e0e6eb;justify-content:space-between}
span{font-size:14px;color:#456076}
@media(max-width:920px){div,.switch{grid-template-columns:1fr}main{padding:20px 0}}
</style></head><body><main>
<header><h1>本轮实拍 · LP 与 Drewes 订舱登录</h1>
<span>${date} 北京时间　·　Chrome ${label(browser)}</span></header>
<p>用时从点击入口到订舱首页显示本人姓名。六次复入均核对了身份，沿用本人已有会话。点击图片可查看原图。</p>
${rows}<section><h2>同一浏览器切换账号</h2><p>下图均为原标签刷新后的画面。401 表示旧会话已失效，403 表示客户无权访问。</p><div>${changes}${cross}</div></section>
</main></body></html>`;
fs.writeFileSync(path.join(dir,'本轮实拍.html'),html,'utf8');
