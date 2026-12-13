import { useEffect, useState } from 'react'
import { Alert, Platform, View, ScrollView, Image, Pressable } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import * as Apple from 'expo-apple-authentication'
import * as Picker from 'expo-image-picker'
import { Cloud, provider } from './cloud'
import { useData, enterGuest, save } from './store'
import { fresh, day, local, type Item } from './core'
import { B, Card, Field, Row, T, usePalette } from './ui'
import { enable } from './reminders'

export function Avatar({ prefs, act }: { prefs: Item; act: () => void }) {
  const p = usePalette()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Profile and settings"
      onPress={act}
      style={{
        backgroundColor: p.line,
        width: 52,
        height: 52,
        borderRadius: 26,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {prefs.photo ? (
        <Image source={{ uri: prefs.photo }} style={{ height: 52, width: 52, borderRadius: 26 }} />
      ) : (
        <T size={20}>{(prefs.name || prefs.full || 'S').trim().slice(0, 1).toUpperCase()}</T>
      )}
    </Pressable>
  )
}
export function Welcome({ splash = false }: { splash?: boolean }) {
  const p = usePalette()
  const [mode, set] = useState('')
  const [apple, show] = useState(false)
  const [busy, working] = useState(false)
  useEffect(() => {
    if (Platform.OS === 'ios')
      Apple.isAvailableAsync()
        .then(show)
        .catch(() => show(false))
  }, [])
  const google = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID
  const url = process.env.EXPO_PUBLIC_API_URL
  async function social(type: 'google' | 'apple') {
    if (busy) return
    working(true)
    try {
      if (type === 'apple') {
        const a = await Apple.signInAsync({
          requestedScopes: [
            Apple.AppleAuthenticationScope.EMAIL,
            Apple.AppleAuthenticationScope.FULL_NAME,
          ],
        })
        if (a.identityToken) await provider(type, a.identityToken)
      } else {
        const { GoogleSignin } =
          require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin')
        GoogleSignin.configure({
          webClientId: google,
          iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
        })
        if (Platform.OS === 'android') await GoogleSignin.hasPlayServices()
        const result = await GoogleSignin.signIn()
        if (result.type === 'success' && result.data.idToken)
          await provider(type, result.data.idToken)
      }
    } catch (e) {
      if ((e as { code?: string }).code !== 'ERR_REQUEST_CANCELED')
        Alert.alert(
          'Sign-in unsuccessful',
          'Check your connection or use the original sign-in method.',
        )
    } finally {
      working(false)
    }
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, padding: 26, gap: 14, justifyContent: 'center' }}
      >
        <View
          style={{
            backgroundColor: p.accent,
            alignSelf: 'flex-start',
            padding: 17,
            borderRadius: 24,
          }}
        >
          <Ionicons name="flame" color={p.bg} size={38} />
        </View>
        <T size={38}>StreakNote</T>
        <T soft size={16}>
          Never lose track of what matters.
        </T>
        {!splash && (
          <>
            {mode ? (
              <>
                <Cloud initial={mode} />
                <B label="Back" act={() => set('')} />
              </>
            ) : (
              <>
                <View style={{ height: 16 }} />
                {url ? (
                  <>
                    <B label="Join Now" on act={() => set('register')} />
                    <B label="Login" act={() => set('login')} />
                    {!!google &&
                      (Platform.OS === 'android' ||
                        (!!process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID &&
                          !!process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME)) && (
                        <B label="Continue with Google" act={() => social('google')} />
                      )}
                    {apple && (
                      <Apple.AppleAuthenticationButton
                        buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
                        buttonStyle={Apple.AppleAuthenticationButtonStyle.BLACK}
                        cornerRadius={14}
                        style={{ height: 50 }}
                        onPress={() => social('apple')}
                      />
                    )}
                  </>
                ) : (
                  <T soft>Local mode · Sign-in needs a configured cloud service.</T>
                )}
                <B on={!url} label="Continue offline" act={enterGuest} />
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}
const steps = ['About you', 'Your priorities', 'Daily rhythm', 'Appearance', 'Reminders']
export function Setup() {
  const p = usePalette()
  const prefs = useData((s) => s.items.find((x) => x.id === 'prefs')) || fresh('settings', 'prefs')
  const i = prefs.step ?? 0
  const patch = (v: Partial<Item>) => save({ ...prefs, ...v })
  const field = (k: keyof Item, label: string) => (
    <Field key={k} label={label} value={String(prefs[k] || '')} set={(v) => patch({ [k]: v })} />
  )
  const advance = (skip = false) => {
    if (
      !skip &&
      i === 0 &&
      prefs.birth &&
      (!/^\d{4}-\d\d-\d\d$/.test(prefs.birth) ||
        day(local(prefs.birth)) !== prefs.birth ||
        prefs.birth > day())
    )
      return Alert.alert('Enter a valid birthday')
    if (!skip && i === 2) {
      if (
        [prefs.wake, prefs.sleep, prefs.workStart, prefs.workEnd].some(
          (v) => v && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v),
        )
      )
        return Alert.alert('Use 24-hour time · HH:mm')
      try {
        if (prefs.zone) new Intl.DateTimeFormat(undefined, { timeZone: prefs.zone })
      } catch {
        return Alert.alert('Use a timezone like Asia/Kolkata')
      }
    }
    if (skip && i === 0) patch({ birth: undefined, step: i + 1 })
    else if (skip && i === 2)
      patch({
        wake: undefined,
        sleep: undefined,
        workStart: undefined,
        workEnd: undefined,
        zone: undefined,
        step: i + 1,
      })
    else patch(i === 4 ? { step: undefined, configured: true } : { step: i + 1 })
  }
  async function photo() {
    try {
      const res = await Picker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.25,
        base64: true,
      })
      if (res.canceled) return
      const data = res.assets[0].base64
      if (!data || data.length > 300000) return Alert.alert('Choose a smaller portrait')
      patch({ photo: 'data:image/jpeg;base64,' + data })
    } catch {
      Alert.alert('Photo unavailable')
    }
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 22, gap: 16 }}
      >
        <T soft>STREAKNOTE / {i + 1} OF 5</T>
        <Row>
          {steps.map((s, n) => (
            <View
              key={s}
              style={{
                flex: 1,
                height: 5,
                borderRadius: 4,
                backgroundColor: n <= i ? p.accent : p.line,
              }}
            />
          ))}
        </Row>
        <T size={30}>{steps[i]}</T>
        {i === 0 && (
          <>
            <Row>
              <Avatar prefs={prefs} act={photo} />
              <B label="Choose photo" act={photo} />
              {!!prefs.photo && <B label="Remove" act={() => patch({ photo: undefined })} />}
            </Row>
            {field('full', 'Full name')}
            {field('name', 'Display name')}
            {field('birth', 'Birthday · optional YYYY-MM-DD')}
          </>
        )}
        {i === 1 && (
          <Row>
            {['Study', 'Work', 'Personal', 'Fitness', 'Business', 'Other'].map((v) => {
              const values = prefs.interests || []
              return (
                <B
                  key={v}
                  label={v}
                  on={values.includes(v)}
                  act={() =>
                    patch({
                      interests: values.includes(v)
                        ? values.filter((s) => s !== v)
                        : [...values, v],
                    })
                  }
                />
              )
            })}
          </Row>
        )}
        {i === 2 && (
          <>
            {field('wake', 'Wake up · HH:mm')}
            {field('sleep', 'Sleep · HH:mm')}
            {field('workStart', 'Work starts')}
            {field('workEnd', 'Work ends')}
            {field('zone', 'Home timezone · ' + Intl.DateTimeFormat().resolvedOptions().timeZone)}
            <T soft>Greetings and alarms follow device time when travelling.</T>
          </>
        )}
        {i === 3 && (
          <Row>
            {['System', 'Light', 'Dark'].map((t) => (
              <B
                key={t}
                label={t}
                act={() => patch({ theme: t })}
                on={(prefs.theme || 'System') === t}
              />
            ))}
          </Row>
        )}
        {i === 4 && (
          <Card>
            <B
              label="Allow local notifications"
              on={prefs.progress}
              act={async () => {
                try {
                  if (prefs.progress) return patch({ progress: false })
                  if (await enable()) patch({ progress: true })
                  else Alert.alert('Notifications denied', 'Enable them in system settings.')
                } catch {
                  Alert.alert('Could not request permission')
                }
              }}
            />
            <B
              label="Alarm-style reminders"
              on={prefs.alarm}
              act={() => patch({ alarm: !prefs.alarm })}
            />
            {['Upcoming', 'Deadline', 'At risk'].map((c) => (
              <B
                key={c}
                label={c === 'At risk' ? 'Streak alerts' : c + ' tasks'}
                on={!prefs.disabled?.includes(c)}
                act={() =>
                  patch({
                    disabled: prefs.disabled?.includes(c)
                      ? prefs.disabled.filter((v) => v !== c)
                      : [...(prefs.disabled || []), c],
                  })
                }
              />
            ))}
            <T>Quiet hours</T>
            <Row>
              {['22-07', '21-08', '23-06', '00-00'].map((q) => (
                <B
                  key={q}
                  label={q === '00-00' ? 'Off' : q}
                  on={(prefs.quiet || '22-07') === q}
                  act={() => patch({ quiet: q })}
                />
              ))}
            </Row>
            <T soft>Delivery depends on system permissions, Focus and battery settings.</T>
          </Card>
        )}
        <B label={i === 4 ? 'Finish' : 'Continue'} on act={() => advance()} />
        <Row>
          {i > 0 && <B label="Back" act={() => patch({ step: i - 1 })} />}
          {!prefs.configured && i < 4 && <B label="Skip this step" act={() => advance(true)} />}
          <B
            label={prefs.configured ? 'Close' : 'Skip remaining steps'}
            act={() => patch({ step: undefined, configured: true })}
          />
        </Row>
      </ScrollView>
    </SafeAreaView>
  )
}
