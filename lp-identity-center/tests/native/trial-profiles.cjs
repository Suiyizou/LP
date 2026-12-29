'use strict';
// Test directory only. Never write these credentials to the LP or booking database.
const fs=require('node:fs');
const path=require('node:path');
const {randomInt}=require('node:crypto');
const assert=require('node:assert/strict');
const profiles=[
 {role:'admin',label:'管理员',username:'lin',name:'林远'},
 {role:'employee',label:'员工',username:'zhou',name:'周宁'},
 {role:'customer',label:'客户',username:'yungu',name:'云谷设备',code:'1001'}
];
function loadTrialUsers(subjects,direct=false){
 const dir=path.resolve(__dirname,'../../.local-demo');
 fs.mkdirSync(dir,{mode:0o700,recursive:true});
 assert(fs.lstatSync(dir).isDirectory()&&!fs.lstatSync(dir).isSymbolicLink());
 const file=path.join(dir,'trial-codes.json');
 if(!fs.existsSync(file)){
  const codes=new Set();
  while(codes.size<3)codes.add(String(randomInt(100000,1000000)));
  fs.writeFileSync(file,JSON.stringify([...codes]),{flag:'wx',mode:0o600});
 }
 const stat=fs.lstatSync(file);
 assert(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1);
 const pins=JSON.parse(fs.readFileSync(file,'utf8'));
 assert(Array.isArray(pins)&&pins.length===3&&new Set(pins).size===3&&pins.every(s=>typeof s==='string'&&/^\d{6}$/.test(s)));
 const rows=profiles.map((profile,i)=>{
  const subject=subjects.find(s=>s.role===profile.role);
  assert(subject);
  return {...subject,...profile,pin:pins[i],email:profile.role+'@example.org'};
 });
 function note(filename,lines){
  const file=path.join(dir,filename);
  const prev=fs.lstatSync(file,{throwIfNoEntry:false});
  if(prev)assert(prev.isFile()&&!prev.isSymbolicLink()&&prev.nlink===1);
  fs.writeFileSync(file,'\uFEFF'+lines.join('\r\n'),{mode:0o600});
 }
 const steps=[direct?'登录后在 LP 工作台点订舱入口，直接打开原版 Auto-booking。':'登录后点击「保存并进入订舱」，核对名称、角色和邮箱，再点击「授权并进入订舱」。',
  '换人试用前，请先退出并确认切换账号。关闭整个试用窗口会清空本轮数据。'];
 const lines=['LP 统一认证  ·  本机试用','仅适用于这台电脑上的临时环境。请单独提供对应角色的账号。',''];
 for(const u of rows){
  const entry=[u.label+'　'+u.name,'用户名　'+u.username,'密码　'+u.pin,'客户码　'+(u.code||'留空'),'邮箱　'+u.email,''];
  lines.push(...entry);
  if(!direct)note(u.label+'试用.txt',['LP 统一认证  ·  仅限本机试用','',...entry,...steps]);
 }
 note(direct?'订舱直达试用账号.txt':'试用账号.txt',[...lines,...steps]);
 return rows;
}
function extendBusiness(users,subjects){
 const dir=path.resolve(__dirname,'../../.local-demo');
 const file=path.join(dir,'booking-codes.json');
 if(!fs.existsSync(file)){
  const values=new Set(users.map(u=>u.pin));
  while(values.size<5)values.add(String(randomInt(100000,1000000)));
  fs.writeFileSync(file,JSON.stringify([...values].slice(3)),{flag:'wx',mode:0o600});
 }
 const [one,two]=JSON.parse(fs.readFileSync(file,'utf8'));
 const roles=[...users,{...subjects[3],pin:one,code:'1002',name:'远航设备',label:'客户 B',username:'yuanhang',email:'consignee@example.org'},
  {...users[1],id:103,subject:'internal:103',owner:'logisticspluscn_staff-103',pin:two,username:'chen',name:'陈宇',label:'员工 B',email:'chen@example.org'}];
 assert(roles.every(u=>/^\d{6}$/.test(u.pin))&&new Set(roles.map(u=>u.pin)).size===5);
 const output=path.join(dir,'订舱角色联调账号.txt');
 const prev=fs.lstatSync(output,{throwIfNoEntry:false});
 if(prev)assert(prev.isFile()&&!prev.isSymbolicLink()&&prev.nlink===1);
 fs.writeFileSync(output,'\uFEFF'+['LP × Booking 本机联调专用　仅测试数据','管理员可看 LP 全部询价。周宁负责云谷设备，陈宇负责远航设备。','',
   '角色　姓名或企业　用户名　密码　客户码（仅客户填写）',...roles.map(u=>[u.label,u.name,u.username,u.pin,u.code||'留空'].join('　')),
   '','从 LP 工作台点订舱。新建询价请选上海至鹿特丹、40GP、CMA 和 MAERSK。船司结果为模拟值。','换人前关闭旧订舱标签页，在 LP 切换账号。关闭全部试用窗口会清空本轮数据。'].join('\r\n'),{mode:0o600});
 return roles;
}
module.exports={loadTrialUsers,extendBusiness};
