/**
 * 外观设置 —— 跟随系统 / 日间 / 夜间。
 * 对应 Web 版顶栏的 theme-picker 菜单。
 */
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { useTheme } from '../theme/ThemeProvider'
import type { ThemeMode } from '../core/types'
import { Icon } from './ui'
import type { IconName } from './icons'
import { Sheet } from './sheet'

const OPTIONS: { mode: ThemeMode; label: string; desc: string; icon: IconName }[] = [
  { mode: 'auto', label: '跟随系统', desc: '随手机深色模式自动切换', icon: 'spark' },
  { mode: 'day', label: '日间', desc: '明亮的藏宝图', icon: 'sun' },
  { mode: 'night', label: '夜间', desc: '睡前也能玩', icon: 'moon' },
]

export function ThemeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors, mode, setMode } = useTheme()

  return (
    <Sheet visible={visible} onClose={onClose} labelledBy="外观设置">
      <View style={styles.head}>
        <Text style={[styles.title, { color: colors.text }]}>外观</Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="关闭外观设置" hitSlop={8} style={styles.close}>
          <Icon name="close" size={20} color={colors.muted} />
        </Pressable>
      </View>

      <View style={{ gap: 6 }}>
        {OPTIONS.map((opt) => {
          const active = mode === opt.mode
          return (
            <Pressable
              key={opt.mode}
              onPress={() => {
                setMode(opt.mode)
                onClose()
              }}
              accessibilityRole="button"
              accessibilityLabel={opt.label}
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [
                styles.row,
                {
                  backgroundColor: active ? colors.accent : colors.gameKey,
                  borderColor: active ? colors.accentEdge : colors.gameLine,
                  transform: [{ translateY: pressed ? 1 : 0 }],
                },
              ]}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active ? '#fff3d3' : colors.surface,
                }}
              >
                <Icon name={opt.icon} size={19} color={active ? colors.accentInk : colors.teal} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: active ? colors.accentInk : colors.text }}>
                  {opt.label}
                </Text>
                <Text style={{ fontSize: 11, color: active ? '#6b4a2f' : colors.muted, marginTop: 2 }}>
                  {opt.desc}
                </Text>
              </View>
              {active ? <Icon name="check" size={20} color={colors.accentInk} /> : null}
            </Pressable>
          )
        })}
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: { fontSize: 22, fontWeight: '800' },
  close: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  row: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
})