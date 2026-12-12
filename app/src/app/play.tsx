import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Animated,
  AppState,
  BackHandler,
  Easing,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { config as G, rules as R, type Grade, type RhythmState } from '../../../config/gameplay'
import { chapterOf, Save } from '../core/storage'
import { generateQuestions } from '../core/difficulty'
import { SFX } from '../core/audio'
import { Hapt } from '../core/haptics'
import { Run } from '../core/run'
import type { Attempt, RunResult } from '../core/types'
import { useTheme, type ColorTokens } from '../theme/ThemeProvider'
import { useReducedMotion } from '../theme/useReducedMotion'
import { Dots, FONT_DISPLAY, Icon, Keypad, Panel, type KeyValue } from '../components/ui'
import { Dialog } from '../components/sheet'

type Phase = 'intro' | 'answering' | 'correct' | 'wrong' | 'timeout'

/* ══════════════════════════════════════════════════════════════
 *  倒计时：自己持有 state，只重渲染这个头部，不惊动整个答题页
 * ══════════════════════════════════════════════════════════════ */
function TimerHeader({
  total,
  index,
  qTime,
  running,
  compact,
  onTimeout,
  readRemaining,
  onWarn,
}: {
  total: number
  index: number
  qTime: number
  running: boolean
  compact: boolean
  onTimeout: () => void
  readRemaining: (now: number) => number
  onWarn: () => void
}) {
  const { colors } = useTheme()
  const limitMs = R.qLimitMs({ qTime })
  const [remain, setRemain] = useState(limitMs)
  const callbacks = useRef({ onTimeout, onWarn })

  useEffect(() => {
    callbacks.current = { onTimeout, onWarn }
  }, [onTimeout, onWarn])

  useEffect(() => {
    if (!running) return
    let raf = 0
    let lastUi = 0
    let lastWarnStep = -1

    const tick = (now: number) => {
      const remaining = readRemaining(now)

      // 33ms 节流：视觉够顺滑，又不用每帧都 setState
      if (now - lastUi >= 33) {
        lastUi = now
        setRemain(remaining)
      }

      // 最后 N 毫秒内按配置的节流间隔提示
      const { lastSecondsMs, tickEveryMs } = G.timing.warning
      if (remaining > 0 && remaining <= lastSecondsMs) {
        const step = Math.ceil(remaining / tickEveryMs)
        if (step !== lastWarnStep) {
          lastWarnStep = step
          callbacks.current.onWarn()
        }
      }

      if (remaining <= 0) {
        setRemain(0)
        callbacks.current.onTimeout()
        return
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [running, readRemaining])

  const frac = Math.max(0, Math.min(1, remain / limitMs))
  const urgent = R.isUrgent(frac)
  const grade = R.answerGrade(limitMs - remain)
  const accent = urgent ? colors.warn : gradeColor(grade, colors)

  return (
    <View>
      <View style={styles.headRow}>
        <View>
          <Text
            style={[
              styles.headTitle,
              compact && { fontSize: 17 },
              { color: colors.text, fontFamily: FONT_DISPLAY },
            ]}
          >
            第 {index + 1} 题 / 共 {total} 题
          </Text>
          {compact ? null : (
            <Text style={[styles.headSub, { color: colors.muted }]}>极致 ≤ {(G.scoring.grades.perfect.maxMs / 1000).toFixed(1)} 秒</Text>
          )}
        </View>

        <View style={{ alignItems: 'flex-end' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="clock" size={19} color={accent} />
            <Text style={[styles.clock, compact && { fontSize: 26 }, { color: accent, fontFamily: FONT_DISPLAY }]}>
              {(remain / 1000).toFixed(2)}
              <Text style={styles.clockUnit}> s</Text>
            </Text>
          </View>
          {compact ? null : (
            <Text style={{ fontSize: 11, fontWeight: '600', color: accent, marginTop: 2 }}>
              {urgent ? '快到时间了' : '本题剩余'}
            </Text>
          )}
        </View>
      </View>

      <View
        style={{
          height: 10,
          borderRadius: 20,
          backgroundColor: colors.gameKeyShadow,
          overflow: 'hidden',
          marginTop: compact ? 6 : 9,
          marginBottom: compact ? 8 : 14,
        }}
      >
        <View
          style={{
            height: '100%',
            width: `${frac * 100}%`,
            borderRadius: 20,
            backgroundColor: accent,
          }}
        />
      </View>
    </View>
  )
}

function gradeColor(grade: Grade, colors: ColorTokens) {
  switch (grade) {
    case 'perfect': return colors.gold
    case 'great': return colors.teal
    case 'good': return colors.green
    case 'normal': return colors.muted
    case 'miss': return colors.warn
  }
}

const SPARKS = [
  [-42, -29], [-15, -41], [18, -45], [43, -24],
  [48, 17], [21, 38], [-23, 34], [-49, 11],
]

function PerfectBurst({ intensity, color }: { intensity: number; color: string }) {
  const [progress] = useState(() => new Animated.Value(0))
  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 315,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
      isInteraction: false,
    })
    animation.start()
    return () => animation.stop()
  }, [progress])

  const opacity = progress.interpolate({ inputRange: [0, 0.23, 1], outputRange: [0.85, 0.75, 0] })
  const stronger = intensity >= 2
  return (
    <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, styles.burst]}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            borderWidth: stronger ? 3 : 2,
            borderRadius: 16,
            borderColor: color,
            opacity,
            transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.9, stronger ? 1.85 : 1.48] }) }],
          },
        ]}
      />
      {stronger ? SPARKS.map(([x, y], i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            width: i % 2 ? 5 : 7,
            height: i % 2 ? 5 : 7,
            borderRadius: 1,
            backgroundColor: color,
            opacity,
            transform: [
              { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [x * 0.4, x * 1.75] }) },
              { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [y * 0.4, y * 1.55] }) },
              { rotate: '45deg' },
            ],
          }}
        />
      )) : null}
    </View>
  )
}

/* ══════════════════════════════════════════════════════════════
 *  答题页
 * ══════════════════════════════════════════════════════════════ */
export default function PlayScreen() {
  const { colors, name } = useTheme()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const reduced = useReducedMotion()

  const params = useLocalSearchParams<{ ch?: string; lv?: string }>()
  const chId = Number(params.ch) || Save.currentChapter()
  const level = R.levelForSection(chId, Number(params.lv) || Save.currentLevel(chId))
  const lvId = level.id
  const chapter = chapterOf(chId)
  const limitMs = R.qLimitMs(level)

  const [questions] = useState(() =>
    generateQuestions(level, Save.data.questionDifficulty, { curve: Save.data.settings.curve }),
  )
  const [index, setIndex] = useState(0)
  const [entry, setEntry] = useState('')
  const [phase, setPhase] = useState<Phase>('intro')
  const [appPaused, setAppPaused] = useState(false)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [resumeOpen, setResumeOpen] = useState(false)
  const [rhythm, setRhythm] = useState(R.startRhythm)
  const [hitGrade, setHitGrade] = useState<Grade | null>(null)

  const attempts = useRef<Attempt[]>([])
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)
  const finished = useRef(false)
  const phaseRef = useRef<Phase>('intro')
  const entryRef = useRef('')
  const clock = useRef<{ elapsed: number; startedAt: number | null }>({ elapsed: 0, startedAt: null })
  const pausedByApp = useRef(false)
  const onKeyRef = useRef<(k: KeyValue) => void>(() => {})
  const firstKeyAt = useRef<number | null>(null)
  const lastKeyAt = useRef<number | null>(null)

  const timerPaused = appPaused || leaveOpen || resumeOpen
  const running = phase === 'answering' && !timerPaused

  const readRemaining = useCallback((now: number) => {
    const { elapsed, startedAt } = clock.current
    return Math.max(0, limitMs - elapsed - (startedAt === null ? 0 : Math.max(0, now - startedAt)))
  }, [limitMs])

  const pauseClock = useCallback(() => {
    const startedAt = clock.current.startedAt
    if (startedAt === null) return
    clock.current.elapsed += Math.max(0, performance.now() - startedAt)
    clock.current.startedAt = null
  }, [])

  useLayoutEffect(() => {
    if (running) clock.current.startedAt = performance.now()
    return pauseClock
  }, [running, pauseClock])

  const question = questions[index]
  const landscape = width > height
  const wide = width >= 960 || (width >= 600 && landscape)
  const compact = height < 560
  /** 平板 / 桌面横屏：把面板撑到接近满宽，别让四周留白 */
  const roomy = wide && landscape && height >= 560
  const panelW = Math.min(width - (roomy ? 44 : 20), roomy ? 1180 : wide ? 827 : width >= 600 ? 720 : 560)
  /**
   * 按键高度跟着可用高度走：先扣掉面包屑、面板头尾与提示行占用的固定高度，
   * 余下四行均分；最矮 72、最高 104（超大屏 120），保证不出现纵向滚动。
   */
  const keyHeight = roomy
    ? Math.min(
        height >= 950 ? 120 : 104,
        Math.max(72, Math.floor((height - 376) / 4)),
      )
    : compact
      ? 46
      : 64

  useEffect(() => {
    SFX.init()
    return () => {
      if (pending.current) clearTimeout(pending.current)
    }
  }, [])

  /* ── 每题入场：配置的入场延迟内锁输入，动画结束后才开始计时 ── */
  useEffect(() => {
    const timer = setTimeout(
      () => {
        if (phaseRef.current !== 'intro') return
        phaseRef.current = 'answering'
        setPhase('answering')
      },
      reduced ? 0 : G.timing.entryMs,
    )
    return () => clearTimeout(timer)
  }, [index, reduced])

  /* ── 切后台 / 来电：暂停计时，回来时停在继续界面 ── */
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        if (pausedByApp.current) {
          pausedByApp.current = false
          setAppPaused(false)
          setResumeOpen(true)
        }
        return
      }
      if (!pausedByApp.current && !finished.current) {
        pausedByApp.current = true
        pauseClock()
        setAppPaused(true)
      }
    })
    return () => sub?.remove()
  }, [pauseClock])

  /* ── 入场 / 答案反馈动画 ── */
  const [qFade] = useState(() => new Animated.Value(1))
  const [qShift] = useState(() => new Animated.Value(0))
  const [ansScale] = useState(() => new Animated.Value(1))
  const [ansShake] = useState(() => new Animated.Value(0))
  const [comboScale] = useState(() => new Animated.Value(1))

  useEffect(() => {
    if (reduced) {
      qFade.setValue(1)
      qShift.setValue(0)
      return
    }
    qFade.setValue(0)
    qShift.setValue(10)
    Animated.parallel([
      Animated.timing(qFade, {
        toValue: 1,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(qShift, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start()
  }, [index, qFade, qShift, reduced])

  useEffect(() => {
    if (reduced) {
      ansScale.setValue(1)
      ansShake.setValue(0)
      return
    }
    if (phase === 'correct') {
      const peak = hitGrade === 'perfect' ? 1.16 : hitGrade === 'great' ? 1.10 : 1.045
      const animation = Animated.sequence(
        [
          [peak, 75],
          [0.98, 90],
          [1, 125],
        ].map(([toValue, duration]) => Animated.timing(ansScale, {
          toValue, duration, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web',
        })),
      )
      animation.start()
      return () => {
        animation.stop()
        ansScale.setValue(1)
      }
    } else if (phase === 'wrong') {
      ansShake.setValue(0)
      Animated.sequence(
        [-4, 4, -3, 3, 0].map((x) =>
          Animated.timing(ansShake, {
            toValue: x,
            duration: 45,
            easing: Easing.linear,
            useNativeDriver: Platform.OS !== 'web',
          }),
        ),
      ).start()
    } else if (phase === 'timeout') {
      ansScale.setValue(1)
      ansShake.setValue(0)
    }
  }, [phase, hitGrade, ansScale, ansShake, reduced])

  useEffect(() => {
    if (rhythm.combo < 2 || reduced) return
    comboScale.setValue(0.86)
    Animated.spring(comboScale, {
      toValue: 1,
      friction: 4,
      useNativeDriver: Platform.OS !== 'web',
    }).start()
  }, [rhythm.combo, comboScale, reduced])

  /* ── 输入 ── */
  const setEntrySafe = (value: string) => {
    entryRef.current = value
    setEntry(value)
  }

  /** 下一题前重置本题状态（避免在 effect 里同步 setState） */
  const resetForNextQuestion = () => {
    phaseRef.current = 'intro'
    setPhase('intro')
    setHitGrade(null)
    setEntrySafe('')
    clock.current = { elapsed: 0, startedAt: null }
    firstKeyAt.current = null
    lastKeyAt.current = null
  }

  /* ── 结算 ── */
  const finish = (passed: boolean, finalRhythm: RhythmState, byTimeout = false) => {
    if (finished.current) return
    finished.current = true
    if (pending.current) {
      clearTimeout(pending.current)
      pending.current = null
    }

    const list = attempts.current
    const times = list.map((a) => a.totalTime).filter((t) => t > 0)
    const used = times.reduce((s, t) => s + t, 0)
    const answered = list.filter((a) => !a.timeout).map((a) => a.totalTime)
    const fastest = answered.length ? Math.min(...answered) : 0
    const prev = Save.levelResult(chId, lvId)
    const first = passed && (!prev || prev.stars === 0)
    const score = R.scoreAct(finalRhythm, questions.length, first)
    const last = list[list.length - 1]
    const lastQ = question

    const result: RunResult = {
      success: passed,
      byTimeout,
      ...score,
      time: used,
      count: list.length,
      correct: list.filter((a) => a.correct).length,
      average: times.length ? used / times.length : 0,
      fastest,
      first,
      pair: [last?.a ?? lastQ.a, last?.b ?? lastQ.b],
      entry: last?.userAnswer ?? null,
    }

    const { coins, stars } = score
    Save.data.coins += coins
    if (passed) Save.recordPass(chId, lvId, stars, used, fastest)
    Save.recordRun({ ch: chId, lv: lvId, passed, stars, used, date: Date.now() })

    Run.last = result
    router.replace({ pathname: '/result', params: { ch: String(chId), lv: String(lvId) } })
  }

  /* ── 判分 ── */
  const judge = (remainMs: number) => {
    if (phaseRef.current !== 'answering' || !entryRef.current) return

    if (remainMs <= 0) {
      onTimeout()
      return
    }
    const value = parseInt(entryRef.current, 10)
    const correct = value === question.answer
    const totalTime = limitMs - remainMs
    const firstKey = firstKeyAt.current ?? totalTime
    const lastKey = lastKeyAt.current ?? totalTime
    const grade = correct ? R.answerGrade(totalTime) : null
    const nextRhythm = R.rhythmHit(rhythm, grade)

    phaseRef.current = correct ? 'correct' : 'wrong'
    pauseClock()
    setPhase(phaseRef.current)
    setRhythm(nextRhythm)
    setHitGrade(grade)

    attempts.current.push({
      a: question.a,
      b: question.b,
      answer: question.answer,
      userAnswer: value,
      correct,
      timeout: false,
      remainMs,
      totalTime,
      thinkTime: firstKey,
      inputTime: lastKey - firstKey,
      commitTime: totalTime - lastKey,
      tier: question.tier,
    })
    Save.recordAnswer(question.a, question.b, correct, totalTime)

    if (grade) {
      SFX.playRhythm(grade, nextRhythm)
      if (nextRhythm.perfectCombo >= 2) Hapt.reward()
      else if (G.scoring.grades[grade].keepsCombo) Hapt.correct()

      pending.current = setTimeout(
        () => {
          if (index + 1 >= questions.length) finish(true, nextRhythm)
          else {
            resetForNextQuestion()
            setIndex((i) => i + 1)
          }
        },
        reduced ? G.timing.feedback.reduced.correctNextMs : G.timing.feedback.correctNextMs,
      )
    } else {
      SFX.play(SFX.ID.WRONG, { vol: 0.75 })
      Hapt.wrong()

      pending.current = setTimeout(
        () => finish(false, nextRhythm),
        reduced ? G.timing.feedback.reduced.wrongFinishMs : G.timing.feedback.wrongFinishMs,
      )
    }
  }

  /* ── 超时 ── */
  const onTimeout = () => {
    if (phaseRef.current !== 'answering') return
    phaseRef.current = 'timeout'
    pauseClock()
    setPhase('timeout')
    const nextRhythm = R.rhythmHit(rhythm, null)
    setRhythm(nextRhythm)
    const firstKey = firstKeyAt.current ?? limitMs

    attempts.current.push({
      a: question.a,
      b: question.b,
      answer: question.answer,
      userAnswer: null,
      correct: false,
      timeout: true,
      remainMs: 0,
      totalTime: limitMs,
      thinkTime: firstKey,
      inputTime: (lastKeyAt.current ?? firstKey) - firstKey,
      commitTime: 0,
      tier: question.tier,
    })
    Save.recordAnswer(question.a, question.b, false, limitMs)

    SFX.play(SFX.ID.WRONG, { vol: 0.52, rate: 0.9 })
    Hapt.wrong()

    pending.current = setTimeout(
      () => finish(false, nextRhythm, true),
      reduced ? G.timing.feedback.reduced.timeoutFinishMs : G.timing.feedback.timeoutFinishMs,
    )
  }

  const onKey = (k: KeyValue) => {
    if (phaseRef.current !== 'answering' || timerPaused || clock.current.startedAt === null) return

    if (k === 'delete') {
      if (!entryRef.current) return
      lastKeyAt.current = limitMs - readRemaining(performance.now())
      setEntrySafe(entryRef.current.slice(0, -1))
      SFX.play(SFX.ID.KEY, { vol: 0.2, throttle: 28 })
      return
    }

    if (k === 'ok') {
      if (!entryRef.current) return
      judge(readRemaining(performance.now()))
      return
    }

    if (entryRef.current.length >= G.board.answerMaxDigits) return
    const elapsed = limitMs - readRemaining(performance.now())
    firstKeyAt.current ??= elapsed
    lastKeyAt.current = elapsed
    setEntrySafe(entryRef.current + k)
    SFX.play(SFX.ID.KEY, { vol: 0.2, throttle: 28 })
  }

  useEffect(() => {
    onKeyRef.current = onKey
  })

  /* ── Web：实体键盘输入 ── */
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return
    const handler = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return
      if (event.key === 'Escape') {
        event.preventDefault()
        if (leaveOpen) setLeaveOpen(false)
        else if (resumeOpen) {
          setResumeOpen(false)
          setAppPaused(false)
        } else if (phaseRef.current === 'answering' || phaseRef.current === 'intro') {
          pauseClock()
          setLeaveOpen(true)
        }
        return
      }
      if (leaveOpen || resumeOpen || appPaused) return
      if (/^[0-9]$/.test(event.key)) {
        event.preventDefault()
        onKeyRef.current(event.key as KeyValue)
      } else if (event.key === 'Backspace' || event.key === 'Delete') {
        event.preventDefault()
        onKeyRef.current('delete')
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        onKeyRef.current('ok')
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [leaveOpen, resumeOpen, appPaused, pauseClock])

  /* ── Android 返回键先弹离开确认 ── */
  const openLeave = useCallback(() => {
    if (finished.current || (phaseRef.current !== 'intro' && phaseRef.current !== 'answering')) return
    pauseClock()
    setLeaveOpen(true)
  }, [pauseClock])

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      openLeave()
      return true
    })
    return () => sub.remove()
  }, [openLeave])

  const leaveForMap = () => {
    setLeaveOpen(false)
    if (pending.current) clearTimeout(pending.current)
    if (router.canGoBack()) router.back()
    else router.replace('/')
  }

  const answerColor =
    phase === 'correct' && hitGrade
      ? gradeColor(hitGrade, colors)
      : phase === 'wrong' || phase === 'timeout'
        ? colors.warn
        : colors.teal

  const feedback =
    phase === 'correct' && hitGrade
      ? `${G.scoring.grades[hitGrade].label} · +${rhythm.hitCoins}${rhythm.brokeCombo ? ' · 连击中断' : ''}`
      : phase === 'wrong'
        ? `正确答案是 ${question.answer}`
        : phase === 'timeout'
          ? `时间到 · 正确答案是 ${question.answer}`
          : '输入答案，点确认'

  const night = name === 'night'
  const perfectChain = rhythm.perfectCombo >= 2
  const comboLabel = `连击 ×${rhythm.combo}${perfectChain ? ` · 极致 ×${rhythm.perfectCombo}` : ''}`
  const comboColor = perfectChain ? colors.gold : colors.teal
  const score = rhythm.answerCoins + rhythm.comboCoins

  return (
    <View style={{ flex: 1, backgroundColor: colors.outer }}>
      <Image
        source={
          night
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
          paddingTop: insets.top + (compact ? 4 : 8),
          paddingBottom: insets.bottom + (roomy ? 16 : 20),
          paddingHorizontal: roomy ? 0 : 10,
          alignItems: 'center',
        }}
        scrollEnabled={!roomy}
        bounces={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* 面包屑 */}
        <View style={{ width: panelW }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="离开本幕"
              onPress={openLeave}
              style={({ pressed }) => [styles.backBtn, pressed && { transform: [{ translateY: 2 }] }]}
            >
              <Icon name="back" size={20} color="#ffedc5" />
            </Pressable>
            <Text style={{ fontSize: 14, fontWeight: '600', color: '#ffedc5' }}>
              {chapter.name} / <Text style={{ fontWeight: '800' }}>第 {lvId} 幕</Text>
            </Text>
            <View style={styles.score} accessibilityLabel={`本幕暂计 ${score} 金币`}>
              <Icon name="coin" size={16} color={colors.hudInk} />
              <Text style={{ color: colors.hudInk, fontWeight: '800' }}>{score}</Text>
            </View>
          </View>
        </View>

        {/* 答题面板 */}
        <Panel
          style={{
            width: panelW,
            marginTop: compact ? 6 : 10,
            padding: compact ? 8 : roomy ? 24 : 16,
            backgroundColor: colors.gameBoard,
            borderColor: colors.gameEdge,
          }}
        >
          <TimerHeader
            key={index}
            index={index}
            total={questions.length}
            qTime={level.qTime}
            running={running}
            compact={compact}
            onTimeout={onTimeout}
            readRemaining={readRemaining}
            onWarn={() => SFX.play(SFX.ID.KEY, { vol: 0.26, rate: 1.35, throttle: 300 })}
          />

          {/* 题面 + 键盘：宽屏左右分栏 */}
          <View
            style={{
              flexDirection: wide ? 'row' : 'column',
              gap: wide ? (compact ? 11 : 18) : 10,
              alignItems: wide ? 'stretch' : undefined,
            }}
          >
            <View style={{ flex: wide ? 1.12 : undefined }}>
              <View
                accessibilityLabel={`${question.a} 乘以 ${question.b} 等于多少`}
                style={{
                  flex: roomy ? 1 : undefined,
                  minHeight: roomy ? 300 : compact ? 108 : 190,
                  borderRadius: 15,
                  borderWidth: 1,
                  borderColor: colors.gameEdge,
                  backgroundColor: colors.gameSurface,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingVertical: compact ? 8 : roomy ? 30 : 22,
                }}
              >
                <Animated.View
                  style={{
                    opacity: qFade,
                    transform: [{ translateY: qShift }],
                    flexDirection: 'row',
                    alignItems: 'baseline',
                    gap: compact ? 8 : 12,
                  }}
                >
                  <Text
                    style={[
                      styles.operand,
                      compact && styles.operandCompact,
                      roomy && { fontSize: 76 },
                      { color: colors.text, fontFamily: FONT_DISPLAY },
                    ]}
                  >
                    {question.a}
                  </Text>
                  <Text style={[styles.operator, compact && styles.operatorCompact, roomy && { fontSize: 46 }, { color: colors.teal }]}>×</Text>
                  <Text
                    style={[
                      styles.operand,
                      compact && styles.operandCompact,
                      roomy && { fontSize: 76 },
                      { color: colors.text, fontFamily: FONT_DISPLAY },
                    ]}
                  >
                    {question.b}
                  </Text>
                  <Text style={[styles.operator, compact && styles.operatorCompact, roomy && { fontSize: 46 }, { color: colors.muted }]}>=</Text>
                  <Text
                    style={[
                      styles.operand,
                      compact && styles.operandCompact,
                      roomy && { fontSize: 76 },
                      { color: colors.teal, fontFamily: FONT_DISPLAY },
                    ]}
                  >
                    ?
                  </Text>
                </Animated.View>

                <Animated.View
                  style={{
                    marginTop: compact ? 8 : 12,
                    minWidth: compact ? 92 : roomy ? 150 : 112,
                    minHeight: compact ? 48 : roomy ? 76 : 58,
                    paddingHorizontal: 18,
                    borderRadius: 13,
                    borderWidth: 2,
                    borderColor: phase === 'intro' || phase === 'answering' ? colors.gameEdge : answerColor,
                    backgroundColor: hitGrade === 'perfect' ? colors.gameProblem : phase === 'correct' ? colors.greenSoft : colors.surface,
                    alignItems: 'center',
                    justifyContent: 'center',
                    transform: [{ translateX: ansShake }, { scale: ansScale }],
                  }}
                >
                  {!reduced && phase === 'correct' && hitGrade === 'perfect' ? (
                    <PerfectBurst intensity={rhythm.perfectCombo} color={colors.accent} />
                  ) : null}
                  {entry ? (
                    <Text
                      style={{
                        fontSize: compact ? 32 : roomy ? 44 : 38,
                        fontWeight: '800',
                        color: answerColor,
                        fontFamily: FONT_DISPLAY,
                      }}
                    >
                      {entry}
                    </Text>
                  ) : (
                    <View style={{ width: 26, height: 3, borderRadius: 2, backgroundColor: colors.lineStrong }} />
                  )}
                </Animated.View>

                <Text
                  accessibilityLiveRegion="polite"
                  style={{
                    marginTop: 10,
                    fontSize: 13,
                    fontWeight: phase === 'correct' ? '800' : '600',
                    color: phase === 'intro' || phase === 'answering' ? colors.muted : answerColor,
                  }}
                >
                  {feedback}
                </Text>
              </View>
            </View>

            <View style={{ flex: wide ? 1 : undefined, justifyContent: 'center' }}>
              <Keypad
                onKey={onKey}
                canConfirm={entry.length > 0}
                disabled={phase !== 'answering' || timerPaused}
                keyHeight={keyHeight}
              />
            </View>
          </View>

          {/* 底部：进度 + 连击 */}
          <View style={[styles.foot, compact && { marginTop: 6 }]}>
            <Dots total={questions.length} index={index} />
            {rhythm.combo >= 2 ? (
              <Animated.View
                accessibilityLabel={comboLabel}
                style={[styles.combo, { transform: [{ scale: comboScale }] }]}
              >
                <Icon name={perfectChain ? 'star' : 'flame'} size={14} color={comboColor} />
                <Text style={{ fontSize: 12, fontWeight: '800', color: comboColor }}>{comboLabel}</Text>
              </Animated.View>
            ) : null}
          </View>
        </Panel>

        {Platform.OS === 'web' && width >= 600 && !compact ? (
          <View style={styles.tip}>
            <Icon name="keyboard" size={15} color="#8fb3b3" />
            <Text style={{ fontSize: 11, color: '#8fb3b3' }}>数字键输入 · Enter / 空格确认 · Backspace 删除</Text>
          </View>
        ) : null}
      </ScrollView>

      <Dialog
        visible={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title="离开这次挑战？"
        actions={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable
              onPress={() => setLeaveOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="继续答题"
              style={({ pressed }) => [
                styles.dialogBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.line,
                  borderWidth: 1,
                  transform: [{ translateY: pressed ? 1 : 0 }],
                },
              ]}
            >
              <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>继续答题</Text>
            </Pressable>
            <Pressable
              onPress={leaveForMap}
              accessibilityRole="button"
              accessibilityLabel="返回地图"
              style={({ pressed }) => [
                styles.dialogBtn,
                { backgroundColor: colors.accent, transform: [{ translateY: pressed ? 1 : 0 }] },
              ]}
            >
              <Text style={{ fontSize: 15, fontWeight: '800', color: colors.accentInk }}>返回地图</Text>
            </Pressable>
          </View>
        }
      >
        <Text style={{ fontSize: 14, color: colors.muted, marginTop: 8 }}>
          这次作答不会计入成绩，之前得到的奖励会保留。
        </Text>
      </Dialog>

      <Dialog
        visible={resumeOpen}
        onClose={() => {
          setResumeOpen(false)
          setAppPaused(false)
        }}
        title="已暂停"
        actions={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable
              onPress={leaveForMap}
              accessibilityRole="button"
              accessibilityLabel="离开本幕"
              style={({ pressed }) => [
                styles.dialogBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.line,
                  borderWidth: 1,
                  transform: [{ translateY: pressed ? 1 : 0 }],
                },
              ]}
            >
              <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>离开本幕</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setResumeOpen(false)
                setAppPaused(false)
              }}
              accessibilityRole="button"
              accessibilityLabel="继续答题"
              style={({ pressed }) => [
                styles.dialogBtn,
                { backgroundColor: colors.accent, transform: [{ translateY: pressed ? 1 : 0 }] },
              ]}
            >
              <Text style={{ fontSize: 15, fontWeight: '800', color: colors.accentInk }}>继续答题</Text>
            </Pressable>
          </View>
        }
      >
        <Text style={{ fontSize: 14, color: colors.muted, marginTop: 8 }}>
          计时和连击已经冻结，准备好再继续。
        </Text>
      </Dialog>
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
  operandCompact: { fontSize: 40 },
  operator: { fontSize: 36, fontWeight: '800' },
  operatorCompact: { fontSize: 28 },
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
  foot: {
    marginTop: 12,
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  combo: { flexDirection: 'row', alignItems: 'center', flexShrink: 0, gap: 4 },
  burst: { alignItems: 'center', justifyContent: 'center' },
  score: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 5 },
  tip: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 10 },
  dialogBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
})
