// Offline capture of the same Three.js stage. No API, URL override or demo fallback.
import {readFileSync,mkdirSync} from "node:fs";
import {resolve,dirname} from "node:path";
import {createRequire} from "node:module";
import {spawn} from "node:child_process";
import {once} from "node:events";
const root=resolve(import.meta.dirname,'../..');
const src=process.env.LP_SRC||resolve(root,'lp-current/frontend');
const require=createRequire(resolve(src,'package.json'));
const {build}=require('esbuild');
const {chromium}=createRequire(import.meta.url)('playwright-core');
const arg=(name,fallback)=>{const i=process.argv.indexOf('--'+name);return i<0?fallback:process.argv[i+1]};
const data=JSON.parse(readFileSync(arg('plan','realdata/pack-plan.json'),'utf8'));
const box=Number(arg('box',1));
const plan=data.plans?.[box-1]||(!data.plans&&box===1?data:null);
if(!plan?.validatedOrder||!plan.model?.playable||plan.model.items.some((p,i)=>p.order!==i+1))throw Error("Use export-plan.mjs and a valid --box");
if(arg("pick",plan.container.id)!==plan.container.id)throw Error("Choose the container in export-plan.mjs");
const dest=resolve(arg('out','out/packing-twin-'+box+'.mp4'));
mkdirSync(dirname(dest),{recursive:true});
const bundle=await build({entryPoints:[resolve(src,'src/features/twin/stage.js')],bundle:true,write:false,format:'iife',globalName:'LPStage'});
const fps=Number(arg('fps',30)),width=Number(arg('width',1920)),height=Number(arg('height',1080)),speed=Number(arg('speed',2));
if(![fps,width,height,speed].every(n=>Number.isFinite(n)&&n>0))throw Error('Invalid capture size or rate');
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
let ff;
try{
 const page=await browser.newPage({viewport:{width,height}});
 await page.setContent('<style>body{margin:0;background:#05162e}main,canvas{width:100vw;height:100vh;display:block}</style><main><canvas></canvas></main>');
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.evaluate(m=>{window.stage=LPStage.createStage(document.querySelector('canvas'),m,()=>{})},plan.model);
 ff=spawn(process.env.FFMPEG||"ffmpeg",["-n","-hide_banner","-loglevel","error","-framerate",String(fps),"-f","image2pipe","-i","pipe:0","-pix_fmt","yuv420p","-c:v","libx264","-crf","17","-movflags","+faststart",dest],{stdio:["pipe","ignore","inherit"],windowsHide:true});
 const exited=once(ff,'close');
 ff.stdin.on('error',()=>{});
 const frames=Math.ceil(fps*plan.items.length/speed);
 for(let i=0;i<frames+fps;i++){
  const jpeg=await page.evaluate(n=>{stage.draw(n);return document.querySelector('canvas').toDataURL('image/jpeg',.94).split(',')[1]},Math.min(plan.items.length,i*speed/fps));
  if(ff.exitCode!=null)throw Error('Encoder exited early');
  if(!ff.stdin.write(Buffer.from(jpeg,'base64')))await Promise.race([once(ff.stdin,'drain'),exited]);
 }
 ff.stdin.end();
 if((await exited)[0])throw Error('Encoding failed');
 console.log('Saved',dest);
}finally{if(ff?.exitCode===null)ff.kill();await browser.close()}
