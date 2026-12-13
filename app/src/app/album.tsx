import { useCallback, useState } from 'react'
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

import { rules as R } from '../../../config/gameplay'
import { CHAPTERS } from '../core/difficulty'
import { chapterImage, Save } from '../core/storage'
import { useTheme } from '../theme/ThemeProvider'
import { FONT_DISPLAY, Icon, Inventory, Panel, PuzzleGrid } from '../components/ui'

export default function AlbumScreen() {
  const { colors, name } = useTheme()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const [, refresh] = useState(0)

  useFocusEffect(
    useCallback(() => {
      refresh((n) => n + 1)
    }, []),
  )

  const cols = width >= 600 ? 3 : 2
  const gap = 8
  const contentW = Math.min(width - 20, 1080)
  const cardW = (contentW - gap * (cols - 1)) / cols
  const puzzleW = cardW - 14

  const back = () => {
    if (router.canGoBack()) router.back()
    else router.replace('/')
  }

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
          paddingTop: insets.top + 10,
          paddingBottom: insets.bottom + 24,
          paddingHorizontal: 10,
          alignItems: 'center',
        }}
      >
        <View style={{ width: contentW }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
            <Pressable
              onPress={back}
              accessibilityRole="button"
              accessibilityLabel="返回地图"
              style={({ pressed }) => [styles.backBtn, pressed && { transform: [{ translateY: 2 }] }]}
            >
              <Icon name="back" size={20} color="#ffedc5" />
            </Pressable>
            <Text style={{ fontSize: 14, fontWeight: '600', color: '#ffedc5' }}>探险记录</Text>
          </View>

          <View style={{ marginTop: 14, marginBottom: 12 }}>
            <Text style={{ fontSize: 30, fontWeight: '800', color: '#ffe0a3', fontFamily: FONT_DISPLAY }}>
              拼图收集册
            </Text>
            <Text style={{ fontSize: 13, color: '#c8ddd5', marginTop: 4 }}>
              每一幕首次通过，点亮一块拼图；集齐 {R.piecesPerChapter} 块拼成这一节的藏宝图。
            </Text>
            <View style={{ marginTop: 10, alignSelf: 'flex-start' }}>
              <Inventory coins={Save.data.coins} pieces={Save.totalPieces()} stars={Save.totalStars()} />
            </View>
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
            {CHAPTERS.map((c) => {
              const owned = Save.chapterCleared(c.id)
              const unlocked = Save.chapterUnlocked(c.id)
              return (
                <Panel
                  key={c.id}
                  style={{
                    width: cardW,
                    padding: 7,
                    backgroundColor: colors.gameBoard,
                    borderColor: colors.gameEdge,
                    opacity: unlocked ? 1 : 0.86,
                  }}
                >
                  <PuzzleGrid source={chapterImage(c.id)} owned={owned} width={puzzleW} />
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 7 }}>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{ fontSize: 13, fontWeight: '800', color: colors.text, fontFamily: FONT_DISPLAY }}
                        numberOfLines={1}
                      >
                        {c.name}
                      </Text>
                      <Text style={{ fontSize: 10, color: colors.muted, marginTop: 1 }} numberOfLines={1}>
                        第 {c.worldId} 章 · {c.poem}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 11, fontWeight: '800', color: owned === R.piecesPerChapter ? colors.green : colors.teal }}>
                      {owned === R.piecesPerChapter ? '已集齐' : `${owned} / ${R.piecesPerChapter}`}
                    </Text>
                  </View>
                </Panel>
              )
            })}
          </View>

          <Text style={{ marginTop: 16, fontSize: 11, color: '#8fb3b3', textAlign: 'center' }}>
            已点亮 {Save.totalPieces()} / {R.totalPieces} 块 · 共 {Save.totalStars()} 星
          </Text>
        </View>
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
})
