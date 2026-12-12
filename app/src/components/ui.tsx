/**
 * 通用 UI 组件 —— 把设计系统的 CSS 类翻译成 RN 组件。
 * 对应关系：.panel / .button / .inventory / .puzzle-grid / .keypad / .key
 */
import { useEffect, useState } from 'react'
import {
  Animated,
  Easing,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { SvgXml } from 'react-native-svg'
import { config as G, rules as R } from '../../../config/gameplay'
import { ICONS, type IconName } from './icons'
import { useTheme } from '../theme/ThemeProvider'
import { useReducedMotion } from '../theme/useReducedMotion'
import { RADIUS, TOUCH } from '../theme/metrics'

/** iOS 有 Avenir Next；Android / Web 退回系统字体 */
export const FONT_DISPLAY = Platform.select({
  ios: 'Avenir Next',
  android: 'sans-serif',
  default: 'System',
})

/* ── 图标：SVG 字符串注入颜色 ───────────────────────────────── */
export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
  const xml = color ? ICONS[name].replace(/currentColor/g, color) : ICONS[name]
  return <SvgXml xml={xml} width={size} height={size} />
}

/* ── 面板 ───────────────────────────────────────────────────── */
export function Panel({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme()
  return (
    <View
      style={[
        {
          backgroundColor: colors.surface,
          borderColor: colors.line,
          borderWidth: 1,
          borderRadius: RADIUS.lg,
          shadowColor: '#2e5345',
          shadowOpacity: 0.09,
          shadowRadius: 24,
          shadowOffset: { width: 0, height: 12 },
          elevation: 4,
        },
        style,
      ]}
    >
      {children}
    </View>
  )
}

/* ── 按钮 ───────────────────────────────────────────────────── */
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  icon,
  style,
}: {
  label: string
  onPress?: () => void
  variant?: 'primary' | 'secondary'
  disabled?: boolean
  icon?: IconName
  style?: StyleProp<ViewStyle>
}) {
  const { colors } = useTheme()
  const primary = variant === 'primary'
  const ink = primary ? colors.accentInk : colors.text

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        {
          minHeight: 48,
          paddingHorizontal: 17,
          paddingVertical: 9,
          borderRadius: RADIUS.md,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          backgroundColor: primary ? colors.accent : colors.surface,
          borderWidth: primary ? 0 : 1,
          borderColor: colors.line,
          shadowColor: primary ? colors.accentEdge : undefined,
          shadowOpacity: primary ? 1 : 0,
          shadowRadius: 0,
          shadowOffset: { width: 0, height: pressed ? 1 : 3 },
          opacity: disabled ? 0.45 : 1,
          transform: [{ translateY: pressed ? 2 : 0 }],
        },
        style,
      ]}
    >
      <Text style={{ fontSize: 15, fontWeight: '800', color: ink }}>{label}</Text>
      {icon ? <Icon name={icon} size={20} color={ink} /> : null}
    </Pressable>
  )
}

/* ── 资源条（金币 / 拼图 / 星星）────────────────────────────── */
export function Inventory({ coins, pieces, stars }: { coins: number; pieces: number; stars: number }) {
  const { colors } = useTheme()

  const chip = (icon: IconName, value: string, label: string) => (
    <View
      key={icon}
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 8,
        paddingVertical: 6,
        borderRadius: 9,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.line,
      }}
    >
      <Icon name={icon} size={14} color={colors.gold} />
      <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] }}>
        {value}
      </Text>
    </View>
  )

  return (
    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
      {chip('coin', String(coins), `金币 ${coins}`)}
      {chip('puzzle', `${pieces} / ${R.totalPieces}`, `拼图 ${pieces} / ${R.totalPieces}`)}
      {chip('star', String(stars), `星星 ${stars}`)}
    </View>
  )
}

/* ── 拼图：按配置的列数 × 行数从节插画原位裁切 ─────────────── */
/** 拼图格子尺寸：列数 / 行数 / 整块宽高比都来自配置 */
export const PUZZLE_GAP = 3
export function puzzleCellSize(width: number) {
  const { columns, rows, aspectRatio } = G.puzzle
  // 向下取到 0.01，避免多列宽度之和比容器多出 0.0x px 而换行
  const cellW = Math.floor(((width - PUZZLE_GAP * (columns - 1)) / columns) * 100) / 100
  return {
    cellW,
    cellH: Math.floor(((width / aspectRatio - PUZZLE_GAP * (rows - 1)) / rows) * 100) / 100,
  }
}

export function PuzzleGrid({
  source,
  owned,
  width,
  revealIndex,
  revealDelay = 0,
}: {
  source: number
  owned: number
  width: number
  /** 首次通关时，让新点亮的格子做一次落位动画 */
  revealIndex?: number
  revealDelay?: number
}) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const [reveal] = useState(() => new Animated.Value(1))
  const gap = PUZZLE_GAP
  const { columns, rows } = G.puzzle
  const { cellW, cellH } = puzzleCellSize(width)

  useEffect(() => {
    if (revealIndex == null || revealIndex < 0 || reduced) {
      reveal.setValue(1)
      return
    }
    reveal.setValue(0)
    const timer = setTimeout(() => {
      Animated.timing(reveal, {
        toValue: 1,
        duration: 380,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }).start()
    }, revealDelay)
    return () => clearTimeout(timer)
  }, [revealIndex, revealDelay, reduced, reveal])

  const cell = (i: number) => {
    const col = i % columns
    const row = Math.floor(i / columns)
    const has = i < owned
    const isNew = i === revealIndex

    return (
      <View
        key={i}
        style={{
          width: cellW,
          height: cellH,
          overflow: 'hidden',
          borderRadius: 4,
          borderWidth: has ? 0 : 1,
          borderColor: colors.lineStrong,
          backgroundColor: has ? 'transparent' : colors.surface,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {has ? (
          <Animated.View
            style={{
              // 按「格子 + 间隙」的真实几何裁切，六块拼起来才是连续的
              position: 'absolute',
              width: cellW * columns + gap * (columns - 1),
              height: cellH * rows + gap * (rows - 1),
              left: -col * (cellW + gap),
              top: -row * (cellH + gap),
              opacity: isNew ? reveal : 1,
              transform: [{ scale: isNew ? reveal.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] }) : 1 }],
            }}
          >
            <Image source={source} resizeMode="stretch" style={{ width: '100%', height: '100%' }} />
          </Animated.View>
        ) : (
          <Icon name="lock" size={15} color={colors.muted} />
        )}
      </View>
    )
  }

  // 显式逐行渲染，不依赖 flexWrap：宽屏 / 相册卡片上不会因为亚像素误差换行
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`已收集 ${owned} 块，共 ${R.piecesPerChapter} 块`}
      style={{ width }}
    >
      {Array.from({ length: rows }).map((_, row) => (
        <View
          key={row}
          style={{ flexDirection: 'row', gap, marginTop: row === 0 ? 0 : gap }}
        >
          {Array.from({ length: columns }).map((_, col) => cell(row * columns + col))}
        </View>
      ))}
    </View>
  )
}

/* ── 普通星依次入场，第四星晚一拍 ─────────────────────────── */
export function StarRow({ stars, size = 46 }: { stars: number; size?: number }) {
  const reduced = useReducedMotion()
  const [values] = useState(() => Array.from({ length: R.maxStars }, () => new Animated.Value(0)))

  useEffect(() => {
    if (reduced) {
      values.forEach((v, i) => v.setValue(i < stars ? 1 : 0))
      return
    }
    values.forEach((v) => v.setValue(0))
    const animations = values.map((v, i) =>
      i < stars
        ? Animated.timing(v, {
            toValue: 1,
            duration: 320,
            delay: i === R.regularMaxStars ? 440 : 85 + i * 130,
            easing: Easing.out(Easing.back(1.6)),
            useNativeDriver: Platform.OS !== 'web',
          })
        : Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: Platform.OS !== 'web' }),
    )
    const animation = Animated.parallel(animations)
    animation.start()
    return () => animation.stop()
  }, [stars, reduced, values])

  return (
    <View accessible accessibilityLabel={`获得 ${stars} 星`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      {Array.from({ length: R.maxStars }).map((_, i) => (
        <View key={i} style={{ width: size, height: size }}>
          <View style={{ opacity: 0.16 }}>
            <Icon name="reward-star" size={size} color="#b8b3a0" />
          </View>
          {i === R.regularMaxStars && i < stars && !reduced ? (
            <Animated.View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                {
                  borderRadius: size / 2,
                  borderColor: '#ffcb79',
                  borderWidth: 2,
                  opacity: values[i].interpolate({ inputRange: [0, 0.32, 1], outputRange: [0, 0.86, 0], extrapolate: 'clamp' }),
                  transform: [{ scale: values[i].interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.65] }) }],
                },
              ]}
            />
          ) : null}
          <Animated.View
            style={{
              position: 'absolute',
              opacity: values[i],
              transform: [{ scale: values[i].interpolate({ inputRange: [0, 1], outputRange: [0.55, i === R.regularMaxStars ? 1.12 : 1] }) }],
            }}
          >
            <Icon name="reward-star" size={size} color={i === R.regularMaxStars ? '#ffdc85' : '#f2b45a'} />
          </Animated.View>
        </View>
      ))}
    </View>
  )
}

/* ── 键盘：固定 4 行 × 3 列，flex 等分，不依赖测量宽度 ───────── */
export type KeyValue = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '0' | 'delete' | 'ok'
const KEYS: KeyValue[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'delete', '0', 'ok']
const KEY_ROWS: KeyValue[][] = [KEYS.slice(0, 3), KEYS.slice(3, 6), KEYS.slice(6, 9), KEYS.slice(9, 12)]
const KEY_GAP = 9

export function Keypad({
  onKey,
  canConfirm,
  disabled,
  keyHeight = TOUCH.key,
}: {
  onKey: (k: KeyValue) => void
  canConfirm: boolean
  disabled?: boolean
  keyHeight?: number
}) {
  const { colors } = useTheme()

  return (
    <View accessibilityRole="group" accessibilityLabel="数字键盘" style={{ gap: KEY_GAP }}>
      {KEY_ROWS.map((row, rowIndex) => (
        <View key={rowIndex} style={{ flexDirection: 'row', gap: KEY_GAP }}>
          {row.map((k) => {
            const isOk = k === 'ok'
            const isDel = k === 'delete'
            const okDisabled = isOk && !canConfirm

            return (
              <Pressable
                key={k}
                onPress={() => onKey(k)}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={isDel ? '删除一位' : isOk ? '确认答案' : k}
                accessibilityState={{ disabled: okDisabled }}
                style={({ pressed }) => ({
                  flex: 1,
                  minHeight: keyHeight,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: RADIUS.md,
                  borderWidth: 1,
                  borderColor: isOk && !okDisabled ? colors.accentEdge : colors.gameLine,
                  backgroundColor: isOk
                    ? okDisabled
                      ? colors.gameSurface
                      : colors.accent
                    : isDel
                      ? colors.gameSurface
                      : colors.gameKey,
                  shadowColor: isOk && !okDisabled ? '#ab7d53' : colors.gameKeyShadow,
                  shadowOpacity: 1,
                  shadowRadius: 0,
                  shadowOffset: { width: 0, height: pressed ? 2 : 4 },
                  transform: [{ translateY: pressed ? 2 : 0 }],
                })}
              >
                {isDel ? (
                  <Icon name="delete" size={24} color={colors.muted} />
                ) : isOk ? (
                  <>
                    <Icon name="check" size={24} color={okDisabled ? colors.muted : colors.accentInk} />
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '700',
                        color: okDisabled ? colors.muted : colors.accentInk,
                        marginTop: 2,
                      }}
                    >
                      确认
                    </Text>
                  </>
                ) : (
                  <Text
                    style={{
                      fontSize: 30,
                      fontWeight: '800',
                      fontFamily: FONT_DISPLAY,
                      color: colors.text,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {k}
                  </Text>
                )}
              </Pressable>
            )
          })}
        </View>
      ))}
    </View>
  )
}

/* ── 进度点 ─────────────────────────────────────────────────── */
export function Dots({ total, index }: { total: number; index: number }) {
  const { colors } = useTheme()
  return (
    <View style={styles.dots}>
      {Array.from({ length: total }).map((_, i) => {
        const done = i < index
        const current = i === index
        return (
          <View
            key={i}
            style={{
              width: current ? 13 : 9,
              height: current ? 13 : 9,
              borderRadius: 999,
              backgroundColor: done ? colors.teal : current ? colors.accent : colors.inset,
              borderWidth: 1,
              borderColor: done ? colors.teal : current ? colors.gold : colors.lineStrong,
            }}
          />
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', flexWrap: 'wrap', flexShrink: 1, gap: 4, alignItems: 'center' },
})
