// Read-only by default. --assemble writes only to a new local output folder.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { strict as assert } from 'node:assert';
const here=import.meta.dirname, frontend=resolve(here,'../frontend');
const expected=JSON.parse(readFileSync(resolve(here,'manifest.json'),'utf8'));
const digest=data=>createHash('sha256').update(data).digest('hex');
const sha=file=>digest(readFileSync(file));
function hashes(root,prefix=''){
  const files={};
  for(const entry of readdirSync(resolve(root,prefix),{withFileTypes:true})){
    const name=prefix+entry.name;
    if(entry.isDirectory())Object.assign(files,hashes(root,name+'/'));
    else if(entry.isFile())files[name]=sha(resolve(root,name));
    else throw Error('Unexpected input '+name);
  }
  return files;
}
const snapshot={...hashes(resolve(frontend,'src')),...hashes(resolve(frontend,'public'))};
for(const f of ['vite.config.js','index.html','package.json'])snapshot[f]=sha(resolve(frontend,f));
const encoded='{'+Object.keys(snapshot).sort().map(k=>JSON.stringify(k)+': '+JSON.stringify(snapshot[k])).join(', ')+'}';
assert.equal(digest(encoded),expected.source,'Wrong workspace or PDF.js assets. Run node scripts/sync-pdfjs-assets.mjs in frontend first.');
assert.equal(sha(resolve(frontend,'package-lock.json')),expected.frontendLock);
console.log('Verified source',expected.source);
if(process.argv.includes('--backend')){
  const actual=hashes(resolve(here,'../backend-v3/target/classes'));
  assert.deepEqual(Object.keys(actual).sort(),Object.keys(expected.backendClasses).sort());
  for(const [name,h] of Object.entries(expected.backendClasses))assert.equal(actual[name],h,name);
  console.log('Verified backend classes and resources',Object.keys(actual).length);
}
if(process.argv.includes('--source-only'))process.exit(0);
const dist=resolve(frontend,'dist');
assert.equal(sha(resolve(dist,'index.html')),expected.baseEntry,'Build frontend in LOCAL_QUEUE mode with the release booking URL');
const sources={};
for(const [file,h] of Object.entries(expected.files)){
  assert.ok(file==='index.html'||/^assets\/[a-zA-Z0-9_.-]+$/.test(file));
  const source=resolve(expected.overlay.includes(file)?resolve(here,'overlay'):dist,file);
  assert.equal(sha(source),h,file);
  sources[file]=source;
}
console.log('Verified production entry and',Object.keys(sources).length-1,'assets',expected.files['index.html']);
if(process.argv.includes('--assemble')){
  const target=resolve(here,'../output',expected.release);
  assert.ok(!existsSync(target),'Output already exists: '+target);
  const files=hashes(dist);
  for(const f of Object.keys(files))if(!(f in sources)&&!f.startsWith('.vite/'))sources[f]=resolve(dist,f);
  for(const [f,source] of Object.entries(sources)){
    const path=resolve(target,f);
    mkdirSync(dirname(path),{recursive:true});
    copyFileSync(source,path);
  }
  for(const [file,h] of Object.entries(expected.files))assert.equal(sha(resolve(target,file)),h,file);
  console.log('Release workspace assembled in',target);
}

