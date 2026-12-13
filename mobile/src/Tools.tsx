import { useState, useEffect } from 'react'
import { Alert } from 'react-native'
import { File, Paths } from 'expo-file-system'
import * as Picker from 'expo-document-picker'
import * as Share from 'expo-sharing'
import { B, T, Row, Card } from './ui'
import { save, useData, db, device, remember, owner } from './store'
import { seconds, decodeBackup, type Clock } from './extras'
export function Focus() {
  const [clock, set] = useState<Clock>(() => JSON.parse(device('focus') || '{}'))
  const [, update] = useState(0)
  const n = seconds(clock)
  useEffect(() => {
    if (!clock.end || !n) return
    const timer = setInterval(() => update(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [clock, !!n])
  function change(next: Clock) {
    remember('focus', JSON.stringify(next))
    set(next)
  }
  return (
    <Card>
      <Row>
        <T size={18}>Focus</T>
        {n > 0 ? (
          <>
            <T size={22}>
              {Math.floor(n / 60)}:{String(n % 60).padStart(2, '0')}
            </T>
            <B
              label={clock.end ? 'Pause' : 'Resume'}
              act={() => change(clock.end ? { left: n } : { end: Date.now() + n * 1000 })}
            />
          </>
        ) : clock.end ? (
          <T>Session complete</T>
        ) : (
          [15, 25, 50].map((m) => (
            <B key={m} label={m + ' min'} act={() => change({ end: Date.now() + m * 60000 })} />
          ))
        )}
        {clock.end || clock.left ? <B label="Reset" act={() => change({})} /> : null}
      </Row>
    </Card>
  )
}
export function Backup() {
  const { owner: account, items } = useData()
  async function backup() {
    const target = new File(Paths.cache, 'StreakNote-' + Date.now() + '.json')
    try {
      if (!(await Share.isAvailableAsync())) throw Error()
      target.create()
      target.write(JSON.stringify({ format: 'streaknote-1', items }))
      await Share.shareAsync(target.uri, { mimeType: 'application/json', UTI: 'public.json' })
    } catch {
      Alert.alert('Unable to share backup')
    } finally {
      if (target.exists) target.delete()
    }
  }
  async function restore() {
    try {
      const result = await Picker.getDocumentAsync({
        type: 'application/json',
        copyToCacheDirectory: true,
      })
      if (result.canceled) return
      const file = new File(result.assets[0].uri)
      if (file.size > 25000000) throw Error()
      const records = decodeBackup(await file.text())
      if (owner() !== account) return
      Alert.alert(
        'Import backup?',
        records.length +
          ' records found. Existing IDs, including deleted records, are skipped. Imported records sync on this account.',
        [
          { text: 'Cancel' },
          {
            text: 'Import',
            onPress: () => {
              if (owner() !== account) return
              try {
                const add = records.filter(
                  (x) =>
                    !db.getFirstSync('SELECT 1 FROM records WHERE owner=? AND id=?', account, x.id),
                )
                if (add.length) save(...add)
                Alert.alert('Imported ' + add.length + ' records')
              } catch {
                Alert.alert('Import failed')
              }
            },
          },
        ],
      )
    } catch {
      Alert.alert('Choose a valid StreakNote JSON backup under 25 MB')
    }
  }
  return (
    <Card>
      <T size={19}>Backup & privacy</T>
      <T soft>Backups contain readable text and your profile. Store them privately.</T>
      <Row>
        <B label="Save backup" act={backup} />
        <B label="Restore" act={restore} />
      </Row>
    </Card>
  )
}
