/**
 * 音效 —— 原创分层命中音与既有界面音效，使用 expo-audio 播放。
 *
 * 两个踩过的坑（改代码时别踩回去）：
 *   1. `player.playbackRate = x` 在 expo-audio SDK 58 里只有 getter，赋值会抛
 *      TypeError；必须调 `setPlaybackRate(x)`。抛出会被 catch 吞掉，表现就是「完全没声音」。
 *   2. Release 包里 `require()` 资源的 uri 是相对路径，交给播放器前先用
 *      Asset.downloadAsync() 换成本地绝对路径更稳。
 */
import type { HitFeedback } from '../../../config/gameplay'
import { Asset } from 'expo-asset'
import { createAudioPlayer, setAudioModeAsync, setIsAudioActiveAsync, type AudioPlayer } from 'expo-audio'
import { Platform } from 'react-native'

/** 必须在模块顶层静态声明，Metro 才能解析资源 */
const SOURCES = {
  15: require('../../assets/audio/15.mp3'),
  16: require('../../assets/audio/16.mp3'),
  25: require('../../assets/audio/25.mp3'),
  28: require('../../assets/audio/28.mp3'),
  29: require('../../assets/audio/29.mp3'),
  41: require('../../assets/audio/41.mp3'),
  normal: require('../../assets/audio/rhythm/normal.wav'),
  good: require('../../assets/audio/rhythm/good.wav'),
  combo: require('../../assets/audio/rhythm/combo.wav'),
  great: require('../../assets/audio/rhythm/great.wav'),
  combo2: require('../../assets/audio/rhythm/combo2.wav'),
  combo3: require('../../assets/audio/rhythm/combo3.wav'),
  combo4: require('../../assets/audio/rhythm/combo4.wav'),
  combo5: require('../../assets/audio/rhythm/combo5.wav'),
  blaze: require('../../assets/audio/rhythm/blaze.wav'),
  blaze2: require('../../assets/audio/rhythm/blaze2.wav'),
  blaze3: require('../../assets/audio/rhythm/blaze3.wav'),
  blaze4: require('../../assets/audio/rhythm/blaze4.wav'),
  blaze5: require('../../assets/audio/rhythm/blaze5.wav'),
  perfect: require('../../assets/audio/rhythm/perfect.wav'),
  miss: require('../../assets/audio/rhythm/miss.wav'),
  break: require('../../assets/audio/rhythm/break.wav'),
  wrong: require('../../assets/audio/rhythm/wrong.wav'),
  crown: require('../../assets/audio/rhythm/crown.wav'),
} as const

export type SfxId = keyof typeof SOURCES

const pool = new Map<SfxId, AudioPlayer>()
/** 解析后的绝对 URI；预热完成前退回 require 的模块 id */
const resolved = new Map<SfxId, { uri: string }>()
let enabled = true
let volume = 0.75
let audioMode: Promise<void> | undefined
let prewarmed: Promise<void> | undefined
let foreground = true
const loading = new Map<SfxId, Promise<void>>()
const lastPlayed = new Map<SfxId, number>()
const playRequests = new Map<SfxId, object>()
const played = new Set<SfxId>()

const WARM_IDS = Object.keys(SOURCES).map((key) => (Number(key) || key) as SfxId)
const activeHits = new Set<SfxId>()

function sourceOf(id: SfxId) {
  return resolved.get(id) ?? SOURCES[id]
}

function ensurePlayer(id: SfxId) {
  const cached = pool.get(id)
  if (cached) return cached
  const player = createAudioPlayer(sourceOf(id), {
    keepAudioSessionActive: Platform.OS === 'ios',
  })
  pool.set(id, player)
  return player
}

/** 同一个资源的下载与初始化由预热和首播共用。 */
function prepare(id: SfxId) {
  const pending = loading.get(id)
  if (pending) return pending
  const task = (async () => {
    try {
      const asset = Asset.fromModule(SOURCES[id])
      if (!asset.localUri) await asset.downloadAsync()
      const uri = asset.localUri ?? asset.uri
      if (uri) resolved.set(id, { uri })
    } catch {
      // 解析失败时仍可由播放器直接加载打包资源。
    }
  })()
  loading.set(id, task)
  return task
}

function configureAudio() {
  audioMode ??= setAudioModeAsync({
    playsInSilentMode: true,
    interruptionMode: 'mixWithOthers',
  }).then(() => {
    if (Platform.OS === 'ios' && foreground && enabled) return setIsAudioActiveAsync(true)
  }).catch(() => {})
  return audioMode
}

function pause(id: SfxId) {
  playRequests.delete(id)
  try {
    pool.get(id)?.pause()
  } catch {
    // 系统可能正在中断或重置音频服务。
  }
}

export const SFX = {
  ID: {
    PUZZLE_FLY: 15,
    PUZZLE_DONE: 16,
    TAP: 25,
    LEVEL_CLEAR: 28,
    STAR: 29,
    KEY: 41,
    CROWN: 'crown',
    WRONG: 'wrong',
  } as const,

  init() {
    prewarmed ??= configureAudio().then(async () => {
      await Promise.all(WARM_IDS.map(async (id) => {
        try {
          await prepare(id)
          ensurePlayer(id)
        } catch {
          // 预热失败的播放器由下次播放重建。
        }
      }))
    })
    return prewarmed
  },

  setForeground(active: boolean) {
    if (foreground === active) return
    foreground = active
    if (!active) {
      this.stopHit()
      playRequests.clear()
    }
    if (Platform.OS === 'ios') {
      // 等会话恢复完毕再放行新的命中音。
      audioMode = configureAudio().then(() => {
        if (foreground === active) return setIsAudioActiveAsync(active)
      }).catch(() => {})
    }
  },

  get enabled() {
    return enabled
  },

  setEnabled(v: boolean) {
    enabled = v
    if (!v) {
      activeHits.clear()
      playRequests.clear()
      for (const id of pool.keys()) pause(id)
    }
  },
  setVolume(v: number) {
    volume = Math.max(0, Math.min(1, v))
  },

  /** 同一音效重触发时从头播，不叠加（与原作一致） */
  async play(id: SfxId, opt: { vol?: number; rate?: number; throttle?: number } = {}) {
    if (!enabled || !foreground) return
    const { vol = 1, rate = 1, throttle = 0 } = opt

    if (throttle > 0) {
      const now = Date.now()
      if (now - (lastPlayed.get(id) ?? 0) < throttle) return
      lastPlayed.set(id, now)
    }

    const request = {}
    playRequests.set(id, request)
    const isCurrent = () => enabled && foreground && playRequests.get(id) === request
    try {
      if (Platform.OS !== 'web') {
        await configureAudio()
        if (!resolved.has(id)) await prepare(id)
      }
      if (!isCurrent()) return
      const player = ensurePlayer(id)
      if (played.has(id)) {
        if (Platform.OS === 'web') {
          // Web 的定位会同步设置 currentTime，播放留在本次点击内。
          void player.seekTo(0).catch(() => {})
        } else {
          player.pause()
          await player.seekTo(0)
          if (!isCurrent()) return
        }
      }
      player.volume = Math.max(0, Math.min(1, volume * vol))
      // 注意：playbackRate 是只读属性，直接赋值会抛错并让后面整段播放逻辑跳过
      try {
        player.shouldCorrectPitch = false
        player.setPlaybackRate(Math.max(0.5, Math.min(2, rate)))
      } catch {
        // 忽略：音高微调失败不该影响播放
      }
      player.play()
      played.add(id)
    } catch {
      // 音频失败不应阻断游戏
    }
  },

  stopHit() {
    for (const id of activeHits) pause(id)
    activeHits.clear()
  },

  playRhythm(hit: HitFeedback) {
    this.stopHit()
    if (!enabled) return
    for (const { id, vol } of hit.sounds) {
      activeHits.add(id)
      this.play(id, { vol })
    }
  },

  release() {
    activeHits.clear()
    playRequests.clear()
    played.clear()
    prewarmed = undefined
    for (const p of pool.values()) p.release()
    pool.clear()
  },
}
