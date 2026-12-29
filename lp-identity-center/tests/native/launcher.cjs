'use strict';

// Shared by the local trial and the browser tests. No production endpoints.
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const https = require('node:https');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const {createInterface} = require('node:readline');
const {setTimeout:delay} = require('node:timers/promises');
const {withDatabase} = require('./pg.cjs');

const python = 'D:/AI/auto-booking-ubuntu-review/.venv/Scripts/python.exe';
const host = '127.0.0.1', port = 19444;
const commit = '775913079b6ae42033236e6dd923b3dada6c2b3d';

function healthy(ca) {
  // Trust only the temporary lab certificate. Never follow a redirect.
  return new Promise(resolve => {
    const req = https.get({host,port,path:'/healthz',ca,agent:false,
      signal:AbortSignal.timeout(1800)}, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('error', () => resolve(false));
      res.on('data', chunk => {
        body += chunk;
        if (body.length > 4096) res.destroy(new Error('Invalid health response'));
      });
      res.on('end', () => {
        try {
          const data = JSON.parse(body);
          resolve(res.statusCode === 200 && data.status === 'ok' && data.db === 'ok');
        } catch { resolve(false); }
      });
    });
    req.on('error', () => resolve(false));
  });
}

function diagnostics(child) {
  // Do not forward credentials, SQL, user data, callback codes or raw exceptions.
  createInterface({input:child.stdout}).on('line', line => {
    const error = line.match(/^MigrationError (\w+)\b/);
    if (error) console.warn('Native migration error',error[1]);
    else if (/^\w+ [\w.]+\.py \d+$/.test(line)) console.warn(line);
  });
  createInterface({input:child.stderr}).on('line', line => {
    const trace = line.match(/File "[^"]+[\\/](run|direct|sample|native_entry|sessions|client|role_trial|role_scope|quote_lab|ownership|users)\.py", line (\d+)/);
    if (trace) console.warn('Native trace',trace[1]+'.py',trace[2]);
    const failure = line.match(/^([\w.]+(?:Error|Exception|Violation|Refused)):/);
    if (failure) console.warn('Native failure', failure[1]);
  });
}

async function withBooking(state,database,fn) {
  const root = fs.realpathSync(state);
  const manifest = path.join(root,'verified.json');
  if (path.dirname(root) !== fs.realpathSync(os.tmpdir()) || fs.lstatSync(state).isSymbolicLink() ||
      !/^lp-identity-contract-[A-Za-z0-9]{6}$/.test(path.basename(root)) || fs.existsSync(manifest) ||
      !/^postgresql\+psycopg:\/\/lp_native:[a-f0-9]{60}@127\.0\.0\.1:19483\/lp_native$/.test(database))
    throw new Error('Expected an isolated booking lab and a fresh local database');
  const certificate = fs.readFileSync(path.join(root,'localhost.crt'));
  const probe = net.createServer();
  await new Promise((resolve,reject) => probe.once('error',reject).listen(port,host,resolve));
  await new Promise(resolve => probe.close(resolve));

  const env = {TEMP:root,TMP:root,LP_NATIVE_LAB:'1',DATABASE_URL:database};
  for (const name of ['SystemRoot','WINDIR','PATH','COMSPEC','USERPROFILE','LOCALAPPDATA','APPDATA'])
    if (process.env[name]) env[name] = process.env[name];
  const child = spawn(python,['-B','-I','-X','utf8',path.join(__dirname,'run.py')],{
    cwd:root,env,windowsHide:true,stdio:['ignore','pipe','pipe']
  });
  const stopped = new AbortController();
  const ended = new Promise(resolve => child.once('close',resolve));
  const abort = () => stopped.abort();
  child.once('error',abort).once('exit',abort);
  const stop = () => {
    if (child.pid && child.exitCode === null && child.signalCode === null && !child.killed)
      child.kill();
  };
  process.once('exit',stop);
  try {
    diagnostics(child);
    const deadline = Date.now() + 75000;
    while (!stopped.signal.aborted && Date.now() < deadline) {
      if (fs.existsSync(manifest) && await healthy(certificate) && !stopped.signal.aborted) {
        const source = JSON.parse(fs.readFileSync(manifest,'utf8'));
        if (source.app !== 'Auto-booking' || source.commit !== commit ||
            source.verifiedFiles !== 726 || source.schema !== '042')
          throw new Error('Unexpected booking source or schema');
        console.log('Original app ready',source.app,source.commit.slice(0,7),source.verifiedFiles);
        return await fn(source,stopped.signal);
      }
      await delay(180);
    }
    throw new Error('Native Auto-booking or its local database is unavailable');
  } finally {
    process.removeListener('exit',stop);
    stop();
    await ended;
  }
}

const withNative = (state,fn) => withDatabase(state,(db,fixtureSQL) =>
  withBooking(state,db,(source,stop)=>fn(source,stop,fixtureSQL)));
module.exports = {withBooking,withNative};
