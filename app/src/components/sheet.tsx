/**
 * 底部弹层 / 居中确认框 —— 对应 Web 版的 <dialog>。
 * RN 没有原生 dialog，用 Modal + 遮罩手搓；手机贴底，平板居中。
 */
import type { ReactNode } from 'react'
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useTheme } from '../theme/ThemeProvider'
import { Icon } from './ui'

export function Sheet({
  visible,
  onClose,
  children,
  labelledBy,
}: {
  visible: boolean
  onClose: () => void
  children: ReactNode
  labelledBy?: string
}) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const centered = width >= 600

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.backdrop, centered && styles.backdropCentered]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="关闭弹层"
        />
        <View
          accessibilityViewIsModal
          accessibilityLabel={labelledBy}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.gameBoard,
              borderColor: colors.gameEdge,
              paddingBottom: centered ? 20 : insets.bottom + 12,
            },
            centered
              ? { marginHorizontal: 24, borderRadius: 22, maxHeight: '86%' }
              : { borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: '92%' },
          ]}
        >
          {children}
        </View>
      </View>
    </Modal>
  )
}

export function Dialog({
  visible,
  onClose,
  title,
  children,
  actions,
}: {
  visible: boolean
  onClose: () => void
  title: string
  children?: ReactNode
  actions: ReactNode
}) {
  const { colors } = useTheme()

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.backdrop, styles.backdropCentered]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="关闭对话框"
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.dialog,
            {
              backgroundColor: colors.gameBoard,
              borderColor: colors.gameEdge,
            },
          ]}
        >
          <View style={styles.dialogHead}>
            <Text style={[styles.dialogTitle, { color: colors.text }]}>{title}</Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="关闭"
              style={styles.closeBtn}
              hitSlop={8}
            >
              <Icon name="close" size={20} color={colors.muted} />
            </Pressable>
          </View>
          {children}
          <View style={{ marginTop: 16 }}>{actions}</View>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(7, 22, 38, 0.58)',
    justifyContent: 'flex-end',
  },
  backdropCentered: { justifyContent: 'center', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    borderWidth: 2,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    marginHorizontal: 20,
    borderWidth: 2,
    borderRadius: 20,
    padding: 18,
  },
  dialogHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  dialogTitle: { flex: 1, fontSize: 20, fontWeight: '800' },
  closeBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
})