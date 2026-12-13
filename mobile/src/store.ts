import { openDatabaseSync } from 'expo-sqlite'
import { create } from 'zustand'
import { randomUUID } from 'expo-crypto'
import { fresh, finish, schema, upsert, stamp, type Item } from './core'
export const db = openDatabaseSync('streak.db')
db.execSync(schema)
export const useData = create(() => ({
  owner: 'local',
  items: [] as Item[],
  status: 'Local only',
  revision: 0,
  ready: false,
  guest:
    !device('signedOut', 'local') &&
    !!db.getFirstSync(
      "SELECT 1 FROM records WHERE owner='local' UNION SELECT 1 FROM device WHERE owner='local' AND key='guest'",
    ),
  intent: '',
}))
export const owner = (): string => useData.getState().owner
export const uid = () => randomUUID()
export function reload(account = owner()) {
  const items = db
    .getAllSync<{ data: string }>('SELECT data FROM records WHERE owner=?', account)
    .map((r) => JSON.parse(r.data) as Item)
    .filter((x) => !x.deleted)
  const step = device('step', account)
  if (step) {
    const pref = items.find((x) => x.id === 'prefs')
    if (pref) pref.step = Number(step)
  }
  useData.setState((s) => ({ owner: account, items, revision: s.revision + 1 }))
}
reload()
export function save(...changes: Item[]) {
  const values = new Map<string, Item>()
  db.withTransactionSync(() => {
    for (const x of changes) {
      if (x.id === 'prefs' && 'step' in x)
        remember('step', x.step === undefined ? '' : String(x.step))
      const item = { ...x, updated: stamp() }
      const data = JSON.stringify({ ...item, step: undefined })
      db.runSync(upsert, owner(), x.id, data)
      values.set(x.id, item)
    }
  })
  useData.setState((s) => {
    const next = s.items.map((x) => values.get(x.id) || x)
    const existing = new Set(s.items.map((x) => x.id))
    for (const [id, value] of values) if (!existing.has(id)) next.push(value)
    return { items: next.filter((x) => !x.deleted), revision: s.revision + 1 }
  })
}

export function device(key: string, account: string = owner()): string | undefined {
  return db.getFirstSync<{ value: string }>(
    'SELECT value FROM device WHERE owner=? AND key=?',
    account,
    key,
  )?.value
}
export function remember(key: string, value: string, account = owner()) {
  db.runSync('INSERT OR REPLACE INTO device VALUES(?,?,?)', account, key, value)
}
export function enterGuest() {
  if (owner() === 'local' && !useData.getState().items.some((x) => x.id === 'prefs'))
    save({ ...fresh('settings', 'prefs'), step: 0 })
  remember('signedOut', '', 'local')
  remember('guest', 'yes', 'local')
  useData.setState({ guest: true })
}

export function complete(id: string) {
  const x = useData.getState().items.find((x) => x.id === id && x.kind === 'tasks')
  if (!x) return
  const updates = finish(x).filter(
    (e, i) => !i || !db.getFirstSync('SELECT 1 FROM records WHERE owner=? AND id=?', owner(), e.id),
  )
  if (updates.length) save(...updates)
}
