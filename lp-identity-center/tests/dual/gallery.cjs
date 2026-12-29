'use strict';

// The gallery contains only an allowlist of screenshots and display fields.
// Never serialize the test runner's credentials, state or session material.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const out = path.resolve(__dirname, '../../../output/LP-Drewes-Booking');
const {accounts, checks, when, proof} = JSON.parse(fs.readFileSync(path.join(out, 'results.json'), 'utf8'));
assert(proof.unmodifiedNative && proof.app === 'Auto-booking');
assert.equal(new Set(accounts.map(a => a.bookingId)).size, 6);
assert.equal(new Set(accounts.map(a => a.taskId)).size, 6);
assert(checks.some(c => c.includes('super_admin sees all six')));
const date = new Intl.DateTimeFormat('zh-CN', {timeZone:'Asia/Shanghai', dateStyle:'medium', timeStyle:'short'}).format(new Date(when));
const images = {};
const people = [];
const roles = {admin:['管理员','admin'],employee:['员工','user'],customer:['客户','quote_only']};
function shot(id, title, file, caption) {
  if (!images[file]) {
    const png = fs.readFileSync(path.join(out, file + '.png'));
    assert.equal(png.subarray(0,8).toString('hex'), '89504e470d0a1a0a', file);
    images[file] = 'data:image/png;base64,' + png.toString('base64');
  }
  return {id, title, file, caption};
}

for (const [site, brand] of [['lp','LP'],['drewes','Drewes']]) {
  for (const [role, [label, expected]] of Object.entries(roles)) {
    const tag = site + '-' + role;
    const a = accounts.find(r => r.tag === tag);
    assert(a && a.role === expected && a.status === 'queued' && Number.isSafeInteger(a.taskId), tag);
    const name = a.display.replace(/^.*?·\s*/, '').replace(/（[^）]+）$/, '');
    const describe = {
      customer: '客户可创建询价。订单入口隐藏，直接访问订单页和客户询价记录均返回 403。',
      admin: '普通管理员可进入设置。切到「客户记录」可看两站客户的询价状态，任务列表仍只显示本人任务。',
      employee: '员工可以查价并进入订单页。系统设置指向基础资料，员工无法读取客户询价审计。'
    };
    const steps = [
      shot('login','统一登录',site+'-login',brand+' 的共用登录页，截图取自该站员工登录前。客户登录时还需提供客户码。'),
      shot('workbench','网站工作台',tag+'-workbench','从 '+brand+' 工作台点击「订舱平台」，浏览器在新标签页完成单点登录，无需再输入 Booking 密码。'),
      shot('booking','原版 Booking',tag+'-booking',describe[role])
    ];
    if (role === 'customer') steps.push(shot('form','填写询价',tag+'-form','使用客户身份填写起运港、目的港、船期和船司。提交后，本地任务进入队列。'));
    steps.push(shot('tasks','询价任务',tag+'-tasks','六个账号各创建一条任务。此账号仅看到本人任务 #'+a.taskId+'，另一站同角色账号的任务详情也无法打开。'));
    if (role === 'admin') steps.push(shot('audit','客户记录',tag+'-audit','本次仅列出两条客户记录，LP、Drewes 各一条。这里显示执行状态，不含员工任务或完整报价。'));
    people.push({tag, brand, name, label, role:a.role, display:a.display, id:a.bookingId, steps});
  }
}
people.push({tag:'native', brand:'Auto-booking', name:'原生账号', label:'超级管理员', role:'super_admin', display:'Booking 原生超级管理员',
  steps:[
    shot('login','原生登录','native-login','在 Booking 登录页展开原生账号入口。该账号独立登录，不经过 LP 或 Drewes。'),
    shot('tasks','全部询价任务','super-admin','超级管理员可查看两站六个账号提交的全部六条任务。普通管理员的客户询价记录仅显示其中两条。')
  ]
});

function render({people, images, date, version}) {
  const byId = id => document.getElementById(id);
  const set = (id, value) => byId(id).textContent = value;
  const buttons = [];
  let active, step;
  const img = byId('shot');
  function button(text, action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', action);
    return b;
  }
  set('version', 'Booking ' + version + '  ·  ' + date + ' 北京时间');
  set('count', Object.keys(images).length + ' 张原始截图');
  for (const [index, item] of people.entries()) {
    if (item.brand !== people[index-1]?.brand) {
      const group = document.createElement('h2');
      group.textContent = item.brand;
      byId('accounts').append(group);
    }
    const b = button(item.label, () => {
      const prior = active?.steps[step]?.id;
      const selected = item.steps.find(s => s.id === prior);
      choose(item, selected?.id || (item.tag === 'native' ? 'tasks' : 'booking'));
    });
    const who = document.createElement('span');
    who.textContent = item.name;
    b.append(who);
    buttons.push(b);
    byId('accounts').append(b);
  }
  function choose(person, id) {
    active = person;
    set('person', active.display);
    set('role', active.role + (active.id ? '   ·   ID ' + active.id : ''));
    buttons.forEach((b,i) => b.setAttribute('aria-pressed',String(people[i] === active)));
    byId('steps').replaceChildren(...active.steps.map((s, i) => button(s.title,()=>show(i))));
    show(active.steps.findIndex(s => s.id === id));
  }
  function show(index) {
    if (!active.steps[index]) return;
    step = index;
    const s = active.steps[step];
    for (const [i,b] of [...byId('steps').children].entries()) b.setAttribute('aria-pressed', String(i === step));
    byId('steps').children[step].scrollIntoView({block:'nearest',inline:'nearest'});
    img.alt = active.display + ' · ' + s.title;
    img.src = images[s.file];
    set('caption', s.caption);
    set('number', (step+1) + ' / ' + active.steps.length);
    byId('prev').disabled = !step;
    byId('next').disabled = step+1 === active.steps.length;
  }
  const dialog = byId('zoom');
  function zoom() {
    const full = byId('original');
    full.alt = img.alt;
    full.src = img.src;
    set('title',img.alt);
    dialog.showModal();
    byId('canvas').scrollTo(0,0);
  }
  byId('expand').onclick = byId('open').onclick = zoom;
  byId('close').onclick = () => dialog.close();
  byId('prev').onclick = () => show(step-1);
  byId('next').onclick = () => show(step+1);
  document.addEventListener('keydown', e => {
    if (dialog.open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      show(step + (e.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  choose(people.find(p => p.tag === 'drewes-employee'),'booking');
}

const data = JSON.stringify({people, images, date, version:proof.commit}).replaceAll('<','\\u003c');
const html = `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>LP × Drewes · 双站订舱联调实拍</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#132b46;background:#f2f5f9;font:14px/1.55 "Segoe UI","Microsoft YaHei",sans-serif}
header,header div,section>div,nav,footer,dialog div:first-child{display:flex;align-items:center;gap:12px}
header{background:#112942;color:#fff;justify-content:space-between;padding:13px 3.2vw}
header strong{font-size:17px;letter-spacing:.3px}header small{color:#c3d2e6}header b{background:#304967;color:#e7f3ff;font-size:12px;padding:3px 9px;border-radius:4px}
main{display:grid;grid-template-columns:218px minmax(0,1fr);gap:24px;padding:22px 3.2vw;max-width:1900px;margin:auto}
h1,h2,p,figure{margin:0}h1{font-size:21px;letter-spacing:-.4px}h2{margin:22px 10px 8px;color:#58708b;font-size:13px;letter-spacing:.6px}
aside{align-self:start}aside>strong{display:block;padding:3px 10px 10px;font-size:16px;border-bottom:1px solid #d2dce7}
button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;padding:0}
button:hover:not(:disabled){color:#135ac1;background:#e6eef9}button:disabled{cursor:default;opacity:.35}
button:focus-visible{outline:3px solid #f99847;outline-offset:2px}
#accounts button{display:flex;justify-content:space-between;align-items:center;width:100%;padding:10px 12px;margin-bottom:2px;border-radius:6px;font-weight:600}
#accounts button span{font-size:13px;font-weight:400;opacity:.87}#accounts button[aria-pressed=true]{background:#1559bb;color:white}
aside p{font-size:12px;color:#607693;line-height:1.9;border-top:1px solid #d2dce7;margin-top:22px;padding:14px 10px}
section{min-width:0}section>div{flex-wrap:wrap}#role{font:12px Consolas,monospace;color:#245898;background:#e4ecf9;padding:4px 9px;border-radius:4px;white-space:pre}
#expand{margin-left:auto;color:#1559bb;font-weight:600;padding:6px}
nav{overflow:auto;gap:20px;margin-top:8px;border-bottom:1px solid #d0dcea}
nav button{flex:none;padding:9px 1px;border-bottom:3px solid transparent;color:#536d88}
nav button[aria-pressed=true]{color:#114fae;font-weight:650;border-color:#145bc3}
footer{margin:12px 0;gap:8px}#caption{flex:1;font-size:14px;color:#354f6b;margin-right:16px}
footer button{width:30px;height:30px;border:1px solid #cbd9e8;font-size:19px;border-radius:5px;background:white}
#number{font-size:13px;color:#536d88;font-variant-numeric:tabular-nums}
figure{background:#dee6ef;border:1px solid #ccd9e7;box-shadow:0 6px 20px #1632590b}
#open{display:block;width:100%;cursor:zoom-in}#shot{display:block;width:100%;max-height:calc(100dvh - 266px);min-height:320px;object-fit:contain}
section>p{margin:10px 0 0;color:#506882;font-size:13px}section>p b{color:#954710;margin-right:8px}
dialog{width:98vw;max-width:98vw;max-height:96vh;padding:0;border:none;color:inherit}
dialog::backdrop{background:#091b34c9}dialog div:first-child{padding:10px 16px;justify-content:space-between}
#close{padding:3px 8px;color:#135ac1}#canvas{overflow:auto;max-height:calc(96vh - 55px);background:#e3ebf4}
#original{display:block;margin:auto;max-width:none}
@media(max-width:900px){
 header{padding:10px 16px}header small,aside>strong,aside p{display:none}
 main{grid-template-columns:1fr;padding:10px 14px;gap:14px}aside{min-width:0}#accounts{display:flex;align-items:center;overflow:auto;gap:5px}
 #accounts h2,#accounts button{flex:none;width:auto;margin:0;white-space:nowrap}
 #accounts h2{padding:0 6px 0 10px}#accounts button{display:grid;padding:6px 9px;background:#fff;font-size:13px}
 h1{font-size:17px}section>div{gap:5px}#role{font-size:11px}#shot{min-height:0;max-height:none}
 footer{flex-wrap:wrap}#caption{flex:1 0 100%;margin-right:0}nav{gap:15px}
}
</style></head>
<body>
<header><div><strong>LP × Drewes</strong>双站订舱联调<b>本地实拍</b></div><small id="version"></small></header>
<main>
<aside><strong>选择账号</strong><div id="accounts" role="group" aria-label="账号"></div>
<p><span id="count"></span> · 离线查看<br>切换账号可对比同一步骤。<br>按 ← → 切换步骤，点击图片放大。</p></aside>
<section>
<div><h1 id="person"></h1><span id="role"></span><button id="expand">查看原图 ↗</button></div>
<nav id="steps" aria-label="联调步骤"></nav>
<footer><p id="caption" aria-live="polite"></p><button id="prev" aria-label="上一步">←</button><span id="number"></span><button id="next" aria-label="下一步">→</button></footer>
<figure><button id="open" aria-label="打开原始截图"><img id="shot" alt=""></button></figure>
<p><b>测试数据</b>任务名中的平台和姓名由测试脚本填写。Booking 顶部的用户名称来自单点登录。六条任务已入本地队列，未向船司询价。</p>
</section>
</main>
<dialog id="zoom" aria-labelledby="title"><div><strong id="title"></strong><button id="close">关闭 · Esc</button></div><div id="canvas"><img id="original" alt=""></div></dialog>
<script>(${render.toString()})(${data});</script>
</body></html>`;
const dest = path.join(out, '双站联调实拍.html');
fs.writeFileSync(dest,html);
console.log(path.basename(dest), people.length+' accounts', Object.keys(images).length+' PNG');
