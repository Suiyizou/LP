// 装箱数字孪生 → 视频：无头 Chrome 逐帧截 packing.html（WebGL）+ ffmpeg 编码 MP4。
//
//   node pipeline/render-packing-video.mjs                             # 用页面内嵌方案（最新算法实算），1920×1080@30，约 16s
//   node pipeline/render-packing-video.mjs --plan my-plan.json         # 换方案：pack-plan.json 结构 或 packingWorker 原始结果 {evaluations:[...]}
//   node pipeline/render-packing-video.mjs --plan result.json --pick 40hq --out out/my.mp4 --fps 30 --w 1920 --h 1080
//
// 依赖：本机 Chrome（默认路径可用 CHROME 环境变量覆盖）、ffmpeg（FFMPEG 环境变量，或 node_modules 里的 @ffmpeg-installer/win32-x64/ffmpeg.exe，或 PATH）。
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const PAGE = resolve(arg('page', join(import.meta.dirname, '..', 'packing.html')));
const PLAN = arg('plan', null);
const PICK = arg('pick', '40hq');
const OUT = resolve(arg('out', join(import.meta.dirname, '..', 'blender', 'packing-twin-webgl.mp4')));
const FPS = +(arg('fps', '30'));
const W = +(arg('w', '1920')), H = +(arg('h', '1080'));
const PORT = 9347;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const FFMPEG = process.env.FFMPEG || [
  join(import.meta.dirname, '..', 'node_modules', '@ffmpeg-installer', 'win32-x64', 'ffmpeg.exe'),
  join(import.meta.dirname, '..', '..', 'node_modules', '@ffmpeg-installer', 'win32-x64', 'ffmpeg.exe')
].find(existsSync) || 'ffmpeg';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const framesDir = OUT + '.frames';
rmSync(framesDir, { recursive: true, force: true }); mkdirSync(framesDir, { recursive: true }); mkdirSync(dirname(OUT), { recursive: true });

const url = 'file:///' + PAGE.replace(/\\/g, '/') + '?capture=1';
const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--force-device-scale-factor=1',
  `--window-size=${W},${H}`, `--remote-debugging-port=${PORT}`, '--user-data-dir=' + join(framesDir, '.chrome'), '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });

let info = null;
for (let i = 0; i < 80 && !info; i++) { await sleep(250); try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); info = l.find(t => t.type === 'page'); } catch (e) { } }
if (!info) { console.error('Chrome CDP not reachable'); process.exit(1); }
const ws = new WebSocket(info.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map();
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 800)); return r.result && r.result.result ? r.result.result.value : undefined; };

await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url });
for (let i = 0; i < 100; i++) { await sleep(150); try { if (await evaluate('window.__ready===true')) break; } catch (e) { } }

if (PLAN) {
  const json = JSON.parse(readFileSync(PLAN, 'utf8'));
  const loaded = await evaluate(`JSON.stringify(window.TwinPacking.load(${JSON.stringify(json)},{containerId:${JSON.stringify(PICK)}}))`);
  console.log('plan loaded ->', loaded);
  await sleep(300);
}
// how long is one loop
const span = await evaluate('(()=>{try{return window.__twinSpan?window.__twinSpan():16;}catch(e){return 16;}})()');
const dur = +(arg('dur', span)), n = Math.round(dur * FPS);
console.log('rendering', n, 'frames', `${W}x${H}@${FPS}`, '->', framesDir);
const t0 = Date.now();
for (let i = 0; i < n; i++) {
  await evaluate(`window.__setTime(${i / FPS})`);
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 93 });
  writeFileSync(join(framesDir, String(i).padStart(5, '0') + '.jpg'), Buffer.from(r.result.data, 'base64'));
  if (i % 90 === 0) console.log(' frame', i, '/', n, ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
try { await send('Browser.close'); } catch (e) { } proc.kill();
console.log('captured in', ((Date.now() - t0) / 1000).toFixed(0), 's; encoding ...');
const ff = spawnSync(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(framesDir, '%05d.jpg'), '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', OUT], { stdio: 'inherit' });
if (ff.status !== 0) { console.error('ffmpeg failed, frames kept in', framesDir); process.exit(1); }
rmSync(framesDir, { recursive: true, force: true });
console.log('done ->', OUT);
