import { useState, useEffect } from 'react'
import { Alert, AppState, NativeModules } from 'react-native'
import { useForm, Controller } from 'react-hook-form'
import { useMutation } from '@tanstack/react-query'
import * as Secure from 'expo-secure-store'
import * as Network from 'expo-network'
import { z } from 'zod'
import { db, reload, owner, useData, save, remember } from './store'
import { fresh, ack, clean, queue, reconcile, type Change, type Item } from './core'
import { Row, T, B, Card, Field } from './ui'
const url = process.env.EXPO_PUBLIC_API_URL
type Session = { owner: string; token: string }
let session: Session | undefined
const status = (status: string) => useData.setState({ status })
async function request(path: string, body?: unknown, token?: string) {
  if (!url?.startsWith('https://')) throw Error('Configure EXPO_PUBLIC_API_URL with HTTPS')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 20000)
  try {
    const r = await fetch(url + '/v1/' + path, {
      method: body ? (token && path !== 'account/delete' ? 'PUT' : 'POST') : 'GET',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!r.ok) throw Error(String(r.status))
    return r.status === 202 ? null : r.json()
  } finally {
    clearTimeout(timer)
  }
}
const conflicts = () =>
  db.getAllSync<{ id: string; remote: string; version: number }>(
    'SELECT * FROM conflicts WHERE owner=?',
    owner(),
  )
let running = false
export async function sync() {
  const s = session
  if (!s || running) return
  running = true
  try {
    const net = await Network.getNetworkStateAsync()
    if (s !== session) return
    if (net.isConnected === false || net.isInternetReachable === false) {
      status('Offline')
      return
    }
    status('Syncing')
    const rows: Change[] = await request('sync', undefined, s.token)
    if (s !== session) return
    let changed = false
    db.withTransactionSync(() => {
      for (const r of rows) {
        const here = db.getFirstSync<Change & { dirty: number }>(
          'SELECT * FROM records WHERE owner=? AND id=?',
          s.owner,
          r.id,
        )
        const action = reconcile(here, r)
        if (action === 'ignore') continue
        if (action === 'conflict') {
          db.runSync(
            'INSERT OR REPLACE INTO conflicts VALUES(?,?,?,?)',
            s.owner,
            r.id,
            r.data,
            r.version,
          )
          continue
        }
        db.runSync(clean, s.owner, r.id, r.data, r.version)
        db.runSync('DELETE FROM conflicts WHERE owner=? AND id=?', s.owner, r.id)
        changed = true
      }
    })
    if (changed) reload()
    let oversize = false
    const blocked = new Set(conflicts().map((x) => x.id))
    for (const c of db.getAllSync<Change>(queue, s.owner)) {
      if (s !== session) return
      if (blocked.has(c.id)) continue
      if (c.data.length > 500000) {
        oversize = true
        continue
      }
      const kind = JSON.parse(c.data).kind
      const response: Change = await request(kind + '/' + encodeURIComponent(c.id), c, s.token)
      db.runSync(ack, response.version, c.data, s.owner, c.id, c.version)
    }
    if (s === session)
      status(
        oversize
          ? 'Large record saved locally only'
          : blocked.size
            ? 'Review conflicts'
            : db.getFirstSync(queue, s.owner)
              ? 'Pending'
              : 'Synced',
      )
  } catch (e) {
    if (s === session) status(String(e) === 'Error: 401' ? 'Sign in again' : 'Sync failed')
  } finally {
    running = false
  }
}
export function useCloud() {
  const revision = useData((s) => s.revision)
  useEffect(() => {
    let alive = true
    Secure.getItemAsync('session')
      .then((v) => {
        if (alive && v && !session) {
          session = JSON.parse(v)
          reload(session!.owner)
          sync()
        }
      })
      .catch(() => status('Sign in again'))
      .finally(() => {
        if (alive) useData.setState({ ready: true })
      })
    const interval = setInterval(sync, 60000)
    const network = Network.addNetworkStateListener(() => sync())
    const sub = AppState.addEventListener('change', (v) => {
      if (v === 'active') sync()
    })
    return () => {
      alive = false
      clearInterval(interval)
      network.remove()
      sub.remove()
    }
  }, [])
  useEffect(() => {
    const t = setTimeout(sync, 1200)
    return () => clearTimeout(t)
  }, [revision])
}
type Login = { email: string; password: string; code: string }
async function accept(data: Session & { setup?: boolean }) {
  await Secure.setItemAsync('session', JSON.stringify({ owner: data.owner, token: data.token }))
  session = data
  reload(data.owner)
  if (data.setup && !useData.getState().items.some((x) => x.id === 'prefs'))
    save({ ...fresh('settings', 'prefs'), step: 0 })
  await sync()
}
async function logout(remove = false) {
  const account = owner()
  try {
    if (remove && session) await request('account/delete', {}, session.token)
    await Secure.deleteItemAsync('session')
    session = undefined
    NativeModules.StreakToday?.publish('', '')
    remember('signedOut', 'yes', 'local')
    if (remove)
      db.withTransactionSync(() => {
        for (const table of ['records', 'conflicts', 'device'])
          db.runSync('DELETE FROM ' + table + ' WHERE owner=?', account)
      })
    useData.setState({ guest: false, intent: '' })
    reload('local')
    status('Local only')
  } catch {
    Alert.alert(
      'Could not finish',
      remove ? 'Sign in again and retry within ten minutes.' : 'Please retry.',
    )
  }
}
export function Cloud({ initial = 'login' }: { initial?: string }) {
  const { owner: account } = useData()
  const { control, getValues, reset } = useForm<Login>({
    defaultValues: { email: '', password: '', code: '' },
  })
  const [mode, set] = useState(initial)
  const auth = useMutation({
    mutationFn: async () => {
      const v = getValues()
      v.email = v.email.trim()
      v.code = v.code.trim()
      if (!z.string().email().safeParse(v.email).success)
        return Alert.alert('Check your email address')
      if (
        ['register', 'verify', 'reset'].includes(mode) &&
        !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z0-9]).{10,256}$/.test(v.password)
      )
        return Alert.alert(
          'Use a stronger password',
          'Use at least 10 characters including uppercase, lowercase, a digit and a symbol.',
        )
      const data = await request('auth/' + mode, {
        email: v.email,
        password: ['register', 'recover'].includes(mode) ? undefined : v.password,
        code: mode === 'reset' ? v.code : undefined,
      })
      if (mode === 'register') {
        set('verify')
        return Alert.alert('Check your inbox', 'Enter the verification code within 20 minutes.')
      }
      if (mode === 'recover') {
        set('reset')
        return Alert.alert('Check your inbox for a reset code if registered')
      }
      if (mode === 'reset') {
        reset()
        set('login')
        return Alert.alert('Password updated')
      }
      reset()
      await accept(data)
    },
    onError: () =>
      Alert.alert(
        'Account request failed',
        url ? 'Check your details and connection.' : 'Configure a secure API URL first.',
      ),
  })
  if (account === 'local')
    return (
      <Card>
        <T size={19}>Optional cloud sync</T>
        <T soft>Guest records stay here until you import them.</T>
        <Row>
          {['login', 'register', 'verify', 'recover', 'reset'].map((m) => (
            <B
              key={m}
              label={m === 'recover' ? 'Forgot password' : m[0].toUpperCase() + m.slice(1)}
              on={mode === m}
              act={() => set(m)}
            />
          ))}
        </Row>
        {(['email', 'password', 'code'] as const)
          .filter(
            (k) =>
              k === 'email' ||
              (k === 'password' && mode !== 'recover') ||
              (k === 'code' && ['verify', 'reset'].includes(mode)),
          )
          .map((k) => (
            <Controller
              key={k}
              control={control}
              name={k}
              render={({ field }) => (
                <Field
                  label={k}
                  secret={k === 'password'}
                  value={field.value}
                  set={field.onChange}
                />
              )}
            />
          ))}
        {['register', 'verify', 'reset'].includes(mode) && (
          <T soft>Use 10+ characters, upper and lower case, a digit and a symbol.</T>
        )}
        {auth.isPending ? <T>Connecting…</T> : <B on label="Continue" act={() => auth.mutate()} />}
      </Card>
    )
  return (
    <>
      <Row>
        <B label="Sync now" act={sync} />
        <B label="Logout" act={() => logout()} />
      </Row>
      <B
        label="Delete account"
        act={() =>
          Alert.alert(
            'Permanently delete this account?',
            'Cloud data and this account’s local records will be deleted. Requires sign-in within the last ten minutes.',
            [
              { text: 'Cancel' },
              { text: 'Delete permanently', style: 'destructive', onPress: () => logout(true) },
            ],
          )
        }
      />
      <B
        label="Import guest records"
        act={() =>
          Alert.alert(
            'Copy guest records to this account?',
            'Existing IDs and settings are skipped.',
            [
              { text: 'Cancel' },
              {
                text: 'Import',
                onPress: () => {
                  db.runSync(
                    "INSERT OR IGNORE INTO records(owner,id,data) SELECT ?,id,data FROM records WHERE owner='local' AND id!='prefs' AND NOT COALESCE(json_extract(data,'$.deleted'),0)",
                    account,
                  )
                  reload()
                },
              },
            ],
          )
        }
      />
      {conflicts().map((c) => {
        const mine = JSON.parse(
          db.getFirstSync<{ data: string }>(
            'SELECT data FROM records WHERE owner=? AND id=?',
            account,
            c.id,
          )!.data,
        ) as Item
        function resolve(remote: boolean) {
          db.withTransactionSync(() => {
            if (remote) db.runSync(clean, account, c.id, c.remote, c.version)
            else
              db.runSync(
                'UPDATE records SET version=?,dirty=1 WHERE owner=? AND id=?',
                c.version,
                account,
                c.id,
              )
            db.runSync('DELETE FROM conflicts WHERE owner=? AND id=?', account, c.id)
          })
          reload()
        }
        return (
          <Card key={c.id}>
            <T size={19}>Choose which version to keep</T>
            <T>Device · {JSON.stringify(mine)}</T>
            <T>Cloud · {c.remote}</T>
            <Row>
              <B label="Keep device" act={() => resolve(false)} />
              <B label="Keep cloud" act={() => resolve(true)} />
            </Row>
          </Card>
        )
      })}
    </>
  )
}

export async function provider(type: string, token: string) {
  await accept(await request('auth/provider/' + type, { token }))
}
