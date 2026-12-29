'use strict';

// Run after the local booking-business.cjs suite. Do not bundle the raw report,
// LP login screen, signed URLs, credentials, or arbitrary files in this folder.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const out = path.resolve(__dirname, '../../../output/LP-Booking-角色业务联调');
const result = JSON.parse(fs.readFileSync(path.join(out, '实测结果.json'), 'utf8'));
assert.deepEqual(result.handover, {zhou:[4,2], chen:[4,6]});
assert.equal(result.access.length,25);
assert.equal(result.access.filter(r=>r.task===200 && r.compare===200).length,11);
assert.equal(result.access.filter(r=>r.task===404 && r.compare===404).length,14);
assert(result.requote && result.nativeLogin && result.staleViewsBlocked && result.lpLogout);
assert.deepEqual(result.sameBrowser, ['admin','native','admin','customer']);
assert.deepEqual(result.finalCounts,{runs:7,quotes:14,bookings:0,paymentAuthorizations:0,scheduled:0});
const people = [
  ['admin', 'admin', '林远', 10, '查看 LP 全部 5 个账号的任务，其他来源的询价保持隔离。'],
  ['employee', 'employee', '周宁', 4, '查看本人和负责客户云谷设备的任务，不能查看远航设备。'],
  ['chen', 'employee', '陈宇', 4, '查看本人和负责客户远航设备的任务，不能查看云谷设备。'],
  ['customer', 'customer', '云谷设备', 2, '仅查看云谷设备的任务，看不到其他客户和员工的任务。'],
  ['consignee', 'customer', '远航设备', 2, '仅查看远航设备的任务，看不到其他客户和员工的任务。']
];
const roles = {admin:'管理员', employee:'员工', customer:'客户'};
const views = [
  ['tasks', '询价任务'], ['LP', 'LP 工作台'], ['dashboard', '原版仪表盘'],
  ['quote-form', '新建询价'], ['quote-results', '比价结果']
];
const time = new Intl.DateTimeFormat('zh-CN', {
  timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23'
}).format(new Date(result.date));

function png(filename) {
  const file = path.join(out, filename);
  assert(fs.lstatSync(file).isFile(), filename);
  const image = fs.readFileSync(file);
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', filename);
  return 'data:image/png;base64,' + image.toString('base64');
}

const ids = new Set();
assert.equal(result.accounts.length, people.length);
const accounts = people.map(([tag, role, name, expected, scope]) => {
  const account = result.accounts.find(a => a.tag === tag);
  assert(account && account.name === name && account.role === role, 'Unexpected local identity: ' + tag);
  const count = account.visibleCount;
  assert.equal(count, expected, 'Unexpected visible task count: ' + tag);
  const p = account.proof;
  assert(p.realForm && p.reloaded && p.source === 'fixture', 'Expected completed local inquiry: ' + tag);
  assert.deepEqual(p.carriers, ['CMA','MAERSK']);
  assert(p.prices.length === 2 && p.prices.every(Number.isFinite));
  assert(Number.isSafeInteger(p.taskId) && !ids.has(p.taskId));
  ids.add(p.taskId);
  assert(/^[A-Z]{5}$/.test(p.origin) && /^[A-Z]{5}$/.test(p.destination));
  const lane = p.origin + ' → ' + p.destination + ' · 40GP';
  const prices = p.carriers.map((c, i) => c + ' USD ' + p.prices[i].toLocaleString('en-US')).join('　');
  return {name, label:roles[role], role, count, scope, lane, prices, images:views.map(([key]) => png(tag+'-'+key+'.png'))};
});

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>LP × Auto-booking · 五账号联调实拍</title>
<style>
:root{font:14px/1.55 "Segoe UI","Microsoft YaHei",sans-serif;color:#152d47;background:#f2f5f9;--blue:#075998;--stroke:#dae3ed}
*{box-sizing:border-box}body,h1,p,figure{margin:0}button{font:inherit;cursor:pointer;background:none;border:0;color:inherit}
button:focus-visible{outline:3px solid #f69b1c;outline-offset:2px}button:hover{color:var(--blue);background:#f2f8ff}
header{background:#fff;border-bottom:1px solid var(--stroke)}
.wrap{max-width:1596px;margin:auto;padding:0 28px}
.line,.account,.tabbar,.meta{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
header .line{padding-block:14px}h1{font-size:21px;line-height:1.4;letter-spacing:.3px}
h1 b{color:var(--blue);font-weight:700}h1 span{padding-left:16px;margin-left:16px;border-left:1px solid var(--stroke)}
.note{padding:5px 12px;color:#875004;background:#fff6df;border:1px solid #fadd99;border-radius:5px;font-weight:600}
.intro{padding:14px 0 10px}.intro strong{margin-right:10px}.muted,time{color:#516881;font-size:13px}
#people{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}
.account{background:white;border:1px solid #d3deea;padding:13px 15px;border-radius:6px;gap:8px;text-align:left}
.account strong{font-size:17px}.account span{display:block}
.account .role{font-size:12px;color:#496681;letter-spacing:.08em}.count{color:#54708a;font-size:13px}
.count b{font:600 24px/1.2 "Segoe UI",sans-serif;color:var(--blue);margin-right:5px}
.account[aria-pressed=true]{background:#0f426e;border-color:#0f426e;color:white}
.account[aria-pressed=true] .role,.account[aria-pressed=true] .count{color:#c5e3ff}
.account[aria-pressed=true] b{color:white}
#scope{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;padding:12px 0}
#scope b{color:var(--blue)}
figure{background:white;border:1px solid var(--stroke);border-radius:6px;overflow:hidden}
.tabbar{padding:0 15px;border-bottom:1px solid var(--stroke)}#views{display:flex;gap:6px;flex-wrap:wrap}
#views button{padding:12px 13px 10px;border-bottom:3px solid transparent;color:#45607b}
#views [aria-pressed=true]{font-weight:700;color:var(--blue);border-color:#0f78c3}
.action{border:1px solid #c8d8e7;border-radius:5px;padding:5px 12px;color:var(--blue);font-size:13px}
.meta{padding:9px 20px;background:#f8fafc;border-bottom:1px solid var(--stroke);font-size:13px}
#shot{display:block;padding:0;width:100%;cursor:zoom-in}img{display:block;max-width:100%;width:100%}
#shot:focus-visible{outline-offset:-3px}
footer{padding:14px 0 24px}
dialog{border:0;border-radius:6px;padding:0;width:98vw;max-width:98vw;max-height:98dvh;color:inherit}
dialog::backdrop{background:rgba(5,23,43,.78)}dialog .line{padding:10px 14px}
#scroll{overflow:auto;max-height:calc(98dvh - 85px);overscroll-behavior:contain}#large{width:auto;max-width:none;margin:auto}
@media(max-width:1080px){
.account{padding:9px 10px}.account strong{font-size:15px}.count b{font-size:20px}
.wrap{padding-inline:15px}#people{gap:6px}.tabbar{padding-inline:8px}
}
@media(max-width:790px){
#people{grid-template-columns:repeat(5,minmax(0,1fr))}.account{flex-direction:column;align-items:start;padding:7px;gap:3px}
.count b{font-size:17px}.count{font-size:11px}.intro,.line,.meta,#scope,.tabbar{gap:5px}
#views{gap:1px}#views button{font-size:13px;padding:8px 6px}.tabbar{padding:6px}.meta{padding:8px}
}
@media(max-width:600px){
.wrap{padding-inline:10px}.intro{padding-top:8px}h1{font-size:16px}h1 span{margin-left:8px;padding-left:8px}
.note{font-size:12px;padding:3px 6px}.intro strong{display:block}#people{grid-template-columns:1fr 1fr}
.account{flex-direction:row;align-items:center;padding:8px}.account:first-child{grid-column:1/-1}
.account .role{display:inline;margin-right:6px;font-size:11px}.account strong{font-size:14px}
#scope{font-size:13px;padding:8px 0}.tabbar{justify-content:flex-start}#views{width:100%;justify-content:space-between}
#views button{font-size:12px;padding-inline:2px}.action{padding:3px 8px}dialog .line{padding:8px}
}
</style>
</head>
<body>
<header><div class="wrap line">
  <h1><b>LP × Auto-booking</b><span>角色与询价实拍</span></h1>
  <div class="note">本地联调　·　船司报价为模拟数据　·　生产环境未改动</div>
</div></header>
<main class="wrap">
  <div class="line intro"><p><strong>切换账号，对比可见任务</strong><span class="muted">每人 1 条历史样例、1 条新建询价，共 10 条 LP 任务。</span></p><time>实测于 ${time} 北京时间</time></div>
  <div id="people" role="group" aria-label="切换实测账号"></div>
  <div id="scope" aria-live="polite"><b></b><span></span></div>
  <figure>
    <div class="tabbar">
      <div id="views" role="group" aria-label="切换页面"></div>
      <button id="zoom" class="action">查看原图 ↗</button>
    </div>
    <figcaption class="meta" aria-live="polite"><strong id="caption"></strong><span id="tip" class="muted"></span></figcaption>
    <button id="shot" aria-label="放大当前实拍截图"><img id="image" alt=""></button>
  </figure>
  <footer class="muted"><p><strong>权限复核</strong>　5 个账号逐一查看 5 条新任务，11 组有权查看，14 组不可见，详情和比价页结果一致。另有 2 条非 LP 记录均未显示。</p>
  <p><strong>交接复核</strong>　将云谷设备转给陈宇，周宁 4 → 2 条，陈宇 4 → 6 条。无需重新登录。上图显示交接前的列表。</p>
  <p><strong>账号切换</strong>　同一浏览器由管理员切换为客户后，旧页面不能再提交，原管理员的询价也无法打开。</p>
  <p><strong>报价范围</strong>　5 人均从 LP 进入原版 Booking，无需再次输入订舱密码。每笔新询价返回 CMA 和 MAERSK 两条模拟报价，刷新后已核对结果。未向船司发起真实询价、下单或支付。</p></footer>
  <noscript>请在浏览器中打开此文件并允许 JavaScript，以切换实拍截图。</noscript>
</main>
<dialog aria-labelledby="title"><div class="line"><strong id="title"></strong><button class="action" id="close">关闭原图</button></div><div id="scroll" tabindex="0"><img id="large" alt=""></div></dialog>
<script>
const users = ${JSON.stringify(accounts).replaceAll('<','\\u003c')};
const screens = ${JSON.stringify(views.map(([, name]) => name))};
const el = id => document.getElementById(id);
const dialog = document.querySelector('dialog');
let user = 1, view = 0;
function addButton(id, content, select) {
  const b = document.createElement('button');
  b.innerHTML = content;
  b.addEventListener('click', () => { select(); update(); });
  el(id).append(b);
  return b;
}
users.forEach((u, index) => {
  const b = addButton('people','<span><span class="role">'+u.label+'</span><strong>'+u.name+
    '</strong></span><span class="count"><b>'+u.count+'</b>条可见</span>', () => user = index);
  b.className = 'account';
});
screens.forEach((name,index) => addButton('views',name,() => view = index));
function mark(id, selected) {
  Array.from(el(id).children).forEach((button,index) => button.setAttribute('aria-pressed',index === selected));
}
function update() {
  mark('people',user);
  mark('views',view);
  const u = users[user];
  const title = u.name+' · '+screens[view];
  const tips = [
    '仅能以本人身份发起询价，其他人的任务只读。',
    '从工作台点击订舱入口，自动进入原版 Auto-booking。',
    '右上角显示 LP 姓名、角色和联调邮箱。',
    '本次询价　'+u.lane,
    '模拟报价　'+u.lane+'　'+u.prices
  ];
  el('scope').firstElementChild.textContent = u.name+' · 可见 '+u.count+' 条';
  el('scope').lastElementChild.textContent = u.scope;
  el('caption').textContent = title;
  el('tip').textContent = tips[view];
  el('image').alt = title;
  el('image').src = u.images[view];
}
function enlarge() {
  el('large').src = el('image').src;
  el('large').alt = el('title').textContent = el('image').alt;
  dialog.showModal();
  el('scroll').scrollTo(0,0);
}
el('shot').onclick = el('zoom').onclick = enlarge;
el('close').onclick = () => dialog.close();
dialog.onclick = e => { if(e.target === dialog) dialog.close(); };
update();
</script>
</body></html>
`;

const target = path.join(out,'五账号联调实拍.html');
fs.writeFileSync(target, html);
console.log(target);
