import { Text, View, Pressable } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { T, usePalette } from './ui'
export function Progress({
  done,
  due,
  checked,
  live,
  late,
  streaks,
}: {
  done: number
  due: number
  checked: number
  live: number
  late: number
  streaks: number
}) {
  const total = due + live
  const percent = total ? Math.round(((done + checked) * 100) / total) : 0
  return (
    <View style={{ backgroundColor: '#103F35', borderRadius: 26, padding: 21, gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ color: '#b6dcd0', fontWeight: '600', letterSpacing: 1.7, fontSize: 12 }}>
          TODAY
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Ionicons name="flame" size={18} color="#ffbd76" />
          <Text style={{ color: '#fff', fontWeight: '600' }}>
            {streaks} active {streaks === 1 ? 'streak' : 'streaks'}
          </Text>
        </View>
      </View>
      <Text
        style={{ color: '#fff', fontSize: total ? 42 : 26, fontWeight: '700', letterSpacing: -1 }}
      >
        {total ? percent + '%' : 'Your day is open'}
      </Text>
      {total ? (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: percent }}
          style={{ height: 8, borderRadius: 8, backgroundColor: '#356459' }}
        >
          <View
            style={{
              height: 8,
              borderRadius: 8,
              backgroundColor: '#a1efc9',
              width: (percent + '%') as `${number}%`,
            }}
          />
        </View>
      ) : (
        <Text style={{ color: '#d6ede4' }}>
          Add your first task or start a habit to track your day.
        </Text>
      )}
      <View
        style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}
      >
        {[
          [done, 'Done'],
          [due - done, 'Pending'],
          [late, 'Overdue'],
          [checked + '/' + live, 'Habits'],
        ].map(([value, label]) => (
          <View key={label}>
            <Text
              style={{
                fontSize: 20,
                fontWeight: '700',
                color: label === 'Overdue' && late ? '#ffbd92' : 'white',
              }}
            >
              {value}
            </Text>
            <Text style={{ color: '#c8e2da', fontSize: 13 }}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}
export function Capture({ index, title, act }: { index: number; title: string; act: () => void }) {
  const p = usePalette()
  const icons = [
    'checkmark-circle-outline',
    'document-text-outline',
    'list-outline',
    'flame-outline',
  ] as const
  return (
    <Pressable
      accessibilityRole="button"
      onPress={act}
      style={({ pressed }) => ({
        padding: 18,
        borderRadius: 20,
        backgroundColor: p.card,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 15,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ padding: 12, borderRadius: 16, backgroundColor: p.line }}>
        <Ionicons name={icons[index]} color={p.accent} size={26} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <T size={19}>{title}</T>
        <T soft size={14}>
          {
            [
              'Set a deadline or reminder',
              'Save an idea for later',
              'Break it down into steps',
              'Build a daily or weekly routine',
            ][index]
          }
        </T>
      </View>
      <Ionicons name="chevron-forward" color={p.muted} size={18} />
    </Pressable>
  )
}
