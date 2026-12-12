/** 核心数据类型 —— 与 Web 版保持一致的存档 schema */

export interface Question {
  a: number
  b: number
  answer: number
  /** 归一化知识点键，如 "7x8" */
  key: string
  /** 难度档位 0~4 */
  tier: number
}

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
  name: string
  /** 素材文件名（不含扩展名） */
  slug: string
  poem: string
}

export interface Attempt {
  a: number
  b: number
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

export interface Mastery {
  seen: number
  correct: number
  wrong: number
  avgTime: number
  /** 0~1，初始 0.5 */
  mastery: number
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
  mastery: Record<string, Mastery>
  coins: number
  settings: Settings
  history: HistoryEntry[]
}

export interface RunResult {
  success: boolean
  byTimeout: boolean
  stars: number
  time: number
  count: number
  correct: number
  average: number
  fastest: number
  coins: number
  first: boolean
  pair: [number, number]
  entry: number | null
}
