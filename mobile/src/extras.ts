import { z } from 'zod'
const str = z.string()
const date = str
  .regex(/^(?:19\d\d|20\d\d|21\d\d|2200)-\d\d-\d\d$/)
  .refine((d) => Number.isFinite(Date.parse(d)) && new Date(d).toISOString().startsWith(d))
  .or(z.literal(''))
const text = str.optional(),
  flag = z.boolean().optional(),
  list = str.array().optional()
const record = z
  .object({
    id: str.regex(/^[A-Za-z0-9_@~-]{1,128}$/),
    title: str,
    kind: z.enum(['notes', 'checklists', 'tasks', 'events', 'habits', 'settings']),
    created: z.iso.datetime(),
    updated: z.iso.datetime(),
    body: text,
    category: text,
    folder: text,
    tags: text,
    name: text,
    full: text,
    photo: str.regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/).optional(),
    due: date.optional(),
    end: date.optional(),
    time: text,
    reminder: text,
    done: z.iso.datetime().optional(),
    repeat: text,
    note: text,
    parent: text,
    archived: flag,
    progress: flag,
    important: flag,
    pinned: flag,
    favourite: flag,
    history: list,
    paused: list,
    disabled: list,
    frequency: text,
    goal: text,
    theme: text,
    configured: flag,
    interests: list,
    zone: text,
    workStart: text,
    workEnd: text,
    sleep: text,
    wake: text,
    birth: text,
    quiet: text,
    alarm: flag,
    privateAlerts: flag,
    sound: text,
    vibrate: flag,
    early: text,
    snooze: text,
    repeats: text,
    deadline: flag,
    follow: text,
    widget: flag,
  })
  .refine(
    (x) =>
      (x.kind === 'settings') === (x.id === 'prefs') &&
      (x.kind !== 'events' || (!!x.parent && !!x.due && x.id === x.parent + '@' + x.due)) &&
      JSON.stringify(x).length <= 500000,
  )
export function decodeBackup(value: string) {
  const raw = JSON.parse(value)
  const rows = record
    .array()
    .max(50000)
    .parse(Array.isArray(raw) ? raw : raw?.format === 'streaknote-1' ? raw.items : null)
  if (new Set(rows.map((r) => r.id)).size !== rows.length) throw Error('Duplicate ID')
  return rows
}
export type Clock = { end?: number; left?: number }
export const seconds = (c: Clock, now = Date.now()) =>
  c.end ? Math.max(0, Math.ceil((c.end - now) / 1000)) : c.left || 0
