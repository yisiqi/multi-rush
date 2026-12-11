/**
 * 「减少动态效果」——原生走 AccessibilityInfo，Web 走 matchMedia。
 * 动效组件统一读这个 hook，开启后直接切到结果状态。
 */
import { useEffect, useState } from 'react'
import { AccessibilityInfo } from 'react-native'

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    let alive = true
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (alive) setReduced(v)
      })
      .catch(() => {})
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => {
      if (alive) setReduced(v)
    })
    return () => {
      alive = false
      sub?.remove?.()
    }
  }, [])

  return reduced
}