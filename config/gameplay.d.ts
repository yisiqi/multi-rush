/**
 * config/gameplay.js 的类型声明。
 *
 * 原生版通过 `import { config, rules } from '../../../config/gameplay'`
 * 引用（Metro 由 app/metro.config.js 的 watchFolders 允许读取仓库根目录）；
 * TypeScript 会优先解析到本声明文件，因此 JS 配置也能获得完整类型提示。
 *
 * 数值含义见 config/gameplay.js 内的注释与 docs/数值配置.md。
 */

/**
 * 节（Section）配置。字段名沿用历史命名 chapters，语义是「节」。
 * 当前只有 1 章「藏宝群岛」，其下有 6 节。
 */
export interface ChapterConfig {
  id: number
  name: string
  emoji: string
  slug: string
  c1: string
  c2: string
  poem: string
}

export interface TierConfig {
  id: number
  name: string
  weight: number
  pairs: number[][]
}

/** 幕（Act）参数。字段名沿用历史命名 levels，语义是「幕」。 */
export interface LevelConfigShape {
  id: number
  n: number
  qTime: number
  range: number
  dist: number[]
}

export interface StorageConfig {
  saveKey: string
  profilesKey: string
  saveVersion: number
  historyCap: number
}

export interface DefaultsConfig {
  settings: {
    sound: boolean
    theme: 'auto' | 'day' | 'night'
    curve: number
  }
}

export interface BoardConfig {
  minFactor: number
  maxFactor: number
  answerMaxDigits: number
  chapters: ChapterConfig[]
}

export interface PuzzleConfig {
  piecesPerChapter: number
  columns: number
  rows: number
  aspectRatio: number
}

export interface DifficultyConfig {
  defaultMastery: number
  fallbackTierWeight: number
  personal: { base: number; span: number }
  magnitude: { base: number; span: number }
  borrow: { depth: number; distances: number[] }
  flatLevelIndex: number
}

export interface TimingConfig {
  entryMs: number
  fastAnswerRatio: number
  combo: {
    windowMs: number
    minDisplay: number
    drainCap: number
    drainDivisor: number
    decayTickMs: number
  }
  warning: {
    urgentRatio: number
    lastSecondsMs: number
    tickEveryMs: number
  }
  feedback: {
    correctNextMs: number
    wrongFinishMs: number
    timeoutFinishMs: number
    reduced: {
      correctNextMs: number
      wrongFinishMs: number
      timeoutFinishMs: number
    }
  }
}

export interface MasteryConfig {
  initial: number
  min: number
  max: number
  gain: { fast: number; normal: number; slow: number }
  fastThresholdMs: number
  slowThresholdMs: number
  wrongLoss: number
  avgTime: { previousWeight: number; latestWeight: number }
}

export interface StarRule {
  stars: number
  minRemainRatio: number
}

export interface ScoringConfig {
  stars: StarRule[]
  coins: {
    remainBlockMs: number
    perBlock: number
    perfectBonus: number
    firstClearBonus: number
  }
}

export interface ProgressionConfig {
  levelUnlockMinStars: number
  chapterUnlockClearedLevels: number | null
}

export interface LeaderboardConfig {
  weights: { star: number; piece: number }
  coinDivisor: number
}

export interface AccountConfig {
  pin: {
    length: number
    saltLength: number
    hashRounds: number
  }
}

export interface GameplayConfig {
  meta: { schema: number; updatedAt: string }
  storage: StorageConfig
  defaults: DefaultsConfig
  board: BoardConfig
  puzzle: PuzzleConfig
  tiers: TierConfig[]
  levels: LevelConfigShape[]
  difficulty: DifficultyConfig
  timing: TimingConfig
  mastery: MasteryConfig
  scoring: ScoringConfig
  progression: ProgressionConfig
  leaderboard: LeaderboardConfig
  account: AccountConfig
}

export interface LeaderboardStatsInput {
  stars?: number
  pieces?: number
  coins?: number
}

export interface GameplayRules {
  readonly maxStars: number
  readonly chapterCount: number
  readonly levelsPerChapter: number
  readonly piecesPerChapter: number
  readonly totalPieces: number
  readonly totalLevels: number
  readonly chapterUnlockClearedLevels: number

  qLimitMs(level: { qTime: number }): number
  totalLimitMs(level: { n: number; qTime: number }): number
  isFastAnswer(totalTimeMs: number, limitMs: number): boolean
  isUrgent(remainRatio: number): boolean
  comboDrainFactor(combo: number): number

  pairKey(a: number, b: number): string
  tierOf(a: number, b: number): TierConfig | null
  tierWeight(a: number, b: number): number
  personalFactor(masteryValue?: number | null): number
  magnitudeFactor(a: number, b: number): number
  weightOf(a: number, b: number, masteryValue?: number | null): number
  curveDist(level: { dist: number[] }, curve?: number | null): number[]

  starsFor(remainRatio: number): number
  coinsFor(totalRemainMs: number, stars: number, firstClear: boolean): number
  leaderboardScore(stats?: LeaderboardStatsInput): number

  nextMastery(current: number | null | undefined, correct: boolean, totalTime: number): number
  nextAvgTime(previousAvg: number, totalTime: number): number

  isLevelUnlocked(levelId: number, prevStars?: number | null): boolean
  isChapterUnlocked(chapterId: number, clearedLevels?: number | null): boolean
}

export declare const config: GameplayConfig
export declare const rules: GameplayRules
