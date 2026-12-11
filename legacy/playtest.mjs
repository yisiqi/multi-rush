// 自动化冒烟测试 + 截图
// 用法: node tools/playtest.mjs
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9444;
const URL = 'file:///Users/yisiqi/Workspaces/temp/MultiRush/index.html';
const OUT = '/Users/yisiqi/Workspaces/temp/MultiRush/shots';
mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  '--autoplay-policy=no-user-gesture-required',
  '--allow-file-access-from-files',
  '--force-color-profile=srgb',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=/tmp/mr-test-${Date.now()}`,
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJSON(p) {
  for (let i = 0; i < 80; i++) {
    try { return await (await fetch(`http://127.0.0.1:${PORT}${p}`)).json(); }
    catch { await sleep(150); }
  }
  throw new Error('CDP not ready');
}

const version = await getJSON('/json/version');
const ws = new WebSocket(version.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const logs = [];

ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
    return;
  }
  if (m.method === 'Runtime.consoleAPICalled') {
    logs.push({ type: m.params.type, text: m.params.args.map((a) => a.value ?? a.description ?? '').join(' ') });
  }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    logs.push({ type: 'EXCEPTION', text: (d.exception?.description || d.text) + ' @' + (d.url || '') + ':' + d.lineNumber });
  }
  if (m.method === 'Log.entryAdded') {
    logs.push({ type: 'log-' + m.params.entry.level, text: m.params.entry.text + ' ' + (m.params.entry.url || '') });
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
await send('Runtime.enable', {}, sessionId);
await send('Log.enable', {}, sessionId);
await send('Page.enable', {}, sessionId);
await send('Emulation.setDeviceMetricsOverride',
  { width: 430, height: 880, deviceScaleFactor: 2, mobile: true }, sessionId);

await send('Page.navigate', { url: URL }, sessionId);
await sleep(1800);

async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(data, 'base64'));
  console.log(`  📸 ${name}.png`);
}
async function evalJS(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
  if (r.exceptionDetails) console.log('  ⚠️ eval error:', r.exceptionDetails.text, r.exceptionDetails.exception?.description);
  return r.result?.value;
}

console.log('▶ 加载页面…');
await shot('t1-home');

console.log('▶ 检查 DOM…');
const dom = await evalJS(`({
  chapters: document.querySelectorAll('#chapterGrid .chap').length,
  screens: [...document.querySelectorAll('.screen')].map(s=>s.id),
  fx: !!document.querySelector('#fx'),
  sfx: typeof window.SFX,
  fxLib: typeof window.FX,
  diff: typeof window.Difficulty,
})`);
console.log('  ', JSON.stringify(dom));

console.log('▶ 打开章节 1…');
await evalJS(`document.querySelector('#chapterGrid .chap').click()`);
await sleep(500);
await shot('t2-sheet');

console.log('▶ 进入 1-1…');
await evalJS(`document.querySelector('#lvList .lv').click()`);
await sleep(1200);
await shot('t3-play');

console.log('▶ 输入正确答案…');
const q = await evalJS(`({a:+document.querySelector('#qA').textContent, b:+document.querySelector('#qB').textContent})`);
console.log('  题目', q.a, '×', q.b, '=', q.a * q.b);
for (const ch of String(q.a * q.b)) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch, windowsVirtualKeyCode: ch.charCodeAt(0) }, sessionId);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch, windowsVirtualKeyCode: ch.charCodeAt(0) }, sessionId);
  await sleep(90);
}
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, sessionId);
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, sessionId);
await sleep(300);
await shot('t4-correct');

console.log('▶ 再答 2 题看连击…');
for (let k = 0; k < 2; k++) {
  await sleep(700);
  const qq = await evalJS(`({a:+document.querySelector('#qA').textContent, b:+document.querySelector('#qB').textContent})`);
  for (const ch of String(qq.a * qq.b)) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch, windowsVirtualKeyCode: ch.charCodeAt(0) }, sessionId);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch, windowsVirtualKeyCode: ch.charCodeAt(0) }, sessionId);
    await sleep(70);
  }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, sessionId);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, sessionId);
}
await sleep(400);
await shot('t5-combo');

console.log('▶ 故意答错…');
await sleep(800);
const qw = await evalJS(`({a:+document.querySelector('#qA').textContent, b:+document.querySelector('#qB').textContent})`);
const wrongAns = String(qw.a * qw.b + 1);
for (const ch of wrongAns) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch, windowsVirtualKeyCode: ch.charCodeAt(0) }, sessionId);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch, windowsVirtualKeyCode: ch.charCodeAt(0) }, sessionId);
  await sleep(80);
}
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, sessionId);
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, sessionId);
await sleep(500);
await shot('t6-wrong');
await sleep(1600);
await shot('t7-result');

console.log('\n════════ 控制台 ════════');
if (!logs.length) console.log('  ✅ 无错误');
logs.forEach((l) => console.log(`  [${l.type}] ${l.text}`));

ws.close();
chrome.kill('SIGKILL');
process.exit(0);
