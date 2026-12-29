import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { normalizeEmail, profileEmail } from './directory.mjs';

const grantable = new Set([
  'AccessToken', 'AuthorizationCode', 'RefreshToken', 'DeviceCode',
  'BackchannelAuthenticationRequest', 'PreAuthorizedCode',
]);

export function createStore(file, key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new TypeError('Expected a 32-byte store key');
  const derive = label => createHmac('sha256', key).update('lp-oidc/v1/' + label).digest();
  const aes = derive('aes'), mac = derive('indexes');
  const index = (...parts) => createHmac('sha256', mac).update(JSON.stringify(parts)).digest('base64url');
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS store_meta (id INTEGER PRIMARY KEY, fingerprint TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS entries (
      id TEXT PRIMARY KEY, uid TEXT UNIQUE, code TEXT UNIQUE, grant_id TEXT,
      expires INTEGER, spent INTEGER, data BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS by_grant ON entries(grant_id) WHERE grant_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS by_expiry ON entries(expires) WHERE expires IS NOT NULL;
  `);
  const fingerprint = index('store-key');
  db.prepare('INSERT OR IGNORE INTO store_meta VALUES(1,?)').run(fingerprint);
  if (db.prepare('SELECT fingerprint FROM store_meta WHERE id=1').get().fingerprint !== fingerprint) {
    db.close();
    throw new Error('Store key mismatch');
  }

  const aad = r => Buffer.from(JSON.stringify([r.id, r.uid, r.code, r.grant_id, r.expires, r.spent]));
  function seal(row, value) {
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', aes, iv);
    cipher.setAAD(aad(row));
    return Buffer.concat([iv, cipher.update(JSON.stringify(value), 'utf8'), cipher.final(), cipher.getAuthTag()]);
  }
  function open(row) {
    if (!row) return undefined;
    const data = row.data;
    const cipher = createDecipheriv('aes-256-gcm', aes, data.subarray(0, 12));
    cipher.setAAD(aad(row));
    cipher.setAuthTag(data.subarray(-16));
    return JSON.parse(Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]).toString('utf8'));
  }

  const lookup = column => db.prepare(`SELECT * FROM entries WHERE ${column}=? AND (expires IS NULL OR expires>?)`);
  const byId = lookup('id'), byUid = lookup('uid'), byCode = lookup('code');
  const remove = db.prepare('DELETE FROM entries WHERE id=?');
  const revoke = db.prepare('DELETE FROM entries WHERE grant_id=?');
  const prune = db.prepare('DELETE FROM entries WHERE expires<=?');
  const save = db.prepare(`INSERT OR REPLACE INTO entries(id,uid,code,grant_id,expires,spent,data)
    SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM entries WHERE id=? AND spent IS NOT NULL)`);
  const spend = db.prepare(`UPDATE entries SET spent=?,data=? WHERE id=? AND data=? AND spent IS NULL
    AND (expires IS NULL OR expires>?)`);
  function put(id, value, expires=null, uid=null, code=null, grant_id=null, spent=null) {
    if (expires !== null && !Number.isSafeInteger(expires)) throw new TypeError('Invalid expiration');
    const row = {id, uid, code, grant_id, expires, spent};
    save.run(id, uid, code, grant_id, expires, spent, seal(row, value), id);
  }

  class Adapter {
    constructor(model) { this.model = model; }
    id(id) { return index('oidc', this.model, id); }
    async find(id) { return open(byId.get(this.id(id), Date.now())); }
    async findByUid(uid) { return open(byUid.get(index('uid', this.model, uid), Date.now())); }
    async findByUserCode(code) { return open(byCode.get(index('code', this.model, code), Date.now())); }
    async destroy(id) { remove.run(this.id(id)); }
    async revokeByGrantId(grant) { revoke.run(index('grant', grant)); }
    async upsert(id, payload, expiresIn) {
      const expires = typeof expiresIn === 'number' ? Date.now() + Math.floor(expiresIn * 1000) : null;
      put(this.id(id), payload, expires,
        this.model === 'Session' && payload.uid ? index('uid', this.model, payload.uid) : null,
        payload.userCode ? index('code', this.model, payload.userCode) : null,
        grantable.has(this.model) && payload.grantId ? index('grant', payload.grantId) : null,
        payload.consumed || null);
    }
    async consume(id) {
      // Exactly one exchange can replace this ciphertext, even across processes.
      const row = byId.get(this.id(id), Date.now());
      if (row && row.spent === null) {
        const value = open(row);
        row.spent = value.consumed = Math.floor(Date.now()/1000);
        if (spend.run(row.spent, seal(row, value), row.id, row.data, Date.now()).changes === 1) return;
      }
      throw Object.assign(new Error('invalid_grant'), {status:400, statusCode:400, expose:true});
    }
  }

  return {
    Adapter,
    get(bucket,id) { return open(byId.get(index('app',bucket,id), Date.now())); },
    set(bucket,id,value,expiresAtMs) { put(index('app',bucket,id), value, expiresAtMs); },
    del(bucket,id) { return remove.run(index('app',bucket,id)).changes === 1; },
    readEmail(subject) { return profileEmail(open(byId.get(index('email',subject), Date.now()))); },
    writeEmail(subject,email) {
      if (typeof subject !== 'string' || !subject.trim()) throw new TypeError('Invalid profile');
      const normalized = normalizeEmail(email);
      put(index('email',subject), normalized);
      return normalized;
    },
    prune() { return prune.run(Date.now()).changes; },
    close() { db.close(); },
  };
}
