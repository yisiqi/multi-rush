// UI/UX 验收脚本：响应式布局 + 明暗主题
// 用法: node tools/uitest.mjs
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9520;
const ROOT = '/Users/yisiqi/Workspaces/temp/MultiRush';
const OUT = `${ROOT}/shots/ui`;
mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  '--autoplay-policy=no-user-gesture-required', '--allow-file-access-from-files',
  '--force-color-profile=srgb',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=/tmp/mr-ui-${Date.now()}`,
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function gj(p) {
  for (let i = 0; i < 80; i++) {
    try { return await (await fetch(`http://127.0.0.1:${PORT}${p}`)).json(); }
    catch { await sleep(150); }
  }
  throw new Error('CDP not ready');
}

const v = await gj('/json/version');
const ws = new WebSocket(v.webSocketDebuggerUrl);
let id = 0;
const pend = new Map();
const logs = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) {
    const { res, rej } = pend.get(m.id);
    pend.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
    return;
  }
  if (m.method === 'Runtime.exceptionThrown') {
    logs.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    logs.push('ERR ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
  }
});
await new Promise((r) => ws.addEventListener('open', r, { once: true }));

const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const mid = ++id;
  pend.set(mid, { res, rej });
  ws.send(JSON.stringify({ id: mid, method, params, sessionId }));
});

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Runtime.enable', {}, sessionId);
await send('Page.enable', {}, sessionId);

async function nav(url, w, h, dpr = 2) {
  await send('Emulation.setDeviceMetricsOverride',
    { width: w, height: h, deviceScaleFactor: dpr, mobile: w < 600 }, sessionId);
  await send('Page.navigate', { url }, sessionId);
  await sleep(1600);
}
async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
  if (r.exceptionDetails) return { __err: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result?.value;
}
async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(data, 'base64'));
  console.log(`   📸 shots/ui/${name}.png`);
}

const URL = `file://${ROOT}/index.html`;
const results = [];
function check(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(` ${pass ? '✅' : '❌'} ${name}${detail ? '  — ' + detail : ''}`);
}

/* ══════════════════════════════════════════════════════════════
 *  ① 响应式
 * ══════════════════════════════════════════════════════════════ */
const CASES = [
  { name: 'phone', w: 430, h: 880, stageMax: 480 },
  { name: 'tablet', w: 834, h: 1112, stageMax: 520 },
  { name: 'desktop', w: 1440, h: 900, stageMax: 520 },
];

console.log('\n══════ ① 响应式布局 ══════');
for (const c of CASES) {
  await nav(URL, c.w, c.h);
  const m = await ev(`(() => {
    const s = document.querySelector('#stage');
    const r = s.getBoundingClientRect();
    const cs = getComputedStyle(s);
    const body = document.body;
    return {
      stage: { w: Math.round(r.width), h: Math.round(r.height), l: Math.round(r.left), t: Math.round(r.top) },
      inner: { w: innerWidth, h: innerHeight },
      overflowX: body.scrollWidth > innerWidth + 1,
      radius: cs.borderRadius,
      docH: document.documentElement.scrollHeight,
    };
  })()`);

  if (m.__err) { check(`${c.name} 读取布局`, false, m.__err); continue; }

  check(`${c.name} 舞台宽度受控`, m.stage.w <= c.stageMax,
    `${m.stage.w}×${m.stage.h} @ ${m.inner.w}×${m.inner.h}`);

  // 居中判定（宽屏才要求）
  if (c.w >= 600) {
    const cx = m.stage.l + m.stage.w / 2;
    const centered = Math.abs(cx - m.inner.w / 2) <= 3;
    check(`${c.name} 舞台水平居中`, centered, `中心 x=${Math.round(cx)} / 视口中心 ${Math.round(m.inner.w / 2)}`);
  }

  check(`${c.name} 无横向滚动`, !m.overflowX);

  if (c.w >= 600) {
    // 环境背景：舞台之外应有装饰层
    const amb = await ev(`(() => {
      const cand = [...document.querySelectorAll('body *')].filter(el => {
        if (el === document.querySelector('#stage') || el.closest('#stage')) return false;
        const cs = getComputedStyle(el);
        if (cs.position !== 'fixed' && cs.position !== 'absolute') return false;
        const r = el.getBoundingClientRect();
        return r.width >= innerWidth * 0.95 && r.height >= innerHeight * 0.95;
      });
      return { count: cand.length, tags: cand.slice(0,4).map(e => e.id || e.className || e.tagName) };
    })()`);
    check(`${c.name} 存在环境背景层`, (amb?.count ?? 0) > 0,
      amb?.tags?.length ? String(amb.tags).slice(0, 80) : '未找到覆盖视口的装饰层');
  }

  await shot(`r-${c.name}`);
}

/* ══════════════════════════════════════════════════════════════
 *  ② 主题
 * ══════════════════════════════════════════════════════════════ */
console.log('\n══════ ② 明暗主题 ══════');
await nav(URL, 900, 1000);

const themeProbe = await ev(`(() => {
  const html = document.documentElement;
  const cs = getComputedStyle(html);
  const bodyCS = getComputedStyle(document.body);
  const stage = document.querySelector('#stage');
  const btns = [...document.querySelectorAll('button')].map(b => ({ id: b.id, al: b.getAttribute('aria-label'), t: b.title }));
  return {
    dataTheme: html.getAttribute('data-theme'),
    scheme: html.style.colorScheme || cs.colorScheme,
    hasVars: cs.getPropertyValue('--gold').trim() !== '',
    bgImage: bodyCS.backgroundImage.slice(0, 60),
    stageBg: getComputedStyle(stage).backgroundImage.slice(0, 60),
    buttons: btns,
  };
})()`);

check('html 有 data-theme', !!themeProbe?.dataTheme, themeProbe?.dataTheme);
check('主题色板以 CSS 变量提供', !!themeProbe?.hasVars);

// 找主题切换按钮
const toggleSel = await ev(`(() => {
  const b = [...document.querySelectorAll('button')].find(x =>
    /theme|主题|模式|day|night|晴|夜|light|dark/i.test((x.id||'') + ' ' + (x.title||'') + ' ' + (x.getAttribute('aria-label')||'') + ' ' + x.textContent));
  if (!b) return null;
  b.id = b.id || '__themeToggle';
  return b.id;
})()`);
check('存在主题切换按钮', !!toggleSel, toggleSel || '未找到');

async function grabTheme() {
  return await ev(`(() => {
    const html = document.documentElement;
    const cs = getComputedStyle(html);
    const stage = document.querySelector('#stage');
    const s = getComputedStyle(stage);
    return {
      theme: html.getAttribute('data-theme'),
      gold: cs.getPropertyValue('--gold').trim(),
      text: cs.getPropertyValue('--text').trim(),
      stageBg: s.backgroundImage,
      stored: localStorage.getItem('multirush.theme'),
    };
  })()`);
}

if (toggleSel) {
  const t0 = await grabTheme();
  await ev(`document.getElementById('${toggleSel}').click()`);
  await sleep(650);
  const t1 = await grabTheme();
  check('点击可切换主题', t0.theme !== t1.theme, `${t0.theme} → ${t1.theme}`);
  check('切换后色板确实变化', t0.gold !== t1.gold || t0.stageBg !== t1.stageBg,
    `gold ${t0.gold} → ${t1.gold}`);
  check('主题写入 localStorage', !!t1.stored, String(t1.stored));
  await shot(`t-${t1.theme || 'light'}`);

  // 持久化：刷新后保持
  await nav(URL, 900, 1000);
  const t2 = await grabTheme();
  check('刷新后主题保持', t2.theme === t1.theme, `${t1.theme} → ${t2.theme}`);
}

// URL 覆盖参数
await nav(`${URL}?theme=light`, 900, 1000);
const tl = await grabTheme();
await nav(`${URL}?theme=dark`, 900, 1000);
const td = await grabTheme();
check('支持 ?theme= 覆盖', tl.theme === 'light' && td.theme === 'dark', `${tl.theme} / ${td.theme}`);

console.log('\n══════ 运行错误 ══════');
console.log(logs.length ? logs.join('\n') : ' ✅ 无');

const failed = results.filter((r) => !r.pass);
console.log(`\n══════ 汇总：${results.length - failed.length}/${results.length} 通过 ══════`);

ws.close();
chrome.kill('SIGKILL');
process.exit(failed.length ? 1 : 0);
