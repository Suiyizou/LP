'use strict';

// Run only the local, pristine Booking application with a disposable database.
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const https = require('node:https');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { createInterface } = require('node:readline');
const { setTimeout: delay } = require('node:timers/promises');
const { withDatabase } = require('../native/pg.cjs');

const host = '127.0.0.1';
const python = 'D:/AI/auto-booking-ubuntu-review/.venv/Scripts/python.exe';

function healthy(ca, port) {
  return new Promise(resolve => {
    const req = https.get({ host, port, path: '/healthz', ca, agent: false,
      signal: AbortSignal.timeout(1800) }, res => {
      let body = '';
      res.on('data', chunk => {
        body += chunk;
        if (body.length > 4096) res.destroy();
      });
      res.on('close', () => {
        try {
          const { status, db } = JSON.parse(body);
          resolve(res.statusCode === 200 && db === 'ok' && status === 'ok');
        } catch { resolve(false); }
      });
    });
    req.on('error', () => resolve(false));
  });
}

function diagnostics(child) {
  // Do not log callback URLs, SQL, user data or raw errors.
  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on('line', line => {
      const frame = line.match(/File "[^"]+[\\/]([\w.-]+\.py)", line (\d+)/);
      if (frame) console.warn('Booking trace', frame[1], frame[2]);
      const failure = line.match(/^([\w.]+(?:Error|Exception|Violation|Refused))(?::|$)/);
      if (failure) console.warn('Booking failure', failure[1]);
    });
  }
}

async function withBooking(state, run, {guarded=false}={}) {
  const port=guarded?19446:19444;
  const root = fs.realpathSync(state);
  const proofFile = path.join(root, 'booking-proof.json');
  if (path.dirname(root) !== fs.realpathSync(os.tmpdir()) || fs.lstatSync(state).isSymbolicLink()
      || !/^lp-identity-contract-[\w-]{6}$/.test(path.basename(root))
      || fs.existsSync(proofFile) || fs.existsSync(path.join(root, '.env')))
    throw new Error('Expected a private local Booking lab');
  const ca = fs.readFileSync(path.join(root, 'localhost.crt'));
  const probe = net.createServer();
  await new Promise((resolve, reject) => probe.once('error', reject).listen(port, host, resolve));
  await new Promise(resolve => probe.close(resolve));
  return withDatabase(root, async (database, sql) => {
    const admin = { username: 'admin@local.com', password: randomBytes(32).toString('base64url') };
    const env = { TEMP: root, TMP: root, LP_NATIVE_LAB: '1', DATABASE_URL: database, RP_PORT:String(port),
      BOOTSTRAP_USER: admin.username, BOOTSTRAP_PASSWORD: admin.password };
    for (const key of ['SystemRoot', 'WINDIR', 'PATH', 'COMSPEC'])
      if (process.env[key]) env[key] = process.env[key];
    const child = spawn(python, ['-B', '-I', '-X', 'utf8', path.join(__dirname, 'booking.py')],
      { cwd: root, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    diagnostics(child);
    let running = true;
    const ended = new Promise(resolve => {
      child.once('close', resolve);
      const markStopped = () => { running = false; };
      child.once('error', markStopped).once('exit', markStopped);
    });
    const stop = () => {
      if (running) child.stdin.end();
    };
    process.once('exit', stop);
    try {
      const deadline = Date.now() + 75000;
      while (running && Date.now() < deadline) {
        if (fs.existsSync(proofFile) && await healthy(ca,port) && running) {
          const proof = JSON.parse(fs.readFileSync(proofFile, 'utf8'));
          if (proof.app !== 'Auto-booking' || proof.commit !== 'e2e3886' || !proof.unmodifiedNative)
            throw new Error('Unexpected local Booking version');
          Object.defineProperty(proof, 'admin', { value: admin });
          const result = await run(sql, proof);
          if (!running) throw new Error('Booking exited during the local exercise');
          return result;
        }
        await delay(180);
      }
      throw new Error('Unable to start the local, unmodified Booking lab');
    } finally {
      process.removeListener('exit', stop);
      stop();
      const timeout = setTimeout(() => { if (child.pid && running) child.kill(); }, 6000);
      try { await ended; } finally { clearTimeout(timeout); }
    }
  });
}

module.exports = { withBooking };
