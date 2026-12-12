/**
 * 多存档管理 —— 一台设备多份存档，每个玩家各自独立进度。
 *
 * - 首次启动：如果存在旧版单存档（multirush.save.v1），自动迁成一份存档
 * - 存档可设数字 PIN（位数见 config.account.pin.length，加盐多轮 SHA-256，不存明文）
 * - 进入存档前可以看排行榜：按 星星 > 拼图 > 金币 折算分数排序
 * - 数据整体存在 AsyncStorage 的一个键里，体量很小（几十 KB 封顶）
 */
import { useSyncExternalStore } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'

import { config as G, rules as R } from '../../../config/gameplay'
import { hashPin, randomSalt } from './sha256'
import {
  createDefaultSave,
  LEGACY_SAVE_KEY,
  normalizeSave,
  Save,
  setPersistHook,
} from './storage'
import type { SaveData } from './types'
import { SFX } from './audio'

export const PROFILES_KEY = G.storage.profilesKey

/** PIN 校验正则：位数来自配置 */
const PIN_RE = new RegExp(`^\\d{${G.account.pin.length}}$`)

/** 头像候选：和宝藏主题一致 */
export const AVATARS = ['🧭', '🏴‍☠️', '🦜', '🐳', '🔥', '⚡️'] as const

export interface ProfilePin {
  salt: string
  hash: string
}

export interface Profile {
  id: string
  name: string
  avatar: string
  pin: ProfilePin | null
  createdAt: number
  updatedAt: number
  save: SaveData
}

interface Store {
  version: 1
  activeId: string | null
  profiles: Profile[]
}

export interface ProfileStats {
  stars: number
  pieces: number
  coins: number
  /** 已通关幕数（0 ~ 节数 × 每节幕数） */
  cleared: number
  score: number
}

export interface RankedProfile {
  profile: Profile
  stats: ProfileStats
  rank: number
}

interface Snapshot {
  profiles: Profile[]
  activeId: string | null
  revision: number
}

const EMPTY: Store = { version: 1, activeId: null, profiles: [] }

let store: Store = EMPTY
let loaded = false
/** 本次运行是否已经进入过存档（冷启动总是先回选择页） */
let sessionActive = false
let revision = 0
let snapshot: Snapshot = { profiles: [], activeId: null, revision: 0 }
let pendingWrite = Promise.resolve()
const listeners = new Set<() => void>()

function rebuildSnapshot() {
  snapshot = {
    profiles: store.profiles.map((p) => ({ ...p, save: p.save })),
    activeId: store.activeId,
    revision,
  }
}

function emit() {
  rebuildSnapshot()
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function getSnapshot() {
  return snapshot
}

/** 组件里订阅存档列表变化 */
export function useProfiles(): Snapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

function persist() {
  const data = JSON.stringify(store)
  // 按提交顺序写入，避免较早的答题快照覆盖新档案。
  pendingWrite = pendingWrite.then(async () => {
    try {
      await AsyncStorage.setItem(PROFILES_KEY, data)
    } catch {
      // 存储失败不阻断游戏
    }
  })
  return pendingWrite
}

function newId() {
  return `p${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
}

/* ── 统计 / 排行 ───────────────────────────────────────────── */

export function statsOf(save: SaveData): ProfileStats {
  let stars = 0
  let pieces = 0
  for (const chapter of Object.values(save.chapters ?? {})) {
    for (const result of Object.values(chapter ?? {})) {
      const s = result?.stars ?? 0
      if (s > 0) {
        pieces++
        stars += s
      }
    }
  }
  const coins = save.coins ?? 0
  return { stars, pieces, coins, cleared: pieces, score: R.leaderboardScore({ stars, pieces, coins }) }
}

export function leaderboard(list: Profile[] = store.profiles): RankedProfile[] {
  return [...list]
    .map((profile) => ({ profile, stats: statsOf(profile.save) }))
    .sort((a, b) => {
      if (b.stats.score !== a.stats.score) return b.stats.score - a.stats.score
      return a.profile.createdAt - b.profile.createdAt
    })
    .map((item, i) => ({ ...item, rank: i + 1 }))
}

/* ── 读取 / 迁移 ───────────────────────────────────────────── */

export const Profiles = {
  get loaded() {
    return loaded
  },
  /** 冷启动为 false：即使记住了上次的存档，也先让玩家在选存档页确认 */
  get sessionActive() {
    return sessionActive
  },
  get activeId() {
    return store.activeId
  },
  get active(): Profile | null {
    return store.profiles.find((p) => p.id === store.activeId) ?? null
  },
  list(): Profile[] {
    return store.profiles
  },
  get(id: string): Profile | null {
    return store.profiles.find((p) => p.id === id) ?? null
  },
  ranking(): RankedProfile[] {
    return leaderboard(store.profiles)
  },
  rankOf(id: string): number {
    return leaderboard(store.profiles).find((r) => r.profile.id === id)?.rank ?? 0
  },
  statsOf,

  async load() {
    try {
      const raw = await AsyncStorage.getItem(PROFILES_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Store>
        store = {
          version: 1,
          activeId: typeof parsed.activeId === 'string' ? parsed.activeId : null,
          profiles: Array.isArray(parsed.profiles)
            ? parsed.profiles.map((p) => ({
                id: String(p.id),
                name: String(p.name ?? '小探险家'),
                avatar: String(p.avatar ?? AVATARS[0]),
                pin: p.pin && p.pin.salt && p.pin.hash ? { salt: p.pin.salt, hash: p.pin.hash } : null,
                createdAt: Number(p.createdAt) || Date.now(),
                updatedAt: Number(p.updatedAt) || Date.now(),
                save: normalizeSave(p.save ?? null),
              }))
            : [],
        }
      } else {
        store = { ...EMPTY, profiles: [] }
      }

      // 旧版单存档迁移成一份存档
      if (!store.profiles.length) {
        const legacy = await AsyncStorage.getItem(LEGACY_SAVE_KEY)
        if (legacy) {
          const parsed = JSON.parse(legacy) as Partial<SaveData>
          const migrated: Profile = {
            id: newId(),
            name: '旧存档',
            avatar: AVATARS[0],
            pin: null,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            save: normalizeSave(parsed),
          }
          store = { version: 1, activeId: null, profiles: [migrated] }
          await persist()
        }
      }
    } catch {
      store = { ...EMPTY, profiles: [] }
    }

    loaded = true
    revision++
    setPersistHook((data) => Profiles.saveActive(data))
    emit()
    return store
  },

  /** 把当前玩家数据写回对应存档 */
  saveActive(data: SaveData) {
    if (!store.activeId) return
    const profile = store.profiles.find((p) => p.id === store.activeId)
    if (!profile) return
    profile.save = data
    profile.updatedAt = Date.now()
    revision++
    rebuildSnapshot()
    void persist()
  },

  async create(input: { name: string; avatar: string; pin?: string | null }): Promise<Profile> {
    const name = input.name.trim().slice(0, 10) || '小探险家'
    const pin = input.pin && PIN_RE.test(input.pin) ? input.pin : null
    const profile: Profile = {
      id: newId(),
      name,
      avatar: input.avatar || AVATARS[0],
      pin: pin ? { salt: randomSalt(), hash: '' } : null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      save: createDefaultSave(),
    }
    if (pin && profile.pin) profile.pin.hash = hashPin(pin, profile.pin.salt)
    store.profiles = [...store.profiles, profile]
    // 新建后直接进入：刚设的密码不需要再输一次
    store.activeId = profile.id
    sessionActive = true
    Save.attach(profile.save)
    applyProfileSettings(profile)
    await persist()
    revision++
    emit()
    return profile
  },

  async rename(id: string, name: string) {
    const profile = store.profiles.find((p) => p.id === id)
    if (!profile) return
    const next = name.trim().slice(0, 10)
    if (!next) return
    profile.name = next
    profile.updatedAt = Date.now()
    await persist()
    revision++
    emit()
  },

  async setPin(id: string, pin: string | null) {
    const profile = store.profiles.find((p) => p.id === id)
    if (!profile) return
    if (!pin) {
      profile.pin = null
    } else if (PIN_RE.test(pin)) {
      const salt = randomSalt()
      profile.pin = { salt, hash: hashPin(pin, salt) }
    } else {
      return
    }
    profile.updatedAt = Date.now()
    await persist()
    revision++
    emit()
  },

  verifyPin(id: string, pin: string): boolean {
    const profile = store.profiles.find((p) => p.id === id)
    if (!profile) return false
    if (!profile.pin) return true
    return hashPin(pin, profile.pin.salt) === profile.pin.hash
  },

  /** 进入存档：校验 PIN + 挂载数据 + 应用该存档的设置 */
  async select(id: string, pin?: string): Promise<boolean> {
    const profile = store.profiles.find((p) => p.id === id)
    if (!profile) return false
    if (profile.pin) {
      if (!pin || hashPin(pin, profile.pin.salt) !== profile.pin.hash) return false
    }
    const changed = store.activeId !== id
    if (changed) {
      store.activeId = id
      revision++
    }
    Save.attach(profile.save)
    applyProfileSettings(profile)
    sessionActive = true
    const write = changed ? persist() : undefined
    emit()
    await write
    return true
  },

  async remove(id: string) {
    store.profiles = store.profiles.filter((p) => p.id !== id)
    if (store.activeId === id) {
      store.activeId = null
      sessionActive = false
      Save.detach()
    }
    await persist()
    revision++
    emit()
  },

  logout() {
    store.activeId = null
    sessionActive = false
    Save.detach()
    revision++
    void persist()
    emit()
  },
}

/** 音效开关等存档级设置 */
export function applyProfileSettings(profile: Profile) {
  SFX.setEnabled(profile.save.settings.sound !== false)
}
