import { useMemo, useState } from 'react'
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { CHAPTERS } from '../core/difficulty'
import { chapterImage, Save } from '../core/storage'
import { useTheme } from '../theme/ThemeProvider'
import { FONT_DISPLAY, Icon, Inventory } from '../components/ui'

/** 地图热点：按设计稿 620 × 730 画板归一化 */
const NODE_POS = [
  { x: 0.2516, y: 0.6521 },
  { x: 0.2016, y: 0.4123 },
  { x: 0.4387, y: 0.3014 },
  { x: 0.7581, y: 0.3671 },
  { x: 0.8032, y: 0.5671 },
  { x: 0.6629, y: 0.7507 },
]

const HERO = require('../../assets/images/hero-day.png')
const HERO_NIGHT = require('../../assets/images/hero-night.png')
const WORLD = require('../../assets/images/world-day.png')
const WORLD_NIGHT = require('../../assets/images/world-night.png')

export default function MapScreen() {
  const { colors, name, mode, setMode } = useTheme()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const [, force] = useState(0)

  const night = name === 'night'
  const bandW = Math.min(width, 740)
  const bandH = height

  const state = useMemo(() => {
    const cur = Save.currentChapter()
    return {
      cur,
      curLevel: Save.currentLevel(cur),
      cleared: Save.chapterCleared(cur),
      coins: Save.data.coins,
      pieces: Save.totalPieces(),
      stars: Save.totalStars(),
    }
    // force 用于读档后刷新
  }, [force]) // eslint-disable-line react-hooks/exhaustive-deps

  const startCurrent = () => {
    router.push({ pathname: '/play', params: { ch: String(state.cur), lv: String(state.curLevel) } })
  }

  const openChapter = (ch: number) => {
    if (!Save.chapterUnlocked(ch)) return
    const lv = Save.currentLevel(ch)
    router.push({ pathname: '/play', params: { ch: String(ch), lv: String(lv) } })
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.outer }}>
      {/* 外景 */}
      <Image
        source={night ? HERO_NIGHT : HERO}
        resizeMode="cover"
        style={{ position: 'absolute', width: '100%', height: '100%' }}
      />

      {/* 地图带：节点按百分比落在同一容器里，缩放时不会错位 */}
      <View
        style={{
          position: 'absolute',
          left: (width - bandW) / 2,
          top: 0,
          width: bandW,
          height: bandH,
          pointerEvents: 'box-none',
        }}
      >
        <Image
          source={night ? WORLD_NIGHT : WORLD}
          resizeMode="stretch"
          style={{ position: 'absolute', width: '100%', height: '100%' }}
        />

        {CHAPTERS.map((c, i) => {
          const unlocked = Save.chapterUnlocked(c.id)
          const isCurrent = c.id === state.cur
          const pos = NODE_POS[i]
          const size = isCurrent ? 68 : 52
          const label = isCurrent
            ? `${Save.chapterCleared(c.id)} / 6 关`
            : unlocked
              ? '已通关'
              : '未解锁'

          return (
            <Pressable
              key={c.id}
              onPress={() => openChapter(c.id)}
              disabled={!unlocked}
              accessibilityRole="button"
              accessibilityLabel={`${c.name}，${label}`}
              accessibilityState={{ disabled: !unlocked }}
              style={{
                position: 'absolute',
                left: pos.x * bandW - 48,
                top: pos.y * bandH - size * 0.39,
                width: 96,
                alignItems: 'center',
                opacity: unlocked ? 1 : 0.92,
              }}
            >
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

              <View style={[styles.label, isCurrent && styles.labelCurrent]}>
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '700',
                    color: isCurrent ? '#442d20' : '#fff6de',
                  }}
                  numberOfLines={1}
                >
                  {c.name}
                </Text>
              </View>
              {isCurrent ? (
                <View style={styles.subLabel}>
                  <Text style={{ fontSize: 9, fontWeight: '700', color: '#fff6de' }}>{label}</Text>
                </View>
              ) : null}
            </Pressable>
          )
        })}
      </View>

      {/* 标题 */}
      <View
        style={{
          position: 'absolute',
          top: insets.top + 54,
          left: 0,
          right: 0,
          alignItems: 'center',
          pointerEvents: 'none',
        }}
      >
        <Text style={styles.kicker}>MULTIRUSH</Text>
        <Text style={[styles.title, { fontFamily: FONT_DISPLAY }]}>乘法竞速赛</Text>
        <View style={styles.subBadge}>
          <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 2, color: '#ffe6be' }}>
            藏宝群岛
          </Text>
        </View>
      </View>

      {/* 左上资源条 */}
      <View style={{ position: 'absolute', top: insets.top + 10, left: 12 }}>
        <Inventory coins={state.coins} pieces={state.pieces} stars={state.stars} />
      </View>

      {/* 右上主题 / 声音 */}
      <View style={{ position: 'absolute', top: insets.top + 10, right: 12, flexDirection: 'row', gap: 6 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={night ? '切到日间' : '切到夜间'}
          onPress={() => setMode(night ? 'day' : 'night')}
          style={styles.hudBtn}
        >
          <Icon name={night ? 'moon' : 'sun'} size={18} color="#ffedc5" />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mode === 'auto' ? '跟随系统外观' : '跟随系统外观'}
          onPress={() => setMode('auto')}
          style={styles.hudBtn}
        >
          <Icon name="spark" size={18} color="#ffedc5" />
        </Pressable>
      </View>

      {/* 底部：继续探险 + 记录入口 */}
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: insets.bottom + 12,
          alignItems: 'center',
          gap: 10,
          paddingHorizontal: 16,
        }}
      >
        <Pressable
          onPress={startCurrent}
          accessibilityRole="button"
          accessibilityLabel={`继续探险，第 ${state.curLevel} 关`}
          style={({ pressed }) => [styles.expedition, pressed && { transform: [{ translateY: 2 }] }]}
        >
          <View>
            <Text style={[styles.expTitle, { fontFamily: FONT_DISPLAY }]}>
              {state.pieces ? '继续探险' : '开始探险'}
            </Text>
            <Text style={styles.expSub}>
              {CHAPTERS[state.cur - 1].name} · 第 {state.curLevel} 关
            </Text>
          </View>
          <Icon name="arrow" size={24} color="#392e23" />
        </Pressable>

        <View style={{ flexDirection: 'row', gap: 6, width: '100%', maxWidth: 300 }}>
          {(
            [
              { icon: 'puzzle', label: '拼图' },
              { icon: 'book', label: '错题本' },
              { icon: 'chart', label: '统计' },
            ] as const
          ).map((it) => (
            <View key={it.label} style={styles.dockBtn}>
              <Icon name={it.icon} size={18} color="#ffedc5" />
              <Text style={{ fontSize: 10, fontWeight: '700', color: '#ffedc5' }}>{it.label}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  kicker: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 4,
    color: '#ffe8b3',
    marginBottom: 2,
    textShadowColor: '#0c273f',
    textShadowRadius: 8,
    textShadowOffset: { width: 0, height: 2 },
  },
  title: {
    fontSize: 40,
    fontWeight: '800',
    letterSpacing: -1,
    color: '#ffdf9d',
    textShadowColor: '#633f32',
    textShadowRadius: 10,
    textShadowOffset: { width: 0, height: 2 },
  },
  subBadge: {
    marginTop: 4,
    paddingHorizontal: 16,
    paddingVertical: 3,
    borderRadius: 16,
    backgroundColor: '#163950',
    borderWidth: 1,
    borderColor: '#d6bb84',
  },
  seal: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#15374b',
    borderWidth: 1,
    borderColor: '#b9a97a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    marginTop: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#163643',
  },
  labelCurrent: { backgroundColor: '#ffdc94' },
  subLabel: {
    marginTop: 1,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: '#163643',
  },
  hudBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#153f4e',
    borderWidth: 1,
    borderColor: '#568e8f',
    shadowColor: '#102e3b',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 3 },
  },
  expedition: {
    width: '100%',
    maxWidth: 300,
    minHeight: 56,
    paddingHorizontal: 16,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffcb79',
    borderWidth: 1,
    borderColor: '#ffedba',
    shadowColor: '#a96d47',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  expTitle: { fontSize: 20, fontWeight: '800', color: '#392e23', lineHeight: 24 },
  expSub: { fontSize: 11, fontWeight: '600', color: '#392e23', marginTop: 2 },
  dockBtn: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: 11,
    backgroundColor: '#153f4e',
    borderWidth: 1,
    borderColor: '#568e8f',
  },
})
