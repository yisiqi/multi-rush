// 用 Chrome DevTools Protocol 精确截图（避免 headless 窗口尺寸被 clamp）
// 用法: node tools/shot.mjs <url> <out.png> <width> <height> <scale>
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [, , url, out, w = '430', h = '880', scale = '2'] = process.argv;
const PORT = 9333;

mkdirSync(dirname(resolve(out)), { recursive: true });

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  '--disable-lcd-text', '--force-color-profile=srgb',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=/tmp/mr-shot-${Date.now()}`,
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJSON(path) {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}${path}`);
      return await r.json();
    } catch { await sleep(150); }
  }
  throw new Error('CDP not ready');
}

const version = await getJSON('/json/version');
const ws = new WebSocket(version.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) {
    const { res, rej } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? rej(new Error(JSON.stringify(msg.error))) : res(msg.result);
  }
});
await new Promise((r) => ws.addEventListener('open', r, { once: true }));

const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const mid = ++id;
  pending.set(mid, { res, rej });
  ws.send(JSON.stringify({ id: mid, method, params, sessionId }));
});

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });

await send('Page.enable', {}, sessionId);
await send('Emulation.setDeviceMetricsOverride', {
  width: +w, height: +h, deviceScaleFactor: +scale, mobile: true,
}, sessionId);
await send('Page.navigate', { url }, sessionId);
await sleep(1200);

const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
writeFileSync(resolve(out), Buffer.from(data, 'base64'));
console.log(`✓ ${out}  ${w}x${h} @${scale}x`);

ws.close();
chrome.kill('SIGKILL');
process.exit(0);
