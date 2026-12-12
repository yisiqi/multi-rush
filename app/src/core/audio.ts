/**
 * 音效 —— 原创节奏短音与既有界面音效，使用 expo-audio 播放。
 *
 * 两个踩过的坑（改代码时别踩回去）：
 *   1. `player.playbackRate = x` 在 expo-audio SDK 58 里只有 getter，赋值会抛
 *      TypeError；必须调 `setPlaybackRate(x)`。抛出会被 catch 吞掉，表现就是「完全没声音」。
 *   2. Release 包里 `require()` 资源的 uri 是相对路径，交给播放器前先用
 *      Asset.downloadAsync() 换成本地绝对路径更稳。
 */
import type { Grade, RhythmState } from '../../../config/gameplay'
import { Asset } from 'expo-asset'
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'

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
let modeReady = false
let preloadStarted = false
const lastPlayed = new Map<SfxId, number>()

const WARM_IDS: SfxId[] = [25, 41, 15, 16, 28, 29, 'normal', 'good', 'combo', 'perfect', 'miss', 'break', 'wrong', 'crown']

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
  await Promise.all(WARM_IDS.map(async (id) => {
    try {
      const asset = Asset.fromModule(SOURCES[id])
      if (!asset.localUri) await asset.downloadAsync()
      const uri = asset.localUri ?? asset.uri
      if (uri) resolved.set(id, { uri })
      ensurePlayer(id)
    } catch {
      // 预热失败时由首次播放使用默认资源路径。
    }
  }))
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
    if (!v) for (const player of pool.values()) player.pause()
  },
  setVolume(v: number) {
    volume = Math.max(0, Math.min(1, v))
  },

  /** 同一音效重触发时从头播，不叠加（与原作一致） */
  play(id: SfxId, opt: { vol?: number; rate?: number; throttle?: number } = {}) {
    if (!enabled) return
    const { vol = 1, rate = 1, throttle = 0 } = opt

    if (throttle > 0) {
      const now = Date.now()
      if (now - (lastPlayed.get(id) ?? 0) < throttle) return
      lastPlayed.set(id, now)
    }

    try {
      const player = ensurePlayer(id)
      player.volume = Math.max(0, Math.min(1, volume * vol))
      // 注意：playbackRate 是只读属性，直接赋值会抛错并让后面整段播放逻辑跳过
      try {
        player.shouldCorrectPitch = false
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

  playRhythm(grade: Grade, state: RhythmState) {
    if (grade === 'perfect' || grade === 'great') {
      this.play('combo', { vol: 0.68, rate: 2 ** (Math.min(state.combo - 1, 7) / 12) })
      if (grade === 'perfect') {
        this.play('perfect', { vol: state.perfectCombo >= 2 ? 0.7 : 0.42, rate: 1 + Math.min(state.perfectCombo - 1, 5) * 0.045 })
      }
    } else {
      this.play(grade, { vol: state.brokeCombo ? 0.38 : 0.6 })
      if (state.brokeCombo) this.play('break', { vol: 0.62 })
    }
  },

  release() {
    for (const p of pool.values()) p.release()
    pool.clear()
  },
}
