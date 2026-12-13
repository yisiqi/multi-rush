import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react'
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { config as G, rules as R } from '../../../config/gameplay'
import { chapterImage, chapterOf, Save } from '../core/storage'
import { Run } from '../core/run'
import { CHAPTERS } from '../core/difficulty'
import { SFX } from '../core/audio'
import { Hapt } from '../core/haptics'
import { useTheme } from '../theme/ThemeProvider'
import { useReducedMotion } from '../theme/useReducedMotion'
import {
  Button,
  FONT_DISPLAY,
  Icon,
  Panel,
  PUZZLE_GAP,
  PuzzleGrid,
  StarRow,
  puzzleCellSize,
} from '../components/ui'
import { PuzzleFly, type PuzzleFlySpec } from '../components/puzzle-fly'

export default function ResultScreen() {
  const { colors, name } = useTheme()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const params = useLocalSearchParams<{ ch?: string; lv?: string }>()

  const result = Run.last
  const chId = Number(params.ch) || Save.currentChapter()
  const lvId = Math.min(R.levelsPerChapter, Math.max(1, Number(params.lv) || 1))
  const chapter = chapterOf(chId)
  const owned = Save.chapterCleared(chId)
  const success = !!result?.success
  const first = !!result?.first
  const fullPerfect = result?.stars === R.maxStars

  const [revealed, setRevealed] = useState(!(success && first))
  const [fly, setFly] = useState<PuzzleFlySpec | null>(null)
  const soundPlayed = useRef(false)
  const rewardHeadRef = useRef<ComponentRef<typeof View>>(null)
  const gridRef = useRef<ComponentRef<typeof View>>(null)
  const reduced = useReducedMotion()

  const landscape = width > height
  const wide = width >= 600
  /** 平板 / 桌面横屏：结算也撑满屏幕，别缩在角落 */
  const roomy = wide && landscape && width >= 900 && height >= 560
  const panelW = Math.min(width - (roomy ? 44 : 20), roomy ? 1180 : 827)
  const gridWidth = roomy
    ? Math.min(panelW * 0.46 - 56, 470)
    : wide
      ? panelW * 0.42
      : Math.min(panelW - 28, 350)

  useEffect(() => {
    if (!success) return
    if (!soundPlayed.current) {
      soundPlayed.current = true
      const stars = result?.stars ?? 0
      SFX.play(SFX.ID.LEVEL_CLEAR, { vol: 0.46 })
      Hapt.reward()
      const timers = Array.from({ length: stars }, (_, i) => {
        if (i === R.regularMaxStars) {
          return setTimeout(() => {
            SFX.play(SFX.ID.CROWN, { vol: 0.75 })
            Hapt.reward()
          }, 440)
        }
        return setTimeout(() => SFX.play(SFX.ID.STAR, { vol: 0.42, rate: 1 + i * 0.12 }), 85 + i * 130)
      })
      return () => timers.forEach(clearTimeout)
    }
  }, [success, result?.stars])

  /** 首通：量出奖励标题与目标格的窗口坐标，交给 PuzzleFly 起飞 */
  const launchFly = useCallback(() => {
    const head = rewardHeadRef.current
    const grid = gridRef.current
    const settle = () => setRevealed(true)

    if (!head || !grid) {
      settle()
      return
    }

    const index = Math.max(0, Math.min(R.piecesPerChapter - 1, owned - 1))
    const { cellW, cellH } = puzzleCellSize(gridWidth)
    const col = index % G.puzzle.columns
    const row = Math.floor(index / G.puzzle.columns)

    head.measureInWindow((hx, hy) => {
      grid.measureInWindow((gx, gy) => {
        SFX.play(SFX.ID.PUZZLE_FLY, { vol: 0.55 })
        Hapt.reward()
        setFly({
          fromX: hx,
          fromY: hy,
          toX: gx + col * (cellW + PUZZLE_GAP),
          toY: gy + row * (cellH + PUZZLE_GAP),
          index,
          gridWidth,
        })
      })
    })
  }, [gridWidth, owned])

  useEffect(() => {
    if (!(success && first)) return
    // 等结算面板铺完、星级入场动画起势后再飞，时序与 Web 版一致
    const timer = setTimeout(() => {
      if (reduced) {
        SFX.play(SFX.ID.PUZZLE_FLY, { vol: 0.55 })
        Hapt.reward()
        setRevealed(true)
        return
      }
      launchFly()
    }, fullPerfect ? 1040 : 520)
    return () => clearTimeout(timer)
  }, [success, first, fullPerfect, reduced, launchFly])

  /** 碎片落位：显示插画格，集齐时再补一段解锁反馈 */
  const finishFly = useCallback(() => {
    setFly(null)
    setRevealed(true)
    Hapt.confirm()
  }, [])

  useEffect(() => {
    if (!(success && first && revealed)) return
    if (Save.chapterCleared(chId) < R.piecesPerChapter) return
    const timer = setTimeout(() => {
      SFX.play(SFX.ID.PUZZLE_DONE, { vol: 0.66 })
      Hapt.reward()
    }, 320)
    return () => clearTimeout(timer)
  }, [success, first, revealed, chId])

  if (!result) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.outer }}>
        <Text style={{ color: '#ffedc5' }}>没有可显示的结算</Text>
        <Button label="返回地图" onPress={() => router.replace('/')} style={{ marginTop: 16 }} />
      </View>
    )
  }

  const shownOwned = success && first && !revealed ? Math.max(0, owned - 1) : owned
  const chapterComplete = success && owned >= R.piecesPerChapter

  const statPairs: [string, string][] = success ? [
    [String(result.score), '金币积分'],
    [result.bestCombo ? `×${result.bestCombo}` : '—', '最高连击'],
    [String(result.answerCoins), '答题金币'],
    [`+${result.comboCoins}`, '连击加成'],
  ] : [
    [`${result.correct} / ${result.count}`, '答对 / 已挑战'],
    [`${(result.time / 1000).toFixed(2)} s`, '累计用时'],
    [`${(result.average / 1000).toFixed(2)} s`, '平均每题'],
    [result.fastest ? `${(result.fastest / 1000).toFixed(2)} s` : '—', '最快一题'],
  ]

  const goHome = () => router.replace('/')
  const retry = () => router.replace({ pathname: '/play', params: { ch: String(chId), lv: String(lvId) } })
  const next = () => {
    if (lvId < R.levelsPerChapter) router.replace({ pathname: '/play', params: { ch: String(chId), lv: String(lvId + 1) } })
    else goHome()
  }

  const copy = (
    <View style={{ flex: wide ? 1.08 : undefined, padding: roomy ? 36 : wide ? 22 : 14, justifyContent: 'center' }}>
      {success ? (
        <StarRow stars={result.stars} size={roomy ? 74 : wide ? 46 : 40} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="route" size={16} color={colors.teal} />
          <Text style={{ fontSize: 12, fontWeight: '700', letterSpacing: 1, color: colors.teal }}>闯关回顾</Text>
        </View>
      )}

      <Text
        style={[
          styles.title,
          { color: colors.text, fontFamily: FONT_DISPLAY, fontSize: roomy ? 54 : wide ? 34 : 26 },
        ]}
      >
        {success ? '闯关成功！' : result.byTimeout ? '时间到了' : '再试一次'}
      </Text>
      <Text style={{ fontSize: 13, color: colors.muted, marginTop: 4 }}>
        {success
          ? fullPerfect
            ? '全幕极致，拿下第四颗星！'
            : result.stars === R.regularMaxStars
              ? '拿下三星！全幕极致可得第四颗星。'
              : `三星需要 ${result.threeStarTarget} 金币积分。`
          : result.byTimeout
            ? '这题还没确认，看看答案再试一次。'
            : '离通关又近了一步，看看这道题。'}
      </Text>

      {/* 统计 */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: roomy ? 10 : 7, marginTop: roomy ? 20 : 14 }}>
        {statPairs.map(([v, l]) => (
          <View
            key={l}
            style={{
              flexGrow: 1,
              flexBasis: '46%',
              minWidth: roomy ? 170 : 110,
              padding: roomy ? 17 : 9,
              borderRadius: roomy ? 12 : 9,
              backgroundColor: colors.inset,
            }}
          >
            <Text
              style={{ fontSize: roomy ? 34 : 21, fontWeight: '800', color: colors.text, fontFamily: FONT_DISPLAY }}
            >
              {v}
            </Text>
            <Text style={{ fontSize: roomy ? 13 : 10, fontWeight: '700', color: colors.muted, marginTop: 2 }}>
              {l}
            </Text>
          </View>
        ))}
      </View>

      <View style={{ flexDirection: 'row', gap: 12, marginTop: roomy ? 24 : 16 }}>
        {success ? (
          <>
            <Button
              label="再玩本幕"
              variant="secondary"
              style={{ flex: 1, minHeight: roomy ? 64 : 48 }}
              onPress={retry}
            />
            <Button
              label={lvId < R.levelsPerChapter ? '下一幕' : '返回地图'}
              icon="arrow"
              style={{ flex: 1.2, minHeight: roomy ? 64 : 48 }}
              onPress={next}
            />
          </>
        ) : (
          <>
            <Button
              label="返回地图"
              variant="secondary"
              style={{ flex: 1, minHeight: roomy ? 64 : 48 }}
              onPress={goHome}
            />
            <Button
              label="再来一次"
              icon="arrow"
              style={{ flex: 1.2, minHeight: roomy ? 64 : 48 }}
              onPress={retry}
            />
          </>
        )}
      </View>
    </View>
  )

  const reward = success ? (
    <View
      style={{
        flex: wide ? 1 : undefined,
        padding: roomy ? 32 : wide ? 20 : 14,
        gap: roomy ? 18 : 8,
        justifyContent: 'center',
        backgroundColor: colors.gameSurface,
        borderLeftWidth: wide ? 1 : 0,
        borderTopWidth: wide ? 0 : 1,
        borderColor: colors.gameLine,
      }}
    >
      <View
        ref={rewardHeadRef}
        collapsable={false}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
      >
        <Text style={{ fontSize: roomy ? 23 : 16, fontWeight: '800', color: colors.text }}>
          {chapter.name}拼图
        </Text>
        <Text style={{ fontSize: roomy ? 15 : 12, fontWeight: '700', color: colors.teal }}>
          {shownOwned} / {R.piecesPerChapter} 块
        </Text>
      </View>
      <View ref={gridRef} collapsable={false}>
        <PuzzleGrid
          source={chapterImage(chId)}
          owned={shownOwned}
          width={gridWidth}
          revealIndex={success && first && revealed ? owned - 1 : undefined}
        />
      </View>
      {chapterComplete ? (
        <View style={styles.completeBanner}>
          <Icon name="puzzle" size={18} color="#442d20" />
          <Text style={{ fontSize: 13, fontWeight: '800', color: '#442d20' }}>藏宝图已集齐</Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
        {result.first ? (
          <View style={[styles.tag, { backgroundColor: '#ffcb79' }]}>
            <Icon name="puzzle" size={14} color={colors.teal} />
            <Text style={{ fontSize: 11, fontWeight: '700', color: colors.accentInk }}>新拼图 +1</Text>
          </View>
        ) : null}
        <View style={[styles.tag, { backgroundColor: '#ffcb79' }]}>
          <Icon name="coin" size={14} color={colors.gold} />
          <Text style={{ fontSize: 11, fontWeight: '700', color: colors.accentInk }}>入账金币 +{result.coins}</Text>
        </View>
        {result.firstClearBonus > 0 ? (
          <View style={[styles.tag, { backgroundColor: colors.inset }]}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>首通 +{result.firstClearBonus}</Text>
          </View>
        ) : null}
        {result.perfectBonus > 0 ? (
          <View style={[styles.tag, { backgroundColor: colors.inset }]}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: colors.gold }}>四星奖励 +{result.perfectBonus}</Text>
          </View>
        ) : null}
      </View>
    </View>
  ) : (
    <View
      style={{
        flex: wide ? 1 : undefined,
        padding: roomy ? 32 : wide ? 20 : 14,
        gap: roomy ? 18 : 8,
        justifyContent: 'center',
        backgroundColor: colors.gameSurface,
        borderLeftWidth: wide ? 1 : 0,
        borderTopWidth: wide ? 0 : 1,
        borderColor: colors.gameLine,
      }}
    >
      <Text style={{ fontSize: roomy ? 21 : 16, fontWeight: '800', color: colors.text }}>这题的正确答案</Text>
      <View
        style={{
          padding: 14,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.gameLine,
          backgroundColor: colors.surface,
        }}
      >
        <Text
          style={{
            fontSize: roomy ? 44 : 28,
            fontWeight: '800',
            color: colors.text,
            fontFamily: FONT_DISPLAY,
          }}
        >
          {result.pair[0]} {result.operation === 'divide' ? '÷' : '×'} {result.pair[1]} = {result.answer}
        </Text>
        <Text style={{ fontSize: 12, color: colors.muted, marginTop: 6 }}>
          {result.byTimeout ? '你的作答：未提交' : `你输入了 ${result.entry ?? '—'}`}
        </Text>
      </View>
    </View>
  )

  return (
    <View style={{ flex: 1, backgroundColor: colors.outer }}>
      <Image
        source={
          name === 'night'
            ? require('../../assets/images/environment-night.png')
            : require('../../assets/images/environment-day.png')
        }
        resizeMode="cover"
        style={{ position: 'absolute', width: '100%', height: '100%', opacity: 0.85 }}
      />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: roomy ? 'center' : 'flex-start',
          paddingTop: insets.top + (roomy ? 4 : 10),
          paddingBottom: insets.bottom + (roomy ? 16 : 24),
          paddingHorizontal: roomy ? 10 : 10,
          alignItems: 'center',
        }}
        scrollEnabled={!roomy}
        bounces={false}
      >
        <View style={{ width: panelW, marginBottom: 10 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="返回地图"
            onPress={goHome}
            style={({ pressed }) => [styles.backBtn, pressed && { transform: [{ translateY: 2 }] }]}
          >
            <Icon name="back" size={20} color="#ffedc5" />
          </Pressable>
        </View>

        <Panel
          style={{
            width: panelW,
            padding: 0,
            overflow: 'hidden',
            flexDirection: wide ? 'row' : 'column',
            backgroundColor: colors.gameBoard,
            borderColor: colors.gameEdge,
          }}
        >
          {copy}
          {reward}
        </Panel>

        <Text style={{ marginTop: 14, fontSize: 11, color: '#8fb3b3' }}>
          {CHAPTERS[chId - 1]?.name} · 第 {lvId} 幕
        </Text>
      </ScrollView>

      {fly ? <PuzzleFly spec={fly} source={chapterImage(chId)} onDone={finishFly} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#153f4e',
    borderWidth: 1,
    borderColor: '#568e8f',
  },
  title: { fontWeight: '800', marginTop: 8, letterSpacing: 0.5 },
  completeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#ffdc94',
    borderWidth: 1,
    borderColor: '#d6a35c',
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
})
