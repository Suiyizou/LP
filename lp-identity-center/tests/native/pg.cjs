'use strict';
// A disposable PostgreSQL cluster for the native booking app. Never read an
// existing cluster, a connection service file or the user's libpq defaults.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const {randomBytes} = require('node:crypto');
const {execFileSync, spawn} = require('node:child_process');
const {setTimeout: delay} = require('node:timers/promises');

const bin = 'D:/AI/auto-booking-lp-update-test-20261203/deps/pgsql/bin';
const exe = name => path.join(bin, name + '.exe');
const host = '127.0.0.1', port = 19483, name = 'lp_native';
const fresh = () => randomBytes(30).toString('hex');

async function withDatabase(state, run) {
  const root = fs.realpathSync(state);
  if (path.dirname(root) !== fs.realpathSync(os.tmpdir()) || fs.lstatSync(state).isSymbolicLink())
    throw new Error('Expected a private lab directory');
  const data = path.join(root, 'pgdata');
  fs.mkdirSync(data, {mode:0o700}); // EEXIST must fail. Never reopen an old cluster.
  const env = {SystemRoot:process.env.SystemRoot, WINDIR:process.env.WINDIR,
    COMSPEC:process.env.COMSPEC, PATH:bin + ';' + path.join(process.env.SystemRoot,'System32'),
    TEMP:root, TMP:root, APPDATA:root, PGCONNECT_TIMEOUT:'3', PGSSLMODE:'disable'};
  const options = {env,cwd:root,windowsHide:true,stdio:'pipe',encoding:'utf8',timeout:30000};
  const marker = 'lp_' + randomBytes(12).toString('hex');
  const boot = fresh(), user = fresh(), pass = path.join(root,'bootstrap.pw');
  const guard = net.createServer();
  await new Promise((resolve,reject) => guard.once('error',reject).listen(port,host,resolve));
  try {
    fs.writeFileSync(pass, boot + '\n', {flag:'wx',mode:0o600});
    try {
      execFileSync(exe('initdb'), ['-D',data,'--encoding=UTF8','--locale=C',
        '--username=lp_bootstrap','--auth=scram-sha-256','--pwfile='+pass,'--no-sync'], options);
    } finally { fs.unlinkSync(pass); }
  } finally { await new Promise(resolve => guard.close(resolve)); }

  const log = fs.openSync(path.join(root,'postgres.log'),'wx',0o600);
  const server = spawn(exe('postgres'), ['-D',data,'-h',host,'-p',String(port),
    '-c','cluster_name='+marker,'-c','unix_socket_directories=','-c','shared_buffers=16MB',
    '-c','max_connections=32','-c','log_min_error_statement=panic'],
    {cwd:root,env,windowsHide:true,stdio:['ignore',log,log]});
  fs.closeSync(log);
  let stopped = false;
  const exited = new Promise(resolve => {
    const done = () => { stopped=true; resolve(); };
    server.once('exit',done).once('error',done);
  });
  function ours() {
    if (stopped || !server.pid || fs.realpathSync(data)!==data) return false;
    const file = path.join(data,'postmaster.pid');
    if (!fs.existsSync(file)) return false;
    const [pid, dir, , bound] = fs.readFileSync(file,'utf8').split(/\r?\n/);
    return Number(pid)===server.pid && Number(bound)===port && path.resolve(dir)===data;
  }
  function sql(query, admin) {
    try {
      return execFileSync(exe('psql'), ['-XAtqw','-v','ON_ERROR_STOP=1','-h',host,'-p',String(port),
        '-U',admin?'lp_bootstrap':name,'-d',admin?'postgres':name], {
        ...options,env:{...env,PGPASSWORD:admin?boot:user},input:query+'\n'
      }).trim();
    } catch { throw new Error('Private PostgreSQL initialization failed'); }
  }
  try {
    for(let i=0; i<300 && !stopped; i++) {
      if (ours() && fs.readFileSync(path.join(data,'postmaster.pid'),'utf8').split(/\r?\n/)[7]?.trim()==='ready') break;
      await delay(50);
    }
    const identity = "SELECT current_setting('cluster_name'),inet_server_addr(),inet_server_port(),current_database(),current_user;";
    if (!ours() || sql(identity,true)!==[marker,host,port,'postgres','lp_bootstrap'].join('|'))
      throw new Error('Cannot confirm the new private PostgreSQL instance');
    sql("CREATE ROLE lp_native LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '"+user+"';\n"+
        "CREATE DATABASE lp_native OWNER lp_native;",true);
    if (sql(identity,false)!==[marker,host,port,name,name].join('|'))
      throw new Error('Cannot confirm the private booking database');
    const fixtureSQL=query=>{
      if(!ours() || sql(identity,false)!==[marker,host,port,name,name].join('|'))
        throw new Error('Test database changed');
      return sql(query,false);
    };
    return await run('postgresql+psycopg://'+name+':'+user+'@'+host+':'+port+'/'+name,fixtureSQL);
  } finally {
    try {
      if (ours()) execFileSync(exe('pg_ctl'),['stop','-D',data,'-m','fast','-w','-t','15'],options);
    } finally {
      if (!stopped && server.exitCode===null) server.kill();
      await exited;
    }
  }
}
module.exports={withDatabase};
