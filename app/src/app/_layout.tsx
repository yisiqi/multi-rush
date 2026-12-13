import { useEffect, useState } from 'react'
import { ActivityIndicator, AppState, View } from 'react-native'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import { Save } from '../core/storage'
import { SFX } from '../core/audio'
import { Profiles } from '../core/profiles'
import { ThemeProvider, useTheme } from '../theme/ThemeProvider'

/** 存档是异步读取的，读完再挂载 UI，避免首屏闪烁成空进度 */
function ThemedApp() {
  const { name, colors } = useTheme()
  return (
    <>
      <StatusBar style={name === 'day' ? 'dark' : 'light'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.page },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="play" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="album" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="profiles" options={{ animation: 'fade' }} />
        <Stack.Screen name="result" options={{ animation: 'fade' }} />
      </Stack>
    </>
  )
}

export default function RootLayout() {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const audioState = AppState.addEventListener('change', state => SFX.setForeground(state === 'active'))
    Profiles.load()
      .then(() => {
        const active = Profiles.active
        if (active) Save.attach(active.save)
        else Save.detach()
        SFX.setEnabled(Save.data.settings.sound !== false)
        SFX.init()
      })
      .finally(() => setReady(true))
    return () => audioState.remove()
  }, [])

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f1f1e7' }}>
        <ActivityIndicator />
      </View>
    )
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ThemedApp />
      </ThemeProvider>
    </SafeAreaProvider>
  )
}
