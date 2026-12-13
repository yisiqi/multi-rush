#!/usr/bin/env node
/**
 * 数值配置自检 —— 每次调参后跑一遍：node tools/check-config.mjs
 *
 * 检查内容：
 *   1. config/gameplay.js 能被 Node（CJS）与浏览器（window 全局）两种方式加载，且内容一致
 *   2. 五档难度表完整覆盖 [minFactor, maxFactor] 内所有知识点，且不重复、不越界
 *   3. 幕参数合法：题数为正整数、时限 > 0、range 合法、难度分布长度/总和正确
 *   4. 节 / 拼图 / 星级 / 计时 / 掌握度 / 金币 / 解锁 / 排行榜 / PIN 各数值自洽
 *   5. rules 公式冒烟：逐题难度变化、星级阈值、金币公式、解锁规则、派生规模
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
      typeof sandbox.Gameplay.rules?.generateQuestions === 'function',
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
  check(!!tier.name, `档位 ${index} 缺少名称`)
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

const difficulty = config.difficulty
const factorCount = maxFactor - minFactor + 1
check(difficulty.baseByPair.length === factorCount, '逐题基础难度应覆盖每个因数')
for (let a = minFactor; a <= maxFactor; a++) {
  const row = difficulty.baseByPair[a - minFactor]
  check(row?.length === maxFactor - a + 1, `缺少以 ${a} 开头的基础系数`)
  for (let b = a; b <= maxFactor; b++) {
    check(Number.isFinite(row?.[b - a]) && row[b - a] > 0, `${a}×${b} 的系数必须为正数`)
    if (a < b) check(rules.baseDifficulty(b, a) > rules.baseDifficulty(a, b), `${b}×${a} 倒序应稍难`)
  }
}
check(difficulty.reversedMultiplier > 1 && difficulty.reversedMultiplier <= 1.2, '倒序基础难度只应小幅上调')
check(rules.baseDifficulty(9, 9) < rules.baseDifficulty(8, 8) &&
  rules.baseDifficulty(9, 9) < rules.baseDifficulty(7, 8), '9×9 应保留易背平方题的低系数')
check(new Set(difficulty.borrowDistances).size === difficulty.borrowDistances.length &&
  difficulty.borrowDistances.every((distance) => Number.isInteger(distance) && distance > 0), '借题距离必须为互异的正整数')
check(difficulty.sectionStep > 0 && difficulty.sectionStep < 1, '下一节起点应落在上一节的难度跨度内')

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
  const artKey = `${chapter.worldId}/${chapter.slug}`
  check(!!chapter.slug && !slugs.has(artKey), `${tag} slug 在本章缺失或重复：${chapter.slug}`)
  slugs.add(artKey)
})
check(
  config.puzzle.piecesPerChapter === config.puzzle.columns * config.puzzle.rows,
  '拼图块数应等于 columns × rows',
)
check(config.puzzle.columns > 0 && config.puzzle.rows > 0, '拼图行列数必须为正')
check(config.puzzle.aspectRatio > 0, '拼图宽高比必须 > 0')

/* ── 5. 星级 / 金币 ──────────────────────────────────────────────── */
const starRows = config.scoring.stars
check(starRows.length === 3, '常规星级应有三档')
for (let i = 1; i < starRows.length; i++) {
  check(starRows[i].coinsPerQuestion < starRows[i - 1].coinsPerQuestion, '金币积分阈值必须从高到低排列')
  check(starRows[i].stars < starRows[i - 1].stars, '星级必须从高到低排列')
}
check(starRows.at(-1).coinsPerQuestion === 0, '零金币积分通关也应有一星')
check(rules.maxStars === rules.regularMaxStars + 1, '第四星应是全极致额外星')
const grades = Object.entries(config.scoring.grades)
for (const [i, [id, grade]] of grades.entries()) {
  if (!Number.isFinite(grade.maxMs)) continue
  check(rules.answerGrade(grade.maxMs) === id, `${id} 的时间上界应包含等号`)
  check(rules.answerGrade(grade.maxMs + 1) === grades[i + 1][0], `${id} 上界后应落入下一档`)
}
// 实时累积分与整幕结算共用同一套命中规则。
const hits = (ids) => ids.reduce((state, id) => rules.rhythmHit(state, id), rules.startRhythm())
const mixed = hits(['perfect', 'great', 'perfect', 'perfect', 'good'])
check(mixed.combo === 0 && mixed.perfectCombo === 0 && mixed.brokeCombo, '合格应打断两条连击')
check(mixed.bestCombo === 4 && mixed.comboCoins === 7, '优秀应保留普通连击，仅连续极致增加极致连击奖励')
const afterBreak = rules.rhythmHit(mixed, 'perfect')
check(afterBreak.combo === 1 && afterBreak.hitCoins === 12, '断连后应从一重新计算')
// 档位独立，普通连击中的第一道极致保留极致主音和普通连击伴音。
const cue = (...ids) => rules.hitFeedback(ids.at(-1), hits(ids))
const cues = [...grades.map(([id]) => cue(id)), cue('great', 'great'), cue('perfect', 'perfect')]
check(new Set(cues.map(c => c.sounds[0].id)).size === cues.length, '每档判定与两种连击应有各自主音')
check(new Set(cues.map(c => c.background)).size === cues.length, '每档判定与两种连击应有各自徽章底色')
const layered = cue('great', 'perfect')
check(layered.kind === 'perfect' && layered.sounds.some(s => s.id === 'combo'), '首次极致续连应叠加普通连击音')
check(cue('great', 'perfect', 'perfect').kind === 'blaze', '连续两次极致应进入极致连击')
check(cue('perfect', 'perfect', 'great').kind === 'combo', '极致连击后答出优秀应回到普通连击')
check(rules.hitFeedback('good', mixed).sounds.some(s => s.id === 'break'), '断连应有收尾音')
check(rules.hitFeedback('perfect', afterBreak).sounds.length === 1, '断连后首题应回到单音')
check(rules.rhythmHit(hits(['perfect', 'perfect']), null).correct === 2, '答错不能增加答对数')
const failed = rules.scoreAct(mixed, 10, true)
check(failed.stars === 0 && failed.coins === 0 && failed.firstClearBonus === 0, '失败不应发放星级或金币')
for (const { n } of config.levels) {
  const at = (id) => hits(Array(n).fill(id))
  check(rules.scoreAct(at('miss'), n, false).stars === 1, '正确但全部用时超过 3.6 秒仍应通关')
  check(rules.scoreAct(at('good'), n, false).stars === 1, '全部合格应为一星')
  check(rules.scoreAct(at('great'), n, false).stars === 3, '全优秀连击应可得三星')
  const clear = rules.scoreAct(at('perfect'), n, true)
  check(clear.stars === 4 && clear.score === clear.answerCoins + clear.comboCoins &&
    clear.coins === clear.score + clear.firstClearBonus + clear.perfectBonus, '全极致首通应发四星和完整金币')
  const replay = rules.scoreAct(at('perfect'), n, false)
  check(replay.stars === 4 && replay.coins === clear.coins - clear.firstClearBonus, '重刷不应再次发首通奖励')
  const oneGreat = rules.scoreAct(hits([...Array(n - 1).fill('perfect'), 'great']), n, false)
  check(oneGreat.stars === 3 && oneGreat.perfectBonus === 0, '整幕有一题优秀便不能获得第四星')
  const target = rules.starTarget(3, n)
  check(rules.scoreAct({ ...at('good'), comboCoins: target - at('good').answerCoins - 1 }, n, true).stars === 2,
    '低于三星线一分时，首通奖励不应抬高星级')
  check(rules.scoreAct({ ...at('good'), comboCoins: target - at('good').answerCoins }, n, false).stars === 3,
    '恰好达到三星积分线时应获得三星')
}

/* ── 6. 计时 / 掌握度 ────────────────────────────────────────────── */
check(config.timing.entryMs >= 0, '入场延迟不能为负')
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
const { minAdjustment, maxAdjustment, correct, slow, wrong } = difficulty.adaptive
check(minAdjustment > -1 && minAdjustment < 0 && maxAdjustment > 0, '难度倍率范围应为正且允许升降')
const fastMs = config.scoring.grades.perfect.maxMs
const slowMs = config.scoring.grades.normal.maxMs + 1
const firstWrong = rules.nextQuestionDifficulty(undefined, false, fastMs)
const secondWrong = rules.nextQuestionDifficulty(firstWrong, false, fastMs)
const recovered = rules.nextQuestionDifficulty(secondWrong, true, fastMs)
const normal = rules.nextQuestionDifficulty(secondWrong, true, fastMs + 1)
check(firstWrong.adjustment > 0 && secondWrong.adjustment - firstWrong.adjustment > firstWrong.adjustment,
  '连续错第二次应比第一次提高更多')
check(recovered.wrongStreak === 0 && recovered.adjustment < normal.adjustment && normal.adjustment < secondWrong.adjustment,
  '答对重置错题连次并降低系数，极致应降低更多')
check(near(rules.nextQuestionDifficulty(recovered, false, fastMs).adjustment - recovered.adjustment, wrong.start),
  '答对后再错应恢复首次错题的增量')
let slowResult = rules.nextQuestionDifficulty(undefined, true, slowMs)
check(near(slowResult.adjustment, -correct.slow), '一次慢答仍给正确答案小幅降权')
for (let count = 2; count <= slow.minStreak; count++) slowResult = rules.nextQuestionDifficulty(slowResult, true, slowMs)
check(slowResult.adjustment > 0 && slowResult.slowStreak === slow.minStreak, '持续慢答最终应高于基础难度')
check(rules.nextQuestionDifficulty(slowResult, true, slowMs - 1).slowStreak === 0, '普通档上界以内作答应中断慢答连次')
const nearTimeout = rules.nextQuestionDifficulty(undefined, true, 2350, 2400)
check(rules.nextQuestionDifficulty(nearTimeout, true, 2350, 2400).adjustment > 0,
  '短时限下连续临近超时仍应提高出题权重')
check(rules.nextQuestionDifficulty(nearTimeout, true, fastMs, 2400).slowStreak === 0,
  '极致速度应重置慢答连次')
check(rules.questionKey(56, 7, 'divide') !== rules.questionKey(56, 8, 'divide') &&
  rules.questionKey(8, 2, 'divide') !== rules.questionKey(8, 2), '两道逆向除法和同操作数的乘法应独立存档')
for (let divisor = minFactor; divisor <= maxFactor; divisor++) {
  for (let quotient = minFactor; quotient <= maxFactor; quotient++) {
    const dividend = divisor * quotient
    const base = difficulty.division.baseByDivisor[divisor - minFactor]?.[quotient - minFactor]
    check(Number.isFinite(base) && base > 0 && rules.baseDifficulty(dividend, divisor, 'divide') === base,
      `${dividend} ÷ ${divisor} 的固定难度系数缺失`)
  }
}
check(rules.weightOf(56, 7, secondWrong, 'divide') > rules.baseDifficulty(56, 7, 'divide'),
  '除法错题应提高抽样权重')
const repeat = (isCorrect, elapsedMs) => Array.from({ length: 25 }).reduce(
  (state) => rules.nextQuestionDifficulty(state, isCorrect, elapsedMs), undefined,
)
check(repeat(true, fastMs).adjustment === minAdjustment && repeat(false, slowMs).adjustment === maxAdjustment,
  '动态系数应钳制在上下限以内')
const legacy = { '7x8': { mastery: config.mastery.min } }
const migrated = rules.migrateQuestionDifficulty(legacy)
check(migrated['7x8'].adjustment > 0 && migrated['7x8'].adjustment === migrated['8x7'].adjustment &&
  migrated['7x8'] !== migrated['8x7'] && Object.keys(migrated).length === 2, '旧记录应为两个方向建立独立起点')
const profile = { '8x7': secondWrong }
check(rules.weightOf(8, 7, profile['8x7']) > rules.weightOf(8, 7) &&
  rules.weightOf(7, 8, profile['7x8']) === rules.baseDifficulty(7, 8), '练习记录仅影响实际作答方向')

// 用固定随机值验证熟练程度同时参与知识点和题面顺序的抽样。
const generateAt = (level, progress, roll) => {
  sandbox.level = level
  sandbox.progress = progress
  sandbox.roll = roll
  return vm.runInContext('Math.random = () => roll; Gameplay.rules.generateQuestions(level, progress)', sandbox)
}
const hardestOnly = { ...config.levels[2], n: 1, dist: [0, 0, 0, 0, 1] }
check(generateAt(hardestOnly, {}, 0.45)[0].key === '7x8' &&
  generateAt(hardestOnly, { '9x8': secondWrong }, 0.45)[0].key === '8x9', '连续出错的方向应提升该知识点的抽中机会')
const hardestBoth = { ...hardestOnly, n: 2 }
const questionAt = (progress) => generateAt(hardestBoth, progress, 0.45).find((q) => q.key === '7x8')
check(questionAt({}).a === 7 && questionAt(profile).a === 8, '同一知识点应优先复习记录较弱的题面顺序')
const sections = config.board.chapters.map(({ id }) => config.levels.map((level) => rules.levelForSection(id, level.id)))
for (const [sectionId, { first, last }] of Object.entries(config.timing.sectionLimits)) {
  const levels = sections[Number(sectionId) - 1]
  check(Number.isFinite(first) && Number.isFinite(last) && first >= last && last > 0,
    `第 ${sectionId} 节的时限应为正数，并随幕缩短`)
  check(levels && levels[0].qTime === first && levels.at(-1).qTime === last,
    `第 ${sectionId} 节的首幕与末幕应使用配置的时限`)
}
const tierMean = (level) => level.dist.reduce((sum, share, tier) => sum + share * tier, 0)
const harder = (next, prev) => (
  rules.qLimitMs(next) < rules.qLimitMs(prev) && next.n >= prev.n && next.range >= prev.range &&
  tierMean(next) >= tierMean(prev) - 1e-9
)
for (const [sectionIndex, levels] of sections.entries()) {
  const world = config.board.chapters[sectionIndex].worldId
  const previousSection = config.board.chapters[sectionIndex - 1]?.worldId === world ? sections[sectionIndex - 1] : null
  if (previousSection && levels.length > 1) {
    check(harder(previousSection.at(-1), levels[0]) && harder(levels[0], previousSection[0]),
      `第 ${sectionIndex + 1} 节的第一幕应比上一节末幕容易、比上一节首幕难`)
  }
  for (const [levelIndex, level] of levels.entries()) {
    const tag = `第 ${sectionIndex + 1} 节第 ${level.id} 幕`
    if (levelIndex > 0) check(harder(level, levels[levelIndex - 1]), `${tag} 应比上一幕难`)
    if (previousSection && levels.length > 1) {
      check(harder(level, previousSection[levelIndex]), `${tag} 应比上一节同一幕难`)
    }
    check(Number.isFinite(level.qTime) && rules.qLimitMs(level) > 0, `${tag} 的每题时限应为正数`)
    for (const curve of [0, 0.5, 1]) {
      const questions = rules.generateQuestions(level, profile, { curve })
      const divisionQuestions = questions.filter(q => q.operation === 'divide')
      check(divisionQuestions.length === Math.round(level.n * level.divisionShare) &&
        (world < difficulty.division.startWorld ? divisionQuestions.length === 0 : divisionQuestions.length > 0),
        `${tag} 的除法配额应符合章节与难度`)
      check(questions.length === level.n && new Set(questions.map((q) => q.key)).size === level.n &&
        questions.every(({ a, b, answer, operation }) => operation === 'divide'
          ? Number.isInteger(answer) && b >= minFactor && b <= level.range &&
            answer >= minFactor && answer <= level.range && a === b * answer
          : Math.min(a, b) >= minFactor && Math.max(a, b) <= level.range && a * b === answer),
      `${tag} 在曲线 ${curve} 下应满足题量、范围、不重复和答案要求`)
    }
  }
}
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
console.log(`配置：${config.board.worlds.length} 章 · 共 ${config.board.chapters.length} 节 × ${config.levels.length} 幕 · ` +
  `${config.tiers.length} 档难度 · ${rules.totalPieces} 块拼图`)
console.log(`每节首幕 → 末幕：${sections.map((levels) =>
  [levels[0], levels.at(-1)].map((level) => `${level.n}题/${level.qTime.toFixed(2)}s`).join(' → '),
).join('、')}`)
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
