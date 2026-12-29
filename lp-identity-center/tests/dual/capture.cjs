'use strict';
// Record actual Chrome compositor frames across the source tab and the new Booking
// tab. Start after portal login. Never record keyboard events, DOM or request URLs.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {setTimeout:delay}=require('node:timers/promises');
const binary=process.env.LP_FFMPEG||path.resolve(__dirname,
 '../../.playwright/recording/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v7.1.exe');

async function capture(p,link,out,filename){
 assert(fs.existsSync(binary),'Set LP_FFMPEG to a local FFmpeg build with libx264');
 const frames=[],fps=20;
 const ctx=p.context();
 let active;
 let targetFrames=0;
 async function observe(page){
  const session=await ctx.newCDPSession(page);
  session.on('Page.screencastFrame',({data,sessionId})=>{
   void session.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
   if(session!==active)return;
   if(page!==p)targetFrames++;
   frames.push({time:performance.now(),jpeg:Buffer.from(data,'base64')});
  });
  active=session;
  await session.send('Page.startScreencast',{format:'jpeg',quality:95,everyNthFrame:1});
  return session;
 }
 async function stop(session){
  await session.send('Page.stopScreencast');
  await session.detach();
 }
 await link.scrollIntoViewIfNeeded();
 await p.mouse.move(88,88);
 const portal=await observe(p);
 await delay(950);
 await link.hover();
 await delay(760);
 assert(frames.length,'Expected real workbench frames');
 const booking=ctx.waitForEvent('page').then(observe).catch(()=>null);
 return async function finish(){
  const target=await booking;
  assert(target,'Expected a live Chrome session for Booking');
  await stop(portal);
  await delay(2300);
  const end=performance.now();
  assert(targetFrames>0,'Expected real Booking frames');
  active=null;
  await stop(target);
  const file=path.join(out,filename);
  // Chrome omits unchanged frames. Reproduce those intervals on a real-time
  // 20 fps timeline without speeding up consent, network or page load.
  const samples=[];
  for(let t=frames[0].time,i=0;t<end;t+=1000/fps){
   while(i+1<frames.length&&frames[i+1].time<=t)i++;
   samples.push(frames[i].jpeg);
  }
  const opts={windowsHide:true,timeout:45000,stdio:['pipe','ignore','pipe']};
  execFileSync(binary,['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),
    '-vcodec','mjpeg','-i','-','-an','-c:v','libx264','-threads','3','-preset','veryfast','-crf','16',
    '-pix_fmt','yuv420p','-movflags','+faststart',file],{...opts,input:Buffer.concat(samples)});
  execFileSync(binary,['-loglevel','error','-xerror','-i',file,'-f','null','-'],opts);
  return {file:filename,seconds:samples.length/fps,frames:samples.length,chromeFrames:frames.length,
    verified:'FFmpeg full decode'};
 };
}
module.exports={capture};
