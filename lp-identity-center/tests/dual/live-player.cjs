'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const out = path.resolve(__dirname,'../../../output/playwright/booking-live-video');
const videos = ['lp','drewes'].map(site=>{
  const video=JSON.parse(fs.readFileSync(path.join(out,site+'.json'),'utf8'));
  assert(video.site===site && video.file===site+'.mp4');
  for(const file of [video.file,site+'-raw.mp4']) assert(fs.statSync(path.join(out,file)).size>0);
  return video;
});
fs.writeFileSync(path.join(out,'timeline.json'),JSON.stringify({videos},null,2));
const titles = ['管理员首次进入','管理员再次进入','客户首次进入','客户再次进入'];
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const time = t => [Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':');
const pages = ['lp','drewes'].map(site=>{
  const name = site==='lp' ? 'LP' : 'Drewes';
  const v = videos.find(item=>item.site===site);
  assert(v && v.file===site+'.mp4' && Number.isFinite(v.seconds) && v.seconds>0);
  assert(v.chapters.length && v.entries.length===4);
  const chapters = v.chapters.map(({label,at})=>{
    assert(typeof label==='string' && Number.isFinite(at) && at>=0 && at<=v.seconds);
    return `<button type="button" data-at="${at}"><time>${time(at)}</time>${escape(label)}</button>`;
  }).join('');
  const entries = v.entries.map(({ms,redirects},i)=>{
    assert(Number.isFinite(ms) && ms>=0 && Number.isInteger(redirects) && redirects>=0);
    return `<li>${titles[i]}<strong>${ms} <small>ms</small></strong><span>${redirects} 次重定向</span></li>`;
  }).join('');
  return `<section id="${site}" aria-label="${name} 连续录屏" ${site==='lp'?'':'hidden'}>
    <div class="bar"><h2>${name} <span>连续录屏 · ${time(v.seconds)}</span></h2>
    <div class="links"><a href="./${v.file}" download="${v.file}">下载带提示版</a>
    <a href="./${site}-raw.mp4" download="${site}-raw.mp4">下载无标注原片</a></div></div>
    <div class="layout"><video controls playsinline preload="metadata" src="./${v.file}"
      aria-label="${name} 订舱登录录屏">请下载 MP4 播放。</video>
      <aside><h3>播放章节</h3>${chapters}</aside></div>
    <ul>${entries}</ul>
    <p>每次进入只点击一次订舱入口。计时从点击开始，到 Booking 首页显示当前用户姓名为止。最后回到原管理员标签页，刷新后可见客户身份和仅询价权限。</p></section>`;
}).join('');
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; media-src 'self' file:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>订舱登录真实录屏 · LP 与 Drewes</title>
<style>
*{box-sizing:border-box}
body{margin:0;color:#172f45;background:#f3f6f8;font:16px/1.55 "Segoe UI","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}
main{width:min(94%,1480px);margin:auto;padding:28px 0}
header,.bar,h2,nav{display:flex;align-items:center;flex-wrap:wrap;gap:12px}
header,.bar{justify-content:space-between}
header{padding-bottom:18px;border-bottom:1px solid #cbd7df}
h1,h2,h3,ul{margin:0}
h1{font-size:clamp(23px,2.4vw,34px)}
h2{font-size:21px}
h3{font-size:17px;padding:7px 12px 14px}
.bar{margin:19px 0 13px}
.links{display:flex;gap:20px;flex-wrap:wrap;font-size:15px}
p{font-size:15px;color:#48647a}
span,small{font-size:14px;font-weight:400;color:#48647a}
nav{border:1px solid #cedbe3;border-radius:10px;padding:4px;gap:3px;background:white}
button{cursor:pointer;font:inherit;color:inherit;border:0;background:none;padding:9px 12px;border-radius:6px;text-align:left}
button:hover{background:#eef4f6}
nav button{min-width:94px;text-align:center;font-weight:600;padding:7px 18px}
nav [aria-pressed=true]{background:#123851;color:white}
a{color:#00695e;font-weight:600;text-underline-offset:4px}
:focus-visible{outline:3px solid #e19321;outline-offset:2px}
.layout{display:grid;grid-template-columns:minmax(0,1fr) clamp(260px,23vw,335px);gap:18px;align-items:start}
video{display:block;width:100%;aspect-ratio:1600/964;max-height:67vh;object-fit:contain;background:#0b1825;border-radius:10px}
aside,ul{border:1px solid #d9e3e8;border-radius:10px;background:white}
aside{padding:14px 10px;max-height:67vh;overflow:auto}
aside button{display:flex;width:100%;gap:15px;font-size:15px;align-items:baseline;margin-top:3px}
time{font:14px Consolas,monospace;color:#56738c}
[aria-current=true]{background:#daf4ee;color:#005d53;font-weight:600}
[aria-current=true] time{color:#00695e}
ul{display:grid;grid-template-columns:repeat(4,1fr);list-style:none;margin-top:18px;padding:18px 0}
li{padding:0 24px;font-size:15px;color:#38546a}
li+li{border-left:1px solid #dde6eb}
strong{display:block;font-size:25px;color:#103851}
@media(max-width:900px){
 .layout{grid-template-columns:minmax(0,1fr)}
 main{padding:18px 0}
 aside{max-height:none}
 ul{grid-template-columns:repeat(2,1fr);row-gap:18px}
 li{padding:0 15px}li:nth-child(3){border-left:0}
}
</style></head><body><main>
<header><h1>订舱登录真实录屏</h1><nav aria-label="切换工作台">
<button type="button" aria-controls="lp" aria-pressed="true">LP</button>
<button type="button" aria-controls="drewes" aria-pressed="false">Drewes</button>
</nav></header>${pages}</main>
<script>
const tabs = document.querySelectorAll('nav button');
for(const tab of tabs) tab.onclick = () => {
  for(const item of tabs) {
    const section = document.getElementById(item.getAttribute('aria-controls'));
    if(item!==tab) section.querySelector('video').pause();
    section.hidden = item!==tab;
    item.setAttribute('aria-pressed',String(item===tab));
  }
};
for(const section of document.querySelectorAll('section')) {
  const video = section.querySelector('video');
  const chapters = Array.from(section.querySelectorAll('[data-at]'));
  function mark() {
    const position = chapters.filter(b=>Number(b.dataset.at)<=video.currentTime+0.02).at(-1);
    for(const chapter of chapters) chapter.setAttribute('aria-current',String(chapter===position));
  }
  for(const chapter of chapters) chapter.onclick = () => {
    video.currentTime = Number(chapter.dataset.at);
    video.play().catch(()=>{});
  };
  video.addEventListener('timeupdate',mark);
  video.addEventListener('seeked',mark);
  mark();
}
</script></body></html>`;
fs.writeFileSync(path.join(out,'真实录屏.html'),html,'utf8');
