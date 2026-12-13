import * as N from 'expo-notifications'
import { Alert, AppState, Platform } from 'react-native'
import { useEffect, useState } from 'react'
import { router } from 'expo-router'
import { plan, delayFor, type Item, type Delays } from './core'
import { db, device, remember, owner, useData, complete } from './store'

N.setNotificationHandler({
  handleNotification: async (n) => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: n.request.content.data.audible !== false,
    shouldSetBadge: false,
  }),
})
export async function enable() {
  if (Platform.OS === 'android')
    await N.setNotificationChannelAsync('planner', {
      name: 'Planner',
      importance: N.AndroidImportance.DEFAULT,
    })
  return (await N.requestPermissionsAsync()).granted
}
export function planned(items: Item[], prefs: Item) {
  const delayed: Delays = {}
  for (const row of db.getAllSync<{ key: string; value: string }>(
    "SELECT key,value FROM device WHERE owner=? AND key LIKE 'delay:%'",
    owner(),
  )) {
    const id = row.key.slice(6)
    const delay = JSON.parse(row.value)
    if (delay.at > Date.now()) delayed[id] = delay
  }
  return plan(items, prefs, new Date(), delayed)
}
let work = Promise.resolve()
let generation = 0
function rebuild() {
  const run = ++generation
  work = work
    .catch(() => {})
    .then(async () => {
      if (run !== generation) return
      const { items, owner: account, guest } = useData.getState()
      const prefs = items.find((x) => x.id === 'prefs')
      const permitted =
        (account !== 'local' || guest) && prefs?.progress && (await N.getPermissionsAsync()).granted
      const wanted = permitted ? planned(items, prefs) : []
      const existing = await N.getAllScheduledNotificationsAsync()
      const sound =
        prefs?.sound === 'Silent' ? false : prefs?.sound === 'Chime' ? 'chime.wav' : 'default'
      const vibration = prefs?.vibrate !== false
      const channel = (high: boolean) =>
        'plan-' + (high ? 'high' : 'normal') + '-' + (sound || 'silent') + '-' + Number(vibration)
      const ids = wanted.map((w) =>
        [
          account,
          w.id,
          channel(w.urgent),
          items.find((x) => x.id === w.item)?.updated || '',
          w.type,
        ].join(':'),
      )
      for (const r of existing)
        if (
          !ids.includes(r.identifier) ||
          wanted[ids.indexOf(r.identifier)]?.title !== r.content.title
        )
          await N.cancelScheduledNotificationAsync(r.identifier)
      if (!wanted.length) return
      await N.setNotificationCategoryAsync('task', [
        {
          identifier: 'complete',
          buttonTitle: 'Complete',
          options: { opensAppToForeground: true },
        },
        { identifier: 'snooze', buttonTitle: 'Snooze', options: { opensAppToForeground: true } },
        {
          identifier: 'reschedule',
          buttonTitle: 'Reschedule',
          options: { opensAppToForeground: true },
        },
      ])
      if (Platform.OS === 'android')
        for (const high of [true, false])
          await N.setNotificationChannelAsync(channel(high), {
            name: high ? 'Priority reminders' : 'Planner reminders',
            importance: high ? N.AndroidImportance.HIGH : N.AndroidImportance.DEFAULT,
            sound: sound || null,
            enableVibrate: vibration,
            vibrationPattern: vibration ? [0, 300, 180, 300] : null,
          })
      for (const [i, w] of wanted.entries()) {
        if (run !== generation || owner() !== account) return
        if (existing.some((r) => r.identifier === ids[i] && r.content.title === w.title)) continue
        const item = items.find((x) => x.id === w.item)
        await N.scheduleNotificationAsync({
          identifier: ids[i],
          content: {
            title: w.title,
            sound,
            categoryIdentifier: item?.kind === 'tasks' ? 'task' : undefined,
            priority: w.urgent
              ? N.AndroidNotificationPriority.HIGH
              : N.AndroidNotificationPriority.DEFAULT,
            data: { account, item: w.item, updated: item?.updated || '', audible: !!sound },
          },
          trigger: {
            type: N.SchedulableTriggerInputTypes.DATE,
            date: new Date(w.at),
            channelId: channel(w.urgent),
          },
        })
      }
    })
  return work
}
function response(r: N.NotificationResponse) {
  const req = r.notification.request
  const { account, item, updated } = req.content.data
  if (account !== owner()) return
  const key = req.identifier + '-' + r.actionIdentifier
  if (device('handled') === key) return
  if (item === 'weekly' || item === 'daily') {
    router.navigate(item === 'weekly' ? '/profile' : '/')
    remember('handled', key)
    return
  }
  const x = useData.getState().items.find((t) => t.id === item)
  if (!x || x.archived || x.done) return
  if (x.updated !== updated && ['complete', 'snooze'].includes(r.actionIdentifier)) return
  if (r.actionIdentifier === 'complete') complete(x.id)
  else if (r.actionIdentifier === 'snooze') {
    remember('delay:' + x.id, JSON.stringify(delayFor(x)))
    rebuild().catch(() => Alert.alert('Could not schedule snooze'))
  } else {
    useData.setState({ intent: x.id })
    router.navigate('/')
  }
  remember('handled', key)
  N.dismissNotificationAsync(req.identifier).catch(() => {})
  N.clearLastNotificationResponseAsync().catch(() => {})
}
export function useReminders(active: boolean) {
  const { revision, ready, guest } = useData()
  const [tick, refresh] = useState(0)
  useEffect(() => {
    const clock = setInterval(() => refresh(Date.now()), 60000)
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh(Date.now())
    })
    return () => {
      clearInterval(clock)
      sub.remove()
    }
  }, [])
  useEffect(() => {
    if (!ready) return
    const timer = setTimeout(
      () => rebuild().catch(() => Alert.alert('Unable to update device reminders')),
      300,
    )
    return () => clearTimeout(timer)
  }, [revision, tick, ready, guest])
  useEffect(() => {
    if (!active) return
    const sub = N.addNotificationResponseReceivedListener(response)
    N.getLastNotificationResponseAsync()
      .then((r) => {
        if (r) response(r)
      })
      .catch(() => {})
    return () => sub.remove()
  }, [active])
}
