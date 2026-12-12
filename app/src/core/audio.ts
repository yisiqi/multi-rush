/**
 * 音效 —— Tower Bloxx 原版素材（30 个），expo-audio 播放。
 *
 * 语义映射见 docs/激励系统研究.md：
 *   13 答对 / 20-23 连击阶梯 / 25 按钮 / 28 通关 / 35 极速 / 36 答错 / 41 按键 / 42 重击
 *
 * 两个踩过的坑（改代码时别踩回去）：
 *   1. `player.playbackRate = x` 在 expo-audio SDK 58 里只有 getter，赋值会抛
 *      TypeError；必须调 `setPlaybackRate(x)`。抛出会被 catch 吞掉，表现就是「完全没声音」。
 *   2. Release 包里 `require()` 资源的 uri 是相对路径，交给播放器前先用
 *      Asset.downloadAsync() 换成本地绝对路径更稳。
 */
import { Asset } from 'expo-asset'
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'

/** 必须在模块顶层静态声明，Metro 才能解析资源 */
const SOURCES = {
  13: require('../../assets/audio/13.mp3'),
  14: require('../../assets/audio/14.mp3'),
  15: require('../../assets/audio/15.mp3'),
  16: require('../../assets/audio/16.mp3'),
  17: require('../../assets/audio/17.mp3'),
  18: require('../../assets/audio/18.mp3'),
  19: require('../../assets/audio/19.mp3'),
  20: require('../../assets/audio/20.mp3'),
  21: require('../../assets/audio/21.mp3'),
  22: require('../../assets/audio/22.mp3'),
  23: require('../../assets/audio/23.mp3'),
  24: require('../../assets/audio/24.mp3'),
  25: require('../../assets/audio/25.mp3'),
  26: require('../../assets/audio/26.mp3'),
  27: require('../../assets/audio/27.mp3'),
  28: require('../../assets/audio/28.mp3'),
  29: require('../../assets/audio/29.mp3'),
  30: require('../../assets/audio/30.mp3'),
  31: require('../../assets/audio/31.mp3'),
  32: require('../../assets/audio/32.mp3'),
  33: require('../../assets/audio/33.mp3'),
  34: require('../../assets/audio/34.mp3'),
  35: require('../../assets/audio/35.mp3'),
  36: require('../../assets/audio/36.mp3'),
  37: require('../../assets/audio/37.mp3'),
  38: require('../../assets/audio/38.mp3'),
  39: require('../../assets/audio/39.mp3'),
  40: require('../../assets/audio/40.mp3'),
  41: require('../../assets/audio/41.mp3'),
  42: require('../../assets/audio/42.mp3'),
} as const

export type SfxId = keyof typeof SOURCES

const pool = new Map<number, AudioPlayer>()
/** 解析后的绝对 URI；预热完成前退回 require 的模块 id */
const resolved = new Map<number, { uri: string }>()
let enabled = true
let volume = 0.75
let modeReady = false
let preloadStarted = false
const lastPlayed = new Map<number, number>()

/** 首屏就常用的几个：按钮、按键、答对、答错、重击 */
const WARM_IDS: SfxId[] = [25, 41, 13, 36, 42]

function sourceOf(id: SfxId) {
  return resolved.get(id) ?? SOURCES[id]
}

function ensurePlayer(id: SfxId) {
  const cached = pool.get(id)
  if (cached) return cached
  const player = createAudioPlayer(sourceOf(id))
  pool.set(id, player)
  return player
}

/** 把打包进 App 的音频解析成绝对路径，并预热常用音效，降低第一次点击的延迟 */
async function warmup() {
  if (preloadStarted) return
  preloadStarted = true
  for (const key of Object.keys(SOURCES)) {
    const id = Number(key) as SfxId
    try {
      const asset = Asset.fromModule(SOURCES[id])
      if (!asset.localUri) await asset.downloadAsync()
      const uri = asset.localUri ?? asset.uri
      if (uri) resolved.set(id, { uri })
    } catch {
      // 解析失败就用 require 的默认路径，播放时再兜底
    }
  }
  for (const id of WARM_IDS) {
    try {
      ensurePlayer(id)
    } catch {
      // 预热失败不影响播放
    }
  }
}

export const SFX = {
  ID: {
    CORRECT: 13,
    PUZZLE_FLY: 15,
    PUZZLE_DONE: 16,
    COMBO: [20, 21, 22, 23] as const,
    COMBO_BREAK: 23,
    FAIL: 24,
    TAP: 25,
    LEVEL_CLEAR: 28,
    STAR: 29,
    PERFECT: 35,
    WRONG: 36,
    COUNTDOWN: 38,
    TIMEOUT: 39,
    PAUSE: 40,
    KEY: 41,
    THUD: 42,
  },

  async init() {
    if (modeReady) return
    modeReady = true
    // 静音键打开时也要能出声（儿童游戏需要）
    await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {})
    warmup()
  },

  get enabled() {
    return enabled
  },

  setEnabled(v: boolean) {
    enabled = v
  },
  setVolume(v: number) {
    volume = Math.max(0, Math.min(1, v))
  },

  /** 同一音效重触发时从头播，不叠加（与原作一致） */
  play(id: number, opt: { vol?: number; rate?: number; throttle?: number } = {}) {
    if (!enabled) return
    const { vol = 1, rate = 1, throttle = 0 } = opt

    if (throttle > 0) {
      const now = Date.now()
      if (now - (lastPlayed.get(id) ?? 0) < throttle) return
      lastPlayed.set(id, now)
    }

    try {
      const player = ensurePlayer(id as SfxId)
      player.volume = Math.max(0, Math.min(1, volume * vol))
      // 注意：playbackRate 是只读属性，直接赋值会抛错并让后面整段播放逻辑跳过
      try {
        player.setPlaybackRate(Math.max(0.5, Math.min(2, rate)))
      } catch {
        // 忽略：音高微调失败不该影响播放
      }
      const seeked = player.seekTo(0)
      if (seeked && typeof seeked.catch === 'function') seeked.catch(() => {})
      player.play()
    } catch {
      // 音频失败不应阻断游戏
    }
  },

  playCombo(combo: number) {
    const ladder = this.ID.COMBO
    const idx = Math.min(ladder.length - 1, Math.max(0, combo - 1))
    this.play(ladder[idx], { vol: 0.6 + Math.min(combo, 8) * 0.04, throttle: 90 })
  },

  release() {
    for (const p of pool.values()) p.release()
    pool.clear()
  },
}
