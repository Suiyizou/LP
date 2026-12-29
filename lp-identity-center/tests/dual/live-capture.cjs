'use strict';
// One monotonic clock for all the real Chrome surfaces, including target=_blank.
// Keep the browser toolbars and URL parameters out of the recording.
const {spawn,execFileSync}=require('node:child_process');
const {once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const binary=process.env.LP_FFMPEG||path.resolve(__dirname,'../../.playwright/recording/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v7.1.exe');
const out=path.resolve(__dirname,'../../../output/playwright/booking-live-video');
const width=1600,height=900,top=64,fps=25;
const now=()=>performance.now();
const assTime=ms=>{
 const t=Math.max(0,Math.round(ms/10));
 return [Math.floor(t/360000),String(Math.floor(t/6000)%60).padStart(2,'0'),String(Math.floor(t/100)%60).padStart(2,'0')].join(':')+'.'+String(t%100).padStart(2,'0');
};
function annotate(site,duration,marks,tabs,moves,presses){
 const script=['[Script Info]','ScriptType: v4.00+','PlayResX: '+width,'PlayResY: '+(height+top),'ScaledBorderAndShadow: yes',
  '[V4+ Styles]','Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
  'Style: Caption,Microsoft YaHei,28,&H00FFFFFF,&H00FFFFFF,&H0015202C,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,4,0,0,0,1',
  '[Events]','Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'];
 function add(start,end,content,layer=0){
  if(assTime(start)!==assTime(end)&&end>start)script.push('Dialogue: '+[layer,assTime(start),assTime(end),'Caption','','0','0','0','',content].join(','));
 }
 const r=String.raw;
 add(0,duration,r`{\pos(27,32)\c&HDFF261&}`+(site==='lp'?'LP':'Drewes'));
 marks.forEach(({at,label},i)=>add(at,marks[i+1]?.at??duration,r`{\pos(164,32)\fs24\c&HC5AB8C&}`+String(i+1).padStart(2,'0')+
  r`{\c&HFFFFFF&\fs28}   `+label));
 tabs.forEach(({at,tab},i)=>add(at,tabs[i+1]?.at??duration,r`{\an6\pos(1572,32)\fs22\b0\c&HE7D3C0&}本地实录    /    标签页 `+tab));
 // Draw a pointer only where Playwright actually moved it, in viewport pixels.
 for(const [i,{x,y,at}] of moves.entries()){
  const until=moves[i+1]?.at??duration;
  add(at,until,r`{\an7\pos(${x},${y+top})\p1\bord1.65\3c&H201308&\shad0}m 0 0 l 0 23 6 17 11 28 16 26 11 15 20 15 0 0`,2);
 }
 for(const {x,y,at} of presses){
  add(at,at+390,r`{\an5\pos(${x},${y+top})\p1\bord3\3c&H008AFF&\1a&HBE&\1c&H38BDFF&\fscx45\fscy45\t(0,370,\fscx125\fscy125)\fad(0,150)}m -21 0 b -21 -28 21 -28 21 0 21 28 -21 28 -21 0`,1);
 }
 return script.join('\n')+'\n';
}
async function encode(site,frames,duration,notes){
 fs.mkdirSync(out,{recursive:true});
 const opts={cwd:out,windowsHide:true};
 const name=site+'-capture.ass';
 fs.writeFileSync(path.join(out,name),notes,{flag:'wx'});
 const options=['-an','-c:v','libx264','-threads','3','-preset','veryfast','-crf','16','-g','50','-pix_fmt','yuv420p','-movflags','+faststart'];
 const count=Math.ceil(duration*fps/1000);
 try{
  const ff=spawn(binary,['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0',
    '-map','0:v','-vf','pad=iw:ih+'+top+':0:'+top+':color=0x102139,ass='+name,...options,site+'.mp4',
    '-map','0:v',...options,site+'-raw.mp4'],{...opts,stdio:['pipe','ignore','inherit']});
  const done=once(ff,'close');
  ff.stdin.on('error',()=>{});
  for(let i=0,j=0;i<count;i++){
   const t=i*1000/fps;
   while(j+1<frames.length&&frames[j+1].at<=t)j++;
   if(!ff.stdin.write(frames[j].jpeg))await once(ff.stdin,'drain');
  }
  ff.stdin.end();
  assert.equal((await done)[0],0);
  for(const file of [site+'.mp4',site+'-raw.mp4']){
   execFileSync(binary,['-v','error','-xerror','-i',file,'-f','null','-'],{...opts,timeout:95000,stdio:'ignore'});
  }
  return count;
 }finally{fs.unlinkSync(path.join(out,name))}
}
async function recorder(p,site){
 const ctx=p.context(),browser=ctx.browser(),root=await browser.newBrowserCDPSession();
 const info=async page=>{
  const session=await ctx.newCDPSession(page);
  try{return (await session.send('Target.getTargetInfo')).targetInfo}
  finally{await session.detach()}
 };
 const initial=await info(p);
 const frames=[],tabs=[],moves=[],presses=[],marks=[],surfaces=new Map(),sessions=new Map();
 let start,live=true,active,id=0,error=false;
 const elapsed=()=>now()-start;
 function push(surface,data){
  if(!live||surface!==active)return;
  const at=now();
  if(!start)start=at;
  const jpeg=Buffer.from(data,'base64');
  if(surface.tab!==tabs.at(-1)?.tab)tabs.push({tab:surface.tab,at:at-start});
  surface.count++;
  frames.push({at:at-start,jpeg});
 }
 function send(sessionId,method,params={}){
  return root.send('Target.sendMessageToTarget',{sessionId,message:JSON.stringify({id:++id,method,params})});
 }
 root.on('Target.receivedMessageFromTarget',e=>{
  const msg=JSON.parse(e.message);
  if(msg.method!=='Page.screencastFrame')return;
  void send(e.sessionId,'Page.screencastFrameAck',{sessionId:msg.params.sessionId}).catch(()=>{});
  const surface=sessions.get(e.sessionId);
  if(surface)push(surface,msg.params.data);
 });
 // Attach at target creation so a pending form POST and all intervening
 // compositor frames are recorded before the popup's first navigation commits.
 async function observe(t){
  if(!live||t.browserContextId!==initial.browserContextId||t.type!=='page'||surfaces.has(t.targetId))return;
  const surface={tab:surfaces.size+1,count:0,id:t.targetId};
  surfaces.set(t.targetId,surface);
  active=surface;
  const {sessionId}=await root.send('Target.attachToTarget',{targetId:t.targetId,flatten:false});
  sessions.set(sessionId,surface);
  await send(sessionId,'Page.startScreencast',{format:'jpeg',quality:97,everyNthFrame:1,maxWidth:width,maxHeight:height});
 }
 await observe(initial);
 root.on('Target.targetCreated',({targetInfo})=>{void observe(targetInfo).catch(()=>{error=true})});
 await root.send('Target.setDiscoverTargets',{discover:true,filter:[{type:'page'}]});
 for(let i=0;i<80&&!start;i++)await delay(40);
 assert(start,'No frames from Chrome');
 let x=550,y=320;
 async function move(page,toX,toY,ms=480){
  const x0=x,y0=y,t=now(),n=Math.ceil(ms/28);
  for(let i=1;i<=n;i++){
   const v=i/n,ease=v*v*(3-2*v);
   x=Math.round(x0+(toX-x0)*ease);y=Math.round(y0+(toY-y0)*ease);
   await page.mouse.move(x,y);
   moves.push({x,y,at:elapsed()});
   await delay(Math.max(0,t+i*ms/n-now()));
  }
 }
 async function aim(page,locator){
  await locator.waitFor({state:'visible'});
  const box=await locator.boundingBox();
  assert(box);
  if(box.y+box.height>height||box.y<0){
   await move(page,width*0.7,height*0.65,340);
   const distance=Math.round(box.y+box.height/2-height*0.55);
   for(let i=0;i<14;i++){await page.mouse.wheel(0,Math.round(distance/14));await delay(28)}
   await delay(380);
  }
  await locator.scrollIntoViewIfNeeded();
  const b=await locator.boundingBox();
  assert(b);
  await move(page,b.x+b.width/2,b.y+b.height/2);
  await delay(420);
 }
 function hit(){presses.push({at:elapsed(),x,y})}
 async function click(page,locator){
  await aim(page,locator);
  hit();await locator.click();
 }
 async function focus(page){
  const surface=surfaces.get((await info(page)).targetId);
  assert(surface);
  active=surface;
  await page.bringToFront();
  const size=surface.count;
  await delay(120);
  // Chrome can suppress repaints for an unchanged tab. Sample its real
  // compositor on focus rather than holding pixels from the previous tab.
  if(size===surface.count){
   const session=await ctx.newCDPSession(page);
   try{push(surface,(await session.send('Page.captureScreenshot',{format:'jpeg',quality:97})).data)}
   finally{await session.detach()}
  }
 }
 function chapter(label){marks.push({at:marks.length?elapsed():0,label})}
 async function finish(entries){
  live=false;
  const duration=elapsed();
  await root.detach();
  assert(!error&&surfaces.size===5);
  const counts=[...surfaces.values()].map(s=>s.count);
  console.log('Captured',site,Math.round(duration),'ms, frames per tab',counts,'tab order',tabs.map(t=>t.tab));
  assert(counts.every(n=>n>0));
  assert.deepEqual(tabs.map(t=>t.tab),[1,2,1,3,1,4,1,5,3]);
  const notes=annotate(site,duration,marks,tabs,moves,presses);
  const count=await encode(site,frames,duration,notes);
  const data={site,file:site+'.mp4',seconds:count/fps,fps,chromeFrames:frames.length,
   chapters:marks.map(({label,at})=>({label,at:+(at/1000).toFixed(2)})),
   tabs:tabs.map(({tab,at})=>({tab,at:+(at/1000).toFixed(2)})),entries};
  fs.writeFileSync(path.join(out,site+'.json'),JSON.stringify(data,null,2));
  console.log('Full decode passed',site,count,'frames');
 }
 await move(p,x,y,35);
 return {aim,hit,click,move,focus,chapter,finish};
}
module.exports={recorder,width,height,out};
