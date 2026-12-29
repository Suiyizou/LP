'use strict';
// Only the local supervisor owns the database lifetime. Closing either Chrome
// window or ending the browser checks must not tear down a manual lab.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {setTimeout:wait}=require('node:timers/promises');
module.exports=async function hold({users,proof,pin,origins,labels}){
  const folder=path.resolve(__dirname,'../../.local-demo/dual-live');
  assert(fs.realpathSync(folder)===folder&&!fs.lstatSync(folder).isSymbolicLink());
  const access=path.join(folder,'六角色测试账号.txt');
  const ready=path.join(folder,'ready.json'), stop=path.join(folder,'stop.request');
  assert(![access,ready,stop].some(p=>fs.existsSync(p)));
  const accounts=Object.values(users).flatMap(site=>[site[0],site[1],site[3]]);
  const roles={admin:'管理员',employee:'员工',customer:'客户'};
  const lines=['本机双站联调 · 仅本次运行有效','密码只用于本地测试。请勿复制到生产系统、截图或日志。',''];
  for(const u of accounts){
    lines.push(labels[u.source]+' · '+u.name+'（'+roles[u.role]+'）',
     '用户名  '+u.username,'密码    '+u.pin,'客户码  '+(u.role==='customer'?u.code:'留空'),'');
  }
  const fresh={encoding:'utf8',mode:0o600,flag:'wx'};
  fs.writeFileSync(access,'\uFEFF'+lines.join('\r\n'),fresh);
  try{
    const data={pid:process.pid,when:new Date().toISOString(),origins,pin,proof,
      accounts:accounts.map(({tag,source,username,name,role,code,subject})=>
        ({tag,source,username,name,role,code:role==='customer'?code:null,subject}))};
    fs.writeFileSync(ready,JSON.stringify(data,null,2),fresh);
    console.log('Dual lab ready',process.pid);
    while(!fs.existsSync(stop))await wait(1500);
  }finally{
    for(const file of [access,ready,stop])if(fs.existsSync(file))fs.unlinkSync(file);
  }
};
