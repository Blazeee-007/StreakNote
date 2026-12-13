import { Capture, Progress } from './Today'
import { Focus, Backup } from './Tools'
import { useState, useEffect, useMemo } from 'react'
import {
  NativeModules,
  View,
  ScrollView,
  Modal,
  AppState,
  Alert,
  Share,
  KeyboardAvoidingView,
  Platform,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { B, T, Row, Card, Field, usePalette } from './ui'
import {
  day,
  local,
  shift,
  overdue,
  active,
  taskView,
  finish,
  find,
  stats,
  checkin,
  fresh,
  categories,
  type Item,
} from './core'
import { save, uid, useData, complete } from './store'
import { Editor } from './Editor'
import { enable, planned } from './reminders'
import { Cloud } from './cloud'
import { Insights } from './Insights'
import { Avatar } from './Welcome'
import { router } from 'expo-router'
import { greeting } from './core'
const kinds = ['tasks', 'notes', 'checklists', 'habits'] as const
const names = ['Task', 'Note', 'Checklist', 'Habit']
export function Screen({ page }: { page: string }) {
  const { items, owner, status } = useData()
  const p = usePalette()
  const [id, open] = useState('')
  const [query, search] = useState('')
  const [filter, select] = useState(page === 'Tasks' ? 'Today' : 'Recent')
  const [date, pick] = useState(day())
  const [week, weekly] = useState(false)
  const [tick, refresh] = useState(0)
  const today = day()
  const [previous, setPrevious] = useState(today)
  useEffect(() => {
    if (date === previous) pick(today)
    setPrevious(today)
  }, [today])
  const prefs = items.find((x) => x.id === 'prefs') || fresh('settings', 'prefs')
  useEffect(() => {
    open('')
    search('')
  }, [owner])
  useEffect(() => {
    const interval = setInterval(() => refresh(Date.now()), 60000)
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh(Date.now())
    })
    return () => {
      clearInterval(interval)
      sub.remove()
    }
  }, [])
  const intent = useData((s) => s.intent)
  useEffect(() => {
    if (page === 'Home' && intent) {
      open(intent)
      useData.setState({ intent: '' })
    }
  }, [intent])
  const reminders = useMemo(
    () => (page === 'Home' && prefs.progress ? planned(items, prefs).slice(0, 3) : []),
    [page, items, tick],
  )
  const current = items.find((x) => x.id === id)
  const tasks = items.filter((x) => x.kind === 'tasks')
  const notes = items.filter((x) => ['notes', 'checklists'].includes(x.kind))
  const habits = items.filter((x) => x.kind === 'habits' && !x.archived)
  const due = tasks.filter((x) => x.due === today && !x.archived)
  const live = habits.filter((h) => active(h, today))
  const late = tasks.filter((x) => overdue(x))
  const completed = due.filter((x) => x.done).length
  const summaries = useMemo(
    () =>
      new Map(items.filter((h) => h.kind === 'habits').map((h) => [h.id, stats(h, items, today)])),
    [items, today],
  )
  const checked = live.filter((x) => summaries.get(x.id)?.hits.has(today)).length
  useEffect(() => {
    if (page === 'Home')
      NativeModules.StreakToday?.publish(
        prefs.widget ? today : '',
        completed + '/' + due.length + ' tasks  ·  ' + checked + '/' + live.length + ' habits',
      )
  }, [owner, today, completed, checked, due.length, live.length, prefs.widget])

  const first = week ? shift(date, -local(date).getDay()) : date.slice(0, 8) + '01'
  const start = week ? first : shift(first, -local(first).getDay())
  const agenda = (d: string) =>
    [
      ...tasks.filter(
        (t) =>
          !t.archived &&
          (t.due === d ||
            (t.done && day(new Date(t.done)) === d) ||
            t.history?.some((v) => v.startsWith(d))),
      ),
      ...habits.filter((h) => active(h, d)),
    ].sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))
  function create(kind: Item['kind']) {
    const x = fresh(kind, uid())
    if (kind === 'habits' || kind === 'tasks') x.due = page === 'Calendar' ? date : today
    if (kind === 'habits') x.repeat = 'Daily'
    if (kind === 'checklists') x.body = '- [ ] '
    save(x)
    open(x.id)
  }
  function list(xs: Item[], empty = 'Nothing here yet. Use Quick Add to get started.') {
    return xs.length ? (
      xs.map((x) => {
        const h = summaries.get(x.id)
        const d = page === 'Calendar' ? date : today
        const hit = h?.hits.has(d)
        return (
          <Card key={x.id}>
            <Row>
              <B
                label={
                  (x.pinned ? '◆ ' : '') +
                  (x.favourite ? '★ ' : '') +
                  (x.important ? '! ' : '') +
                  (x.title || 'Untitled')
                }
                act={() => open(x.id)}
              />
            </Row>
            {!!x.body && <T soft>{x.body.slice(0, 110)}</T>}
            {page === 'Calendar' && x.history?.some((v) => v.startsWith(date)) && (
              <T soft>Rescheduled from this day</T>
            )}
            {page === 'Calendar' && h?.misses.includes(date) && <T soft>Missed period</T>}
            {x.kind === 'tasks' && (
              <>
                <T soft>
                  {x.done
                    ? 'Completed ' + day(new Date(x.done))
                    : overdue(x)
                      ? 'Overdue'
                      : x.progress
                        ? 'In progress'
                        : 'Pending'}{' '}
                  · {x.due || 'No deadline'} {x.time}
                </T>
                {!x.done && !x.archived && (
                  <Row>
                    <B label="✓ Complete" act={() => complete(x.id)} />
                    <B label="Reschedule" act={() => open(x.id)} />
                  </Row>
                )}
              </>
            )}
            {h && (
              <>
                <T size={19}>
                  🔥 {h.current} {x.repeat === 'Weekly' ? 'weeks' : 'days'} · best {h.longest}
                </T>
                <T soft>
                  {h.count}/{h.target} this period · {h.total} check-ins · {h.percent ?? '—'}% ·{' '}
                  {h.misses.length} missed
                </T>
                {!!x.goal && (
                  <T>{h.longest >= Number(x.goal) ? '🏆 Goal reached' : 'Goal · ' + x.goal}</T>
                )}
                {active(x, d) &&
                  d <= today &&
                  (hit ? (
                    <T>✓ Recorded</T>
                  ) : (
                    <B
                      label={d === today ? 'Check in' : 'Record past completion'}
                      act={() => save(checkin(x, d))}
                    />
                  ))}
                {h.misses.length > 0 && (
                  <B
                    label={'Protect missed period ' + h.misses.at(-1)}
                    act={() => save({ ...x, paused: [...(x.paused || []), h.misses.at(-1)!] })}
                  />
                )}
                {!!h.protectedDays.length && <T soft>Protected · {h.protectedDays.join(', ')}</T>}
              </>
            )}
          </Card>
        )
      })
    ) : (
      <T soft>{empty}</T>
    )
  }
  const filters =
    page === 'Tasks'
      ? ['Today', 'Upcoming', 'All', 'Completed', 'Overdue', 'Important', 'Habits', 'Archived']
      : ['Recent', 'Title', 'Favourites', 'Archived']
  const hour = new Date().getHours()
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 110 }}
        keyboardShouldPersistTaps="handled"
      >
        <T soft>
          {new Date().toLocaleDateString(undefined, {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
          })}
        </T>
        {page === 'Home' ? (
          <>
            <Row>
              <Avatar prefs={prefs} act={() => router.push('/profile')} />
              <View style={{ flex: 1 }}>
                <T size={25}>
                  {greeting(hour)}
                  {prefs.name || prefs.full ? ', ' + (prefs.name || prefs.full) : ''}!
                </T>
                <T soft>Let’s make today count.</T>
              </View>
            </Row>
            <Field label="Search tasks, habits and notes" value={query} set={search} />
            {query.trim().length > 0 &&
              list(
                find(
                  items.filter((x) => x.kind !== 'events' && x.kind !== 'settings'),
                  query,
                  'Recent',
                ),
                'No matches.',
              )}
            <Row>
              <B label="＋ Task" on act={() => create('tasks')} />
              <B label="＋ Note" act={() => create('notes')} />
              <T soft size={13}>
                {status}
              </T>
            </Row>
          </>
        ) : (
          <T size={31}>{page}</T>
        )}
        {page === 'Quick Add' && (
          <>
            <T soft>What would you like to capture?</T>
            {kinds.map((k, i) => (
              <Capture key={k} index={i} title={names[i]} act={() => create(k)} />
            ))}
          </>
        )}
        {page === 'Profile' && (
          <Row>
            <B label="‹ Home" act={() => router.navigate('/')} />
            <B label="Edit profile" act={() => save({ ...prefs, step: 0 })} />
          </Row>
        )}
        {page === 'Home' && (
          <>
            <Progress
              done={completed}
              due={due.length}
              checked={checked}
              live={live.length}
              late={late.length}
              streaks={live.filter((h) => (summaries.get(h.id)?.current || 0) > 0).length}
            />
            <Focus />
            <T size={21}>Today</T>
            {list([...due.filter((x) => !x.done), ...live], 'Your day is clear.')}
            {!!late.length && (
              <>
                <T size={21}>Overdue</T>
                {list(late.slice(0, 3))}
              </>
            )}
            {!!reminders.length && (
              <Card>
                <T size={19}>Next reminders</T>
                {reminders.map((r) => (
                  <T key={r.id}>
                    {new Date(r.at).toLocaleString(undefined, {
                      weekday: 'short',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}{' '}
                    · {r.title}
                  </T>
                ))}
              </Card>
            )}
            <T size={21}>Coming up</T>
            {list(
              tasks
                .filter((t) => taskView(t, 'Upcoming'))
                .sort((a, b) => a.due!.localeCompare(b.due!))
                .slice(0, 3),
              'No upcoming deadlines.',
            )}
            <T size={21}>Quick notes</T>
            {list(
              find(
                notes.filter((n) => !n.archived),
                '',
                'Recent',
              ).slice(0, 3),
            )}
          </>
        )}
        {['Tasks', 'Notes'].includes(page) && (
          <>
            <Field label="Search titles, text, tags and folders" set={search} value={query} />
            <Row>
              {filters.map((f) => (
                <B key={f} label={f} act={() => select(f)} on={filter === f} />
              ))}
            </Row>
            {list(
              find(
                page === 'Tasks'
                  ? filter === 'Habits'
                    ? habits
                    : [
                        ...tasks.filter((x) => taskView(x, filter)),
                        ...items.filter(
                          (x) => x.kind === 'habits' && x.archived && filter === 'Archived',
                        ),
                      ]
                  : notes.filter(
                      (n) =>
                        !!n.archived === (filter === 'Archived') &&
                        (filter !== 'Favourites' || n.favourite),
                    ),
                query,
                filter,
              ),
            )}
          </>
        )}
        {page === 'Calendar' && (
          <>
            <Row>
              {[-1, 1].map((n) => (
                <B
                  key={n}
                  label={n < 0 ? '‹ Prev' : 'Next ›'}
                  act={() => {
                    const m = local(first)
                    m.setMonth(m.getMonth() + n)
                    pick(week ? shift(date, 7 * n) : day(m))
                  }}
                />
              ))}
              <B label={week ? 'Month' : 'Week'} act={() => weekly(!week)} />
              <B label="Today" act={() => pick(today)} />
            </Row>
            <T size={20}>
              {local(date).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label) => (
                <View key={label} style={{ width: '14.28%', alignItems: 'center' }}>
                  <T soft size={12}>
                    {label}
                  </T>
                </View>
              ))}
              {Array.from({ length: week ? 7 : 42 }, (_, i) => {
                const d = shift(start, i)
                return (
                  <View key={d} style={{ width: '14.28%' }}>
                    <TextDay d={d} picked={date === d} dot={agenda(d).length > 0} pick={pick} />
                  </View>
                )
              })}
            </View>
            {week && (
              <Card>
                <T size={19}>This week</T>
                {Array.from({ length: 7 }, (_, i) => {
                  const d = shift(start, i),
                    entries = agenda(d)
                  return (
                    <B
                      key={d}
                      label={
                        local(d).toLocaleDateString(undefined, { weekday: 'short' }) +
                        '  ·  ' +
                        (entries.length
                          ? entries
                              .map((e) => (e.time ? e.time + ' ' : '') + (e.title || 'Untitled'))
                              .join('  /  ')
                          : 'Open')
                      }
                      on={d === date}
                      act={() => pick(d)}
                    />
                  )
                })}
              </Card>
            )}
            <Row>
              <T size={20}>Agenda · {date}</T>
              <B label="＋ Task" act={() => create('tasks')} />
            </Row>
            {list(agenda(date), 'Nothing scheduled.')}
          </>
        )}
        {page === 'Profile' && (
          <>
            <T soft>Never lose track of what matters.</T>
            <Field
              label="Preferred name"
              value={prefs.name}
              set={(name) => save({ ...prefs, name })}
            />
            <Insights />
            <T size={20}>Reminders</T>
            <B
              label={prefs.progress ? 'Turn off notifications' : 'Allow notifications'}
              act={async () => {
                if (prefs.progress) save({ ...prefs, progress: false })
                else if (await enable().catch(() => false)) save({ ...prefs, progress: true })
                else Alert.alert('Allow notifications in system settings')
              }}
            />
            <Row>
              {categories.map((c) => (
                <B
                  key={c}
                  label={c}
                  on={!prefs.disabled?.includes(c)}
                  act={() =>
                    save({
                      ...prefs,
                      disabled: prefs.disabled?.includes(c)
                        ? prefs.disabled.filter((v) => v !== c)
                        : [...(prefs.disabled || []), c],
                    })
                  }
                />
              ))}
            </Row>
            <Row>
              {['Default', 'Chime', 'Silent'].map((sound) => (
                <B
                  key={sound}
                  label={sound}
                  on={(prefs.sound || 'Default') === sound}
                  act={() => save({ ...prefs, sound })}
                />
              ))}
            </Row>
            <B
              label="Android vibration"
              on={prefs.vibrate !== false}
              act={() => save({ ...prefs, vibrate: prefs.vibrate === false })}
            />
            <B
              label="Hide notification titles"
              on={prefs.privateAlerts}
              act={() => save({ ...prefs, privateAlerts: !prefs.privateAlerts })}
            />
            <B
              label="Alarm-style reminders"
              on={prefs.alarm}
              act={() => save({ ...prefs, alarm: !prefs.alarm })}
            />
            <T>Quiet hours</T>
            <Row>
              {['22-07', '21-08', '23-06', '00-00'].map((q) => (
                <B
                  key={q}
                  label={q === '00-00' ? 'Off' : q}
                  on={(prefs.quiet || '22-07') === q}
                  act={() => save({ ...prefs, quiet: q })}
                />
              ))}
            </Row>
            {!!NativeModules.StreakToday && (
              <B
                label="Share counts with Android widget"
                on={prefs.widget}
                act={() => save({ ...prefs, widget: !prefs.widget })}
              />
            )}
            <Backup />
            <B
              label="Export readable JSON"
              act={() => Share.share({ message: JSON.stringify(items) })}
            />
            <T>{status}</T>
            {(owner !== 'local' || !!process.env.EXPO_PUBLIC_API_URL) && <Cloud />}
          </>
        )}
      </ScrollView>

      <Modal
        visible={!!current || id === 'add'}
        animationType="slide"
        onRequestClose={() => open('')}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }}>
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 100 }}
            >
              {current ? (
                <Editor key={current.id} x={current} items={items} close={() => open('')} />
              ) : (
                <>
                  <T size={28}>Create</T>
                  {kinds.map((k, i) => (
                    <B key={k} label={names[i]} act={() => create(k)} />
                  ))}
                  <B label="Cancel" act={() => open('')} />
                </>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  )
}
import { Pressable } from 'react-native'
function TextDay({
  d,
  picked,
  dot,
  pick,
}: {
  d: string
  picked: boolean
  dot: boolean
  pick: (s: string) => void
}) {
  const p = usePalette()
  return (
    <Pressable
      accessibilityLabel={d}
      onPress={() => pick(d)}
      style={{
        height: 48,
        borderRadius: 15,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: picked ? p.line : p.bg,
      }}
    >
      <T size={15}>{d.slice(-2)}</T>
      {dot && <T size={10}>●</T>}
    </Pressable>
  )
}
