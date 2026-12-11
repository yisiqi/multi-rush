/**
 * 布局常量 —— 从设计系统的 CSS 里提炼出来的数值。
 * 设计稿的断点：<600 单列手机 / 600–959 平板 / ≥960 宽屏
 */
import { Dimensions } from 'react-native'

export const SPACING = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  xxl: 30,
} as const

export const RADIUS = {
  sm: 7,
  md: 13,
  lg: 20,
  xl: 25,
  pill: 999,
} as const

export const FONT = {
  /** 数字用：iOS 有 Avenir Next，Android 退回系统字体 */
  number: 'AvenirNext-Bold',
  weight: {
    regular: '500' as const,
    medium: '600' as const,
    bold: '700' as const,
    heavy: '800' as const,
  },
  size: {
    tiny: 10,
    small: 12,
    body: 14,
    label: 13,
    title: 20,
    heading: 26,
    display: 44,
    equation: 62,
  },
} as const

/** 触控区最小尺寸（设计约定 44pt） */
export const TOUCH = { min: 44, key: 64 }

export type Breakpoint = 'phone' | 'tablet' | 'wide'

export function breakpointFor(width: number): Breakpoint {
  if (width < 600) return 'phone'
  if (width < 960) return 'tablet'
  return 'wide'
}

export function useBreakpoint(): Breakpoint {
  const { width } = Dimensions.get('window')
  return breakpointFor(width)
}

/** 设计稿里的响应式字号：clamp(min, vw, max) */
export function clamp(min: number, pref: number, max: number) {
  return Math.max(min, Math.min(max, pref))
}
