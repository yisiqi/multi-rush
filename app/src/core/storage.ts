/**
 * 存档 —— AsyncStorage 适配层。
 * 与 Web 版 localStorage 的 schema 保持一致，方便以后做数据迁移 / 云同步。
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Chapter, HistoryEntry, LevelResult, Mastery, SaveData } from './types'
import { CHAPTERS } from './difficulty'

const KEY = 'multirush.save.v1'

function defaults(): SaveData {
  return {
    version: 1,
    chapters: {},
    mastery: {},
    coins: 0,
    settings: { sound: true, theme: 'auto', curve: 1 },
    history: [],
  }
}

function migrate(raw: Partial<SaveData> | null): SaveData {
  const base = defaults()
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

export const Save = {
  data: defaults(),
  loaded: false,

  async load(): Promise<SaveData> {
    try {
      const raw = await AsyncStorage.getItem(KEY)
      this.data = migrate(raw ? JSON.parse(raw) : null)
    } catch {
      this.data = defaults()
    }
    this.loaded = true
    return this.data
  },

  persist() {
    AsyncStorage.setItem(KEY, JSON.stringify(this.data)).catch(() => {
      // 存储失败不阻断游戏（例如无痕 / 配额满）
    })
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
    // 只保留最近 500 局，避免存档无限增长
    if (this.data.history.length > 500) {
      this.data.history.splice(0, this.data.history.length - 500)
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
    if (ch === 1) return true
    return this.chapterCleared(ch - 1) >= 6
  },

  levelUnlocked(ch: number, lv: number): boolean {
    if (lv === 1) return true
    // 与 Web 版一致：解锁条件看「上一关」，不是本关
    return (this.levelResult(ch, lv - 1)?.stars ?? 0) > 0
  },

  /** 当前正在推进的章节 */
  currentChapter(): number {
    for (const c of CHAPTERS) {
      if (this.chapterUnlocked(c.id) && this.chapterCleared(c.id) < 6) return c.id
    }
    return 6
  },

  /** 该章当前该打的关 */
  currentLevel(ch: number): number {
    for (let lv = 1; lv <= 6; lv++) {
      if ((this.levelResult(ch, lv)?.stars ?? 0) === 0) return lv
    }
    return 6
  },

  /* ── 掌握度 ── */
  mastery(key: string): Mastery {
    return this.data.mastery[key] ?? { seen: 0, correct: 0, wrong: 0, avgTime: 0, mastery: 0.5 }
  },

  updateMastery(key: string, correct: boolean, totalTime: number) {
    const m = this.mastery(key)
    m.seen++
    if (correct) {
      m.correct++
      m.mastery = Math.min(1, m.mastery + (totalTime < 2000 ? 0.25 : totalTime > 5000 ? 0.03 : 0.15))
    } else {
      m.wrong++
      m.mastery = Math.max(0, m.mastery - 0.25)
    }
    m.avgTime = m.avgTime ? m.avgTime * 0.7 + totalTime * 0.3 : totalTime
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
