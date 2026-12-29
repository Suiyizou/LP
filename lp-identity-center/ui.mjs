// Presentation only. User values are encoded here, and destinations come from the server.
import {readFileSync} from 'node:fs';
import {loginName} from './directory.mjs';

const style = readFileSync(new URL('./identity.css',import.meta.url),'utf8');
const entities = {'"':'&quot;',"'":'&#39;',"<":'&lt;',">":'&gt;',"&":'&amp;'};
const escape = s => String(s ?? '').replace(/[<>&"']/g, c => entities[c]);
const roleName = new Map([['admin','管理员'],['employee','员工'],['customer','客户']]);
const paths = {
  user:'M19.5 21v-1.5a5 5 0 0 0-5-5h-5a5 5 0 0 0-5 5V21 M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  lock:'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM7.5 10V7a4.5 4.5 0 1 1 9 0v3M12 14.5v2',
  building:'M2 21h20M5 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17M16 9h3a1 1 0 0 1 1 1v11M8.5 7H9m3 0h.5M8.5 11H9m3 0h.5M9 21v-5h3v5',
  mail:'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM2 7l9 6q1 .65 2 0l9-6',
  next:'M4 12h16m-7-7 7 7-7 7',
  back:'M20 12H4m7 7-7-7 7-7',
  home:'M3 10.5 12 3l9 7.5M5 9v10a1 1 0 0 0 1 1h4v-7h4v7h4a1 1 0 0 0 1-1V9',
  help:'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 5.1 2.2Q12 12.5 12 14M12 17h.01',
  down:'m6 9 6 6 6-6',
  alert:'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0ZM12 7v6M12 17h.01',
  done:'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0ZM7 12l3.4 3.4L17 9',
  shield:'M12 2C9 4 6 5 3.5 5.5v6c.3 5 3.5 8.5 8.5 10.5 5-2 8.2-5.5 8.5-10.5v-6C18 5 15 4 12 2ZM8.5 12l2.3 2.3 4.7-5',
  focus:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 1v5M12 18v5M1 12h5M18 12h5M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0Z'
};
const icon=(name,size=19)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
// Server configuration is validated at startup. Never accept a return URL from the browser.
const drewesHome=process.env.LP_DREWES_ORIGIN||'/';
const help=`<details class="help">
 <summary>${icon('help',17)}登录帮助${icon('down',15)}</summary>
 <div class="help-body" tabindex="0">
  <h2>如何登录？</h2>
  <p><strong>员工和管理员</strong><br>输入 LP 账号和密码，客户码留空。</p>
  <p><strong>客户</strong><br>请同时填写分配给贵公司的客户码。若未收到客户码，请联系业务员。</p>
  <p><strong>个人邮箱必填</strong><br>未填写时，系统会在密码验证后提示补充。登录后可在「个人信息」中修改。</p>
  <p><strong>忘记密码或无法登录</strong><br>请联系 LP 管理员核对账号状态或重置密码。</p>
 </div>
</details>`;

function notice(message,error=false){
  if (!message) return '';
  return `<div class="notice${error?' warn':''}" role="${error?'alert':'status'}">${icon(error?'alert':'done',18)}<span>${escape(message)}</span></div>`;
}
function page({title,context='',body='',variant='',error='',message='',drewes=false}){
 const brand=drewes?'Drewes':'LP';
 return `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
 <meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#0a2847">
 <title>${escape(title)} · ${brand} 统一认证中心</title>
 <style>${style}</style>
</head>
<body class="${drewes?'drewes':'lp'}">
 <div class="screen">
  <div class="seascape" aria-hidden="true"></div>
  <header class="mast">
    ${drewes?'<strong class="wordmark">Drewes<span>Logistics</span></strong>':'<img class="mark" src="/identity/brand" alt="Logistics Plus" width="2872" height="679">'}
    <nav class="tools" aria-label="登录服务">${help.replaceAll('LP ',brand+' ')}<span class="sep"></span><a href="${drewes?escape(drewesHome):'/'}">${icon('home',17)}返回官网</a></nav>
  </header>
  <main>
   <div class="story"><div class="eyebrow" lang="en">SINGLE SIGN-ON</div>
    <strong>统一认证中心</strong><p>使用 ${brand} 账号登录工作台和已授权的业务系统。</p>
   </div>
   <section class="panel ${variant}" aria-labelledby="title">
    <div class="heading"><h1 id="title">${escape(title)}</h1>${context?`<p class="context">${context}</p>`:''}</div>
    ${notice(error || message,!!error)}${body}
   </section>
  </main>
  <footer class="base">© ${new Date().getFullYear()} ${drewes?'Drewes Logistics':'Logistics Plus'}</footer>
 </div>
</body></html>`;
}

function form(csrf,label,fields='',arrow=false){
 return `<form class="form" method="post"><input type="hidden" name="csrf" value="${escape(csrf)}">
   ${fields}<button class="submit" type="submit">${escape(label)}${arrow?icon('next',20):''}</button></form>`;
}
function field(id,label,placeholder,autocomplete,{type='password',glyph='lock',optional=false,hint='',value='',extra=''}={}){
 return `<div class="field">
    <label for="${id}" class="label">${label}${hint?`<span class="hint">${hint}</span>`:''}${extra}</label>
    <div class="fieldbox">${icon(glyph,19)}<input id="${id}" name="${id}" type="${type}" placeholder="${placeholder}"
      autocomplete="${autocomplete}" spellcheck="false" autocapitalize="none" maxlength="${type==='email'?254:128}"
      ${optional?'':'required'}${value?` value="${escape(value)}"`:''}></div>
 </div>`;
}
export function login(tx,error){
 const drewes=tx.client==='drewes-portal',brand=drewes?'Drewes':'LP';
 const booking=tx.client==='auto-booking'||tx.bookingDestination;
 const change=!!tx.pending;
 const fields=change?
   field('currentPassword','初始密码','请输入初始密码','current-password')+
   field('newPassword','新密码','请输入新密码','new-password')+
   field('confirm','确认新密码','再次输入新密码','new-password'):
   field('username',brand+' 用户名','请输入用户名','username',{type:'text',glyph:'user'})+
   field('password','密码','请输入密码','current-password')+
   field('customerCode','客户码','员工和管理员请留空','off',{glyph:'building',optional:true,hint:'仅客户填写'});
 const context=change?'首次登录请先修改初始密码，保存后继续访问。':
    `登录后进入 <b>${booking?'海运订舱 · Auto-booking':tx.trial||tx.profileDestination?'个人信息':brand+' 物流工作台'}</b>`;
 const info=tx.bookingDestination&&tx.demoSso
   ? '继续进入订舱时，将共享平台、账号标识、用户名、姓名、邮箱、角色和业务归属。'
   :tx.bookingDestination&&tx.client==='lp-portal'&&!tx.demoSso
   ? '将打开独立订舱平台。如未登录，请使用订舱账号登录。'
   :booking
   ? (tx.shareEmail?'授权后，订舱系统将获取您的姓名、角色和个人邮箱。':'授权后，订舱系统将获取您的姓名和角色。')
   :tx.trial?'本机试用环境，请使用分配的试用账号。':'系统将根据您的账号自动识别身份。';
 return page({title:change?'设置新密码':'账号登录',context,error,variant:'login',drewes,
   body:form(tx.csrf,change?'保存并继续':'登录并继续',fields,true)+
    `<p class="smallprint${booking?'':' center'}">${icon('shield',17)}<span>${info}</span></p>`});
}

function identity(user){
 if(!user)return '';
 const initial=Array.from(user.displayName.trim())[0];
 return `<div class="person">
   <div class="initial" aria-hidden="true">${escape(initial)}</div>
   <div class="who"><strong id="lp-name">${escape(user.displayName)}</strong>
    <div class="lp-id">${user.source==='drewes'?'Drewes':'LP'} 用户名 <bdi id="lp-username">${escape(loginName(user))}</bdi></div>
   </div><span>${roleName.get(user.role)||''}</span>
  </div>`;
}
const link=(href,label,primary=false)=>`<a class="${primary?'action':'secondary'}" href="${escape(href)}">${primary?'':icon('back',17)}${escape(label)}${primary?icon('next',19):''}</a>`;

export function completeEmail(user,tx,error){
 const input=field('email','个人邮箱','name@example.com','email',{type:'email',glyph:'mail',hint:'必填'});
 const booking=tx.client==='auto-booking';
 return page({title:'补充个人邮箱',variant:'account',error,drewes:user.source==='drewes',
  context:'身份已确认，请填写常用邮箱。',
  body:identity(user)+form(tx.csrf,booking?'保存并查看授权':tx.profileDestination?'保存并查看个人信息':tx.bookingDestination?'保存并继续':'保存并进入工作台',input,true)+
   link('/identity/switch','切换账号')});
}

export function approval(user,tx){
 const booking=tx.client==='auto-booking';
 const name=booking?'海运订舱 · Auto-booking':(user.source==='drewes'?'Drewes':'LP')+' 物流工作台';
 const email=tx.shareEmail?`<div class="shared">${icon('mail',20)}<div><span>个人邮箱</span>
   <strong id="shared-email">${escape(user.email)}</strong></div></div>`:'';
 const context=`即将登录 <b>${name}</b>`;
 const platform=user.source==='drewes'?'Drewes':'LP';
 const [permission,description]=booking&&tx.preview
  ? ['本机只读联调','使用独立样例查看全部五个主菜单。不可提交询价、下单、支付或更改设置。']
  : booking ? [roleName.get(user.role),'仅提供 '+platform+' 身份和业务归属。订舱账号、功能权限及数据范围由 Auto-booking 管理。']
            : [roleName.get(user.role),'按 '+platform+' 授权访问业务模块。'];
 const shared=tx.shareUsername
  ? '共享 '+platform+' 用户名、显示名称、角色'+(tx.shareEmail?'和邮箱':'')+'。'
  : '共享显示名称'+(tx.shareEmail?'、角色和邮箱':'和角色')+'。LP 用户名仅供核对。';
 const details=`<section class="scope" aria-labelledby="permission-title">
  <div class="summary-line"><h2 id="permission-title">用户权限</h2><b id="permission-name">${escape(permission)}</b></div>
  <p id="permission-scope">${escape(description)}</p></section>`;
 const actions=`<form method="post" class="approval-actions">
  <input type="hidden" name="csrf" value="${escape(tx.csrf)}">
  <button class="submit" name="decision" value="allow" type="submit">${booking?'授权并进入订舱':'授权并进入工作台'}${icon('next',20)}</button>
  <div class="account-links"><a href="/identity/switch">切换账号</a>
   <button name="decision" value="deny" type="submit">取消授权</button></div></form>`;
 return page({title:'确认授权登录',context,variant:'approval',drewes:user.source==='drewes',
  body:`<section class="grant" aria-labelledby="identity-title"><h2 id="identity-title">用户信息</h2>${identity(user)}${email}</section>${details}
   <p class="smallprint">${icon('shield',17)}<span>${shared}</span></p>${actions}`});
}

export function profile({user,csrf,back,message,error,trial=false}){
 const status=!user.email?'尚未填写':user.emailVerified===true?'已验证':'本人填写';
 const badge=`<span class="status" data-state="${user.email&&!user.emailVerified?'pending':'normal'}">${status}</span>`;
 const input=field('email','邮箱地址','name@example.com','email',{type:'email',glyph:'mail',hint:'必填',value:user.email,extra:badge});
 const context=trial?'本机试用 · 请核对下方登录身份':'查看当前登录身份，管理个人邮箱。';
 const bookingNotice=user.source?'进入订舱时会共享当前账号的姓名、用户名、邮箱和角色。':'订舱平台使用独立账号登录。';
 const details=`<p class="info">${trial?'试用时请保留 @example.org 后缀。':(user.emailVerified?'':'目前仅校验格式，未验证邮箱归属。')+(user.bookingEnabled?bookingNotice:'修改邮箱不会改变您的角色或权限。')}</p>`;
 const fields=`<div>${input}${details}</div>`;
 const editable=user.bookingEnabled?
  `<form class="form" method="post"><input type="hidden" name="csrf" value="${escape(csrf)}">${fields}
   <div class="trial-actions"><button class="submit" type="submit">保存修改</button><button class="action" type="submit" name="next" value="booking">保存并进入订舱 ${icon('next',18)}</button></div></form>`:
  form(csrf,'保存邮箱',fields);
 const links=`<div class="account-links"><a href="/identity/switch">切换账号</a>${trial?'<a href="/identity/logout">退出登录</a>':`<a class="secondary" href="${escape(back)}">返回我的工作台</a>`}</div>`;
 return page({title:'个人信息',context,variant:'account',drewes:user.source==='drewes',error:error?message:'',message:error?'':message,
   body:identity(user)+editable+links});
}

export function sessionPrompt({user,change,csrf,back,guarded}){
 const title=change?'切换登录账号':'退出统一登录';
 if(back)return page({title,context:change?'当前浏览器将退出当前账号，随后可以登录其他账号。':'下次进入工作台时需要重新登录。',variant:'compact',drewes:user.source==='drewes',
  body:identity(user)+'<p class="smallprint">'+(guarded?'订舱平台将在下一次请求时核对身份。换人使用前请关闭旧页面，独立账号需单独退出。':'换人使用前，请同时在 Booking 中退出账号。')+'</p>'+form(csrf,change?'确认切换账号':'确认退出')+link(back,'返回我的工作台')});
 const context=change?'当前浏览器将退出 LP 账号，随后可登录其他账号。':'退出后，当前浏览器中通过 LP 登录的业务系统需要重新验证身份。';
 const detail=`<p class="smallprint">${icon('alert',17)}<span>如使用了订舱独立账号，请在订舱系统单独退出。</span></p>`;
 return page({title,context,variant:'compact',
   body:identity(user)+detail+form(csrf,change?'确认切换账号':'确认退出')+link(user?'/workbenches':'/',user?'返回我的工作台':'返回官网')});
}

export function problem(title,note,href='/workbenches',label='返回 LP 工作台'){
 return page({title,context:escape(note),variant:'compact',body:link(href,label,true)});
}
