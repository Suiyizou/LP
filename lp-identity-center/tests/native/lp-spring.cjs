'use strict';
// Loopback-only LP / Drewes role lab. Each site has its own temporary MySQL instance.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const net=require('node:net');
const assert=require('node:assert/strict');
const {randomBytes,createHash,pbkdf2Sync}=require('node:crypto');
const {spawn,spawnSync}=require('node:child_process');
const {setTimeout:delay}=require('node:timers/promises');

const host='127.0.0.1';
const sites={
 lp:{label:'LP',backend:'lp-roles-142-20261216/backend-v3',webPort:19482,dbPort:19484,dbName:'lp_role_lab',dir:'spring-lab'},
 drewes:{label:'Drewes',backend:'shipment-assignment-release-20261211/source-drewes/backend',webPort:19582,dbPort:19584,dbName:'drewes_role_lab',dir:'drewes-spring-lab'}
};
const mysql='C:/Program Files/MySQL/MySQL Server 8.0/bin/';
const java='C:/Program Files/Java/jdk-17/bin/java.exe';
const file=p=>p.replaceAll('\\','/');
const token=()=>randomBytes(30).toString('hex');
const live=p=>p?.pid&&p.exitCode===null&&p.signalCode===null&&!p.killed;
const stopNow=p=>{if(live(p))p.kill()};
async function available(port){
 const guard=net.createServer();
 await new Promise((ok,err)=>guard.once('error',err).listen(port,host,ok));
 await new Promise(ok=>guard.close(ok));
}

function classpath(backend){
 const target=path.join(backend,'target');
 const reports=path.join(target,'surefire-reports');
 const name=fs.readdirSync(reports).find(x=>/^TEST-.*\.xml$/.test(x));
 const xml=fs.readFileSync(path.join(reports,name),'utf8');
 const match=xml.match(/<property name="java\.class\.path" value="([^"]+)"/);
 assert(match,'Build the Spring backend before starting the isolated lab');
 const paths=match[1].replaceAll('&amp;','&').split(';').filter(p=>p&&path.basename(p)!=='test-classes');
 assert.equal(path.resolve(paths[0]),path.join(target,'classes'));
 assert(paths.every(p=>fs.existsSync(p)&&!p.includes('*')));
 return paths.map(file).join(';');
}

function seed(rows){
 const plans=new Map([[101,'ADMIN'],[102,'BUSINESS'],[103,'BUSINESS'],['firm-1','SHIPPER'],['firm-2','CONSIGNEE']]);
 const account=new Map(rows.map(u=>[u.id,u]));
 assert(account.size===plans.size&&rows.length===account.size);
 const sql=['START TRANSACTION;'];
 const val=v=>Number.isSafeInteger(v)?String(v):"CONVERT(0x"+Buffer.from(String(v),'utf8').toString('hex')+" USING utf8mb4)";
 function add(table,fields,...values){
  assert.equal(fields.split(',').length,values.length);
  sql.push('INSERT INTO cp_'+table+'('+fields+') VALUES('+values.map(val).join(',')+');');
 }
 for(const [id,role] of plans){
  const u=account.get(id);
  assert(u&&u.lp===role&&u.username&&u.name&&u.pin,'Expected isolated directory fixtures');
  const salt=randomBytes(16);
  const auth=[salt.toString('base64'),pbkdf2Sync(String(u.pin),salt,120000,32,'sha256').toString('base64'),120000];
  if(typeof id==='number'){
   add('users','id,username,display_name,role,password_salt,password_hash,password_iterations',id,u.username,u.name,role,...auth);
  }else{
   const code=String(u.code);
   assert(/^\d{4,}$/.test(code)&&u.email);
   const row=id==='firm-1'?1:2;
   add('customers','id,public_id,username,display_name,client_code,party_role,password_salt,password_hash,password_iterations,customer_code_hash,customer_code_prefix,customer_code_mode,created_by,responsible_agent_id,contact_email',
       row,id,u.username,u.name,code,role,...auth,createHash('sha256').update(code).digest('hex'),code.slice(0,4),'MANUAL',101,101+row,u.email);
  }
 }
 return sql.join('\n')+'\nCOMMIT;';
}

async function startSpring(state,trialUsers,{drewes=false,limited=false,recovery=false}={}){
 assert.equal(typeof drewes,'boolean');
 const site=drewes?sites.drewes:sites.lp;
 const {webPort,dbName,label}=site;
 // A live lab can keep its original private MySQL running after a JVM exits.
 // Rebuild only the affected test directory on a separate, unused loopback port.
 const dbPort=site.dbPort+(recovery?1:0);
 const backend=path.resolve(__dirname,'../../../tmp',site.backend);
 const root=fs.realpathSync(state);
 assert(path.dirname(root)===fs.realpathSync(os.tmpdir())&&/^lp-identity-contract-[a-zA-Z0-9]{6}$/.test(path.basename(root))&&!fs.lstatSync(state).isSymbolicLink());
 let cp=classpath(backend);
 const fixture=seed(trialUsers);
 await available(webPort);await available(dbPort);
 const wd=path.join(root,site.dir);
 fs.mkdirSync(wd);
 if(limited){
  const [classes,...dependencies]=cp.split(';');
  const snapshot=path.join(wd,'classes');
  fs.cpSync(classes,snapshot,{recursive:true});
  cp=[file(snapshot),...dependencies].join(';');
 }
 const data=path.join(wd,'mysql'),init=path.join(wd,'init.sql'),pid=path.join(wd,'mysql.pid');
 const env={TEMP:wd,TMP:wd,APPDATA:wd,LOCALAPPDATA:wd,USERPROFILE:wd,MYSQL_TEST_LOGIN_FILE:path.join(wd,'no-login.cnf')};
 for(const key of ['SystemRoot','SystemDrive','WINDIR','COMSPEC','PATH','PROGRAMFILES','PATHEXT'])if(process.env[key])env[key]=process.env[key];
 const opts={encoding:'utf8',cwd:wd,env,windowsHide:true,timeout:30000,stdio:'pipe'};
 const rootpw=token(),pw=token();
 const serverArgs=['--no-defaults','--no-monitor','--datadir='+file(data),'--bind-address='+host,'--port='+dbPort,'--mysqlx=0',
  '--pid-file='+file(pid),'--secure-file-priv=NULL','--skip-log-bin','--local-infile=OFF',
  '--performance-schema=OFF','--innodb-buffer-pool-size=64M','--innodb-flush-log-at-trx-commit=2','--log-error='+file(path.join(wd,'mysql.log'))];
 const args=['--no-defaults','--protocol=TCP','-h'+host,'-P'+dbPort,'--connect-timeout=2'];
 let mysqld,spring,stopping;
 function launch(exe,params,log,extra={}){
  const fd=fs.openSync(path.join(wd,log),'wx',0o600);
  try{
   const proc=spawn(exe,params,{cwd:wd,env:{...env,...extra},windowsHide:true,stdio:['ignore',fd,fd]});
   proc.done=new Promise(resolve=>proc.once('error',resolve).once('close',resolve));
   return proc;
  }finally{fs.closeSync(fd)}
 }
 function mine(){
  return live(mysqld)&&fs.existsSync(pid)&&Number(fs.readFileSync(pid,'utf8').trim())===mysqld.pid;
 }
 function invoke(query,bootstrap=false){
  assert(mine(),'The temporary database is unavailable');
  const r=spawnSync(mysql+'mysql.exe',[...args,'--default-character-set=utf8mb4','--batch','--skip-column-names','--raw',
    ...(bootstrap?['-uroot']:['-ulp_lab',dbName])],{...opts,env:{...env,MYSQL_PWD:bootstrap?rootpw:pw},input:query+'\n'});
  if(r.status!==0)throw Error(label+' sandbox query failed ('+(r.stderr?.match(/ERROR [0-9]+/)?.[0]||'not ready')+')');
  return r.stdout.trim();
 }
 function check(bootstrap){
  const [dir,port]=invoke('SELECT @@datadir,@@port;',bootstrap).split('\t');
  assert(Number(port)===dbPort&&fs.realpathSync(dir)===fs.realpathSync(data),'Unexpected database identity');
 }
 function sql(query){check(false);return invoke(query)}
 function cleanup(){stopNow(spring);stopNow(mysqld)}
 process.once('exit',cleanup);
 async function close(){
  try{
   if(spring){stopNow(spring);await spring.done}
   if(mine()){
    spawnSync(mysql+'mysqladmin.exe',[...args,'-uroot','shutdown'],{...opts,timeout:7500,env:{...env,MYSQL_PWD:rootpw}});
   }
  }finally{
   cleanup();
   if(mysqld)await mysqld.done;
   process.removeListener('exit',cleanup);
   assert(fs.realpathSync(wd)===wd&&path.dirname(wd)===root&&!fs.lstatSync(wd).isSymbolicLink());
   await fs.promises.rm(wd,{recursive:true,force:true,maxRetries:8,retryDelay:150});
  }
 }
 const stop=()=>stopping||(stopping=close());
 try{
  const r=spawnSync(mysql+'mysqld.exe',[...serverArgs,'--initialize-insecure'],{...opts,timeout:90000});
  assert(r.status===0,'Unable to initialize private MySQL');
  fs.writeFileSync(init,"ALTER USER 'root'@'localhost' IDENTIFIED BY '"+rootpw+"';\n",{mode:0o600,flag:'wx'});
  mysqld=launch(mysql+'mysqld.exe',[...serverArgs,'--init-file='+file(init)],'mysqld.out');
  for(let i=0;i<120;i++){
   if(!live(mysqld))throw Error('Private MySQL stopped');
   if(mine()){
    try{check(true);break}catch(e){if(i===119)throw e}
   }
   await delay(200);
  }
  check(true);
  fs.unlinkSync(init);
  invoke("CREATE DATABASE "+dbName+" CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;\n"+
    "CREATE USER 'lp_lab'@'localhost' IDENTIFIED BY '"+pw+"';\n"+
    "GRANT ALL ON "+dbName+".* TO 'lp_lab'@'localhost';",true);
  check(false);
  await available(webPort);
  const base='http://127.0.0.1:1';
  spring=launch(java,['-Xmx512m',...limited?['-XX:TieredStopAtLevel=1','-XX:ActiveProcessorCount=3']:[],
   '-Dfile.encoding=UTF-8','-Duser.home='+file(wd),'-Djava.io.tmpdir='+file(wd),
   '-Dhttp.proxyHost=127.0.0.1','-Dhttp.proxyPort=1','-Dhttps.proxyHost=127.0.0.1','-Dhttps.proxyPort=1',
   '-cp',cp,'com.cargoplanner.backend.CargoPlannerBackendApplication'],'spring.log',{
    SPRING_DATASOURCE_URL:'jdbc:mysql://'+host+':'+dbPort+'/'+dbName+'?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=Asia/Shanghai&characterEncoding=UTF-8',
    SPRING_DATASOURCE_USERNAME:'lp_lab',SPRING_DATASOURCE_PASSWORD:pw,SERVER_ADDRESS:host,SERVER_PORT:String(webPort),
    APP_BOOTSTRAP_ADMIN_ENABLED:'false',APP_TRACKING_AUTO_REFRESH_ENABLED:'false',APP_TRACKING_SUPPLEMENTAL_RETRY_ENABLED:'false',
    APP_TRACKING_LEGACY_SUPPLEMENTAL_ENABLED:'false',APP_TRACKING_LOCAL_BASE_URL:base,APP_TRACKING_ADAPTER_BASE_URL:base,
    SPRING_AI_OPENAI_BASE_URL:base,SPRING_AI_OPENAI_API_KEY:'local-only',SPRING_AI_CHAT_MODEL:'none',SPRING_MAIL_HOST:host,SPRING_MAIL_PORT:'1',
    SPRING_MAIL_TEST_CONNECTION:'false',SPRING_JMX_ENABLED:'false'
   });
  const expires=Date.now()+85000;
  for(;;){
   if(!live(spring)||Date.now()>expires)throw Error(label+' Spring failed to start');
   const output=fs.readFileSync(path.join(wd,'spring.log'),'utf8');
   if(output.includes('Started CargoPlannerBackendApplication')){
    const health=await fetch('http://'+host+':'+webPort+'/actuator/health',{redirect:'error',signal:AbortSignal.timeout(5000)});
    if(health.ok&&(await health.json()).status==='UP')break;
   }
   await delay(300);
  }
  assert.equal(sql("SELECT (SELECT COUNT(*) FROM cp_users)+(SELECT COUNT(*) FROM cp_customers);"),'0');
  // This extension is specific to the LP release. Do not migrate the Drewes fixture.
  if(!drewes)sql(fs.readFileSync(path.join(backend,'cp_user_menu_permissions.sql'),'utf8'));
  sql(fixture);
  spring.on('exit',code=>{if(!stopping)console.warn(label,'test directory stopped unexpectedly',code)});
  mysqld.on('exit',code=>{if(!stopping)console.warn(label,'test database stopped unexpectedly',code)});
  console.log(label+' Spring + isolated MySQL ready on loopback',webPort,dbPort);
  return {stop,sql,webPort,running:()=>live(spring)&&mine()};
 }catch(e){
  for(const file of ['spring.log','mysql.log']){
   const fp=path.join(wd,file);
   if(fs.existsSync(fp)){
    const codes=fs.readFileSync(fp,'utf8').match(/\b(?:MY-[0-9]+|[\w.]+Exception|[\w.]+Error)\b/g)||[];
    if(codes.length)console.warn(file,[...new Set(codes)].slice(-6).join(' '));
   }
  }
  await stop();throw e;
 }
}
module.exports={startSpring};

