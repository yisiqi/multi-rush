/**
 * 主题 —— 日间 / 夜间 / 跟随系统。
 * 设计 token 由 CSS 抽取，夜间是日间的部分覆盖，这里做合并。
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { useColorScheme } from 'react-native'
import { dayColors, nightColors } from './colors'
import type { ThemeMode } from '../core/types'
import { Save } from '../core/storage'

/** 日间 token 的键集；值是 string，夜间覆盖后类型仍然成立 */
export type ColorTokens = Record<keyof typeof dayColors, string>
export type ThemeName = 'day' | 'night'

interface ThemeValue {
  name: ThemeName
  colors: ColorTokens
  mode: ThemeMode
  setMode: (mode: ThemeMode) => void
}

const merged: Record<ThemeName, ColorTokens> = {
  day: dayColors as ColorTokens,
  night: { ...dayColors, ...nightColors } as ColorTokens,
}

const ThemeContext = createContext<ThemeValue>({
  name: 'day',
  colors: merged.day,
  mode: 'auto',
  setMode: () => {},
})

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme()
  // 根布局已确保 Save 读完才挂载，这里可以直接取初始值，不需要 effect 同步
  const [mode, setModeState] = useState<ThemeMode>(() => Save.data.settings.theme ?? 'auto')

  const name: ThemeName = mode === 'auto' ? (system === 'dark' ? 'night' : 'day') : mode

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next)
    Save.patchSettings({ theme: next })
  }, [])

  const value = useMemo<ThemeValue>(
    () => ({ name, colors: merged[name], mode, setMode }),
    [name, mode, setMode],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeValue {
  return useContext(ThemeContext)
}
