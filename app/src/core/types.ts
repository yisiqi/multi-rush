import type { ActScore, DifficultyProfile, MasteryEntry, Operation } from '../../../config/gameplay'

/** 核心数据类型 —— 与 Web 版保持一致的存档 schema */

export interface LevelConfig {
  id: number
  /** 题数 */
  n: number
  /** 每题独立时限（秒） */
  qTime: number
  /** 允许的最大因数 */
  range: number
  /** 各难度档位占比 */
  dist: number[]
}

export interface Chapter {
  id: number
  worldId: number
  name: string
  /** 素材文件名（不含扩展名） */
  slug: string
  poem: string
}

export interface Attempt {
  a: number
  b: number
  operation: Operation
  answer: number
  userAnswer: number | null
  correct: boolean
  timeout: boolean
  /** 交卷瞬间本题剩余毫秒 */
  remainMs: number
  /** 从题目可读到确认的总耗时 */
  totalTime: number
  thinkTime: number
  inputTime: number
  commitTime: number
  tier: number
}

export interface LevelResult {
  stars: number
  time: number
  best: number
  date: number
}

export type ThemeMode = 'auto' | 'day' | 'night'

export interface Settings {
  sound: boolean
  theme: ThemeMode
  curve: number
}

export interface HistoryEntry {
  ch: number
  lv: number
  passed: boolean
  stars: number
  /** 本局累计用时（毫秒） */
  used: number
  date: number
}

export interface SaveData {
  version: number
  /** chapters[节][幕] = LevelResult */
  chapters: Record<string, Record<string, LevelResult>>
  mastery: Record<string, MasteryEntry>
  /** 逐题练习档案，键保留实际题面顺序。 */
  questionDifficulty: DifficultyProfile
  coins: number
  settings: Settings
  history: HistoryEntry[]
}

export interface RunResult extends ActScore {
  success: boolean
  byTimeout: boolean
  time: number
  count: number
  correct: number
  average: number
  fastest: number
  first: boolean
  pair: [number, number]
  operation: Operation
  answer: number
  entry: number | null
}
