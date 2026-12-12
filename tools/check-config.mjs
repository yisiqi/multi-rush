#!/usr/bin/env node
/**
 * 数值配置自检 —— 每次调参后跑一遍：node tools/check-config.mjs
 *
 * 检查内容：
 *   1. config/gameplay.js 能被 Node（CJS）与浏览器（window 全局）两种方式加载，且内容一致
 *   2. 五档难度表完整覆盖 [minFactor, maxFactor] 内所有知识点，且不重复、不越界
 *   3. 幕参数合法：题数为正整数、时限 > 0、range 合法、难度分布长度/总和正确
 *   4. 节 / 拼图 / 星级 / 计时 / 掌握度 / 金币 / 解锁 / 排行榜 / PIN 各数值自洽
 *   5. rules 公式冒烟：掌握度因子边界、星级阈值、金币公式、解锁规则、派生规模
 *
 * 只做「结构不变量」校验（不锁死具体数值），所以正常调参不会误报；
 * 若确实要改结构（如加第 7 节、改档位数），按提示同步调整这里即可。
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'

const require = createRequire(import.meta.url)
const { config, rules } = require('../config/gameplay.js')

const failures = []
const warnings = []
const check = (ok, label, detail = '') => {
  if (!ok) failures.push(detail ? `${label} —— ${detail}` : label)
}
const warn = (ok, label, detail = '') => {
  if (!ok) warnings.push(detail ? `${label} —— ${detail}` : label)
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps

/* ── 1. 双端加载 ─────────────────────────────────────────────────── */
const source = readFileSync(new URL('../config/gameplay.js', import.meta.url), 'utf8')
const sandbox = {}
sandbox.window = sandbox
vm.createContext(sandbox)
try {
  vm.runInContext(source, sandbox)
  check(!!sandbox.Gameplay, '浏览器加载：window.Gameplay 不存在')
  if (sandbox.Gameplay) {
    check(
      JSON.stringify(sandbox.Gameplay.config) === JSON.stringify(config),
      '浏览器与 Node 加载到的 config 不一致（UMD 分支写错？）',
    )
    check(
      typeof sandbox.Gameplay.rules?.weightOf === 'function',
      '浏览器加载：rules 公式缺失',
    )
  }
} catch (error) {
  check(false, '浏览器方式加载 config/gameplay.js 抛错', error.message)
}

/* ── 2. 难度档位 ─────────────────────────────────────────────────── */
const { minFactor, maxFactor } = config.board
const expectedPairs = new Set()
for (let a = minFactor; a <= maxFactor; a++) {
  for (let b = a; b <= maxFactor; b++) expectedPairs.add(`${a}x${b}`)
}
const seenPairs = new Map()
check(config.tiers.length >= 1, '至少需要一个难度档位')
config.tiers.forEach((tier, index) => {
  check(tier.id === index, `档位 id 应连续：第 ${index} 个档位 id=${tier.id}`)
  check(tier.name && tier.weight > 0, `档位 ${index} 缺少名称或权重 ≤ 0`)
  tier.pairs.forEach(([a, b]) => {
    check(
      Number.isInteger(a) && Number.isInteger(b) && a >= minFactor && b <= maxFactor && a <= b,
      `档位 ${index} 的知识点越界或顺序错误：${a}×${b}`,
    )
    const key = `${a}x${b}`
    check(!seenPairs.has(key), `知识点重复分档：${key}（同时出现在档位 ${seenPairs.get(key)} 与 ${index}）`)
    seenPairs.set(key, index)
  })
})
for (const key of expectedPairs) {
  check(seenPairs.has(key), `知识点未被任何档位覆盖：${key}`)
}
check(
  seenPairs.size === expectedPairs.size,
  `知识点数量不符：配置 ${seenPairs.size} 个 / 应有 ${expectedPairs.size} 个`,
)

/* ── 3. 幕 ───────────────────────────────────────────────────────── */
check(config.levels.length >= 1, '至少需要一幕（levels 数组）')
config.levels.forEach((level, index) => {
  const tag = `第 ${level.id} 幕`
  check(level.id === index + 1, `${tag} 的 id 应连续递增`)
  check(Number.isInteger(level.n) && level.n > 0, `${tag} 题数必须为正整数`)
  check(level.qTime > 0, `${tag} 每题时限必须 > 0`)
  check(
    level.range >= minFactor && level.range <= maxFactor,
    `${tag} range=${level.range} 超出 [${minFactor}, ${maxFactor}]`,
  )
  check(
    Array.isArray(level.dist) && level.dist.length === config.tiers.length,
    `${tag} 难度分布长度应等于档位数 ${config.tiers.length}`,
  )
  if (Array.isArray(level.dist)) {
    check(level.dist.every((d) => d >= 0), `${tag} 难度分布出现负数`)
    check(near(level.dist.reduce((s, d) => s + d, 0), 1, 1e-6), `${tag} 难度分布总和应为 1`, String(level.dist.reduce((s, d) => s + d, 0)))
    check(level.dist.some((d) => d > 0), `${tag} 难度分布不能全为 0`)
  }
})

/* ── 4. 节 / 拼图 ────────────────────────────────────────────────── */
const slugs = new Set()
config.board.chapters.forEach((chapter, index) => {
  const tag = `第 ${chapter.id} 节`
  check(chapter.id === index + 1, `${tag} 的 id 应连续递增`)
  check(!!chapter.name && !!chapter.poem, `${tag} 缺少名称或藏宝诗`)
  check(!!chapter.slug && !slugs.has(chapter.slug), `${tag} slug 缺失或重复：${chapter.slug}`)
  slugs.add(chapter.slug)
})
check(
  config.puzzle.piecesPerChapter === config.puzzle.columns * config.puzzle.rows,
  '拼图块数应等于 columns × rows',
)
check(config.puzzle.columns > 0 && config.puzzle.rows > 0, '拼图行列数必须为正')
check(config.puzzle.aspectRatio > 0, '拼图宽高比必须 > 0')

/* ── 5. 星级 / 金币 ──────────────────────────────────────────────── */
const starRows = config.scoring.stars
check(starRows.length >= 1, '星级表不能为空')
for (let i = 1; i < starRows.length; i++) {
  check(starRows[i].minRemainRatio <= starRows[i - 1].minRemainRatio, '星级表的剩余比例阈值必须从高到低排列')
  check(starRows[i].stars < starRows[i - 1].stars, '星级表的星数必须从高到低排列')
}
check(starRows[starRows.length - 1].minRemainRatio === 0, '星级表最后一行必须是兜底（minRemainRatio: 0）')
check(rules.maxStars === starRows[0].stars, 'rules.maxStars 应等于星级表最高星')
check(starRows.every((row) => row.stars >= 1), '星级必须 ≥ 1')
const coins = config.scoring.coins
check(coins.remainBlockMs > 0, '金币结算块时长必须 > 0')
check(coins.perBlock >= 0 && coins.perfectBonus >= 0 && coins.firstClearBonus >= 0, '金币加成不能为负')

/* ── 6. 计时 / 掌握度 ────────────────────────────────────────────── */
check(config.timing.entryMs >= 0, '入场延迟不能为负')
check(config.timing.fastAnswerRatio > 0 && config.timing.fastAnswerRatio <= 1, '极速判定比例应在 (0, 1]')
const combo = config.timing.combo
check(combo.windowMs > 0, '连击窗口必须 > 0')
check(combo.drainCap > 0 && combo.drainDivisor > 0 && combo.decayTickMs > 0, '连击衰减参数必须 > 0')
check(combo.minDisplay >= 1, '连击显示阈值应 ≥ 1')
const warning = config.timing.warning
check(warning.urgentRatio > 0 && warning.urgentRatio <= 1, '告警剩余比例应在 (0, 1]')
check(warning.lastSecondsMs > 0 && warning.tickEveryMs > 0, '告警时长/间隔必须 > 0')
const feedback = config.timing.feedback
;[feedback.correctNextMs, feedback.wrongFinishMs, feedback.timeoutFinishMs].forEach((ms, i) => {
  check(ms >= 0, `反馈停留时间不能为负（第 ${i} 项）`)
})
;[feedback.reduced.correctNextMs, feedback.reduced.wrongFinishMs, feedback.reduced.timeoutFinishMs].forEach((ms, i) => {
  check(ms >= 0, `减少动态效果的反馈停留不能为负（第 ${i} 项）`)
})
const mastery = config.mastery
check(mastery.initial >= mastery.min && mastery.initial <= mastery.max, '初始掌握度应落在 [min, max] 内')
check(mastery.fastThresholdMs < mastery.slowThresholdMs, '“快速答对”阈值必须小于“太慢”阈值')
check(near(mastery.avgTime.previousWeight + mastery.avgTime.latestWeight, 1, 1e-9), '平均用时 EWMA 两项权重之和应为 1')

/* ── 7. 解锁 / 排行榜 / 账号 ─────────────────────────────────────── */
check(config.progression.levelUnlockMinStars >= 0, '幕解锁星级不能为负')
check(
  config.progression.chapterUnlockClearedLevels == null ||
    (config.progression.chapterUnlockClearedLevels >= 1 &&
      config.progression.chapterUnlockClearedLevels <= config.levels.length),
  '节解锁所需通关幕数应为 null 或 1..每节幕数',
)
check(config.leaderboard.coinDivisor > 0, '排行榜金币除数必须 > 0')
check(config.leaderboard.weights.star >= 0 && config.leaderboard.weights.piece >= 0, '排行榜权重不能为负')
check(Number.isInteger(config.account.pin.length) && config.account.pin.length >= 1, 'PIN 位数必须为正整数')
check(config.account.pin.saltLength > 0 && config.account.pin.hashRounds >= 1, 'PIN 盐长度/迭代轮数必须为正')
check(!!config.storage.saveKey && !!config.storage.profilesKey, '存档键不能为空')
check(config.storage.historyCap >= 1, '流水保留上限必须 ≥ 1')

/* ── 8. 公式冒烟 ─────────────────────────────────────────────────── */
check(rules.personalFactor(0) === 1 + config.difficulty.personal.span, 'personalFactor(0) 公式异常')
check(rules.personalFactor(1) === config.difficulty.personal.base, 'personalFactor(1) 公式异常')
check(near(rules.personalFactor(undefined), rules.personalFactor(config.difficulty.defaultMastery)), '缺省掌握度应等于 defaultMastery')
check(rules.magnitudeFactor(1, 1) > 0, 'magnitudeFactor 必须为正')
check(
  rules.tierWeight(config.board.maxFactor + 1, config.board.maxFactor + 1) === config.difficulty.fallbackTierWeight,
  '不存在的知识点应回退 fallbackTierWeight',
)
check(rules.starsFor(1) === rules.maxStars, '剩余 100% 应判定为最高星')
check(rules.starsFor(-1) === 0, '负剩余比例应判定为 0 星')
const fastLimit = Math.round(2000 * config.timing.fastAnswerRatio)
check(rules.isFastAnswer(fastLimit, 2000) === true, 'isFastAnswer 边界内应为 true')
check(rules.isFastAnswer(fastLimit + 1, 2000) === false, 'isFastAnswer 边界外应为 false')
check(rules.coinsFor(0, 1, false) === 0, '无剩余时间的 1 星通关不应有金币')
check(rules.coinsFor(0, rules.maxStars, true) === config.scoring.coins.perfectBonus + config.scoring.coins.firstClearBonus, '满星首通金币公式异常')
const fullRemain = rules.totalLimitMs(config.levels[config.levels.length - 1])
check(rules.coinsFor(fullRemain, 1, false) > 0, '整幕剩余时间应产生金币')
check(rules.nextMastery(0.5, true, 0) === Math.min(config.mastery.max, 0.5 + config.mastery.gain.fast), '快速答对掌握度公式异常')
check(rules.nextMastery(0.5, false, 0) === Math.max(config.mastery.min, 0.5 - config.mastery.wrongLoss), '答错掌握度公式异常')
check(rules.nextMastery(1, true, 0) === config.mastery.max, '掌握度上限未生效')
check(rules.nextMastery(0, false, 0) === config.mastery.min, '掌握度下限未生效')
check(rules.nextAvgTime(0, 1234) === 1234, '首次平均用时应取本次耗时')
check(rules.isLevelUnlocked(1, 0) === true, '第 1 幕应恒解锁')
check(rules.isChapterUnlocked(1, 0) === true, '第 1 节应恒解锁')
check(
  rules.isChapterUnlocked(2, rules.chapterUnlockClearedLevels) === true &&
    rules.isChapterUnlocked(2, rules.chapterUnlockClearedLevels - 1) === false,
  '节解锁边界异常',
)
check(
  rules.totalPieces === config.board.chapters.length * config.puzzle.piecesPerChapter,
  '总拼图数派生异常',
)
check(
  rules.totalLevels === config.board.chapters.length * config.levels.length,
  '总幕数派生异常',
)
check(
  config.puzzle.piecesPerChapter <= config.levels.length,
  '每节拼图块数不应多于每节幕数（否则拼图无法集齐）',
)
check(
  rules.leaderboardScore({ stars: 1, pieces: 1, coins: config.leaderboard.coinDivisor }) ===
    config.leaderboard.weights.star + config.leaderboard.weights.piece + 1,
  '排行榜分数公式异常',
)

/* ── 输出 ─────────────────────────────────────────────────────────── */
console.log('\n══════ 数值配置自检 ══════')
console.log(`配置：1 章 × ${config.board.chapters.length} 节 × ${config.levels.length} 幕 · ` +
  `${config.tiers.length} 档难度 · ${rules.totalPieces} 块拼图`)
console.log(`题目：${config.levels.map((lv) => `${lv.n}题/${lv.qTime}s`).join('、')}`)
if (warnings.length) {
  console.log(`\n⚠️  ${warnings.length} 条提醒`)
  warnings.forEach((w) => console.log(`   · ${w}`))
}
if (failures.length) {
  console.log(`\n❌ ${failures.length} 项不通过`)
  failures.forEach((f) => console.log(`   · ${f}`))
  process.exit(1)
}
console.log('\n✅ 配置自检通过')
