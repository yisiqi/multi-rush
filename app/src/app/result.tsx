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

import { chapterImage, chapterOf, Save } from '../core/storage'
import { Run } from '../core/run'
import { CHAPTERS } from '../core/difficulty'
import { useTheme } from '../theme/ThemeProvider'
import { Button, FONT_DISPLAY, Icon, Panel, PuzzleGrid } from '../components/ui'

export default function ResultScreen() {
  const { colors, name } = useTheme()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const params = useLocalSearchParams<{ ch?: string; lv?: string }>()

  const result = Run.last
  const chId = Number(params.ch) || Save.currentChapter()
  const lvId = Number(params.lv) || 1
  const chapter = chapterOf(chId)

  if (!result) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.outer }}>
        <Text style={{ color: '#ffedc5' }}>没有可显示的结算</Text>
        <Button label="返回地图" onPress={() => router.replace('/')} style={{ marginTop: 16 }} />
      </View>
    )
  }

  const panelW = Math.min(width - 32, 827)
  const success = result.success
  const stars = result.stars
  const owned = Save.chapterCleared(chId)

  const statPairs: [string, string][] = [
    [`${result.correct} / ${result.count}`, '答对 / 已挑战'],
    [`${(result.time / 1000).toFixed(2)} s`, '累计用时'],
    [`${(result.average / 1000).toFixed(2)} s`, '平均每题'],
    [result.fastest ? `${(result.fastest / 1000).toFixed(2)} s` : '—', '最快一题'],
  ]

  return (
    <View style={{ flex: 1, backgroundColor: colors.outer }}>
      <Image
        source={name === 'night' ? require('../../assets/images/environment-night.png') : require('../../assets/images/environment-day.png')}
        resizeMode="cover"
        style={{ position: 'absolute', width: '100%', height: '100%', opacity: 0.85 }}
      />
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24, alignItems: 'center' }}
    >
      <View style={{ width: panelW, paddingHorizontal: 0 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="返回地图"
          onPress={() => router.replace('/')}
          style={styles.backBtn}
        >
          <Icon name="back" size={20} color="#ffedc5" />
        </Pressable>
      </View>

      <Panel
        style={{
          width: panelW,
          marginTop: 12,
          padding: 18,
          backgroundColor: colors.gameBoard,
          borderColor: colors.gameEdge,
        }}
      >
        {success ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={{ opacity: i < stars ? 1 : 0.16 }}>
                <Icon name="reward-star" size={46} color={i < stars ? '#f2b45a' : '#b8b3a0'} />
              </View>
            ))}
          </View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="route" size={16} color={colors.teal} />
            <Text style={{ fontSize: 12, fontWeight: '700', letterSpacing: 1, color: colors.teal }}>闯关回顾</Text>
          </View>
        )}

        <Text style={[styles.title, { color: colors.text, fontFamily: FONT_DISPLAY }]}>
          {success ? '闯关成功！' : result.byTimeout ? '时间到了' : '再试一次'}
        </Text>
        <Text style={{ fontSize: 13, color: colors.muted, marginTop: 4 }}>
          {success ? '这一关全答对了。' : result.byTimeout ? '这题还没确认，看看答案再试一次。' : '看看这道题，再来一次。'}
        </Text>

        {!success ? (
          <View
            style={{
              marginTop: 14,
              padding: 14,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: colors.gameLine,
              backgroundColor: colors.gameSurface,
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text, marginBottom: 6 }}>这题的正确答案</Text>
            <Text style={{ fontSize: 26, fontWeight: '800', color: colors.text, fontFamily: FONT_DISPLAY }}>
              {result.pair[0]} × {result.pair[1]} = {result.pair[0] * result.pair[1]}
            </Text>
            <Text style={{ fontSize: 12, color: colors.muted, marginTop: 4 }}>
              {result.byTimeout ? '你的作答：未提交' : `你输入了 ${result.entry ?? '—'}`}
            </Text>
          </View>
        ) : null}

        {/* 统计 */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
          {statPairs.map(([v, l]) => (
            <View
              key={l}
              style={{
                flexGrow: 1,
                flexBasis: '46%',
                minWidth: 120,
                padding: 10,
                borderRadius: 12,
                backgroundColor: colors.gameSurface,
                borderWidth: 1,
                borderColor: colors.gameLine,
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, fontFamily: FONT_DISPLAY }}>{v}</Text>
              <Text style={{ fontSize: 10, fontWeight: '700', color: colors.muted, marginTop: 2 }}>{l}</Text>
            </View>
          ))}
        </View>

        {/* 奖励 */}
        <View style={{ marginTop: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>
              {chapter.name}拼图
            </Text>
            <Text style={{ fontSize: 12, fontWeight: '700', color: colors.teal }}>{owned} / 6 块</Text>
          </View>
          <View style={{ marginTop: 8 }}>
            <PuzzleGrid source={chapterImage(chId)} owned={owned} width={panelW - 36} />
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            {result.first ? (
              <View style={styles.tag}>
                <Icon name="puzzle" size={14} color={colors.teal} />
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>新拼图 +1</Text>
              </View>
            ) : null}
            <View style={styles.tag}>
              <Icon name="coin" size={14} color={colors.gold} />
              <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }}>时间金币 +{result.coins}</Text>
            </View>
          </View>
        </View>

        {/* 操作 */}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
          <Button
            label={success ? '再玩本关' : '返回章节'}
            variant="secondary"
            style={{ flex: 1 }}
            onPress={() =>
              success
                ? router.replace({ pathname: '/play', params: { ch: String(chId), lv: String(lvId) } })
                : router.replace('/')
            }
          />
          <Button
            label={success && lvId < 6 ? '下一关' : success ? '返回章节' : '再来一次'}
            icon="arrow"
            style={{ flex: 1.25 }}
            onPress={() => {
              if (!success) {
                router.replace({ pathname: '/play', params: { ch: String(chId), lv: String(lvId) } })
              } else if (lvId < 6) {
                router.replace({ pathname: '/play', params: { ch: String(chId), lv: String(lvId + 1) } })
              } else {
                router.replace('/')
              }
            }}
          />
        </View>
      </Panel>

      <Text style={{ marginTop: 14, fontSize: 11, color: '#8fb3b3' }}>
        {CHAPTERS[chId - 1]?.name} · 第 {lvId} 关
      </Text>
    </ScrollView>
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
  title: { fontSize: 26, fontWeight: '800', marginTop: 8, letterSpacing: 0.5 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#ffcb79',
  },
})
