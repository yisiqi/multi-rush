/**
 * 存档选择 / 管理页。
 *
 * 游戏从这里开始：先建新存档或选已有存档，进入后每个玩家有各自进度。
 * 进入前能看到排行榜（按星星 / 拼图 / 金币折算），存档可设数字 PIN。
 */
import { useMemo, useState } from 'react'
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { config as G, rules as R } from '../../../config/gameplay'
import {
  AVATARS,
  leaderboard,
  Profiles,
  statsOf,
  useProfiles,
  type Profile,
} from '../core/profiles'
import { SFX } from '../core/audio'
import { Hapt } from '../core/haptics'
import { useTheme } from '../theme/ThemeProvider'
import { Button, FONT_DISPLAY, Icon } from '../components/ui'
import { Sheet } from '../components/sheet'
import { PinPrompt } from '../components/pin-prompt'

type Mode = 'create' | 'manage' | null

/** PIN 位数与校验正则：位数来自配置 */
const PIN_LENGTH = G.account.pin.length
const PIN_RE = new RegExp(`^\\d{${PIN_LENGTH}}$`)

export default function ProfilesScreen() {
  const { colors, name: themeName } = useTheme()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const { profiles, activeId } = useProfiles()

  const [mode, setMode] = useState<Mode>(null)
  const [editing, setEditing] = useState<Profile | null>(null)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [createName, setCreateName] = useState('')
  const [createAvatar, setCreateAvatar] = useState<string>(AVATARS[0])
  const [createPin, setCreatePin] = useState('')
  const [createPinOn, setCreatePinOn] = useState(false)
  const [formError, setFormError] = useState('')
  const [renameValue, setRenameValue] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [managePinOpen, setManagePinOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState(false)

  const night = themeName === 'night'
  const landscape = width > height
  const roomy = landscape && width >= 900
  const contentW = Math.min(width - 24, roomy ? 1180 : 980)
  const cols = roomy ? 3 : width >= 600 ? 3 : 2
  const gap = roomy ? 16 : 12
  const cardW = Math.floor((contentW - gap * (cols - 1)) / cols)
  const narrowCard = cardW < 250
  const ranked = useMemo(() => leaderboard(profiles), [profiles])
  const active = profiles.find((p) => p.id === activeId) ?? null

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 1600)
  }

  const enter = async (profile: Profile, pin?: string) => {
    if (busy) return
    setBusy(true)
    const ok = await Profiles.select(profile.id, pin)
    setBusy(false)
    if (!ok) {
      setToast('密码不对，再试一次')
      return
    }
    SFX.play(SFX.ID.TAP, { vol: 0.32 })
    Hapt.confirm()
    router.replace('/')
  }

  const tapProfile = (profile: Profile) => {
    if (profile.id === activeId) {
      void enter(profile)
      return
    }
    if (profile.pin) {
      setPendingId(profile.id)
      return
    }
    void enter(profile)
  }

  const openCreate = () => {
    setCreateName('')
    setCreateAvatar(AVATARS[0])
    setCreatePin('')
    setCreatePinOn(false)
    setFormError('')
    setMode('create')
  }

  const submitCreate = async () => {
    const name = createName.trim()
    if (!name) {
      setFormError('先给存档起个名字')
      return
    }
    if (createPinOn && !PIN_RE.test(createPin)) {
      setFormError(`密码要 ${PIN_LENGTH} 位数字`)
      return
    }
    setBusy(true)
    await Profiles.create({
      name,
      avatar: createAvatar,
      pin: createPinOn ? createPin : null,
    })
    setBusy(false)
    setMode(null)
    Hapt.reward()
    router.replace('/')
  }

  const openManage = (profile: Profile) => {
    setEditing(profile)
    setRenameValue(profile.name)
    setConfirmDelete(false)
    setMode('manage')
  }

  const doDelete = async () => {
    if (!editing) return
    await Profiles.remove(editing.id)
    setConfirmDelete(false)
    setEditing(null)
    setMode(null)
    showToast('存档已删除')
  }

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
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + 24,
          paddingHorizontal: 12,
          alignItems: 'center',
        }}
        bounces={false}
      >
        <View style={{ width: contentW }}>
          {/* 顶部 */}
          <View style={styles.topRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.kicker, { fontFamily: FONT_DISPLAY }]}>MULTIRUSH</Text>
              <Text style={[styles.title, { color: '#ffe0a3', fontFamily: FONT_DISPLAY }]}>选择存档</Text>
              <Text style={styles.subtitle}>每个人的进度独立保存 · 进入前先看排行榜</Text>
            </View>
            {active ? (
              <Pressable
                onPress={() => void enter(active)}
                accessibilityRole="button"
                accessibilityLabel={`继续 ${active.name} 的冒险`}
                style={({ pressed }) => [styles.continueBtn, pressed && { transform: [{ translateY: 2 }] }]}
              >
                <Text style={{ fontSize: 15, fontWeight: '800', color: '#392e23' }}>
                  继续 {active.name}
                </Text>
                <Icon name="arrow" size={18} color="#392e23" />
              </Pressable>
            ) : null}
          </View>

          {/* 排行榜 */}
          {ranked.length ? (
            <View style={[styles.rankCard, { backgroundColor: colors.gameBoard, borderColor: colors.gameEdge }]}>
              <View style={styles.rankHead}>
                <Text style={[styles.rankTitle, { color: colors.text }]}>排行榜</Text>
                <Text style={{ fontSize: 11, color: colors.muted }}>{`★ 星星 · 拼图 / ${R.totalPieces}`}</Text>
              </View>
              {ranked.map(({ profile, stats, rank }) => {
                const isActive = profile.id === activeId
                return (
                  <View key={profile.id} style={styles.rankRow}>
                    <Text
                      style={[
                        styles.rankNo,
                        { color: rank === 1 ? '#f2b45a' : rank === 2 ? '#b8c6cf' : rank === 3 ? '#c98d5a' : colors.muted },
                      ]}
                    >
                      {rank}
                    </Text>
                    <Text style={{ fontSize: 20 }}>{profile.avatar}</Text>
                    <Text
                      style={{ flex: 1, fontSize: 14, fontWeight: '800', color: colors.text }}
                      numberOfLines={1}
                    >
                      {profile.name}
                      {isActive ? '（当前）' : ''}
                    </Text>
                    {profile.pin ? <Icon name="lock" size={13} color={colors.muted} /> : null}
                    <Text style={{ fontSize: 13, fontWeight: '800', color: colors.gold }}>★ {stats.stars}</Text>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: colors.teal }}>
                      {stats.pieces} / {R.totalPieces}
                    </Text>
                  </View>
                )
              })}
            </View>
          ) : null}

          {/* 存档卡片 */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, marginTop: gap }}>
            {profiles.map((profile) => {
              const stats = statsOf(profile.save)
              const rank = ranked.find((r) => r.profile.id === profile.id)?.rank ?? 0
              const isActive = profile.id === activeId
              return (
                <Pressable
                  key={profile.id}
                  onPress={() => tapProfile(profile)}
                  accessibilityRole="button"
                  accessibilityLabel={`存档 ${profile.name}，第 ${rank} 名，${stats.stars} 星，拼图 ${stats.pieces} / ${R.totalPieces}${profile.pin ? '，有密码' : ''}`}
                  style={({ pressed }) => [
                    styles.card,
                    {
                      width: cardW,
                      backgroundColor: colors.gameBoard,
                      borderColor: isActive ? '#ffcb79' : colors.gameEdge,
                      transform: [{ scale: pressed ? 0.985 : 1 }],
                    },
                  ]}
                >
                  <View style={styles.cardTop}>
                    <View
                      style={[
                        styles.avatar,
                        narrowCard && { width: 38, height: 38, borderRadius: 19 },
                        {
                          backgroundColor: isActive ? '#ffdc94' : colors.surface,
                          borderColor: isActive ? '#ffedba' : colors.line,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: roomy ? 34 : narrowCard ? 22 : 28 }}>{profile.avatar}</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={[styles.name, narrowCard && { fontSize: 15 }, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {profile.name}
                      </Text>
                      <Text
                        style={{
                          fontSize: narrowCard ? 10 : 11,
                          fontWeight: '700',
                          color: colors.teal,
                          marginTop: 2,
                        }}
                        numberOfLines={1}
                      >
                        第 {rank} 名
                      </Text>
                    </View>
                    {profile.pin ? (
                      <View
                        style={[
                          styles.lockBadge,
                          narrowCard && { width: 20, height: 20, borderRadius: 10 },
                          { backgroundColor: colors.inset },
                        ]}
                      >
                        <Icon name="lock" size={narrowCard ? 10 : 12} color={colors.muted} />
                      </View>
                    ) : null}
                    <Pressable
                      onPress={() => openManage(profile)}
                      accessibilityRole="button"
                      accessibilityLabel={`管理 ${profile.name}`}
                      hitSlop={10}
                      style={[styles.moreBtn, narrowCard && { width: 24, height: 24 }]}
                    >
                      <Text style={{ fontSize: 16, fontWeight: '800', color: colors.muted }}>⋯</Text>
                    </Pressable>
                  </View>

                  <View style={styles.statsRow}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: colors.gold }}>★ {stats.stars}</Text>
                    <Text style={{ fontSize: 11, color: colors.muted }}>
                      {stats.cleared} / {R.totalLevels} 幕
                    </Text>
                  </View>
                  <View style={[styles.progressTrack, { backgroundColor: colors.gameKeyShadow }]}>
                    <View
                      style={{
                        width: `${Math.round((stats.cleared / R.totalLevels) * 100)}%`,
                        height: '100%',
                        borderRadius: 3,
                        backgroundColor: isActive ? '#57bc91' : '#8fbfa4',
                      }}
                    />
                  </View>
                  {isActive ? (
                    <View style={styles.currentTag}>
                      <Text style={{ fontSize: 10, fontWeight: '800', color: '#442d20' }}>当前存档</Text>
                    </View>
                  ) : null}
                </Pressable>
              )
            })}

            {/* 新建存档 */}
            <Pressable
              onPress={openCreate}
              accessibilityRole="button"
              accessibilityLabel="新建存档"
              style={({ pressed }) => [
                styles.card,
                styles.newCard,
                {
                  width: cardW,
                  borderColor: colors.lineStrong,
                  transform: [{ scale: pressed ? 0.985 : 1 }],
                },
              ]}
            >
              <View style={[styles.plusCircle, { borderColor: colors.lineStrong }]}>
                <Text style={{ fontSize: 28, fontWeight: '300', color: colors.teal }}>＋</Text>
              </View>
              <Text style={{ marginTop: 10, fontSize: 15, fontWeight: '800', color: colors.text }}>
                新建存档
              </Text>
              <Text style={{ marginTop: 3, fontSize: 11, color: colors.muted }}>给新玩家一个自己的进度</Text>
            </Pressable>
          </View>

          <Text style={styles.footHint}>
            点存档进入 · 点 ⋯ 可以改名 / 设密码 / 删除 · 密码只存在本机
          </Text>
        </View>
      </ScrollView>

      {toast ? (
        <View pointerEvents="none" style={[styles.toast, { bottom: insets.bottom + 24 }]}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: '#fffdf6' }}>{toast}</Text>
        </View>
      ) : null}

      {/* 新建存档 */}
      <Sheet visible={mode === 'create'} onClose={() => setMode(null)} labelledBy="新建存档">
        <Text style={[styles.sheetTitle, { color: colors.text }]}>新建存档</Text>
        <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>选个头像，起个名字就能出发</Text>

        <View style={styles.avatarRow}>
          {AVATARS.map((a) => {
            const selected = a === createAvatar
            return (
              <Pressable
                key={a}
                onPress={() => setCreateAvatar(a)}
                accessibilityRole="button"
                accessibilityLabel={`头像 ${a}`}
                accessibilityState={{ selected }}
                style={[
                  styles.avatarPick,
                  {
                    borderColor: selected ? colors.accentEdge : colors.line,
                    backgroundColor: selected ? colors.accent : colors.gameKey,
                  },
                ]}
              >
                <Text style={{ fontSize: 24 }}>{a}</Text>
              </Pressable>
            )
          })}
        </View>

        <Text style={[styles.fieldLabel, { color: colors.muted }]}>存档名字</Text>
        <TextInput
          value={createName}
          onChangeText={(v) => {
            setCreateName(v)
            setFormError('')
          }}
          placeholder="例如：小探险家"
          placeholderTextColor={colors.muted}
          maxLength={10}
          accessibilityLabel="存档名字"
          style={[
            styles.input,
            { color: colors.text, backgroundColor: colors.surface, borderColor: colors.line },
          ]}
        />

        <Pressable
          onPress={() => {
            setCreatePinOn((v) => !v)
            setFormError('')
          }}
          accessibilityRole="switch"
          accessibilityState={{ checked: createPinOn }}
          accessibilityLabel={`设置 ${PIN_LENGTH} 位数字密码`}
          style={styles.pinToggle}
        >
          <View
            style={[
              styles.checkbox,
              {
                borderColor: createPinOn ? colors.accentEdge : colors.lineStrong,
                backgroundColor: createPinOn ? colors.accent : 'transparent',
              },
            ]}
          >
            {createPinOn ? <Icon name="check" size={14} color={colors.accentInk} /> : null}
          </View>
          <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>{`设置 ${PIN_LENGTH} 位数字密码`}</Text>
        </Pressable>

        {createPinOn ? (
          <TextInput
            value={createPin}
            onChangeText={(v) => {
              setCreatePin(v.replace(/\D/g, '').slice(0, PIN_LENGTH))
              setFormError('')
            }}
            placeholder={`输入 ${PIN_LENGTH} 位数字`}
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={PIN_LENGTH}
            accessibilityLabel={`${PIN_LENGTH} 位数字密码`}
            style={[
              styles.input,
              { color: colors.text, backgroundColor: colors.surface, borderColor: colors.line },
            ]}
          />
        ) : null}

        {formError ? (
          <Text style={{ color: colors.warn, fontSize: 12, fontWeight: '700', marginTop: 8 }}>{formError}</Text>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
          <Button label="取消" variant="secondary" style={{ flex: 1 }} onPress={() => setMode(null)} />
          <Button label="创建并进入" icon="arrow" style={{ flex: 1.4 }} onPress={() => void submitCreate()} />
        </View>
      </Sheet>

      {/* 存档管理 */}
      <Sheet visible={mode === 'manage'} onClose={() => setMode(null)} labelledBy="存档设置">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ fontSize: 26 }}>{editing?.avatar}</Text>
          <Text style={[styles.sheetTitle, { color: colors.text, flex: 1 }]}>存档设置</Text>
        </View>

        <Text style={[styles.fieldLabel, { color: colors.muted }]}>名字</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            value={renameValue}
            onChangeText={setRenameValue}
            maxLength={10}
            accessibilityLabel="修改存档名字"
            style={[
              styles.input,
              { flex: 1, color: colors.text, backgroundColor: colors.surface, borderColor: colors.line },
            ]}
          />
          <Button
            label="保存"
            variant="secondary"
            style={{ minWidth: 76 }}
            onPress={async () => {
              if (!editing) return
              await Profiles.rename(editing.id, renameValue)
              showToast('名字已更新')
            }}
          />
        </View>

        <Text style={[styles.fieldLabel, { color: colors.muted }]}>密码保护</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button
            label={editing?.pin ? '修改密码' : '设置密码'}
            variant="secondary"
            onPress={() => setManagePinOpen(true)}
          />
          {editing?.pin ? (
            <Button
              label="取消密码"
              variant="secondary"
              onPress={async () => {
                if (!editing) return
                await Profiles.setPin(editing.id, null)
                setEditing({ ...editing, pin: null })
                showToast('已取消密码')
              }}
            />
          ) : null}
        </View>
        <Text style={{ fontSize: 11, color: colors.muted, marginTop: 6 }}>
          {editing?.pin
            ? `此存档已加锁，进入时需要输入 ${PIN_LENGTH} 位密码。`
            : '未设密码，任何拿到这台设备的人都能进入。'}
        </Text>

        <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 14 }} />

        {confirmDelete ? (
          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.warn }}>
              确定删除「{editing?.name}」？进度无法恢复。
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button label="先不删" variant="secondary" style={{ flex: 1 }} onPress={() => setConfirmDelete(false)} />
              <Button label="确认删除" style={{ flex: 1 }} onPress={() => void doDelete()} />
            </View>
          </View>
        ) : (
          <Button
            label="删除这个存档"
            variant="secondary"
            onPress={() => setConfirmDelete(true)}
            style={{ width: '100%' }}
          />
        )}

        <View style={{ marginTop: 12 }}>
          <Button label="完成" onPress={() => setMode(null)} style={{ width: '100%' }} />
        </View>
      </Sheet>

      {/* 进入有密码的存档 */}
      {pendingId ? (
      <PinPrompt
        title="输入密码"
        subtitle={`这个存档设置了密码，输入 ${PIN_LENGTH} 位数字进入`}
        onCancel={() => setPendingId(null)}
        onSubmit={async (pin) => {
          const profile = profiles.find((p) => p.id === pendingId)
          if (!profile) return false
          if (!Profiles.verifyPin(profile.id, pin)) return false
          setPendingId(null)
          await enter(profile, pin)
          return true
        }}
      />
      ) : null}

      {/* 设置 / 修改密码 */}
      {managePinOpen ? (
      <PinPrompt
        title={editing?.pin ? '修改密码' : '设置密码'}
        subtitle={`输入新的 ${PIN_LENGTH} 位数字密码`}
        onCancel={() => setManagePinOpen(false)}
        onSubmit={async (pin) => {
          if (!editing) return false
          await Profiles.setPin(editing.id, pin)
          setEditing({ ...editing, pin: { salt: '', hash: 'set' } })
          setManagePinOpen(false)
          showToast('密码已保存')
          return true
        }}
      />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  kicker: { fontSize: 10, fontWeight: '800', letterSpacing: 4, color: '#ffe8b3' },
  title: { fontSize: 38, fontWeight: '800', letterSpacing: -1, marginTop: 2 },
  subtitle: { fontSize: 13, color: '#c8ddd5', marginTop: 4 },
  continueBtn: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ffcb79',
    borderWidth: 1,
    borderColor: '#ffedba',
    shadowColor: '#a96d47',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  rankCard: {
    marginTop: 14,
    borderRadius: 16,
    borderWidth: 2,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
  },
  rankHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rankTitle: { fontSize: 15, fontWeight: '800' },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 28 },
  rankNo: { width: 18, textAlign: 'center', fontSize: 15, fontWeight: '800' },
  card: {
    borderRadius: 18,
    borderWidth: 2,
    padding: 14,
    minHeight: 150,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 17, fontWeight: '800' },
  lockBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreBtn: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  statsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 6 },
  currentTag: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: '#ffdc94',
  },
  newCard: {
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  plusCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  footHint: { marginTop: 16, fontSize: 11, color: '#8fb3b3', textAlign: 'center' },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: '#172f39',
  },
  sheetTitle: { fontSize: 22, fontWeight: '800' },
  avatarRow: { flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap' },
  avatarPick: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 2, marginTop: 14, marginBottom: 6 },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 16,
    fontWeight: '700',
  },
  pinToggle: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
