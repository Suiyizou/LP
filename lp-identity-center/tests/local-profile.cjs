// Local fixture only. Never use the issuer's state directory, keys or account data.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {randomBytes} = require('node:crypto');
const {createStore} = require('../store.mjs');

const root = path.resolve(__dirname, '..');
const demo = path.join(root, '.local-demo');
const keyFile = path.join(demo, 'profile.key');
const database = path.join(demo, 'profile.sqlite');
const subject = 'internal:101';
const example = 'admin@example.org';

function checked(target, directory = false) {
  const info = fs.lstatSync(target, {throwIfNoEntry:false});
  if (!info) return false;
  if (info.isSymbolicLink() || (directory ? !info.isDirectory() : !info.isFile() || info.nlink !== 1) ||
      path.relative(target, fs.realpathSync.native(target)) !== '') {
    throw new Error('Unsafe local demo path');
  }
  return true;
}

function seedLocalProfile() {
  if (!checked(root, true)) throw new Error('Missing identity center');
  if (!checked(demo, true)) fs.mkdirSync(demo, {mode:0o700});
  // SQLite also opens companion files when recovering or committing a change.
  const files = ['', '-wal', '-shm', '-journal'].map(suffix => checked(database + suffix));
  if (!checked(keyFile)) {
    if (files.some(Boolean)) throw new Error('Missing local demo key');
    fs.writeFileSync(keyFile, randomBytes(32), {flag:'wx', mode:0o600});
  }
  const key = fs.readFileSync(keyFile);
  let address;
  const initial = createStore(database, key);
  try {
    address = initial.readEmail(subject) ?? initial.writeEmail(subject, example);
  } finally { initial.close(); }

  const reopened = createStore(database, fs.readFileSync(keyFile));
  try {
    const saved = reopened.readEmail(subject);
    if (!saved || saved !== address) throw new Error('Local profile did not persist');
    return saved;
  } finally { reopened.close(); }
}

module.exports = {seedLocalProfile};
if (require.main === module) {
  const saved = seedLocalProfile();
  console.log('PASS · local demo · internal:101 · reopened ·', saved === example ? example : 'existing address retained');
}
