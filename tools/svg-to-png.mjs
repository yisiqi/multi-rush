#!/usr/bin/env node
/**
 * 把设计系统的场景 / 章节 SVG 预渲染成 PNG，供 React Native 使用。
 *
 * 为什么要转：这些插画动辄几十 KB、上百个 path，react-native-svg 直接渲
 * 在低端机会明显掉帧；背景图用位图最稳。
 *
 * 用法：node tools/svg-to-png.mjs
 * 产物：app/assets/images/*.png
 */
import { spawn } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, 'app/assets/images')
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PORT = 9701

mkdirSync(OUT, { recursive: true })

/** [源文件, 输出名, 宽, 高, 倍率] */
const JOBS = [
  ['scenes/world-day.svg', 'world-day.png', 620, 730, 2],
  ['scenes/world-night.svg', 'world-night.png', 620, 730, 2],
  ['scenes/hero-day.svg', 'hero-day.png', 620, 380, 2],
  ['scenes/hero-night.svg', 'hero-night.png', 620, 380, 2],
  ['scenes/environment-day.svg', 'environment-day.png', 1600, 1050, 1],
  ['scenes/environment-night.svg', 'environment-night.png', 1600, 1050, 1],
  ...['01-compass', '02-ocean', '03-pyramid', '04-jungle', '05-volcano', '06-glacier'].map(
    (s) => [`chapters/${s}.svg`, `${s}.png`, 320, 180, 3],
  ),
]

const chrome = spawn(
  CHROME,
  [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--force-color-profile=srgb',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=/tmp/mr-svg2png-${Date.now()}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function json(path) {
  for (let i = 0; i < 80; i++) {
    try { return await (await fetch(`http://127.0.0.1:${PORT}${path}`)).json() } catch { await sleep(150) }
  }
  throw new Error('CDP 未就绪')
}

const version = await json('/json/version')
const ws = new WebSocket(version.webSocketDebuggerUrl)
let id = 0
const pending = new Map()
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id)
    pending.delete(m.id)
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result)
  }
})
await new Promise((r) => ws.addEventListener('open', r, { once: true }))

const send = (method, params = {}, sessionId) =>
  new Promise((res, rej) => {
    const mid = ++id
    pending.set(mid, { res, rej })
    ws.send(JSON.stringify({ id: mid, method, params, sessionId }))
  })

const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
await send('Page.enable', {}, sessionId)

for (const [src, out, w, h, scale] of JOBS) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale }, sessionId)
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }, sessionId)
  await send('Page.navigate', { url: `file://${ROOT}/skin/assets/${src}` }, sessionId)
  await sleep(450)
  const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId)
  writeFileSync(resolve(OUT, out), Buffer.from(data, 'base64'))
  console.log(`  ✅ ${out}  ${w * scale}×${h * scale}`)
}

ws.close()
chrome.kill('SIGKILL')
console.log('完成')
