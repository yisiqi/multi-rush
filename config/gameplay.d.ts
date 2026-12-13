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
  worldId: number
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
  pairs: number[][]
}

/** 幕（Act）参数。字段名沿用历史命名 levels，语义是「幕」。 */
export interface LevelConfigShape {
  id: number
  n: number
  qTime: number
  range: number
  dist: number[]
  divisionShare?: number
  divisionProgress?: number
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
  worlds: { id: number; title: string; sections?: string[] }[]
}

export interface PuzzleConfig {
  piecesPerChapter: number
  columns: number
  rows: number
  aspectRatio: number
}

export interface DifficultyConfig {
  baseByPair: number[][]
  reversedMultiplier: number
  division: {
    startWorld: number
    firstShare: number
    lastShare: number
    introDist: number[]
    baseByDivisor: number[][]
    tierBounds: number[]
  }
  adaptive: {
    minAdjustment: number
    maxAdjustment: number
    wrong: { start: number; step: number; maxStreak: number }
    correct: { fast: number; normal: number; slow: number }
    slow: { minStreak: number; step: number; maxStreak: number }
  }
  borrowDistances: number[]
  sectionStep: number
  flatLevelIndex: number
}

export interface QuestionDifficulty {
  adjustment: number
  wrongStreak: number
  slowStreak: number
}

export type DifficultyProfile = Record<string, QuestionDifficulty>
export type Operation = 'multiply' | 'divide'

export interface MasteryEntry {
  seen: number
  correct: number
  wrong: number
  avgTime: number
  mastery: number
}

export interface GeneratedQuestion {
  operation: Operation
  a: number
  b: number
  answer: number
  /** 乘法按知识点归一化，除法按题面记录，如 "7x8" 或 "56d7" */
  key: string
  tier: number
}

export interface GenerateOptions {
  curve?: number
  focus?: number[] | null
}

export interface TimingConfig {
  sectionLimits: Partial<Record<number, { first: number; last: number }>>
  worldLimits: Partial<Record<number, [number, number][]>>
  entryMs: number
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

export type Grade = 'perfect' | 'great' | 'good' | 'normal' | 'miss'

export type HitKind = Grade | 'combo' | 'blaze'
export type HitSound = Grade | 'break' | `${'combo' | 'blaze'}${'' | 2 | 3 | 4 | 5}`

export interface HitFeedback {
  kind: HitKind
  title: string
  hitCoins: number
  background: string
  ink: string
  accent: string
  icon: 'star' | 'flame' | 'check' | 'clock'
  sparks: number
  duration: number
  sounds: { id: HitSound; vol: number }[]
}

export interface ScoringConfig {
  grades: Record<Grade, { label: string; maxMs: number; coins: number; keepsCombo: boolean }>
  combo: { cap: number; perfectCap: number }
  stars: { stars: number; coinsPerQuestion: number }[]
  coins: { fullPerfectBonus: number; firstClearBonus: number }
}

export interface RhythmState {
  correct: number
  combo: number
  perfectCombo: number
  bestCombo: number
  answerCoins: number
  comboCoins: number
  hitCoins: number
  brokeCombo: boolean
}

export interface ActScore {
  stars: number
  score: number
  answerCoins: number
  comboCoins: number
  perfectBonus: number
  firstClearBonus: number
  coins: number
  bestCombo: number
  threeStarTarget: number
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
  readonly regularMaxStars: number
  readonly chapterCount: number
  readonly levelsPerChapter: number
  readonly piecesPerChapter: number
  readonly totalPieces: number
  readonly totalLevels: number
  readonly chapterUnlockClearedLevels: number

  qLimitMs(level: { qTime: number }): number
  totalLimitMs(level: { n: number; qTime: number }): number
  isUrgent(remainRatio: number): boolean

  levelForSection(sectionId: number, levelId: number): LevelConfigShape
  sectionStart(worldId: number): number
  pairKey(a: number, b: number): string
  questionKey(a: number, b: number, operation?: Operation): string
  tierOf(a: number, b: number): TierConfig | null
  baseDifficulty(a: number, b: number, operation?: Operation): number
  weightOf(a: number, b: number, progress?: QuestionDifficulty, operation?: Operation): number
  migrateQuestionDifficulty(mastery?: Record<string, MasteryEntry> | null): DifficultyProfile
  nextQuestionDifficulty(previous: QuestionDifficulty | undefined, correct: boolean, elapsedMs: number, limitMs?: number): QuestionDifficulty
  curveDist(level: { dist: number[] }, curve?: number | null): number[]
  generateQuestions(level: LevelConfigShape, progress?: DifficultyProfile, options?: GenerateOptions): GeneratedQuestion[]

  answerGrade(elapsedMs: number): Grade
  startRhythm(): RhythmState
  rhythmHit(state: RhythmState, grade: Grade | null): RhythmState
  hitFeedback(grade: Grade, state: RhythmState): HitFeedback
  starTarget(stars: number, questionCount: number): number
  scoreAct(state: RhythmState, questionCount: number, firstClear: boolean): ActScore
  leaderboardScore(stats?: LeaderboardStatsInput): number

  nextMasteryEntry(previous: MasteryEntry | undefined, correct: boolean, totalTime: number): MasteryEntry
  nextMastery(current: number | null | undefined, correct: boolean, totalTime: number): number
  nextAvgTime(previousAvg: number, totalTime: number): number

  isLevelUnlocked(levelId: number, prevStars?: number | null): boolean
  isChapterUnlocked(chapterId: number, clearedLevels?: number | null): boolean
}

export declare const config: GameplayConfig
export declare const rules: GameplayRules
