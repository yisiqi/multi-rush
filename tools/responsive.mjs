// 多尺寸响应式验收：截图 + 溢出检测 + 控制台错误
//
// 用法：
//   node tools/responsive.mjs <url> [输出目录]
//   node tools/responsive.mjs <url> <输出目录> --js="document.body.classList.add('light')"
//
// 会依次在 手机 / iPad / 桌面 三个尺寸下：
//   1. 截图
//   2. 检查横向溢出（scrollWidth > clientWidth 的元素）
//   3. 检查关键元素是否超出视口
//   4. 收集控制台错误
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, basename } from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9600 + Math.floor(Math.random() * 200);

const args = process.argv.slice(2);
const url = args.find((a) => !a.startsWith('--'));
const outDir = args.find((a, i) => !a.startsWith('--') && i > 0) || '/tmp/responsive';
const jsArg = (args.find((a) => a.startsWith('--js=')) || '').slice(5);

if (!url) {
  console.error('用法: node tools/responsive.mjs <url> [输出目录] [--js="..."]');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

const VIEWPORTS = [
  { name: 'phone', w: 390, h: 844, scale: 3, label: '手机 390×844' },
  { name: 'ipad', w: 834, h: 1194, scale: 2, label: 'iPad 834×1194' },
  { name: 'desktop', w: 1600, h: 1000, scale: 1.5, label: '桌面 1600×1000' },
  { name: 'desktop-wide', w: 1920, h: 1080, scale: 1.5, label: '宽屏 1920×1080' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  '--autoplay-policy=no-user-gesture-required', '--allow-file-access-from-files',
  '--force-color-profile=srgb',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=/tmp/mr-resp-${Date.now()}`,
  'about:blank',
], { stdio: 'ignore' });

async function getJSON(p) {
  for (let i = 0; i < 80; i++) {
    try { return await (await fetch(`http://127.0.0.1:${PORT}${p}`)).json(); }
    catch { await sleep(150); }
  }
  throw new Error('CDP 未就绪');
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
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    logs.push('异常: ' + (d.exception?.description || d.text));
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    logs.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  }
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
    logs.push('log.error: ' + m.params.entry.text);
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

async function evaluate(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
  if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result?.value;
}

const OVERFLOW_PROBE = `(() => {
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;

  // 1) 文档级横向滚动
  const docOverflow = document.documentElement.scrollWidth - vw;
  const bodyOverflow = document.body.scrollWidth - vw;

  // 2) 找出超出视口右边界的可见元素
  const offenders = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
    if (cs.position === 'fixed' && cs.pointerEvents === 'none') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const over = Math.round(r.right - vw);
    if (over > 2) {
      offenders.push({
        tag: el.tagName.toLowerCase(),
        id: el.id || '',
        cls: (el.className && typeof el.className === 'string') ? el.className.split(' ').slice(0, 3).join('.') : '',
        right: Math.round(r.right),
        over,
      });
    }
  }
  offenders.sort((a, b) => b.over - a.over);

  // 3) 主容器宽度（看游戏台有没有铺满全屏）
  let surface = null;
  for (const sel of ['#stage', '#app', '.stage', '.game-stage', 'main', '#game']) {
    const el = document.querySelector(sel);
    if (el) {
      const r = el.getBoundingClientRect();
      surface = { sel, w: Math.round(r.width), h: Math.round(r.height), ratio: +(r.width / vw).toFixed(3) };
      break;
    }
  }

  return {
    viewport: { vw, vh },
    docOverflow, bodyOverflow,
    offenders: offenders.slice(0, 12),
    offenderCount: offenders.length,
    surface,
    theme: document.documentElement.dataset.theme || document.body.dataset.theme || null,
  };
})()`;

console.log(`\n━━━ 响应式验收 ━━━\nURL: ${url}\n`);

let allPass = true;

for (const vp of VIEWPORTS) {
  await send('Emulation.setDeviceMetricsOverride', {
    width: vp.w, height: vp.h, deviceScaleFactor: vp.scale, mobile: vp.w < 900,
  }, sessionId);

  await send('Page.navigate', { url }, sessionId);
  await sleep(1600);

  if (jsArg) {
    await evaluate(jsArg);
    await sleep(700);
  }

  const file = resolve(outDir, `${vp.name}.png`);
  const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
  writeFileSync(file, Buffer.from(data, 'base64'));

  const probe = await evaluate(OVERFLOW_PROBE);
  const ok = probe.docOverflow <= 2 && probe.offenderCount === 0;

  console.log(`【${vp.label}】`);
  console.log(`  截图      ${file}`);
  console.log(`  视口      ${probe.viewport.vw} × ${probe.viewport.vh}`);
  console.log(`  文档溢出  ${probe.docOverflow}px  ${probe.docOverflow > 2 ? '❌' : '✅'}`);
  if (probe.surface) {
    const pct = Math.round(probe.surface.ratio * 100);
    console.log(`  主容器    ${probe.surface.sel}  ${probe.surface.w}×${probe.surface.h}  占视口宽 ${pct}%`);
  }
  if (probe.offenderCount) {
    console.log(`  溢出元素  ${probe.offenderCount} 个 ❌`);
    probe.offenders.forEach((o) =>
      console.log(`            <${o.tag}${o.id ? '#' + o.id : ''}${o.cls ? '.' + o.cls : ''}> 超出 ${o.over}px`));
  } else {
    console.log(`  溢出元素  ✅ 无`);
  }
  if (probe.theme) console.log(`  主题      ${probe.theme}`);
  console.log(ok ? '  ✅ 通过\n' : '  ❌ 需修复\n');
  allPass = allPass && ok;
}

if (logs.length) {
  console.log('━━━ 控制台错误 ━━━');
  [...new Set(logs)].slice(0, 20).forEach((l) => console.log('  ' + l));
  allPass = false;
} else {
  console.log('━━━ 控制台 ━━━\n  ✅ 无错误\n');
}

console.log(allPass ? '✅ 全部尺寸通过' : '❌ 存在问题，见上');

ws.close();
chrome.kill('SIGKILL');
process.exit(allPass ? 0 : 1);
