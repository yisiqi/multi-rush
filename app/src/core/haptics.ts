/**
 * 触感反馈 —— expo-haptics 的薄封装。
 *
 * 设计约定（design/HANDOFF.md）：短促触感只用于「确认 / 答对 / 奖励落位」，
 * 且跟随声音开关一起关闭（家长关声音时通常也不想让手机震）。
 */
import * as Haptics from 'expo-haptics'
import { Platform } from 'react-native'

import type { HitKind } from '../../../config/gameplay'
import { Save } from './storage'

function active() {
  return Platform.OS !== 'web' && Save.data.settings.sound !== false
}

function run(fn: () => Promise<void>) {
  if (!active()) return
  fn().catch(() => {
    // 低电量模式 / 设备不支持时静默失败
  })
}

export const Hapt = {
  confirm() {
    run(() => Haptics.selectionAsync())
  },
  hit(kind: HitKind) {
    switch (kind) {
      case 'great': return run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light))
      case 'combo': return run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium))
      case 'perfect': return run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success))
      case 'blaze': return run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy))
    }
  },
  wrong() {
    run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error))
  },
  reward() {
    run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium))
  },
}