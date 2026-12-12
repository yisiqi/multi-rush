/**
 * PIN 输入框 —— 复用游戏数字键盘，用于进入存档 / 设置密码。
 * 位数来自仓库根唯一配置源 config/gameplay.js。
 */
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { config as G } from '../../../config/gameplay'
import { SFX } from '../core/audio'
import { Hapt } from '../core/haptics'
import { useTheme } from '../theme/ThemeProvider'
import { Dialog } from './sheet'
import { Button, Keypad, type KeyValue } from './ui'

const PIN_LENGTH = G.account.pin.length

export function PinPrompt({
  title,
  subtitle,
  onCancel,
  onSubmit,
}: {
  title: string
  subtitle?: string
  onCancel: () => void
  /** 返回 false 表示校验失败，会清空并提示 */
  onSubmit: (pin: string) => boolean | Promise<boolean>
}) {
  const { colors } = useTheme()
  const [digits, setDigits] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (pin: string) => {
    if (busy) return
    setBusy(true)
    let ok = false
    try {
      ok = await onSubmit(pin)
    } catch {
      ok = false
    }
    setBusy(false)
    if (!ok) {
      setError('密码不对，再试一次')
      setDigits('')
      Hapt.wrong()
    }
  }

  const onKey = (k: KeyValue) => {
    if (busy) return
    if (k === 'delete') {
      setDigits((d) => d.slice(0, -1))
      setError('')
      return
    }
    if (k === 'ok') {
      if (digits.length === PIN_LENGTH) void submit(digits)
      return
    }
    if (digits.length >= PIN_LENGTH) return
    const next = digits + k
    setDigits(next)
    setError('')
    SFX.play(SFX.ID.KEY, { vol: 0.2, throttle: 28 })
    if (next.length === PIN_LENGTH) void submit(next)
  }

  return (
    <Dialog
      visible
      onClose={onCancel}
      title={title}
      actions={
        <Button label="取消" variant="secondary" onPress={onCancel} style={{ width: '100%' }} />
      }
    >
      {subtitle ? (
        <Text style={{ fontSize: 13, color: colors.muted, marginTop: 6 }}>{subtitle}</Text>
      ) : null}

      <View style={styles.dots}>
        {Array.from({ length: PIN_LENGTH }).map((_, i) => (
          <View
            key={i}
            style={[
              styles.dot,
              {
                backgroundColor: i < digits.length ? colors.accent : 'transparent',
                borderColor: i < digits.length ? colors.accentEdge : colors.lineStrong,
              },
            ]}
          />
        ))}
      </View>

      <Text style={[styles.hint, { color: error ? colors.warn : colors.muted }]}>
        {error || (busy ? '校验中…' : `输入 ${PIN_LENGTH} 位数字密码`)}
      </Text>

      <View style={{ width: 264, alignSelf: 'center', marginTop: 8 }}>
        <Keypad onKey={onKey} canConfirm={digits.length === PIN_LENGTH} keyHeight={54} />
      </View>
    </Dialog>
  )
}

const styles = StyleSheet.create({
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
    marginTop: 18,
    marginBottom: 8,
  },
  dot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
  },
  hint: { textAlign: 'center', fontSize: 12, fontWeight: '600', marginTop: 4 },
})
