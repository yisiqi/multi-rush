/**
 * 存档 —— 当前存档的内存视图 + 写回钩子。
 *
 * 真正的持久化在 profiles.ts：一台设备可以有多份存档（每个玩家一份），
 * 这里只负责「当前玩家」的数据和业务方法，persist 通过钩子写回 profiles。
 * 旧版单存档（multirush.save.v1）由 profiles.ts 在首次启动时迁移。
 */
import { config as G, rules as R } from '../../../config/gameplay'
import type { Chapter, HistoryEntry, LevelResult, Mastery, SaveData } from './types'
import { CHAPTERS } from './difficulty'

/** 旧版单存档的键，只在迁移时读取 */
export const LEGACY_SAVE_KEY = G.storage.saveKey

export function createDefaultSave(): SaveData {
  return {
    version: G.storage.saveVersion,
    chapters: {},
    mastery: {},
    coins: 0,
    // 配置是深度冻结的单例，必须浅拷贝一份再放进存档
    settings: { ...G.defaults.settings },
    history: [],
  }
}

export function normalizeSave(raw: Partial<SaveData> | null): SaveData {
  const base = createDefaultSave()
  if (!raw) return base
  return {
    ...base,
    ...raw,
    // 旧存档可能缺字段，逐项补默认值
    chapters: raw.chapters ?? {},
    mastery: raw.mastery ?? {},
    settings: { ...base.settings, ...(raw.settings ?? {}) },
    history: raw.history ?? [],
  }
}

/** profiles.ts 注册的写回钩子 */
let persistHook: ((data: SaveData) => void) | null = null
export function setPersistHook(fn: ((data: SaveData) => void) | null) {
  persistHook = fn
}

export const Save = {
  data: createDefaultSave(),
  loaded: false,

  /** 切换到某个存档的数据 */
  attach(data: Partial<SaveData> | null) {
    this.data = normalizeSave(data)
    this.loaded = true
  },

  detach() {
    this.data = createDefaultSave()
    this.loaded = false
  },

  persist() {
    if (persistHook) {
      persistHook(this.data)
      return
    }
    // 没有挂载 profiles（极端情况）：直接丢弃，不让游戏崩
  },

  /* ── 关卡成绩 ── */
  levelResult(ch: number, lv: number): LevelResult | null {
    return this.data.chapters[String(ch)]?.[String(lv)] ?? null
  },

  setLevelResult(ch: number, lv: number, r: LevelResult) {
    const c = (this.data.chapters[String(ch)] ||= {})
    c[String(lv)] = r
    this.persist()
  },

  /**
   * 通关写入：星级取最高、累计用时取最短、单题最快取最短。
   * Web 版只写了本局成绩，换设备重玩会丢最佳记录，这里按策划意图合并。
   */
  recordPass(ch: number, lv: number, stars: number, used: number, fastest: number) {
    const prev = this.levelResult(ch, lv)
    const bestTime = fastest > 0 ? fastest : prev?.best ?? 0
    this.setLevelResult(ch, lv, {
      stars: Math.max(stars, prev?.stars ?? 0),
      time: prev?.time ? Math.min(used, prev.time) : used,
      best: prev?.best ? (bestTime > 0 ? Math.min(bestTime, prev.best) : prev.best) : bestTime,
      date: Date.now(),
    })
  },

  /** 每局都记一条流水，为「统计 / 错题本」页面预留数据 */
  recordRun(entry: HistoryEntry) {
    this.data.history.push(entry)
    // 只保留最近 N 局，避免存档无限增长（上限来自配置）
    const cap = G.storage.historyCap
    if (this.data.history.length > cap) {
      this.data.history.splice(0, this.data.history.length - cap)
    }
    this.persist()
  },

  chapterCleared(ch: number): number {
    const c = this.data.chapters[String(ch)] ?? {}
    return Object.values(c).filter((r) => r.stars > 0).length
  },

  chapterStars(ch: number): number {
    const c = this.data.chapters[String(ch)] ?? {}
    return Object.values(c).reduce((s, r) => s + (r.stars || 0), 0)
  },

  totalPieces(): number {
    return Object.values(this.data.chapters).reduce(
      (s, c) => s + Object.values(c).filter((r) => r.stars > 0).length,
      0,
    )
  },

  totalStars(): number {
    return Object.values(this.data.chapters).reduce(
      (s, c) => s + Object.values(c).reduce((x, r) => x + (r.stars || 0), 0),
      0,
    )
  },

  /* ── 解锁规则 ── */
  chapterUnlocked(ch: number): boolean {
    return R.isChapterUnlocked(ch, this.chapterCleared(ch - 1))
  },

  levelUnlocked(ch: number, lv: number): boolean {
    // 与 Web 版一致：解锁条件看「上一关」，不是本关
    return R.isLevelUnlocked(lv, this.levelResult(ch, lv - 1)?.stars ?? 0)
  },

  /** 当前正在推进的章节 */
  currentChapter(): number {
    const levelsPerChapter = R.levelsPerChapter
    for (const c of CHAPTERS) {
      if (this.chapterUnlocked(c.id) && this.chapterCleared(c.id) < levelsPerChapter) return c.id
    }
    return R.chapterCount
  },

  /** 该章当前该打的关 */
  currentLevel(ch: number): number {
    const levelsPerChapter = R.levelsPerChapter
    for (let lv = 1; lv <= levelsPerChapter; lv++) {
      if ((this.levelResult(ch, lv)?.stars ?? 0) === 0) return lv
    }
    return levelsPerChapter
  },

  /* ── 掌握度 ── */
  mastery(key: string): Mastery {
    return (
      this.data.mastery[key] ?? {
        seen: 0,
        correct: 0,
        wrong: 0,
        avgTime: 0,
        mastery: G.mastery.initial,
      }
    )
  },

  updateMastery(key: string, correct: boolean, totalTime: number) {
    const m = this.mastery(key)
    m.seen++
    if (correct) m.correct++
    else m.wrong++
    // 掌握度与平均用时公式统一由 rules 提供
    m.mastery = R.nextMastery(m.mastery, correct, totalTime)
    m.avgTime = R.nextAvgTime(m.avgTime, totalTime)
    this.data.mastery[key] = m
    this.persist()
  },

  /* ── 设置 ── */
  patchSettings(patch: Partial<SaveData['settings']>) {
    this.data.settings = { ...this.data.settings, ...patch }
    this.persist()
  },
}

/** 章节插画：RN 里用预渲染的 PNG（SVG 太复杂，直接渲会卡） */
export const chapterImage = (ch: number) => {
  const slug = CHAPTERS[ch - 1]?.slug ?? '01-compass'
  return IMAGE_MAP[slug]
}

const IMAGE_MAP: Record<string, ReturnType<typeof require>> = {
  '01-compass': require('../../assets/images/01-compass.png'),
  '02-ocean': require('../../assets/images/02-ocean.png'),
  '03-pyramid': require('../../assets/images/03-pyramid.png'),
  '04-jungle': require('../../assets/images/04-jungle.png'),
  '05-volcano': require('../../assets/images/05-volcano.png'),
  '06-glacier': require('../../assets/images/06-glacier.png'),
}

export function chapterOf(id: number): Chapter {
  return CHAPTERS[Math.max(0, Math.min(CHAPTERS.length - 1, id - 1))]
}
