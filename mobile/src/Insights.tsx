import { View } from 'react-native'
import { useData } from './store'
import { report } from './core'
import { Card, T, usePalette } from './ui'
export function Insights() {
  const p = usePalette()
  const { days, periods, habits } = report(useData((s) => s.items))
  const max = Math.max(1, ...days.map((x) => x.finished))
  return (
    <>
      <T size={22}>Your progress</T>
      <Card>
        <T size={18}>Tasks completed · last 30 days</T>
        <View style={{ height: 76, flexDirection: 'row', alignItems: 'flex-end', gap: 3 }}>
          {days.map((d) => (
            <View
              key={d.d}
              accessible
              accessibilityLabel={d.d + ' ' + d.finished + ' completed'}
              style={{
                flex: 1,
                height: d.finished ? (72 * d.finished) / max : 2,
                backgroundColor: d.finished ? p.accent : p.line,
                borderRadius: 4,
              }}
            />
          ))}
        </View>
        {periods.map((r) => (
          <T key={r.n}>
            {r.n === 1 ? 'Today' : r.n + ' days'} · {r.finished} finished · {r.missed} missed
          </T>
        ))}
      </Card>
      {habits.map(({ h, s, rates }) => (
        <Card key={h.id}>
          <T size={18}>{h.title || 'Untitled habit'}</T>
          <T>
            7 days · {rates[0]} 30 days · {rates[1]}
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            {days.map(({ d }) => {
              const hit = s.hits.has(d)
              return (
                <View
                  accessible
                  accessibilityLabel={d + (hit ? ' completed' : ' no check-in')}
                  key={d}
                  style={{
                    width: '8%',
                    aspectRatio: 1,
                    borderRadius: 6,
                    backgroundColor: hit ? p.accent : p.line,
                  }}
                />
              )
            })}
          </View>
          <T soft>Last 30 days · filled squares are check-ins</T>
          <T>
            Best streak {s.longest} · Now {s.current}
          </T>
          <T soft>
            {s.history
              .slice(-10)
              .map(
                (v) =>
                  v.start +
                  ' ' +
                  (v.met
                    ? '✓'
                    : s.protectedDays.includes(v.start)
                      ? 'protected'
                      : s.misses.includes(v.start)
                        ? 'missed'
                        : 'open'),
              )
              .join('  ')}
          </T>
        </Card>
      ))}
    </>
  )
}
