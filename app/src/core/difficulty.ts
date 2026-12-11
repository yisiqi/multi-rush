/**
 * 难度模型与出题 —— 从 Web 版 src/difficulty.js 直接移植，逻辑未改。
 *
 * 五档难度表（a ≤ b，a,b ∈ [1,9]，共 45 个知识点）
 *   T0 极简  ×1 / ×5（规则题，不需记忆）
 *   T1 简单  平方数锚点（7×7 8×8 9×9 6×6）—— 靠韵律就能记住，降权
 *   T2 中等  需要真正记忆但不混淆
 *   T3 较难  相邻数相乘，易串味
 *   T4 最难  7×8 8×9 —— 全班错误率最高的两道
 */
import type { Chapter, LevelConfig, Mastery, Question } from './types'

export const TIERS = [
  {
    id: 0, name: '极简', weight: 0.15,
    pairs: [[1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 7], [1, 8], [1, 9], [2, 5]],
  },
  {
    id: 1, name: '简单', weight: 0.45,
    pairs: [[2, 2], [2, 3], [2, 4], [2, 6], [2, 7], [2, 8], [2, 9], [3, 3], [3, 4], [3, 5],
            [4, 4], [4, 5], [5, 5], [5, 6], [5, 8], [6, 6], [7, 7], [8, 8], [9, 9]],
  },
  {
    id: 2, name: '中等', weight: 1.0,
    pairs: [[3, 6], [3, 7], [3, 8], [3, 9], [4, 6], [4, 7], [4, 8], [4, 9], [5, 7], [5, 9]],
  },
  {
    id: 3, name: '较难', weight: 1.8,
    pairs: [[6, 7], [6, 8], [6, 9], [7, 9]],
  },
  {
    id: 4, name: '最难', weight: 2.6,
    pairs: [[7, 8], [8, 9]],
  },
] as const

const TIER_OF = new Map<string, number>()
TIERS.forEach((t) => t.pairs.forEach(([a, b]) => TIER_OF.set(`${Math.min(a, b)}x${Math.max(a, b)}`, t.id)))

/** 每题独立时限：比旧版"均速"留 15~20% 余量给两位数输入 + 确认 */
export const LEVELS: LevelConfig[] = [
  { id: 1, n: 10, qTime: 7.0, range: 5, dist: [0.40, 0.40, 0.20, 0.00, 0.00] },
  { id: 2, n: 12, qTime: 6.5, range: 7, dist: [0.20, 0.40, 0.30, 0.10, 0.00] },
  { id: 3, n: 12, qTime: 5.5, range: 9, dist: [0.00, 0.30, 0.40, 0.20, 0.10] },
  { id: 4, n: 15, qTime: 4.5, range: 9, dist: [0.00, 0.20, 0.35, 0.30, 0.15] },
  { id: 5, n: 15, qTime: 4.0, range: 9, dist: [0.00, 0.10, 0.30, 0.35, 0.25] },
  { id: 6, n: 18, qTime: 3.5, range: 9, dist: [0.00, 0.00, 0.25, 0.40, 0.35] },
]

export const CHAPTERS: Chapter[] = [
  { id: 1, name: '星空罗盘', slug: '01-compass', poem: '北极星下，指针指向归途' },
  { id: 2, name: '深海宝箱', slug: '02-ocean', poem: '沉船之底，锁孔藏着潮声' },
  { id: 3, name: '沙漠金字塔', slug: '03-pyramid', poem: '黄沙之下，法老数着星辰' },
  { id: 4, name: '丛林图腾', slug: '04-jungle', poem: '藤蔓缠绕，古老的低语' },
  { id: 5, name: '火山熔炉', slug: '05-volcano', poem: '烈焰之中，锻造者未眠' },
  { id: 6, name: '极地冰川', slug: '06-glacier', poem: '极光尽头，时间被冻结' },
]

/* ── 工具函数 ─────────────────────────────────────────────── */

function weightedSample<T>(items: T[], weights: number[], k: number): T[] {
  const pool = items.map((it, i) => ({ it, w: weights[i] }))
  const out: T[] = []
  for (let n = 0; n < k && pool.length; n++) {
    const total = pool.reduce((s, p) => s + p.w, 0)
    if (total <= 0) break
    let r = Math.random() * total
    let idx = 0
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].w
      if (r <= 0) { idx = i; break }
    }
    out.push(pool[idx].it)
    pool.splice(idx, 1)
  }
  return out
}

/** 最大余数法把题数按占比分配到各档位 */
function allocCounts(n: number, dist: number[]): number[] {
  const raw = dist.map((d) => d * n)
  const base = raw.map(Math.floor)
  const rest = n - base.reduce((a, b) => a + b, 0)
  const order = raw.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac)
  for (let k = 0; k < rest; k++) base[order[k % order.length].i]++
  return base
}

export function tierWeight(a: number, b: number): number {
  const t = TIER_OF.get(`${Math.min(a, b)}x${Math.max(a, b)}`)
  return t === undefined ? 1 : TIERS[t].weight
}

/** 个人掌握度修正：从没错过 1.0，错一半 2.0，一直错 3.0 */
export function personalFactor(m?: Mastery): number {
  const value = m?.mastery ?? 0.5
  return 1 + 2 * (1 - value)
}

/** 数值微调：数越大越难 */
export function magnitudeFactor(a: number, b: number): number {
  return 0.85 + (0.3 * (a * b)) / 81
}

export function weightOf(a: number, b: number, m?: Mastery): number {
  return tierWeight(a, b) * personalFactor(m) * magnitudeFactor(a, b)
}

export interface GenerateOptions {
  /** 0 = 平缓（所有关用同一分布），1 = 陡峭 */
  curve?: number
  /** 只练某几列 */
  focus?: number[] | null
}

/** 生成一关的题目 */
export function generateQuestions(
  level: LevelConfig,
  mastery: Record<string, Mastery> = {},
  opt: GenerateOptions = {},
): Question[] {
  const { curve = 1, focus = null } = opt
  const flatDist = LEVELS[2].dist
  const dist = level.dist.map((d, i) => d + (flatDist[i] - d) * (1 - curve))
  const counts = allocCounts(level.n, dist)

  const pools = TIERS.map((t) =>
    t.pairs.filter(([a, b]) => {
      if (b > level.range) return false
      if (focus && focus.length && !focus.includes(a) && !focus.includes(b)) return false
      return true
    }),
  )

  const chosen: { a: number; b: number; tier: number }[] = []
  const used = new Set<string>()

  for (let ti = 0; ti < TIERS.length; ti++) {
    const need = counts[ti]
    if (need <= 0) continue

    let pool: readonly (readonly [number, number])[] =
      pools[ti].filter(([a, b]) => !used.has(`${a}x${b}`))

    // 该档位不够 → 从相邻档位借
    let borrow = 0
    while (pool.length < need && borrow < 5) {
      borrow++
      for (const d of [ti - 1, ti + 1, ti - 2, ti + 2]) {
        if (d < 0 || d >= TIERS.length) continue
        const extra = pools[d].filter(
          ([a, b]) => !used.has(`${a}x${b}`) && !pool.some(([x, y]) => x === a && y === b),
        )
        pool = [...pool, ...extra]
        if (pool.length >= need) break
      }
    }
    if (!pool.length) continue

    const weights = pool.map(([a, b]) => weightOf(a, b, mastery[`${a}x${b}`]))
    const picked = weightedSample([...pool], weights, Math.min(need, pool.length))
    picked.forEach(([a, b]) => {
      used.add(`${a}x${b}`)
      chosen.push({ a, b, tier: ti })
    })
  }

  // 补齐
  if (chosen.length < level.n) {
    const all: [number, number][] = []
    for (let a = 1; a <= 9; a++) {
      for (let b = a; b <= 9; b++) {
        if (b > level.range) continue
        if (used.has(`${a}x${b}`)) continue
        all.push([a, b])
      }
    }
    const weights = all.map(([a, b]) => weightOf(a, b, mastery[`${a}x${b}`]))
    weightedSample(all, weights, level.n - chosen.length).forEach(([a, b]) => {
      chosen.push({ a, b, tier: TIER_OF.get(`${a}x${b}`) ?? 0 })
    })
  }

  // 打乱 + 随机交换乘数顺序
  for (let i = chosen.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[chosen[i], chosen[j]] = [chosen[j], chosen[i]]
  }

  return chosen.map(({ a, b, tier }) => {
    const flip = Math.random() < 0.5
    return {
      a: flip ? b : a,
      b: flip ? a : b,
      answer: a * b,
      key: `${Math.min(a, b)}x${Math.max(a, b)}`,
      tier,
    }
  })
}

/** 星级：按全部题目剩余时间总和 / 总时限判定 */
export function starsFor(remainRatio: number): number {
  if (remainRatio >= 0.35) return 3
  if (remainRatio >= 0.18) return 2
  return 1
}
