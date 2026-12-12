import { memo, useEffect, useState } from 'react'
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native'

import type { HitFeedback } from '../../../config/gameplay'
import { Icon } from './ui'

type Props = {
  hit: HitFeedback
  reduced: boolean
  compact: boolean
  roomy: boolean
}

/** 以答案框的中心为原点，星芒只向两侧散开，给下一题和数字留出空间。 */
export const HitBurst = memo(function HitBurst({ hit, roomy }: Pick<Props, 'hit' | 'roomy'>) {
  const [time] = useState(() => new Animated.Value(0))
  const double = hit.kind === 'blaze'
  const gold = double || hit.kind === 'perfect'
  const chain = double || hit.kind === 'combo'

  useEffect(() => {
    const animation = Animated.timing(time, {
      toValue: 1, duration: double ? 790 : 600, easing: Easing.linear,
      isInteraction: false, useNativeDriver: Platform.OS !== 'web',
    })
    animation.start()
    return () => animation.stop()
  }, [double, time])

  const ring = (delay: number, color: string) => (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          borderRadius: 16,
          borderWidth: chain ? 3 : 2,
          borderColor: color,
          opacity: time.interpolate({
            inputRange: [delay, delay + 0.06, delay + 0.48], outputRange: [0, 1, 0], extrapolate: 'clamp',
          }),
          transform: [{ scale: time.interpolate({
            inputRange: [delay, delay + 0.48], outputRange: [0.94, chain ? 1.78 : 1.48], extrapolate: 'clamp',
          }) }],
        },
      ]}
    />
  )

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
      {hit.kind !== 'good' && ring(0, hit.accent)}
      {double && ring(0.2, '#ff6939')}
      {Array.from({ length: hit.sparks }, (_, i) => {
        const side = i % 2 ? 1 : -1
        const fraction = Math.floor(i / 2) / (hit.sparks / 2 - 1)
        const angle = (fraction - 0.5) * 1.85
        const delayed = double && i % 4 >= 2
        const start = delayed ? 0.2 : 0
        const length = (roomy ? 1.42 : 1) * (chain ? 78 : 54)
        const x = side * (roomy ? 72 : 50)
        const dx = side * length * Math.cos(angle)
        const dy = length * Math.sin(angle)
        const fly = (from: number, distance: number) => time.interpolate({
          inputRange: [start, start + 0.28, 1],
          outputRange: [from, from + distance * 0.8, from + distance],
          extrapolate: 'clamp',
        })
        const color = i % 4 < 2 ? hit.accent : gold ? '#ff703d' : '#18aeb0'
        const star = gold && i % 4 < 2
        return (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              opacity: time.interpolate({
                inputRange: [start, start + 0.06, start + 0.31, 1],
                outputRange: [0, 1, 0.96, 0], extrapolate: 'clamp',
              }),
              transform: [
                { translateX: fly(x, dx) }, { translateY: fly(dy * 0.22, dy) },
                { rotate: star ? '0deg' : `${side * angle}rad` },
              ],
            }}
          >
            {star ? (
              <Text style={{ color, fontSize: double ? 23 : 17, lineHeight: 25 }}>✦</Text>
            ) : (
              <View style={{ width: chain ? 17 : 7, height: 5, borderRadius: 4, backgroundColor: color }} />
            )}
          </Animated.View>
        )
      })}
    </View>
  )
})

/** 徽章在切题后继续显示，独立于下一题的输入锁。 */
export const HitBadge = memo(function HitBadge({ hit, reduced, compact, roomy }: Props) {
  const [time] = useState(() => new Animated.Value(0))
  const blaze = hit.kind === 'blaze'
  const high = hit.sparks >= 8
  const size = (roomy ? 24 : compact ? 15 : 18) + (blaze ? 2 : high ? 0 : -2)

  useEffect(() => {
    if (reduced) return
    const animation = Animated.timing(time, {
      toValue: 1, duration: hit.duration, easing: Easing.linear,
      useNativeDriver: Platform.OS !== 'web', isInteraction: false,
    })
    animation.start()
    return () => animation.stop()
  }, [time, reduced, hit.duration])

  return (
    <Animated.View
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel={`${hit.title}，加 ${hit.hitCoins} 金币`}
      pointerEvents="none"
      style={[
        styles.badge,
        {
          backgroundColor: hit.background,
          borderColor: hit.accent,
          paddingHorizontal: roomy ? 20 : 10,
          paddingVertical: compact ? 1 : roomy ? 6 : 3,
        },
        !reduced && {
          opacity: time.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 1, 0] }),
          transform: [
            { scale: time.interpolate({
              inputRange: [0, 0.11, 0.21, 0.32, 1],
              outputRange: [0.74, blaze ? 1.17 : high ? 1.12 : 1.04, 0.98, 1.03, 1],
            }) },
            { translateY: time.interpolate({ inputRange: [0, 0.1, 0.74, 1], outputRange: [6, -2, 0, -5] }) },
          ],
        },
      ]}
    >
      <Icon name={hit.icon} size={size + 1} color={hit.ink} />
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: size, fontWeight: '900', color: hit.ink, flexShrink: 1 }}>
        {hit.title}
      </Text>
      <View style={[styles.coins, { backgroundColor: hit.ink }]}>
        <Icon name="coin" size={size - 2} color={hit.background} />
        <Text style={{ fontSize: size - 2, fontWeight: '900', color: hit.background }}>+{hit.hitCoins}</Text>
      </View>
    </Animated.View>
  )
})

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  badge: {
    flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '94%',
    borderRadius: 15, borderWidth: 2,
  },
  coins: {
    flexDirection: 'row', alignItems: 'center', gap: 2,
    paddingHorizontal: 6, paddingVertical: 1, borderRadius: 9,
  },
})
