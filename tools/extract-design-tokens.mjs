#!/usr/bin/env node
/**
 * 把设计系统的 CSS 变量抽成 RN 可用的 TypeScript token。
 *
 * 源头：skin/ui.css、skin/game-skin.css 里的 :root 与 :root[data-theme="night"]
 * 产物：app/src/theme/colors.ts
 *
 * 用途：配色只在 CSS 里维护，RN 端重新生成即可，避免两套颜色漂移。
 *
 * 用法：node tools/extract-design-tokens.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function parseVars(css) {
  const blocks = []
  const re = /(:root(?:\[data-theme="night"\])?)\s*\{([^}]*)\}/g
  let m
  while ((m = re.exec(css))) {
    const vars = {}
    for (const line of m[2].split(';')) {
      const [rawKey, ...rest] = line.split(':')
      if (!rawKey?.includes('--')) continue
      const key = rawKey.trim().replace('--', '')
      const value = rest.join(':').trim()
      if (!key || !value || value.startsWith('url(')) continue
      vars[key] = value
    }
    blocks.push({ selector: m[1], vars })
  }
  return blocks
}

const camel = (vars) =>
  Object.fromEntries(
    Object.entries(vars).map(([k, v]) => {
      const [head, ...tail] = k.split('-')
      return [head + tail.map((p) => p[0].toUpperCase() + p.slice(1)).join(''), v]
    }),
  )

const day = {}
const night = {}

for (const file of ['skin/ui.css', 'skin/game-skin.css']) {
  const css = readFileSync(resolve(ROOT, file), 'utf8')
  for (const { selector, vars } of parseVars(css)) {
    if (selector.includes('night')) Object.assign(night, camel(vars))
    else Object.assign(day, camel(vars))
  }
}

const out = `// 自动生成，请勿手改
// 来源：node tools/extract-design-tokens.mjs
// 上游：skin/ui.css + skin/game-skin.css

export const dayColors = ${JSON.stringify(day, null, 2)} as const

export const nightColors = ${JSON.stringify(night, null, 2)} as const
`

writeFileSync(resolve(ROOT, 'app/src/theme/colors.ts'), out)
console.log(`✅ 日间 ${Object.keys(day).length} 个 token，夜间 ${Object.keys(night).length} 个覆盖项`)
