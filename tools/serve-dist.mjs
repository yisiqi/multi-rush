#!/usr/bin/env node
// 预览 expo export 的静态站点：把 /album 这类无扩展名路由回退到 /album.html
// 用法: node tools/serve-dist.mjs [dist 目录] [端口] [绑定地址]
//   node tools/serve-dist.mjs app/dist 8098 127.0.0.1
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, resolve } from 'node:path'

const [, , distArg = 'app/dist', portArg = '8098', hostArg = '127.0.0.1'] = process.argv
const ROOT = resolve(distArg)
const PORT = Number(portArg)
const HOST = hostArg

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
}

const server = createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
  // 先按原路径找，再试 .html（Expo Router 静态导出），最后试目录 index.html
  for (const candidate of [pathname, `${pathname}.html`, join(pathname, 'index.html')]) {
    const file = normalize(join(ROOT, candidate))
    if (!file.startsWith(ROOT)) continue
    try {
      if ((await stat(file)).isFile()) {
        const body = await readFile(file)
        res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream' })
        res.end(body)
        return
      }
    } catch {
      // 继续尝试下一个候选
    }
  }
  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
  res.end(`404 ${pathname}`)
})

server.listen(PORT, HOST, () => {
  console.log(`serving ${ROOT} at http://${HOST}:${PORT}`)
})
