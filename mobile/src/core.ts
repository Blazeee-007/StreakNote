export type Item = {
  id: string
  kind: 'notes' | 'tasks' | 'habits' | 'checklists' | 'events' | 'settings'
  title: string
  created: string
  updated: string
  deleted?: boolean
  body?: string
  tags?: string
  folder?: string
  category?: string
  pinned?: boolean
  favourite?: boolean
  archived?: boolean
  important?: boolean
  progress?: boolean
  due?: string
  time?: string
  reminder?: string
  repeat?: string
  done?: string
  note?: string
  end?: string
  goal?: string
  frequency?: string
  parent?: string
  history?: string[]
  quiet?: string
  disabled?: string[]
  paused?: string[]
  name?: string
  full?: string
  photo?: string
  birth?: string
  interests?: string[]
  wake?: string
  sleep?: string
  workStart?: string
  workEnd?: string
  zone?: string
  theme?: string
  step?: number
  configured?: boolean
  alarm?: boolean
  vibrate?: boolean
  sound?: string
  privateAlerts?: boolean
  early?: string
  deadline?: boolean
  follow?: string
  snooze?: string
  repeats?: string
  widget?: boolean
}
export const schema = `
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS device(owner TEXT,key TEXT,value TEXT,PRIMARY KEY(owner,key));
CREATE TABLE IF NOT EXISTS records(
 owner TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),
 version INTEGER NOT NULL DEFAULT 0,dirty INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY(owner,id));
CREATE INDEX IF NOT EXISTS outbox ON records(owner,dirty);
CREATE TABLE IF NOT EXISTS conflicts(owner TEXT,id TEXT,remote TEXT,version INTEGER,PRIMARY KEY(owner,id));
`
export const upsert = `INSERT INTO records(owner,id,data) VALUES(?,?,?)
 ON CONFLICT(owner,id) DO UPDATE SET data=excluded.data,dirty=1`
export const queue = 'SELECT id,data,version FROM records WHERE owner=? AND dirty=1'
export const stamp = () => new Date().toISOString()
export function fresh(kind: Item['kind'], id: string, title = ''): Item {
  const now = stamp()
  return { kind, id, title, created: now, updated: now }
}

export function boxes(x: Item) {
  return (x.body || '').split('\n').flatMap((line, index) => {
    const match = line.match(/^\s*[-*] \[([ xX])\] (.+)$/)
    return match ? [{ index, checked: match[1] !== ' ', text: match[2] }] : []
  })
}
export function toggle(x: Item, index: number) {
  return {
    ...x,
    body: x.body
      ?.split('\n')
      .map((l, i) =>
        i === index ? l.replace(/\[([ xX])\]/, (_, v) => (v === ' ' ? '[x]' : '[ ]')) : l,
      )
      .join('\n'),
  }
}
export function convert(x: Item, index: number, id: string): Item[] {
  const box = boxes(x).find((b) => b.index === index)
  if (!box) return []
  return [
    {
      ...x,
      body: x.body
        ?.split('\n')
        .map((l, i) => (i === index ? '→ ' + box.text : l))
        .join('\n'),
    },
    { ...fresh('tasks', id, box.text), note: x.id, done: box.checked ? stamp() : undefined },
  ]
}
export function find(items: Item[], q: string, sort: string) {
  return items
    .filter((x) =>
      [x.title, x.body, x.folder, x.tags, x.category]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(!!b.pinned) - Number(!!a.pinned) ||
        (sort === 'Title' ? a.title.localeCompare(b.title) : b.updated.localeCompare(a.updated)),
    )
}
const pad = (n: number) => String(n).padStart(2, '0')
export const day = (d = new Date()) =>
  d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
export const local = (date: string, time = '12:00') => new Date(date + 'T' + time + ':00')
export function shift(date: string, n: number) {
  const d = local(date)
  d.setDate(d.getDate() + n)
  return day(d)
}
export const overdue = (x: Item, now = new Date()) =>
  !!x.due && !x.done && !x.archived && local(x.due, x.time || '23:59') < now
export function schedule(x: Item, v: Partial<Item>): Item {
  const changed = x.due !== v.due || x.time !== v.time
  return {
    ...x,
    ...v,
    history:
      changed && x.due
        ? [...(x.history || []), x.due + ' ' + (x.time || '') + ' moved ' + stamp()]
        : x.history,
  }
}
export function finish(x: Item, now = stamp()): Item[] {
  if (x.done || x.deleted || x.archived) return []
  const result = [{ ...x, done: now, progress: false } as Item]
  if (x.due && ['Daily', 'Weekly'].includes(x.repeat || '')) {
    result.push({
      ...x,
      id: x.id.split('~')[0] + '~' + x.due,
      created: now,
      updated: now,
      history: [],
      progress: false,
      due: shift(x.due, x.repeat === 'Daily' ? 1 : 7),
      body: x.body?.replace(/\[[xX]\]/g, '[ ]'),
    })
  }
  return result
}
export function taskView(x: Item, view: string, today = day()) {
  if (x.archived) return view === 'Archived'
  if (view === 'Archived') return false
  if (view === 'All') return true
  if (view === 'Completed') return !!x.done
  if (view === 'Today') return x.due === today
  return (
    !x.done &&
    (view === 'Important' ? x.important : view === 'Upcoming' ? x.due && x.due > today : overdue(x))
  )
}
export const active = (x: Item, d: string) => !!x.due && d >= x.due && (!x.end || d <= x.end)
export function checkin(h: Item, d = day()): Item {
  return { ...fresh('events', h.id + '@' + d, 'Check-in'), parent: h.id, due: d }
}
export function stats(h: Item, items: Item[], today = day()) {
  const hits = new Set(
    items
      .filter(
        (e) =>
          e.kind === 'events' &&
          e.parent === h.id &&
          !e.deleted &&
          e.due &&
          e.due <= today &&
          active(h, e.due),
      )
      .map((e) => e.due!),
  )
  const width = h.repeat === 'Weekly' ? 7 : 1
  const target = width === 7 ? Number(h.frequency || 1) : 1
  let current = 0,
    longest = 0,
    won = 0,
    required = 0,
    count = 0
  const misses: string[] = [],
    protectedDays: string[] = [],
    history: { start: string; end: string; count: number; met: boolean }[] = []
  const pauses = new Set(h.paused)
  for (
    let start = h.due || '';
    start && start <= today && active(h, start);
    start = shift(start, width)
  ) {
    let end = shift(start, width - 1)
    if (h.end && end > h.end) end = h.end
    count = 0
    for (let d = start; d <= end; d = shift(d, 1)) if (hits.has(d)) count++
    const met = count >= target
    history.push({ start, end, count, met })
    if (met) {
      current++
      won++
      required++
      longest = Math.max(longest, current)
    } else if (end < today) {
      if (pauses.has(start)) protectedDays.push(start)
      else {
        current = 0
        required++
        misses.push(start)
      }
    }
  }
  return {
    hits,
    history,
    current,
    longest,
    total: hits.size,
    misses,
    protectedDays,
    count,
    target,
    percent: required ? Math.round((won * 100) / required) : null,
  }
}
export const categories = ['Upcoming', 'Deadline', 'Overdue', 'Habit', 'At risk', 'Daily', 'Weekly']
export type Delays = Record<string, { at: number; updated: string }>
export function delayFor(x: Item, now = Date.now()) {
  return { updated: x.updated, at: now + 60000 * Number(x.snooze || 10) }
}
export function plan(items: Item[], prefs: Item, now = new Date(), delays: Delays = {}) {
  const result = new Map<
    string,
    { id: string; at: number; title: string; item: string; type: string; urgent: boolean }
  >()
  const today = day(now)
  const [from, to] = (prefs.quiet || '22-07').split('-').map(Number)
  function add(type: string, id: string, date: Date, title: string, limit?: string) {
    const hour = date.getHours()
    if (prefs.disabled?.includes(type) || date <= now || !Number.isFinite(+date)) return
    if (from < to ? hour >= from && hour < to : from !== to && (hour >= from || hour < to)) {
      if (from > to && hour >= from) date.setDate(date.getDate() + 1)
      date.setHours(to, 0, 0, 0)
    }
    if (limit && day(date) > limit) return
    const snoozed = delays[id]
    if (
      snoozed &&
      type !== 'Snoozed' &&
      snoozed.at > +date &&
      items.some((x) => x.id === id && x.updated === snoozed.updated)
    )
      return
    const key = id + '-' + date.getTime()
    const urgent = !!(
      (prefs.alarm && !['Daily', 'Weekly'].includes(type)) ||
      items.find((x) => x.id === id)?.important
    )
    result.set(key, {
      id: key,
      at: +date,
      title: prefs.privateAlerts ? 'StreakNote · ' + type : title,
      item: id,
      type,
      urgent,
    })
  }
  const tasks = items.filter(
    (x) => x.kind === 'tasks' && !x.deleted && !x.done && !x.archived && x.due,
  )
  for (const x of tasks) {
    const date = local(x.due!, x.time || '23:59')
    const delayed = delays[x.id]
    if (delayed?.updated === x.updated)
      add('Snoozed', x.id, new Date(delayed.at), 'Snoozed · ' + x.title)
    if (x.reminder) add('Upcoming', x.id, local(x.due!, x.reminder), 'Reminder · ' + x.title, x.due)
    const offsets = x.early ?? (prefs.alarm ? '30,5' : x.reminder ? '' : '30')
    for (const n of offsets
      .split(',')
      .map(Number)
      .filter((n) => n > 0 && n <= 1440)) {
      const at = new Date(+date - n * 60000)
      if (at > now) add('Upcoming', x.id, at, 'Upcoming · ' + x.title, x.due)
    }
    if (x.deadline !== false) add('Deadline', x.id, date, 'Deadline · ' + x.title, x.due)
    if (x.follow && Number(x.follow) > 0)
      for (let n = 1; n <= Math.min(4, Number(x.repeats || 1)); n++)
        add(
          'Overdue',
          x.id,
          new Date(+date + Number(x.follow) * 60000 * n),
          'Still pending · ' + x.title,
        )
    add('Overdue', x.id, local(shift(x.due!, 1), '09:00'), 'Past due · ' + x.title)
  }
  const habits = items
    .filter((x) => x.kind === 'habits' && !x.deleted && !x.archived)
    .map((h) => ({ h, s: stats(h, items, today) }))
  for (let i = 0; i < 14; i++) {
    const d = shift(today, i)
    const n = tasks.filter((t) => t.due === d).length
    add('Daily', 'daily', local(d, '08:00'), n + ' tasks scheduled for today', d)
    if (local(d).getDay() === 0)
      add('Weekly', 'weekly', local(d, '18:00'), 'Review your weekly progress in Profile', d)
    for (const { h, s } of habits) {
      if (!active(h, d)) continue
      if (s.hits.has(d) || s.history.some((p) => p.met && p.start <= d && p.end >= d)) continue
      add('Habit', h.id, local(d, h.reminder || h.time || '09:00'), 'Habit · ' + h.title, d)
      if (
        s.current &&
        (h.repeat !== 'Weekly' ||
          Math.round((+local(d) - +local(h.due!)) / 86400000) % 7 === 6 ||
          h.end === d)
      )
        add(
          'At risk',
          h.id,
          h.time ? new Date(+local(d, h.time) - 1800000) : local(d, '20:00'),
          'Keep your streak going · ' + h.title,
          d,
        )
    }
  }
  return [...result.values()].sort((a, b) => a.at - b.at).slice(0, 60)
}
export type Change = { id: string; data: string; version: number }
export const ack = `UPDATE records SET version=?,dirty=CASE WHEN data=? THEN 0 ELSE 1 END WHERE owner=? AND id=? AND version=?`
export const clean = `INSERT INTO records(owner,id,data,version,dirty) VALUES(?,?,?,?,0)
 ON CONFLICT(owner,id) DO UPDATE SET data=excluded.data,version=excluded.version,dirty=0`
export function reconcile(local: (Change & { dirty: number }) | null, remote: Change) {
  if (!local) return 'apply'
  if (local.version >= remote.version) return 'ignore'
  if (!local.dirty || local.data === remote.data) return 'apply'
  const a: Item = JSON.parse(local.data),
    b: Item = JSON.parse(remote.data)
  if (
    a.kind === 'events' &&
    b.kind === 'events' &&
    a.parent === b.parent &&
    a.due === b.due &&
    !!a.deleted === !!b.deleted
  )
    return 'apply'
  return 'conflict'
}
export function report(items: Item[], today = day()) {
  const tasks = items.filter((t) => t.kind === 'tasks' && !t.archived)
  const habits = items.filter((h) => h.kind === 'habits' && !h.archived)
  const days = Array.from({ length: 30 }, (_, i) => {
    const d = shift(today, i - 29)
    const due = tasks.filter((t) => t.due === d)
    const finished = tasks.filter((t) => t.done && day(new Date(t.done)) === d).length
    const missed = tasks.filter(
      (t) =>
        (t.due === d && d < today && (!t.done || day(new Date(t.done)) > d)) ||
        t.history?.some((v) => v.startsWith(d) && day(new Date(v.split(' moved ')[1])) > d),
    ).length
    return { d, finished, missed, due: due.length, done: due.filter((t) => t.done).length }
  })
  const periods = [1, 7, 30].map((n) => {
    const range = days.slice(-n)
    return {
      n,
      finished: range.reduce((s, d) => s + d.finished, 0),
      missed: range.reduce((s, d) => s + d.missed, 0),
    }
  })
  return {
    days,
    periods,
    habits: habits.map((h) => {
      const s = stats(h, items, today)
      const rates = [7, 30].map((n) => {
        const periods = s.history.filter(
          (p) =>
            p.end >= shift(today, 1 - n) &&
            p.end <= today &&
            (p.met || p.end < today) &&
            !s.protectedDays.includes(p.start),
        )
        return periods.length
          ? Math.round((100 * periods.filter((p) => p.met).length) / periods.length) + '%'
          : '—'
      })
      return { h, s, rates }
    }),
  }
}

export function greeting(hour: number) {
  return hour < 5 || hour >= 21
    ? 'Good Night'
    : hour < 12
      ? 'Good Morning'
      : hour < 17
        ? 'Good Afternoon'
        : 'Good Evening'
}
export function launch(ready: boolean, account: string, guest: boolean, step?: number) {
  if (!ready) return 'splash'
  if (account === 'local' && !guest) return 'welcome'
  return step !== undefined ? 'setup' : 'home'
}
