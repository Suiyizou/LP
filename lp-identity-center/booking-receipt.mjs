// No scripts, remote content, login credentials or user-supplied markup.
const labels={admin:'管理员',employee:'员工',customer:'客户'};
export function bookingReceipt(mask,role,booking){
 if(!/^[a-zA-Z0-9._-]{4}•{8}[a-zA-Z0-9._-]{4}$/.test(mask)||!Object.hasOwn(labels,role)||
    !['https://booking.logisticspluscn.com','https://127.0.0.1:19444','https://localhost:19444'].includes(booking))throw Error('Invalid display data');
 const back=role==='customer'?'/customer-workspace/shipments':'/workbenches';
 return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>订舱身份核验 · LP 认证中心</title>
<style>
*{box-sizing:border-box}
body{margin:0;color:#172c46;font:14px/1.6 "Segoe UI","Microsoft YaHei",sans-serif;background:#1a344d;display:grid;place-items:center;min-height:100vh;min-height:100svh;padding:24px 14px}
body:before{content:"";position:fixed;inset:0;z-index:-1;background:linear-gradient(115deg,#071e39cd,#0b2847a0),url(/identity/harbour) center/cover}
dialog[open]{display:block;position:relative;margin:0;inset:auto;padding:0;width:min(510px,100%);max-width:100%;border:0;border-radius:16px;overflow:hidden;background:white;color:inherit;box-shadow:0 26px 82px #00132e55}
header,footer,.line,.meta,.row,.title{display:flex;align-items:center}
header,footer,.line,.meta{justify-content:space-between}
header{padding:18px 28px;border-bottom:1px solid #e5ebf3;font-size:13px;color:#50637e}
header img{display:block;width:112px;height:27px;object-fit:contain}
main{padding:25px 28px 0}
.title{gap:11px}
.title svg{width:37px;height:37px;flex-shrink:0}
h1{font-size:21px;line-height:1.4;letter-spacing:.02em;margin:0}
.line{margin:14px 0;color:#586b85}
#role{color:#144fb7;font-weight:600}
.panel{background:#f2f6fd;border:1px solid #dce7fa;border-radius:9px;padding:14px 17px}
.meta{font-size:13px;font-weight:600;color:#32517c}
.meta span{font-size:12px;font-weight:400}
#code{display:block;margin-top:6px;color:#0e438c;font:600 22px/1.4 Consolas,monospace;letter-spacing:1.5px;overflow-wrap:anywhere}
section{padding-top:17px}
h2{font-size:14px;margin:0 0 8px}
.row{gap:10px;padding:5px 0;font-size:13px;color:#465b74}
.row code{font:13px Consolas,monospace;color:#172e51}
.row b{display:inline-block;width:37px;color:#1760bc;font:600 12px Consolas,monospace}
.row span{margin-left:auto}
p{margin:14px 0 0;color:#556883;font-size:13px;line-height:1.75;border-top:1px solid #e5ebf3;padding-top:14px}
footer{padding:19px 28px 24px;gap:12px}
a{color:#445d81;text-decoration:none}
a:hover{text-decoration:underline}
#continue{display:inline-flex;align-items:center;justify-content:center;gap:12px;background:#105bdd;color:#fff;font-weight:600;padding:11px 18px;border-radius:7px}
#continue:hover{background:#074bbf;text-decoration:none}
a:focus-visible{outline:3px solid #ef8e10;outline-offset:3px}
@media(max-width:490px){
 header,main,footer{padding-left:18px;padding-right:18px}
 header{padding-block:15px}main{padding-top:19px}footer{font-size:13px}
 h1{font-size:19px}#code{font-size:19px}.row{gap:2px}.row code,.row span{font-size:12px}
 #continue{padding:11px 13px;gap:7px}
}
@media(max-width:360px){.row{flex-wrap:wrap}.row span{width:100%}footer{flex-direction:column-reverse}#continue{width:100%}}
</style></head>
<body><dialog open aria-labelledby="heading">
<header><img src="/identity/brand" alt="Logistics Plus"><span>LP 认证中心　/　订舱联调</span></header>
<main>
<div class="title"><svg viewBox="0 0 40 40" aria-hidden="true"><path fill="#e6efff" d="M20 0 38 7V19Q36 32 20 40 4 32 2 19V7Z"/><path fill="#165dd7" d="M20 5 34 10V19Q32 29 20 35 8 29 6 19V10Z"/><path fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" d="m13 19 5 5 9-10"/></svg>
<h1 id="heading">LP 身份已核验</h1></div>
<div class="line">当前用户角色<span id="role">${labels[role]} · ${role}</span></div>
<div class="panel"><div class="meta">当前用户授权码<span>已兑换 · 不可复用</span></div>
<code id="code">${mask}</code></div>
<section><h2>本次调用的认证中心接口</h2>
<div class="row"><code><b>GET</b>/identity/auth</code><span>签发授权码</span></div>
<div class="row"><code><b>POST</b>/identity/token</code><span>换取令牌</span></div>
<div class="row"><code><b>GET</b>/identity/me</code><span>读取角色</span></div>
</section>
<p>本次核验仅在 LP 完成。Booking 仍使用原有账号，已登录时沿用当前账号，未登录时需输入订舱账号和密码。</p>
</main>
<footer><a href="${back}">返回工作台</a><a id="continue" href="${booking}/" rel="noreferrer">继续进入 Booking <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M2 10h15m-6-6 6 6-6 6"/></svg></a></footer>
</dialog></body></html>`;
}
