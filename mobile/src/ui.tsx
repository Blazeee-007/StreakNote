import { useData } from './store'
import { Text, View, Pressable, useColorScheme } from 'react-native'
import type { ReactNode } from 'react'
export function usePalette() {
  const theme = useData((s) => s.items.find((x) => x.id === 'prefs')?.theme)
  const system = useColorScheme()
  return theme === 'Dark' || (theme !== 'Light' && system === 'dark')
    ? {
        bg: '#101816',
        card: '#1b2724',
        ink: '#f5faf7',
        accent: '#79e1bd',
        muted: '#a6bcb6',
        line: '#334640',
      }
    : {
        bg: '#f4f6f3',
        card: '#ffffff',
        ink: '#162f29',
        accent: '#08684e',
        muted: '#576b65',
        line: '#dce5df',
      }
}
export function T({
  children,
  size = 16,
  soft = false,
}: {
  children: ReactNode
  size?: number
  soft?: boolean
}) {
  const p = usePalette()
  return (
    <Text
      style={{
        fontSize: size,
        color: soft ? p.muted : p.ink,
        letterSpacing: size >= 24 ? -0.7 : 0,
        fontWeight: size > 16 ? '700' : '400',
      }}
    >
      {children}
    </Text>
  )
}
export function Card({ children }: { children: ReactNode }) {
  return (
    <View style={{ backgroundColor: usePalette().card, padding: 17, gap: 10, borderRadius: 20 }}>
      {children}
    </View>
  )
}
export function B({ label, act, on = false }: { label: string; act: () => void; on?: boolean }) {
  const p = usePalette()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={act}
      style={({ pressed }) => ({
        opacity: pressed ? 0.6 : 1,
        maxWidth: '100%',
        minHeight: 48,
        minWidth: 48,
        justifyContent: 'center',
        paddingHorizontal: 12,
        borderRadius: 14,
        backgroundColor: on ? p.accent : p.card,
      })}
    >
      <Text style={{ color: on ? p.bg : p.accent, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  )
}
import { TextInput } from 'react-native'
export function Row({ children }: { children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
      {children}
    </View>
  )
}
export function Field({
  label,
  value,
  set,
  multi = false,
  secret = false,
}: {
  label: string
  value?: string
  set: (v: string) => void
  multi?: boolean
  secret?: boolean
}) {
  const p = usePalette()
  return (
    <View style={{ gap: 5 }}>
      <T soft size={13}>
        {label}
      </T>
      <TextInput
        accessibilityLabel={label}
        secureTextEntry={secret}
        autoCapitalize="none"
        multiline={multi}
        value={value || ''}
        onChangeText={set}
        style={{
          backgroundColor: p.card,
          color: p.ink,
          padding: 13,
          minHeight: multi ? 155 : 48,
          textAlignVertical: multi ? 'top' : 'center',
          borderRadius: 14,
          fontSize: 17,
        }}
      />
    </View>
  )
}
