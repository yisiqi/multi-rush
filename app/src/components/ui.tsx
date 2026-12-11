/**
 * 通用 UI 组件 —— 把设计系统的 CSS 类翻译成 RN 组件。
 * 对应关系：.panel / .button / .inventory / .puzzle-grid / .keypad / .key
 */
import { useState } from 'react'
import {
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
import { ICONS, type IconName } from './icons'
import { useTheme } from '../theme/ThemeProvider'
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
      {chip('puzzle', `${pieces} / 36`, `拼图 ${pieces} / 36`)}
      {chip('star', String(stars), `星星 ${stars}`)}
    </View>
  )
}

/* ── 拼图：3×2 从章节插画原位裁切 ───────────────────────────── */
export function PuzzleGrid({
  source,
  owned,
  width,
}: {
  source: number
  owned: number
  width: number
}) {
  const { colors } = useTheme()
  const gap = 3
  const cellW = (width - gap * 2) / 3
  const cellH = (cellW * 2) / 3

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`已收集 ${owned} 块，共 6 块`}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap, width }}
    >
      {Array.from({ length: 6 }).map((_, i) => {
        const col = i % 3
        const row = Math.floor(i / 3)
        const has = i < owned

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
              <Image
                source={source}
                resizeMode="stretch"
                style={{
                  position: 'absolute',
                  width: cellW * 3,
                  height: cellH * 2,
                  left: -col * cellW,
                  top: -row * cellH,
                }}
              />
            ) : (
              <Icon name="lock" size={15} color={colors.muted} />
            )}
          </View>
        )
      })}
    </View>
  )
}

/* ── 键盘（自适应容器宽度，保证三列等分）───────────────────── */
export type KeyValue = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '0' | 'delete' | 'ok'
const KEYS: KeyValue[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'delete', '0', 'ok']

export function Keypad({
  onKey,
  canConfirm,
  disabled,
}: {
  onKey: (k: KeyValue) => void
  canConfirm: boolean
  disabled?: boolean
}) {
  const { colors } = useTheme()
  const [w, setW] = useState(0)
  const gap = 9
  const keyW = w > 0 ? (w - gap * 2) / 3 : 0

  return (
    <View
      accessibilityRole="group"
      accessibilityLabel="数字键盘"
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}
    >
      {KEYS.map((k) => {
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
              width: keyW || 0,
              minHeight: TOUCH.key,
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
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center' },
})
