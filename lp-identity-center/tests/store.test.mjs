import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { createStore } from '../store.mjs';

function tempFile(t) {
  const dir = mkdtempSync(join(tmpdir(), 'lp-store-test-'));
  const file = join(dir, 'test.sqlite');
  t.after(() => {
    for (const suffix of ['', '-wal', '-shm']) {
      if (readdirSync(dir).includes('test.sqlite'+suffix)) unlinkSync(file+suffix);
    }
    rmdirSync(dir);
  });
  return file;
}

test('synchronous app data, expiry, bucket and member isolation', () => {
  const s = createStore(':memory:',randomBytes(32));
  try {
    assert.equal(s.get('a','b'),undefined);
    s.set('a','b',{session:'A'},Date.now()+60_000);
    s.set('b','b',{session:'B'},Date.now()-1);
    assert.deepEqual(s.get('a','b'),{session:'A'});
    assert.equal(s.get('b','b'),undefined);
    assert.equal(s.prune(),1);
    assert.equal(s.del('a','b'),true);
    assert.equal(s.get('a','b'),undefined);
    assert.equal(s.writeEmail('customer:x:1',' Member@EXAMPLE.test '),'Member@example.test');
    assert.equal(s.readEmail('customer:x:2'),null);
    for (const value of [null,undefined,'',' ','a\nb@example.test','a..b@example.test','a@-x.test']) {
      assert.throws(()=>s.writeEmail('customer:x:1',value),{status:400});
      assert.equal(s.readEmail('customer:x:1'),'Member@example.test');
    }
    assert.equal(s.writeEmail('customer:x:1','new@example.test'),'new@example.test');
    assert.equal(s.readEmail('customer:x:1'),'new@example.test');
    assert.equal(s.readEmail('customer:x:2'),null);
  } finally { s.close(); }
});

test('provider indexes follow session rotation, updates, expiry, destruction and grant revocation',async()=>{
  const s = createStore(':memory:',randomBytes(32));
  try {
    const session = new s.Adapter('Session'), device = new s.Adapter('DeviceCode');
    const access = new s.Adapter('AccessToken'), code = new s.Adapter('AuthorizationCode');
    await session.upsert('old',{uid:'one',grantId:'g'},60);
    await session.upsert('old',{uid:'two',grantId:'g'},60);
    assert.equal(await session.findByUid('one'),undefined);
    await session.upsert('new',{uid:'two',jti:'new',grantId:'g'},60);
    await session.destroy('old');
    assert.equal((await session.findByUid('two')).jti,'new');
    await device.upsert('x',{userCode:'AB',grantId:'g'},60);
    await device.upsert('x',{userCode:'CD',grantId:'g'},60);
    assert.equal(await device.findByUserCode('AB'),undefined);
    assert.equal((await device.findByUserCode('CD')).grantId,'g');
    await access.upsert('x',{grantId:'g2'},60);
    await access.upsert('y',{grantId:'g'},60);
    await code.upsert('x',{grantId:'g'},60);
    await code.revokeByGrantId('g');
    assert.equal(await access.find('y'),undefined);
    assert.equal(await code.find('x'),undefined);
    assert.equal(await device.findByUserCode('CD'),undefined);
    assert.equal((await access.find('x')).grantId,'g2');
    assert.equal((await session.findByUid('two')).jti,'new');
    await session.destroy('new');
    assert.equal(await session.findByUid('two'),undefined);
    await code.upsert('dead',{grantId:'g'},0);
    assert.equal(await code.find('dead'),undefined);
    await assert.rejects(code.consume('dead'),{message:'invalid_grant'});
  } finally { s.close(); }
});

test('ciphertext and indexes hide credentials and survive a restart, substitution is rejected', async t=>{
  const path=tempFile(t), key=randomBytes(32);
  assert.throws(()=>createStore(path,Buffer.alloc(31)));
  let s=createStore(path,key);
  try {
    await new s.Adapter('Session').upsert('long-session-key',{uid:'long-session-uid',accountId:'my-account'},60);
    await new s.Adapter('AuthorizationCode').upsert('code-id',{grantId:'long-grant-key'},60);
    s.writeEmail('customer:example:8','sample@EXAMPLE.test');
    assert.throws(()=>s.writeEmail('customer:example:8',''),{status:400});
    s.set('my-bucket','app-id',{credential:'never-plain'});
  } finally { s.close(); }
  for(const text of ['long-session-key','long-session-uid','my-account','code-id','long-grant-key',
      'customer:example:8','sample@example.test','my-bucket','app-id','never-plain']){
    assert.equal(readFileSync(path).includes(text),false);
  }
  assert.throws(()=>createStore(path,randomBytes(32)),/key mismatch/);
  s=createStore(path,key);
  try {
    assert.equal(s.readEmail('customer:example:8'),'sample@example.test');
    assert.equal(s.get('my-bucket','app-id').credential,'never-plain');
    assert.equal((await new s.Adapter('Session').findByUid('long-session-uid')).accountId,'my-account');
    const raw=new DatabaseSync(path);
    try { raw.exec('UPDATE entries SET data=(SELECT data FROM entries WHERE uid IS NOT NULL) WHERE uid IS NULL'); }
    finally { raw.close(); }
    assert.throws(()=>s.readEmail('customer:example:8'));
    assert.throws(()=>s.get('my-bucket','app-id'));
  } finally { s.close(); }
});

test('parallel workers on independent SQLite connections can consume a code exactly once',async t=>{
  const path=tempFile(t),key=randomBytes(32),s=createStore(path,key);
  try {
    const code=new s.Adapter('AuthorizationCode');
    await code.upsert('one-use',{grantId:'shared'},60);
    const workerData={url:new URL('../store.mjs',import.meta.url).href,path,key};
    const consume=()=>new Promise((resolve,reject)=>{
      const worker=new Worker(`
        const {workerData:w,parentPort}=require('node:worker_threads');
        import(w.url).then(async({createStore})=>{
          const s=createStore(w.path,Buffer.from(w.key));
          try {await new s.Adapter('AuthorizationCode').consume('one-use');parentPort.postMessage('ok')}
          catch(e){parentPort.postMessage(e.message)}
          finally{s.close()}
        });
      `,{workerData,eval:true});
      let result;
      worker.on('message',m=>result=m);
      worker.once('error',reject);
      worker.once('exit',n=>n===0?resolve(result):reject(new Error('worker failed')));
    });
    const results=await Promise.all(Array.from({length:4},consume));
    assert.deepEqual(results.sort(),['invalid_grant','invalid_grant','invalid_grant','ok']);
    assert.ok((await code.find('one-use')).consumed>0);
    await code.upsert('one-use',{grantId:'shared'},60);
    await assert.rejects(code.consume('one-use'),{message:'invalid_grant',status:400});
  } finally { s.close(); }
});

test('oidc-provider binds authorization codes and access tokens to the stored session and grant',async()=>{
  const require=createRequire(new URL('../package.json',import.meta.url));
  const {default:Provider}=await import(pathToFileURL(require.resolve('oidc-provider')));
  const s=createStore(':memory:',randomBytes(32));
  try {
    const jwk=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'});
    const p=new Provider('https://issuer.example.test/identity',{
      adapter:s.Adapter, jwks:{keys:[{...jwk,kid:'1',alg:'RS256',use:'sig'}]},
      cookies:{keys:[randomBytes(42).toString('hex')]},features:{devInteractions:{enabled:false}},
      ttl:{Grant:120,AuthorizationCode:60,AccessToken:60},
    });
    const owner={accountId:'test',clientId:'lp-test'};
    const grant=new p.Grant(owner);
    grant.addOIDCScope('openid email');
    const grantId=await grant.save();
    assert.equal((await p.Grant.find(grantId)).getOIDCScope(),'openid email');
    const session=new p.Session({accountId:owner.accountId});
    session.grantIdFor(owner.clientId,grantId);
    await session.save(120);
    assert.equal((await p.Session.findByUid(session.uid)).accountId,owner.accountId);
    const options={...owner,grantId,scope:'openid',sessionUid:session.uid,expiresWithSession:true};
    const id=await new p.AuthorizationCode(options).save();
    const code=await p.AuthorizationCode.find(id);
    assert.ok(code.isValid);
    await code.consume();
    assert.equal((await p.AuthorizationCode.find(id)).isValid,false);
    await assert.rejects(code.consume(),{message:'invalid_grant'});
    const token=await new p.AccessToken(options).save();
    assert.ok((await p.AccessToken.find(token)).isValid);
    await session.destroy();
    assert.equal(await p.AccessToken.find(token),undefined);
    await p.AuthorizationCode.adapter.revokeByGrantId(grantId);
    assert.equal(await p.AuthorizationCode.adapter.find(id),undefined);
    assert.equal(await p.AccessToken.adapter.find(token),undefined);
  } finally { s.close(); }
});
