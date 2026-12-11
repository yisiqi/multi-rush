import { useEffect, useRef, useState } from 'react'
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

import { chapterOf, Save } from '../core/storage'
import { generateQuestions, LEVELS, starsFor } from '../core/difficulty'
import { SFX } from '../core/audio'
import { Run } from '../core/run'
import type { Attempt, RunResult } from '../core/types'
import { useTheme } from '../theme/ThemeProvider'
import { Dots, FONT_DISPLAY, Icon, Keypad, Panel, type KeyValue } from '../components/ui'

type AnswerStatus = 'idle' | 'correct' | 'wrong' | 'timeout'

/* ══════════════════════════════════════════════════════════════
 *  倒计时：自己持有 state，只重渲染这个头部，不惊动整个答题页
 * ══════════════════════════════════════════════════════════════ */
function TimerHeader({
  index,
  total,
  qTime,
  running,
  onTimeout,
}: {
  index: number
  total: number
  qTime: number
  running: boolean
  onTimeout: () => void
}) {
  const { colors } = useTheme()
  const limitMs = qTime * 1000
  const remainRef = useRef(limitMs)
  const [remain, setRemain] = useState(limitMs)
  const timeoutRef = useRef(onTimeout)

  // 渲染期不写 ref，放到 effect 里同步最新回调
  useEffect(() => {
    timeoutRef.current = onTimeout
  }, [onTimeout])

  useEffect(() => {
    if (!running) return
    let raf = 0
    let last = performance.now()
    let lastUi = 0
    let fired = false

    const tick = (now: number) => {
      const dt = now - last
      last = now
      remainRef.current = Math.max(0, remainRef.current - dt)

      // 33ms 节流：视觉够顺滑，又不用每帧都 setState
      if (now - lastUi > 33) {
        lastUi = now
        setRemain(remainRef.current)
      }

      if (remainRef.current <= 0 && !fired) {
        fired = true
        setRemain(0)
        timeoutRef.current()
        return
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [running])

  const frac = Math.max(0, Math.min(1, remain / limitMs))
  const urgent = frac <= 0.35
  const accent = urgent ? colors.warn : colors.teal

  return (
    <View>
      <View style={styles.headRow}>
        <View>
          <Text style={[styles.headTitle, { color: colors.text, fontFamily: FONT_DISPLAY }]}>
            第 {index + 1} 题 / 共 {total} 题
          </Text>
          <Text style={[styles.headSub, { color: colors.muted }]}>每题 {qTime.toFixed(1)} 秒</Text>
        </View>

        <View style={{ alignItems: 'flex-end' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="clock" size={19} color={accent} />
            <Text style={[styles.clock, { color: accent, fontFamily: FONT_DISPLAY }]}>
              {(remain / 1000).toFixed(2)}
              <Text style={styles.clockUnit}> s</Text>
            </Text>
          </View>
          <Text style={{ fontSize: 11, fontWeight: '600', color: accent, marginTop: 2 }}>
            {urgent ? '快到时间了' : '本题剩余'}
          </Text>
        </View>
      </View>

      <View
        style={{
          height: 10,
          borderRadius: 20,
          backgroundColor: colors.gameKeyShadow,
          overflow: 'hidden',
          marginTop: 9,
          marginBottom: 14,
        }}
      >
        <View
          style={{
            height: '100%',
            width: `${frac * 100}%`,
            borderRadius: 20,
            backgroundColor: urgent ? colors.warn : colors.teal,
          }}
        />
      </View>
    </View>
  )
}

/* ══════════════════════════════════════════════════════════════
 *  答题页
 * ══════════════════════════════════════════════════════════════ */
export default function PlayScreen() {
  const { colors, name } = useTheme()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()

  const params = useLocalSearchParams<{ ch?: string; lv?: string }>()
  const chId = Number(params.ch) || Save.currentChapter()
  const lvId = Math.min(6, Math.max(1, Number(params.lv) || Save.currentLevel(chId)))
  const level = LEVELS[lvId - 1]
  const chapter = chapterOf(chId)

  const [questions] = useState(() =>
    generateQuestions(level, Save.data.mastery, { curve: Save.data.settings.curve }),
  )
  const [index, setIndex] = useState(0)
  const [entry, setEntry] = useState('')
  const [status, setStatus] = useState<AnswerStatus>('idle')
  const [combo, setCombo] = useState(0)
  const [locked, setLocked] = useState(false)
  const [timeUp, setTimeUp] = useState(false)

  const attempts = useRef<Attempt[]>([])
  const startedAt = useRef(0)
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    SFX.init()
    return () => {
      if (pending.current) clearTimeout(pending.current)
    }
  }, [])

  // 每题开始计时：换题时重置
  useEffect(() => {
    startedAt.current = performance.now()
  }, [index])

  const q = questions[index]
  const panelW = Math.min(width - 32, 827)

  /* ── 结算 ── */
  const finish = (passed: boolean, byTimeout = false) => {
    const list = attempts.current
    const totalLimit = questions.length * level.qTime * 1000
    const totalRemain = list.reduce((s, a) => s + a.remainMs, 0)
    const answered = list.filter((a) => !a.timeout).map((a) => a.totalTime)
    const used = list.reduce((s, a) => s + a.totalTime, 0)
    const first = passed && (Save.levelResult(chId, lvId)?.stars ?? 0) === 0

    const result: RunResult = {
      success: passed,
      byTimeout,
      stars: passed ? starsFor(totalRemain / totalLimit) : 0,
      time: used,
      count: list.length,
      correct: list.filter((a) => a.correct).length,
      average: answered.length ? used / answered.length : 0,
      fastest: answered.length ? Math.min(...answered) : 0,
      coins: 0,
      first,
      pair: [q.a, q.b],
      entry: null,
    }

    if (passed) {
      result.coins = Math.floor(totalRemain / 5000) * 10 + (result.stars === 3 ? 20 : 0) + (first ? 50 : 0)
      Save.data.coins += result.coins
      Save.setLevelResult(chId, lvId, {
        stars: Math.max(result.stars, Save.levelResult(chId, lvId)?.stars ?? 0),
        time: used,
        best: result.fastest,
        date: Date.now(),
      })
    }

    Run.last = result
    router.replace('/result')
  }

  /* ── 判分 ── */
  const judge = () => {
    if (locked || !entry) return
    setLocked(true)

    const value = parseInt(entry, 10)
    const correct = value === q.answer
    const elapsed = performance.now() - startedAt.current
    // 交卷时本题还剩多少毫秒：结算星级靠所有题的剩余时间占比
    const limitMs = level.qTime * 1000
    const remainMs = Math.max(0, limitMs - elapsed)

    attempts.current.push({
      a: q.a,
      b: q.b,
      answer: q.answer,
      userAnswer: value,
      correct,
      timeout: false,
      remainMs,
      totalTime: elapsed,
      thinkTime: elapsed,
      inputTime: 0,
      commitTime: 0,
      tier: q.tier,
    })
    Save.updateMastery(q.key, correct, elapsed)

    if (correct) {
      setStatus('correct')
      setCombo((c) => c + 1)
      SFX.play(SFX.ID.CORRECT, { vol: 0.55 })

      pending.current = setTimeout(() => {
        if (index + 1 >= questions.length) {
          finish(true)
        } else {
          setIndex((i) => i + 1)
          setEntry('')
          setStatus('idle')
          setLocked(false)
          setTimeUp(false)
        }
      }, 420)
    } else {
      setStatus('wrong')
      SFX.play(SFX.ID.WRONG, { vol: 0.66 })
      setCombo(0)
      pending.current = setTimeout(() => finish(false), 1250)
    }
  }

  /* ── 超时 ── */
  const onTimeout = () => {
    if (locked) return
    setLocked(true)
    setTimeUp(true)
    setStatus('timeout')
    SFX.play(SFX.ID.TIMEOUT, { vol: 0.55 })

    attempts.current.push({
      a: q.a,
      b: q.b,
      answer: q.answer,
      userAnswer: null,
      correct: false,
      timeout: true,
      remainMs: 0,
      totalTime: level.qTime * 1000,
      thinkTime: level.qTime * 1000,
      inputTime: 0,
      commitTime: 0,
      tier: q.tier,
    })
    Save.updateMastery(q.key, false, level.qTime * 1000)

    pending.current = setTimeout(() => finish(false, true), 1400)
  }

  /* ── 输入 ── */
  const onKey = (k: KeyValue) => {
    if (locked || timeUp) return
    if (k === 'delete') {
      setEntry((e) => e.slice(0, -1))
      SFX.play(SFX.ID.KEY, { vol: 0.2, throttle: 28 })
    } else if (k === 'ok') {
      SFX.play(SFX.ID.TAP, { vol: 0.3, throttle: 60 })
      judge()
    } else {
      setEntry((e) => (e.length < 2 ? e + k : e))
      SFX.play(SFX.ID.KEY, { vol: 0.2, throttle: 28 })
    }
  }

  const answerColor =
    status === 'correct' ? colors.green : status === 'wrong' || status === 'timeout' ? colors.warn : colors.teal

  const feedback =
    status === 'correct'
      ? '答对了！'
      : status === 'wrong'
        ? `正确答案是 ${q.answer}`
        : status === 'timeout'
          ? `时间到 · 正确答案是 ${q.answer}`
          : '输入答案，点确认'

  const night = name === 'night'

  return (
    <View style={{ flex: 1, backgroundColor: colors.outer }}>
      <Image
        source={night ? require('../../assets/images/environment-night.png') : require('../../assets/images/environment-day.png')}
        resizeMode="cover"
        style={{ position: 'absolute', width: '100%', height: '100%', opacity: 0.85 }}
      />
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
      keyboardShouldPersistTaps="handled"
    >
      {/* 面包屑 */}
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="离开本关"
            onPress={() => router.back()}
            style={styles.backBtn}
          >
            <Icon name="back" size={20} color="#ffedc5" />
          </Pressable>
          <Text style={{ fontSize: 14, fontWeight: '600', color: '#ffedc5' }}>
            {chapter.name} / <Text style={{ fontWeight: '800' }}>第 {lvId} 关</Text>
          </Text>
        </View>
      </View>

      {/* 答题面板 */}
      <View style={{ alignItems: 'center', paddingHorizontal: 16, marginTop: 10 }}>
        <Panel style={{ width: panelW, padding: 16, backgroundColor: colors.gameBoard, borderColor: colors.gameEdge }}>
          <TimerHeader
            key={index}
            index={index}
            total={questions.length}
            qTime={level.qTime}
            running={!locked}
            onTimeout={onTimeout}
          />

          {/* 题面 */}
          <View
            style={{
              minHeight: 190,
              borderRadius: 15,
              borderWidth: 1,
              borderColor: colors.gameEdge,
              backgroundColor: colors.gameSurface,
              alignItems: 'center',
              justifyContent: 'center',
              paddingVertical: 22,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
              <Text style={[styles.operand, { color: colors.text, fontFamily: FONT_DISPLAY }]}>{q.a}</Text>
              <Text style={[styles.operator, { color: colors.teal }]}>×</Text>
              <Text style={[styles.operand, { color: colors.text, fontFamily: FONT_DISPLAY }]}>{q.b}</Text>
              <Text style={[styles.operator, { color: colors.muted }]}>=</Text>
              <Text style={[styles.operand, { color: colors.teal, fontFamily: FONT_DISPLAY }]}>?</Text>
            </View>

            <View
              style={{
                marginTop: 12,
                minWidth: 112,
                minHeight: 58,
                paddingHorizontal: 18,
                borderRadius: 13,
                borderWidth: 2,
                borderColor: status === 'idle' ? colors.gameEdge : answerColor,
                backgroundColor: status === 'correct' ? colors.greenSoft : colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {entry ? (
                <Text style={{ fontSize: 38, fontWeight: '800', color: answerColor, fontFamily: FONT_DISPLAY }}>
                  {entry}
                </Text>
              ) : (
                <View style={{ width: 26, height: 3, borderRadius: 2, backgroundColor: colors.lineStrong }} />
              )}
            </View>

            <Text style={{ marginTop: 10, fontSize: 13, fontWeight: '600', color: status === 'idle' ? colors.muted : answerColor }}>
              {feedback}
            </Text>
          </View>

          {/* 键盘 */}
          <View style={{ marginTop: 14 }}>
            <Keypad onKey={onKey} canConfirm={entry.length > 0} disabled={locked} />
          </View>

          {/* 底部：进度 + 连击 */}
          <View
            style={{
              marginTop: 12,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Dots total={questions.length} index={index} />
            {combo >= 2 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Icon name="flame" size={15} color={colors.warn} />
                <Text style={{ fontSize: 12, fontWeight: '800', color: colors.warn }}>连击 ×{combo}</Text>
              </View>
            ) : null}
          </View>
        </Panel>
      </View>
    </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  headTitle: { fontSize: 19, fontWeight: '800' },
  headSub: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  clock: { fontSize: 30, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -1 },
  clockUnit: { fontSize: 13, fontWeight: '700' },
  operand: { fontSize: 54, fontWeight: '800', letterSpacing: -1 },
  operator: { fontSize: 36, fontWeight: '800' },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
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
})
