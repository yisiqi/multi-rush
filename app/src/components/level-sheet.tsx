/**
 * 选幕层 —— 对应 Web 版 UI.showLevels()。
 * 节头图 + 六幕列表，已通关显示星级，当前幕高亮，未解锁禁用。
 */
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import { config as G, rules as R } from '../../../config/gameplay'
import { LEVELS } from '../core/difficulty'
import { chapterImage, chapterOf, Save } from '../core/storage'
import { useTheme } from '../theme/ThemeProvider'
import { FONT_DISPLAY, Icon } from './ui'
import { Sheet } from './sheet'

export function LevelSheet({
  visible,
  chapterId,
  onClose,
  onStart,
}: {
  visible: boolean
  chapterId: number
  onClose: () => void
  onStart: (level: number) => void
}) {
  const { colors } = useTheme()
  const chapter = chapterOf(chapterId)
  const cleared = Save.chapterCleared(chapterId)
  const gradeGuide = Object.values(G.scoring.grades)
    .filter((grade) => Number.isFinite(grade.maxMs))
    .map((grade) => `${grade.label} ≤ ${(grade.maxMs / 1000).toFixed(1)} 秒`)
    .join(' · ')

  return (
    <Sheet visible={visible} onClose={onClose} labelledBy={`${chapter.name}选幕`}>
      <View style={styles.head}>
        <Image source={chapterImage(chapterId)} resizeMode="cover" style={styles.headArt} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.headTitle, { color: colors.text, fontFamily: FONT_DISPLAY }]}>{chapter.name}</Text>
          <Text style={{ fontSize: 12, color: colors.muted, marginTop: 3 }}>{chapter.poem}</Text>
          <Text style={{ fontSize: 11, fontWeight: '700', color: colors.teal, marginTop: 4 }}>
            {cleared} / {R.levelsPerChapter} 幕 · {Save.chapterStars(chapterId)} 星
          </Text>
        </View>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="关闭选幕"
          style={styles.closeBtn}
          hitSlop={8}
        >
          <Icon name="close" size={20} color={colors.muted} />
        </Pressable>
      </View>

      <Text style={{ fontSize: 12, color: colors.text, fontWeight: '700', marginBottom: 3 }}>{gradeGuide}</Text>
      <Text style={{ fontSize: 11, color: colors.muted, marginBottom: 8 }}>
        优秀及以上触发连击 · 全幕极致可得四星
      </Text>
      <ScrollView contentContainerStyle={{ gap: 5, paddingBottom: 4 }} showsVerticalScrollIndicator={false}>
        {LEVELS.map(({ id }) => {
          const lv = R.levelForSection(chapterId, id)
          const time = lv.qTime.toFixed(2)
          const unlocked = Save.levelUnlocked(chapterId, lv.id)
          const stars = Save.levelResult(chapterId, lv.id)?.stars ?? 0
          const isCurrent = unlocked && stars === 0

          return (
            <Pressable
              key={lv.id}
              disabled={!unlocked}
              onPress={() => onStart(lv.id)}
              accessibilityRole="button"
              accessibilityLabel={`第 ${lv.id} 幕，${lv.n} 题，每题 ${time} 秒${unlocked ? (stars ? `，已获 ${stars} 星` : '，当前幕') : '，未解锁'}`}
              accessibilityState={{ disabled: !unlocked }}
              style={({ pressed }) => [
                styles.levelRow,
                {
                  backgroundColor: isCurrent ? colors.accent : colors.gameKey,
                  borderColor: isCurrent ? colors.accentEdge : colors.gameLine,
                  opacity: unlocked ? 1 : 0.55,
                  transform: [{ translateY: pressed ? 1 : 0 }],
                },
              ]}
            >
              <View
                style={[
                  styles.index,
                  {
                    backgroundColor: isCurrent ? '#fff3d3' : colors.surface,
                    borderColor: isCurrent ? colors.accentEdge : colors.line,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 16,
                    fontWeight: '800',
                    color: isCurrent ? colors.accentInk : colors.text,
                    fontFamily: FONT_DISPLAY,
                  }}
                >
                  {lv.id}
                </Text>
              </View>

              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: '800',
                    color: isCurrent ? colors.accentInk : colors.text,
                  }}
                >
                  第 {lv.id} 幕
                </Text>
                <Text
                  style={{
                    fontSize: 11,
                    color: isCurrent ? '#6b4a2f' : colors.muted,
                    marginTop: 2,
                  }}
                >
                  {lv.n} 题 · 每题 {time} 秒
                </Text>
              </View>

              <View style={styles.marks}>
                {stars > 0 ? (
                  Array.from({ length: R.maxStars }).map((_, i) => (
                    <Icon key={i} name="star" size={15} color={i >= stars ? colors.lineStrong : i === R.regularMaxStars ? colors.accentEdge : colors.gold} />
                  ))
                ) : isCurrent ? (
                  <Icon name="arrow" size={18} color={colors.accentInk} />
                ) : (
                  <Icon name="lock" size={16} color={colors.muted} />
                )}
              </View>
            </Pressable>
          )
        })}
      </ScrollView>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  headArt: {
    width: 58,
    height: 58,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#809e96',
  },
  headTitle: { fontSize: 22, fontWeight: '800' },
  closeBtn: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  levelRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  index: {
    width: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  marks: { flexDirection: 'row', alignItems: 'center', gap: 1 },
})
