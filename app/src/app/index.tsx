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
import { Redirect, router, useFocusEffect } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { config as G, rules as R } from '../../../config/gameplay'
import { CHAPTERS } from '../core/difficulty'
import { Save } from '../core/storage'
import { Profiles, useProfiles } from '../core/profiles'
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

  const { profiles, activeId } = useProfiles()
  const activeProfile = profiles.find((p) => p.id === activeId) ?? null
  const [, setTick] = useState(0)
  const [levelChapter, setLevelChapter] = useState<number | null>(null)
  const [mapWorld, setMapWorld] = useState<number | null>(null)
  const [themeOpen, setThemeOpen] = useState(false)
  const [toast, setToast] = useState('')
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // 从答题 / 收集册返回时重新读存档
  useFocusEffect(
    useCallback(() => {
      setMapWorld(null)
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
  const currentWorld = CHAPTERS[cur - 1].worldId
  const worldId = Math.min(mapWorld ?? currentWorld, currentWorld)
  const world = G.board.worlds[worldId - 1]
  const curLevel = Save.currentLevel(cur)
  const pieces = Save.totalPieces()

  const landscape = width > height
  /** 手机横屏：屏幕太矮，只能左右分栏压缩 */
  const shortLandscape = landscape && height < 620
  /** 平板 / 桌面横屏：空间充裕，用「大地图 + 右侧操作栏」把画面铺满 */
  const wideLandscape = landscape && !shortLandscape
  const isPhone = width < 600
  const compact = height < 620
  const titleSize = wideLandscape ? 68 : isPhone ? (compact ? 30 : 40) : width < 960 ? 54 : 64

  /**
   * 竖向布局：地图按 620×730 等比缩放，预留 HUD / 标题 / 底部入口高度。
   * 横屏：地图在左、标题与按钮在右，避免把主按钮挤到屏幕外。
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
  /** 横屏可用高度：去掉安全区、HUD 与上下留白 */
  const landscapeMapH = Math.max(240, height - insets.top - insets.bottom - 76)
  const mapW = wideLandscape
    ? Math.min(landscapeMapH / MAP_RATIO, width * 0.54, 760)
    : shortLandscape
      ? Math.min(width * 0.56, landscapeMapH / MAP_RATIO, 740)
      : isPhone
        ? Math.min(width, verticalMapH / MAP_RATIO)
        : Math.min(width - 24, verticalMapH / MAP_RATIO, 740)
  const mapH = mapW * MAP_RATIO
  /** 横屏右侧操作栏宽度：跟着屏幕走，按钮不再固定 300pt */
  const sideW = wideLandscape ? Math.min(460, Math.max(340, width * 0.34)) : undefined
  /** 按钮最大宽度：宽屏铺满右栏，手机横屏略放宽，竖屏保持 300 */
  const controlMaxW = wideLandscape ? '100%' : shortLandscape ? 380 : 300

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
          accessibilityLabel={`存档：${activeProfile?.name ?? ''}，切换存档`}
          onPress={() => router.push('/profiles')}
          style={({ pressed }) => [styles.hudBtn, pressed && styles.hudPressed]}
        >
          <Text style={{ fontSize: 19 }}>{activeProfile?.avatar ?? '🧭'}</Text>
        </Pressable>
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

  const chapterCleared = Save.chapterCleared(cur)
  const progressPanel = wideLandscape ? (
    <View
      pointerEvents="none"
      style={{
        width: '100%',
        gap: 9,
        padding: 14,
        borderRadius: 16,
        backgroundColor: 'rgba(8, 24, 40, 0.55)',
        borderWidth: 1,
        borderColor: 'rgba(86, 142, 143, 0.55)',
      }}
    >
      <Text style={{ fontSize: 11, fontWeight: '800', letterSpacing: 3, color: '#ffe8b3' }}>当前进度</Text>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {Array.from({ length: R.levelsPerChapter }).map((_, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: 8,
              borderRadius: 4,
              backgroundColor: i < chapterCleared ? '#57bc91' : 'rgba(200,221,213,0.28)',
              borderWidth: 1,
              borderColor: i < chapterCleared ? '#8fe0b6' : 'rgba(86,142,143,0.6)',
            }}
          />
        ))}
      </View>
      <Text style={{ fontSize: 14, fontWeight: '800', color: '#ffedc5' }}>
        {CHAPTERS[cur - 1].name} · {chapterCleared} / {R.levelsPerChapter} 幕
      </Text>
      <Text style={{ fontSize: 12, color: '#c8ddd5' }}>{CHAPTERS[cur - 1].poem}</Text>
    </View>
  ) : null

  const title = (
    <View
      style={[
        styles.titleWrap,
        wideLandscape && { alignItems: 'flex-start', paddingTop: 0 },
        { paddingHorizontal: 12 },
      ]}
    >
      <Text style={[styles.kicker, shortLandscape && { fontSize: 9, letterSpacing: 3 }]}>MULTIRUSH</Text>
      <Text style={[styles.title, { fontSize: shortLandscape ? 26 : titleSize, fontFamily: FONT_DISPLAY }]}>
        {worldId >= G.difficulty.division.startWorld ? '乘除竞速赛' : '乘法竞速赛'}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {worldId > 1 ? (
          <Pressable hitSlop={8} style={styles.worldNav} accessibilityRole="button" accessibilityLabel="上一章地图" onPress={() => setMapWorld(worldId - 1)}>
            <Icon name="back" size={14} color="#ffe6be" />
          </Pressable>
        ) : null}
        <View style={styles.subBadge}>
          <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 2, color: '#ffe6be' }}>{world.title}</Text>
        </View>
        {worldId < currentWorld ? (
          <Pressable hitSlop={8} style={styles.worldNav} accessibilityRole="button" accessibilityLabel="下一章地图" onPress={() => setMapWorld(worldId + 1)}>
            <Icon name="arrow" size={14} color="#ffe6be" />
          </Pressable>
        ) : null}
      </View>
    </View>
  )

  const controls = (
    <View
      style={{
        alignItems: 'center',
        gap: 10,
        paddingTop: shortLandscape ? 0 : 6,
        width: wideLandscape ? '100%' : undefined,
      }}
    >
      <Pressable
        onPress={() => startLevel(cur, curLevel)}
        accessibilityRole="button"
        accessibilityLabel={`${pieces ? '继续探险' : '开始探险'}，${CHAPTERS[cur - 1].name}第 ${curLevel} 幕`}
        style={({ pressed }) => [
          styles.expedition,
          wideLandscape && { maxWidth: '100%', minHeight: 76 },
          shortLandscape && { maxWidth: controlMaxW },
          pressed && { transform: [{ translateY: 2 }] },
        ]}
      >
        <View>
          <Text style={[styles.expTitle, { fontFamily: FONT_DISPLAY }]}>{pieces ? '继续探险' : '开始探险'}</Text>
          <Text style={styles.expSub}>
            {CHAPTERS[cur - 1].name} · 第 {curLevel} 幕
          </Text>
        </View>
        <Icon name="arrow" size={24} color="#392e23" />
      </Pressable>

      <View style={{ flexDirection: 'row', gap: 6, width: '100%', maxWidth: controlMaxW }}>
        <Pressable
          onPress={() => router.push('/album')}
          accessibilityRole="button"
          accessibilityLabel="拼图收集册"
          style={({ pressed }) => [styles.dockBtn, wideLandscape && styles.dockBtnWide, pressed && styles.dockPressed]}
        >
          <Icon name="puzzle" size={wideLandscape ? 22 : 19} color="#ffdb96" />
          <Text style={[styles.dockLabel, wideLandscape && { fontSize: 12 }]}>拼图</Text>
        </Pressable>
        <Pressable
          onPress={() => showToast('这个功能还在开发中')}
          accessibilityRole="button"
          accessibilityLabel="错题本，开发中"
          accessibilityState={{ disabled: true }}
          style={({ pressed }) => [styles.dockBtn, wideLandscape && styles.dockBtnWide, pressed && styles.dockPressed]}
        >
          <Icon name="book" size={wideLandscape ? 22 : 19} color="#c8ddd5" />
          <Text style={[styles.dockLabel, wideLandscape && { fontSize: 12 }]}>错题本</Text>
        </Pressable>
        <Pressable
          onPress={() => showToast('这个功能还在开发中')}
          accessibilityRole="button"
          accessibilityLabel="统计，开发中"
          accessibilityState={{ disabled: true }}
          style={({ pressed }) => [styles.dockBtn, wideLandscape && styles.dockBtnWide, pressed && styles.dockPressed]}
        >
          <Icon name="chart" size={wideLandscape ? 22 : 19} color="#c8ddd5" />
          <Text style={[styles.dockLabel, wideLandscape && { fontSize: 12 }]}>统计</Text>
        </Pressable>
      </View>
    </View>
  )

  if (!activeProfile || !Profiles.sessionActive) return <Redirect href="/profiles" />

  return (
    <View style={{ flex: 1, backgroundColor: colors.outer }}>
      <Image
        source={night ? HERO_NIGHT : HERO}
        resizeMode="cover"
        style={{ position: 'absolute', width: '100%', height: '100%' }}
      />

      {/* 竖屏用 ScrollView 兜底极小屏；横屏空间足够，直接固定布局，不允许上下滑动 */}
      {landscape ? (
        <View
          style={{
            flex: 1,
            paddingTop: insets.top + 8,
            paddingBottom: insets.bottom + 12,
            paddingHorizontal: 16,
          }}
        >
          {hud}
          {wideLandscape ? (
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 20 }}>
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                <MapBoard width={mapW} height={mapH} worldId={worldId} onPickChapter={setLevelChapter} />
              </View>
              <View style={{ width: sideW, alignSelf: 'stretch', paddingVertical: 18 }}>
                {title}
                <View style={{ flex: 1, justifyContent: 'center' }}>{progressPanel}</View>
                {controls}
              </View>
            </View>
          ) : (
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 4 }}>
              <View style={{ alignItems: 'center', justifyContent: 'center' }}>
                <MapBoard width={mapW} height={mapH} worldId={worldId} onPickChapter={setLevelChapter} />
              </View>
              <View style={{ flex: 1, justifyContent: 'center', gap: 8 }}>
                {title}
                {controls}
              </View>
            </View>
          )}
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: insets.top + 8,
            paddingBottom: insets.bottom + 12,
            paddingHorizontal: isPhone ? 0 : 12,
          }}
          scrollEnabled={height < 560}
          bounces={false}
          showsVerticalScrollIndicator={false}
        >
          {hud}
          {title}
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8 }}>
            <MapBoard width={mapW} height={mapH} worldId={worldId} bleed={isPhone} onPickChapter={setLevelChapter} />
          </View>
          {controls}
        </ScrollView>
      )}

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
  worldNav: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: '#163950',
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
  dockBtnWide: { minHeight: 62, gap: 4 },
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
