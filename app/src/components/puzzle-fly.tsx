/**
 * 拼图碎片飞入 —— 首次通关时，碎片从奖励标题沿弧线飞进对应拼图格。
 * 时序取自 design/HANDOFF.md：380ms，横向匀速、纵向走 sin 弧、中途最多转 23°。
 * 飞行动画只在这一个覆盖层里跑，结算页其余部分不重渲染。
 */
import { useEffect, useState } from 'react'
import {
  Animated,
  Easing,
  Image,
  Platform,
  StyleSheet,
  View,
} from 'react-native'

import { config as G } from '../../../config/gameplay'
import { PUZZLE_GAP, puzzleCellSize } from './ui'

export interface PuzzleFlySpec {
  /** 起点（窗口坐标，碎片左上角） */
  fromX: number
  fromY: number
  /** 终点（窗口坐标，目标格左上角） */
  toX: number
  toY: number
  /** 目标格在拼图网格（列数×行数见配置）里的下标 */
  index: number
  /** 拼图整体宽度，用于算裁切尺寸 */
  gridWidth: number
}

const DURATION = 380
/** 弧顶高度，与 Web 版一致 */
const ARC = 27
const SWING = 23
const STEPS = 8

export function PuzzleFly({
  spec,
  source,
  onDone,
}: {
  spec: PuzzleFlySpec
  source: number
  onDone: () => void
}) {
  const [progress] = useState(() => new Animated.Value(0))
  const { columns, rows } = G.puzzle
  const { cellW, cellH } = puzzleCellSize(spec.gridWidth)
  const col = spec.index % columns
  const row = Math.floor(spec.index / columns)

  useEffect(() => {
    progress.setValue(0)
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: DURATION,
      easing: Easing.bezier(0.22, 0.72, 0.27, 1),
      useNativeDriver: Platform.OS !== 'web',
    })
    animation.start(({ finished }) => {
      if (finished) onDone()
    })
    return () => animation.stop()
    // 只在重新起飞时重置
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec])

  // 把 sin 弧采样成 9 个关键帧，交给 Animated 插值
  const dx = spec.toX - spec.fromX
  const dy = spec.toY - spec.fromY
  const inputs = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS)
  const xOut = inputs.map((t) => dx * t)
  const yOut = inputs.map((t) => dy * t - Math.sin(Math.PI * t) * ARC)
  const rotateOut = inputs.map((t) => `${(SWING * Math.sin(Math.PI * t)).toFixed(2)}deg`)

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={{
          position: 'absolute',
          left: spec.fromX,
          top: spec.fromY,
          width: cellW,
          height: cellH,
          borderRadius: 6,
          overflow: 'hidden',
          backgroundColor: '#0f2b3a',
          shadowColor: '#071724',
          shadowOpacity: 0.45,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 8 },
          elevation: 12,
          transform: [
            { translateX: progress.interpolate({ inputRange: inputs, outputRange: xOut }) },
            { translateY: progress.interpolate({ inputRange: inputs, outputRange: yOut }) },
            { rotate: progress.interpolate({ inputRange: inputs, outputRange: rotateOut }) },
          ],
        }}
      >
        {/* 裁切算法与 PuzzleGrid 完全一致，落位时不会跳一下 */}
        <Image
          source={source}
          resizeMode="stretch"
          style={{
            position: 'absolute',
            width: cellW * columns + PUZZLE_GAP * (columns - 1),
            height: cellH * rows + PUZZLE_GAP * (rows - 1),
            left: -col * (cellW + PUZZLE_GAP),
            top: -row * (cellH + PUZZLE_GAP),
          }}
        />
      </Animated.View>
    </View>
  )
}
