import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { CHAPTERS } from '../core/difficulty'
import { Save } from '../core/storage'
import { SFX } from '../core/audio'
import { Hapt } from '../core/haptics'
import { useTheme } from '../theme/ThemeProvider'
import { FONT_DISPLAY, Icon, Inventory } from '../components/ui'
import { LevelSheet } from '../components/level-sheet'
import { ThemeSheet } from '../components/theme-sheet'
import { MAP_RATIO, MapBoard } from '../components/map-board'

const HERO = require('../../assets/images/hero-day.png')
const HERO_NIGHT = require('../../assets/images/hero-night.png')

export default function MapScreen() {
  const { colors, name } = useTheme()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()

  const [, setTick] = useState(0)
  const [levelChapter, setLevelChapter] = useState<number | null>(null)
  const [themeOpen, setThemeOpen] = useState(false)
  const [toast, setToast] = useState('')
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // 从答题 / 收集册返回时重新读存档
  useFocusEffect(
    useCallback(() => {
      setTick((t) => t + 1)
    }, []),
  )

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current)
    },
    [],
  )

  const showToast = (message: string) => {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 1700)
  }

  const night = name === 'night'
  const soundOn = Save.data.settings.sound !== false
  const cur = Save.currentChapter()
  const curLevel = Save.currentLevel(cur)
  const pieces = Save.totalPieces()

  const isPhone = width < 600
  const shortLandscape = width > height && height < 620
  const compact = height < 620
  const titleSize = isPhone ? (compact ? 30 : 40) : width < 960 ? 54 : 64

  /**
   * 竖向布局：地图按 620×730 等比缩放，预留 HUD / 标题 / 底部入口高度。
   * 短横屏：地图在左、标题与按钮在右，避免把主按钮挤到屏幕外。
   */
  const reserve =
    insets.top +
    insets.bottom +
    8 +
    44 + // HUD
    8 +
    (titleSize * 1.25 + 64) + // 标题块
    16 +
    57 + // 继续探险
    10 +
    46 + // 收集入口
    12
  const verticalMapH = Math.max(220, height - reserve)
  const columnMapH = Math.max(220, height - insets.top - insets.bottom - 76)
  const mapW = shortLandscape
    ? Math.min(width * 0.56, columnMapH / MAP_RATIO, 740)
    : isPhone
      ? Math.min(width, verticalMapH / MAP_RATIO)
      : Math.min(width - 24, verticalMapH / MAP_RATIO, 740)
  const mapH = mapW * MAP_RATIO

  const startLevel = (ch: number, lv: number) => {
    SFX.play(SFX.ID.TAP, { vol: 0.32, throttle: 60 })
    router.push({ pathname: '/play', params: { ch: String(ch), lv: String(lv) } })
  }

  const toggleSound = () => {
    const next = !soundOn
    Save.patchSettings({ sound: next })
    SFX.setEnabled(next)
    if (next) SFX.play(SFX.ID.TAP, { vol: 0.32 })
    setTick((t) => t + 1)
    showToast(next ? '声音已开启' : '声音已关闭')
  }

  const hud = (
    <View style={[styles.hud, isPhone && { paddingHorizontal: 12 }]}>
      <Inventory coins={Save.data.coins} pieces={pieces} stars={Save.totalStars()} />
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={soundOn ? '关闭声音' : '开启声音'}
          accessibilityState={{ selected: soundOn }}
          onPress={toggleSound}
          style={({ pressed }) => [styles.hudBtn, pressed && styles.hudPressed]}
        >
          <Icon name={soundOn ? 'sound' : 'mute'} size={18} color="#ffedc5" />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="外观设置"
          onPress={() => setThemeOpen(true)}
          style={({ pressed }) => [styles.hudBtn, pressed && styles.hudPressed]}
        >
          <Icon name={night ? 'moon' : 'sun'} size={18} color="#ffedc5" />
        </Pressable>
      </View>
    </View>
  )

  const title = (
    <View style={[styles.titleWrap, { paddingHorizontal: 12 }]} pointerEvents="none">
      <Text style={[styles.kicker, shortLandscape && { fontSize: 9, letterSpacing: 3 }]}>MULTIRUSH</Text>
      <Text style={[styles.title, { fontSize: shortLandscape ? 26 : titleSize, fontFamily: FONT_DISPLAY }]}>
        乘法竞速赛
      </Text>
      <View style={styles.subBadge}>
        <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 2, color: '#ffe6be' }}>藏宝群岛</Text>
      </View>
    </View>
  )

  const controls = (
    <View style={{ alignItems: 'center', gap: 10, paddingTop: shortLandscape ? 0 : 6 }}>
      <Pressable
        onPress={() => startLevel(cur, curLevel)}
        accessibilityRole="button"
        accessibilityLabel={`${pieces ? '继续探险' : '开始探险'}，${CHAPTERS[cur - 1].name}第 ${curLevel} 关`}
        style={({ pressed }) => [styles.expedition, pressed && { transform: [{ translateY: 2 }] }]}
      >
        <View>
          <Text style={[styles.expTitle, { fontFamily: FONT_DISPLAY }]}>{pieces ? '继续探险' : '开始探险'}</Text>
          <Text style={styles.expSub}>
            {CHAPTERS[cur - 1].name} · 第 {curLevel} 关
          </Text>
        </View>
        <Icon name="arrow" size={24} color="#392e23" />
      </Pressable>

      <View style={{ flexDirection: 'row', gap: 6, width: '100%', maxWidth: 300 }}>
        <Pressable
          onPress={() => router.push('/album')}
          accessibilityRole="button"
          accessibilityLabel="拼图收集册"
          style={({ pressed }) => [styles.dockBtn, pressed && styles.dockPressed]}
        >
          <Icon name="puzzle" size={19} color="#ffdb96" />
          <Text style={styles.dockLabel}>拼图</Text>
        </Pressable>
        <Pressable
          onPress={() => showToast('这个功能还在开发中')}
          accessibilityRole="button"
          accessibilityLabel="错题本，开发中"
          accessibilityState={{ disabled: true }}
          style={({ pressed }) => [styles.dockBtn, pressed && styles.dockPressed]}
        >
          <Icon name="book" size={19} color="#c8ddd5" />
          <Text style={styles.dockLabel}>错题本</Text>
        </Pressable>
        <Pressable
          onPress={() => showToast('这个功能还在开发中')}
          accessibilityRole="button"
          accessibilityLabel="统计，开发中"
          accessibilityState={{ disabled: true }}
          style={({ pressed }) => [styles.dockBtn, pressed && styles.dockPressed]}
        >
          <Icon name="chart" size={19} color="#c8ddd5" />
          <Text style={styles.dockLabel}>统计</Text>
        </Pressable>
      </View>
    </View>
  )

  return (
    <View style={{ flex: 1, backgroundColor: colors.outer }}>
      <Image
        source={night ? HERO_NIGHT : HERO}
        resizeMode="cover"
        style={{ position: 'absolute', width: '100%', height: '100%' }}
      />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 12,
          paddingHorizontal: isPhone && !shortLandscape ? 0 : 12,
        }}
        showsVerticalScrollIndicator={false}
      >
        {hud}

        {shortLandscape ? (
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 4 }}>
            <View style={{ alignItems: 'center', justifyContent: 'center' }}>
              <MapBoard width={mapW} height={mapH} onPickChapter={setLevelChapter} />
            </View>
            <View style={{ flex: 1, justifyContent: 'center', gap: 8 }}>
              {title}
              {controls}
            </View>
          </View>
        ) : (
          <>
            {title}
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8 }}>
              <MapBoard
                width={mapW}
                height={mapH}
                bleed={isPhone}
                onPickChapter={setLevelChapter}
              />
            </View>
            {controls}
          </>
        )}
      </ScrollView>

      {toast ? (
        <View pointerEvents="none" style={[styles.toast, { bottom: insets.bottom + 130 }]}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: '#fffdf6' }}>{toast}</Text>
        </View>
      ) : null}

      <LevelSheet
        visible={levelChapter != null}
        chapterId={levelChapter ?? cur}
        onClose={() => setLevelChapter(null)}
        onStart={(lv) => {
          const ch = levelChapter ?? cur
          setLevelChapter(null)
          Hapt.confirm()
          startLevel(ch, lv)
        }}
      />

      <ThemeSheet
        visible={themeOpen}
        onClose={() => {
          setThemeOpen(false)
          setTick((t) => t + 1)
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  hud: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  hudBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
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
  hudPressed: { transform: [{ translateY: 2 }], shadowOffset: { width: 0, height: 1 } },
  titleWrap: { alignItems: 'center', paddingTop: 10, paddingBottom: 2 },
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
  expedition: {
    width: '100%',
    maxWidth: 300,
    minHeight: 57,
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
  expTitle: { fontSize: 21, fontWeight: '800', color: '#392e23', lineHeight: 25 },
  expSub: { fontSize: 12, fontWeight: '600', color: '#392e23', marginTop: 3 },
  dockBtn: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: 12,
    backgroundColor: '#153f4e',
    borderWidth: 1,
    borderColor: '#568e8f',
    shadowColor: '#102e3b',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 3 },
  },
  dockPressed: { transform: [{ translateY: 2 }], shadowOffset: { width: 0, height: 1 } },
  dockLabel: { fontSize: 11, fontWeight: '700', color: '#ffedc5' },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: '#172f39',
  },
})