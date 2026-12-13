/**
 * 藏宝地图 —— 六节航标按设计稿 620×730 归一化定位。
 * 底图与航标放在同一个等比容器里，任何视口缩放下都不会错位。
 */
import { Image, Pressable, StyleSheet, Text, View } from 'react-native'

import { rules as R } from '../../../config/gameplay'
import { CHAPTERS } from '../core/difficulty'
import { chapterImage, Save } from '../core/storage'
import { useTheme } from '../theme/ThemeProvider'
import { Icon } from './ui'

/** 设计稿热点（620×730 画板归一化） */
export const NODE_POS = [
  { x: 0.2516, y: 0.6521 },
  { x: 0.2016, y: 0.4123 },
  { x: 0.4387, y: 0.3014 },
  { x: 0.7581, y: 0.3671 },
  { x: 0.8032, y: 0.5671 },
  { x: 0.6629, y: 0.7507 },
]

export const MAP_RATIO = 730 / 620

const WORLD = require('../../assets/images/world-day.png')
const WORLD_NIGHT = require('../../assets/images/world-night.png')

export function MapBoard({
  width,
  height,
  bleed,
  worldId,
  onPickChapter,
}: {
  width: number
  height: number
  /** 手机竖屏铺满边到边，其余情况圆角卡片 */
  bleed?: boolean
  worldId: number
  onPickChapter: (ch: number) => void
}) {
  const { colors, name } = useTheme()
  const night = name === 'night'
  const cur = Save.currentChapter()

  const medallion = Math.max(46, Math.min(79, width * 0.08))
  const currentMedallion = Math.max(64, Math.min(106, width * 0.105))
  const nodeW = Math.max(86, width * (width < 600 ? 0.3 : 0.26))

  return (
    <View
      style={{
        width,
        height,
        borderRadius: bleed ? 0 : 25,
        borderWidth: bleed ? 0 : 1,
        borderColor: colors.frame,
        overflow: 'hidden',
        backgroundColor: '#102b3d',
        shadowColor: '#081e2e',
        shadowOpacity: bleed ? 0 : 0.45,
        shadowRadius: bleed ? 0 : 30,
        shadowOffset: { width: 0, height: 12 },
        elevation: bleed ? 0 : 8,
      }}
    >
      <Image
        source={night ? WORLD_NIGHT : WORLD}
        resizeMode="stretch"
        style={{ position: 'absolute', width: '100%', height: '100%' }}
      />

      {CHAPTERS.filter(c => c.worldId === worldId).map((c, i) => {
        const unlocked = Save.chapterUnlocked(c.id)
        const isCurrent = c.id === cur
        const cleared = Save.chapterCleared(c.id)
        const chapterStars = Save.chapterStars(c.id)
        const pos = NODE_POS[i]
        const size = isCurrent ? currentMedallion : medallion
        const label = isCurrent ? `${cleared} / ${R.levelsPerChapter} 幕` : `${chapterStars} ★`

        return (
          <Pressable
            key={c.id}
            onPress={() => onPickChapter(c.id)}
            disabled={!unlocked}
            accessibilityRole="button"
            accessibilityLabel={`${c.name}，${isCurrent ? `${cleared} / ${R.levelsPerChapter} 幕` : unlocked ? '已通关' : '未解锁'}`}
            accessibilityState={{ disabled: !unlocked }}
            style={{
              position: 'absolute',
              left: pos.x * width - nodeW / 2,
              top: pos.y * height - size * 0.39,
              width: nodeW,
              alignItems: 'center',
              opacity: unlocked ? 1 : 0.9,
            }}
          >
            {({ pressed }) => (
              <View style={{ alignItems: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] }}>
                <View
                  style={{
                    width: size,
                    height: size,
                    borderRadius: isCurrent ? size / 2 : 12,
                    overflow: 'hidden',
                    borderWidth: 2,
                    borderColor: isCurrent ? '#ffe6aa' : '#bcba8c',
                    backgroundColor: '#153647',
                    shadowColor: isCurrent ? '#ffe184' : '#112631',
                    shadowOpacity: isCurrent ? 0.8 : 0.5,
                    shadowRadius: isCurrent ? 14 : 6,
                    shadowOffset: { width: 0, height: 3 },
                    elevation: 5,
                  }}
                >
                  {isCurrent ? (
                    <View
                      style={{
                        width: '100%',
                        height: '100%',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: '#0f2b3a',
                      }}
                    >
                      <Icon name="compass" size={size * 0.86} color="#ffdf9d" />
                    </View>
                  ) : (
                    <Image
                      source={chapterImage(c.id)}
                      resizeMode="cover"
                      style={{ width: '100%', height: '100%', opacity: unlocked ? 1 : 0.55 }}
                    />
                  )}
                  {!unlocked ? (
                    <View style={styles.seal}>
                      <Icon name="lock" size={10} color="#ffeac5" />
                    </View>
                  ) : null}
                </View>

                <View style={[styles.label, { maxWidth: nodeW - 8 }, isCurrent && styles.labelCurrent]}>
                  <Text
                    style={{ fontSize: 11, fontWeight: '700', color: isCurrent ? '#442d20' : '#fff6de' }}
                    numberOfLines={1}
                  >
                    {c.name}
                  </Text>
                </View>
                {isCurrent || unlocked ? (
                  <View
                    style={[
                      styles.subLabel,
                      { maxWidth: nodeW - 8 },
                      isCurrent && { backgroundColor: '#ffdc94' },
                    ]}
                  >
                    <Text style={{ fontSize: 9, fontWeight: '700', color: isCurrent ? '#4b3222' : '#fff6de' }}>
                      {label}
                    </Text>
                  </View>
                ) : null}
              </View>
            )}
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  seal: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#15374b',
    borderWidth: 1,
    borderColor: '#b9a97a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    marginTop: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 7,
    backgroundColor: '#163643',
  },
  labelCurrent: { backgroundColor: '#ffdc94' },
  subLabel: {
    marginTop: 1,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 7,
    backgroundColor: '#163643',
  },
})
