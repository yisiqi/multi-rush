/**
 * 难度模型与出题 —— 数值与公式全部来自仓库根唯一配置源 config/gameplay.js，
 * 本文件只保留「如何出题」的算法（与 Web 版 src/difficulty.js 行为一致）。
 *
 * 五档难度表（a ≤ b，a,b ∈ [minFactor, maxFactor]，共 45 个知识点）
 *   T0 极简  ×1 / ×5（规则题，不需记忆）
 *   T1 简单  平方数锚点（7×7 8×8 9×9 6×6）—— 靠韵律就能记住，降权
 *   T2 中等  需要真正记忆但不混淆
 *   T3 较难  相邻数相乘，易串味
 *   T4 最难  7×8 8×9 —— 全班错误率最高的两道
 */
import { config as G, rules as R } from '../../../config/gameplay'
import type { Chapter, LevelConfig, Mastery, Question } from './types'

/** 五档难度表：直接来自配置源（pairs 元素是 number[]，不再是 readonly tuple） */
export const TIERS = G.tiers

export const LEVELS: LevelConfig[] = G.levels

export const CHAPTERS: Chapter[] = G.board.chapters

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

/** 档位先验权重（公式见 config/rules.tierWeight） */
export function tierWeight(a: number, b: number): number {
  return R.tierWeight(a, b)
}

/** 个人掌握度修正：从没错过 1.0，错一半 2.0，一直错 3.0 */
export function personalFactor(m?: Mastery): number {
  return R.personalFactor(m?.mastery)
}

/** 数值微调：数越大越难 */
export function magnitudeFactor(a: number, b: number): number {
  return R.magnitudeFactor(a, b)
}

export function weightOf(a: number, b: number, m?: Mastery): number {
  return R.weightOf(a, b, m?.mastery)
}

export interface GenerateOptions {
  /** 0 = 平缓（所有幕用同一分布），1 = 陡峭 */
  curve?: number
  /** 只练某几列 */
  focus?: number[] | null
}

/** 生成一幕的题目 */
export function generateQuestions(
  level: LevelConfig,
  mastery: Record<string, Mastery> = {},
  opt: GenerateOptions = {},
): Question[] {
  const { curve = G.defaults.settings.curve, focus = null } = opt
  // 难度曲线插值：curve=0 时向配置里的「平缓基准幕」看齐
  const dist = R.curveDist(level, curve)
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

    let pool: number[][] = pools[ti].filter(([a, b]) => !used.has(`${a}x${b}`))

    // 该档位不够 → 从相邻档位借（搜索深度与距离来自配置）
    let borrow = 0
    while (pool.length < need && borrow < G.difficulty.borrow.depth) {
      borrow++
      for (const d of G.difficulty.borrow.distances.flatMap((step) => [ti - step, ti + step])) {
        if (d < 0 || d >= TIERS.length) continue
        const extra = pools[d].filter(
          ([a, b]) => !used.has(`${a}x${b}`) && !pool.some(([x, y]) => x === a && y === b),
        )
        pool = [...pool, ...extra]
        if (pool.length >= need) break
      }
    }
    if (!pool.length) continue

    const weights = pool.map(([a, b]) => R.weightOf(a, b, mastery[`${a}x${b}`]?.mastery))
    const picked = weightedSample([...pool], weights, Math.min(need, pool.length))
    picked.forEach(([a, b]) => {
      used.add(`${a}x${b}`)
      chosen.push({ a, b, tier: ti })
    })
  }

  // 补齐：全表范围来自配置（minFactor ~ maxFactor）
  if (chosen.length < level.n) {
    const all: number[][] = []
    for (let a = G.board.minFactor; a <= G.board.maxFactor; a++) {
      for (let b = a; b <= G.board.maxFactor; b++) {
        if (b > level.range) continue
        if (used.has(`${a}x${b}`)) continue
        all.push([a, b])
      }
    }
    const weights = all.map(([a, b]) => R.weightOf(a, b, mastery[`${a}x${b}`]?.mastery))
    weightedSample(all, weights, level.n - chosen.length).forEach(([a, b]) => {
      chosen.push({ a, b, tier: R.tierOf(a, b)?.id ?? 0 })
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
  // 负数比例按 0 处理，保证与旧实现一致（未通过但至少 1 星由调用方判断）
  return R.starsFor(Math.max(0, remainRatio))
}
