import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { unlinkSync } from 'node:fs'
import * as c from '../mobile/src/core.ts'
const path = 'tests/' + crypto.randomUUID() + '.db'
let db = new DatabaseSync(path)
db.exec(c.schema)
const put = (x) => db.prepare(c.upsert).run('a', x.id, JSON.stringify(x))
const note = c.fresh('notes', '1', 'First')
put(note)
put({ ...note, title: 'Edited' })
db.close()
db = new DatabaseSync(path)
const pending = () => db.prepare(c.queue).all('a')
assert.equal(pending().length, 1)
assert.equal(JSON.parse(pending()[0].data).title, 'Edited')
assert.equal(db.prepare(c.queue).all('b').length, 0)
put({ ...note, deleted: true })
assert.ok(JSON.parse(pending()[0].data).deleted)
db.close()
unlinkSync(path)
console.log('Offline SQLite reopen, isolation, queue and tombstone passed')

const list = { ...note, body: '- [ ] Water' }
assert.equal(c.boxes(c.toggle(list, 0))[0].checked, true)
const [source, task] = c.convert(list, 0, '2')
assert.equal(task.note, note.id)
assert.equal(c.boxes(source).length, 0)
assert.equal(c.find([list], 'water', 'Title').length, 1)
console.log('Checklist, search and conversion passed')
const recurring = { ...task, due: '2024-02-28', repeat: 'Daily' }
const [done, next] = c.finish(recurring)
assert.equal(next.due, '2024-02-29')
assert.ok(done.done)
assert.deepEqual(c.finish(done), [])
assert.equal(c.schedule(recurring, { due: '2024-03-01' }).history.length, 1)
assert.ok(c.overdue(recurring))
console.log('Recurrence, completion, reschedule passed')
const h = { ...c.fresh('habits', 'h'), due: '2026-03-07' }
const a = c.checkin(h, h.due),
  b = c.checkin(h, '2026-03-08')
for (const tz of ['America/New_York', 'Asia/Kolkata']) {
  process.env.TZ = tz
  assert.equal(c.shift(h.due, 2), '2026-03-09')
  assert.equal(c.stats(h, [a, a, b], '2026-03-09').current, 2)
  assert.equal(c.stats(h, [a, a, b], '2026-03-10').current, 0)
  assert.equal(c.stats({ ...h, paused: ['2026-03-09'] }, [a, b], '2026-03-10').current, 2)
  const weekly = { ...h, repeat: 'Weekly', frequency: '2' }
  assert.equal(c.stats(weekly, [a, a], '2026-03-09').current, 0)
  assert.equal(c.stats(weekly, [a, b], '2026-03-14').current, 1)
  assert.deepEqual(c.stats(weekly, [a, b], '2026-03-21').misses, ['2026-03-14'])
}
console.log('DST, duplicate events, gaps, protection, weekly threshold passed')
const now = c.local('2026-03-07', '01:00')
const prefs = c.fresh('settings', 'prefs')
const early = { ...task, due: c.day(now), time: '05:00' }
const reminders = c.plan([early, early], prefs, now)
assert.equal(reminders.filter((r) => r.id.startsWith(early.id)).length, 2)
assert.equal(new Date(reminders[0].at).getHours(), 7)
assert.equal(c.plan([done], { ...prefs, disabled: c.categories }, now).length, 0)
console.log('Quiet hours, deduplication and preferences passed')
const r = { id: 'x', data: JSON.stringify(note), version: 1 }
assert.equal(c.reconcile(null, r), 'apply')
assert.equal(c.reconcile({ ...r, dirty: 1 }, r), 'ignore')
assert.equal(c.reconcile({ ...r, dirty: 1, version: 0 }, r), 'apply')
assert.equal(c.reconcile({ ...r, dirty: 1, version: 0, data: JSON.stringify(list) }, r), 'conflict')
db = new DatabaseSync(':memory:')
db.exec(c.schema)
put(note)
put(list)
db.prepare(c.ack).run(1, JSON.stringify(note), 'a', '1', 0)
assert.equal(pending()[0].version, 1)
db.prepare(c.ack).run(2, JSON.stringify(list), 'a', '1', 1)
assert.equal(pending().length, 0)
db.close()
console.log('Conflict, interrupted upload replay, concurrent edit passed')
const metrics = c.report([{ ...recurring, done: '2024-02-29T12:00:00Z' }, h, a, b], '2024-02-29')
assert.equal(metrics.periods[1].finished, 1)
assert.equal(metrics.periods[1].missed, 1)
assert.equal(c.report([]).periods[2].finished, 0)
console.log('Analytics, late completions and empty history passed')

assert.deepEqual([0, 4, 5, 11, 12, 16, 17, 20, 21].map(c.greeting), [
  'Good Night',
  'Good Night',
  'Good Morning',
  'Good Morning',
  'Good Afternoon',
  'Good Afternoon',
  'Good Evening',
  'Good Evening',
  'Good Night',
])
assert.equal(c.launch(false, 'local', false), 'splash')
assert.equal(c.launch(true, 'local', false), 'welcome')
assert.equal(c.launch(true, 'user', false, 2), 'setup')
assert.equal(c.launch(true, 'user', false), 'home')
console.log('Greeting boundaries and onboarding routing passed')

const alarm = {
  ...early,
  time: '14:00',
  early: '30,5,5',
  follow: '10',
  repeats: '2',
  snooze: '15',
  important: true,
}
const alarms = (x, delays) => c.plan([x], prefs, now, delays).filter((t) => t.item === x.id)
assert.deepEqual(
  alarms(alarm)
    .slice(0, 5)
    .map((t) => new Date(t.at).toTimeString().slice(0, 5)),
  ['13:30', '13:55', '14:00', '14:10', '14:20'],
)
assert.ok(alarms(alarm).every((t) => t.urgent))
const delay = { [alarm.id]: c.delayFor(alarm, +c.local(c.day(now), '10:00')) }
assert.equal(alarms(alarm, delay)[0].at, +c.local(c.day(now), '10:15'))
assert.equal(alarms({ ...alarm, updated: 'changed' }, delay).length, 6)
assert.equal(alarms({ ...alarm, done: 'yes' }, delay).length, 0)
console.log('Snooze, recurrence safety, follow-ups and priority passed')

assert.equal(alarms({ ...alarm, deleted: true }, delay).length, 0)
assert.equal(alarms({ ...alarm, archived: true }, delay).length, 0)
assert.ok(
  c
    .plan([alarm], { ...prefs, privateAlerts: true }, now)
    .every((r) => !r.title.includes(alarm.title)),
)
assert.equal(
  c.plan(
    Array.from({ length: 20 }, (_, n) => ({ ...alarm, id: String(n) })),
    prefs,
    now,
  ).length,
  60,
)
assert.equal(c.finish(recurring)[1].id, c.finish(recurring)[1].id)
console.log('Deleted tasks, privacy, queue capacity and recurrence identity passed')
assert.ok(
  !alarms(alarm, {
    [alarm.id]: { at: +c.local(c.day(now), '13:59'), updated: alarm.updated },
  }).some((r) => r.type === 'Upcoming'),
)
console.log('Snooze suppresses intermediate task alerts')
