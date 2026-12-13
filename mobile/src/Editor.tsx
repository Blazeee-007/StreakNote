import { useState } from 'react'
import { Alert, TextInput } from 'react-native'
import Markdown from 'react-native-markdown-display'
import { Card, B, Field, Row, T, usePalette } from './ui'
import { fresh, boxes, convert, toggle, type Item } from './core'
import { save, uid } from './store'
export function Editor({ x, close, items }: { x: Item; close: () => void; items: Item[] }) {
  const p = usePalette()
  const [preview, setPreview] = useState(false)
  const [range, select] = useState({ start: 0, end: 0 })
  function format(mark: string) {
    const body = x.body || ''
    const selection = body.slice(range.start, range.end)
    const wrap = mark === '**bold**' ? '**' : mark === '*italic*' ? '*' : ''
    const rich = wrap ? wrap + (selection || mark.replaceAll('*', '')) + wrap : mark + selection
    setPreview(false)
    patch({ body: body.slice(0, range.start) + rich + body.slice(range.end) })
  }
  const patch = (v: Partial<Item>) => save({ ...x, ...v })
  const field = (key: keyof Item, label: string) => (
    <Field label={label} value={String(x[key] || '')} set={(v) => patch({ [key]: v })} />
  )
  const flag = (key: keyof Item, label: string) => (
    <B label={label} on={!!x[key]} act={() => patch({ [key]: !x[key] })} />
  )
  const note = ['notes', 'checklists'].includes(x.kind)
  return (
    <>
      <Row>
        <B label="‹ Close" act={close} />
        <T soft>Text autosaves locally</T>
      </Row>
      {field('title', 'Title')}
      <Row>
        {['- ', '1. ', '- [ ] ', '## ', '**bold**', '*italic*'].map((mark) => (
          <B key={mark} label={mark} act={() => format(mark)} />
        ))}
        <B label={preview ? 'Edit' : 'Preview'} act={() => setPreview(!preview)} />
      </Row>
      {preview ? (
        <Markdown style={{ body: { color: p.ink } }} onLinkPress={() => false}>
          {x.body || ''}
        </Markdown>
      ) : (
        <TextInput
          multiline
          accessibilityLabel="Markdown editor"
          placeholder="Write something…"
          placeholderTextColor={p.muted}
          onSelectionChange={(e) => select(e.nativeEvent.selection)}
          style={{
            minHeight: 180,
            padding: 14,
            borderRadius: 14,
            textAlignVertical: 'top',
            backgroundColor: p.card,
            color: p.ink,
            fontSize: 17,
          }}
          value={x.body || ''}
          onChangeText={(body) => patch({ body })}
        />
      )}
      {boxes(x).map((b) => (
        <Row key={b.index}>
          <B label={(b.checked ? '✓ ' : '○ ') + b.text} act={() => save(toggle(x, b.index))} />
          {note && <B label="Make task" act={() => save(...convert(x, b.index, uid()))} />}
        </Row>
      ))}
      {field('category', 'Category')}
      {field('tags', 'Tags')}
      {note && (
        <>
          {field('folder', 'Folder')}
          <B
            label="Create linked task from note"
            act={() => {
              if (
                items.some(
                  (t) => t.kind === 'tasks' && t.note === x.id && t.title === x.title && !t.done,
                )
              )
                return Alert.alert('Already linked to a pending task')
              save({
                ...fresh('tasks', uid(), x.title || 'Untitled'),
                body: x.body,
                note: x.id,
                due: day(),
                tags: x.tags,
                category: x.category,
              })
              Alert.alert('Task created for today')
            }}
          />
          <Row>
            {flag('pinned', 'Pin')}
            {flag('favourite', 'Favourite')}
          </Row>
        </>
      )}
      <Schedule x={x} items={items} patch={patch} />
      <Row>
        {flag('archived', 'Archive')}
        <B
          label="Delete"
          act={() =>
            Alert.alert('Delete this item?', x.title, [
              { text: 'Cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => {
                  patch({ deleted: true })
                  close()
                },
              },
            ])
          }
        />
      </Row>
    </>
  )
}
import { z } from 'zod'
import { day, local, schedule } from './core'
function Schedule({
  x,
  items,
  patch,
}: {
  x: Item
  items: Item[]
  patch: (v: Partial<Item>) => void
}) {
  const [draft, set] = useState({ ...x })
  const habit = x.kind === 'habits'
  if (!habit && x.kind !== 'tasks') return null
  const input = (key: keyof Item, label: string) => (
    <Field
      label={label}
      value={String(draft[key] || '')}
      set={(v) => set({ ...draft, [key]: v })}
    />
  )
  function apply() {
    const {
      due,
      end,
      time,
      reminder,
      frequency,
      goal,
      repeat,
      early,
      deadline,
      snooze,
      follow,
      repeats,
    } = draft
    if (
      early &&
      (!/^\d{1,4}(,\d{1,4}){0,4}$/.test(early) || early.split(',').some((n) => Number(n) > 1440))
    )
      return Alert.alert('Use up to five comma-separated minutes, 0–1440')
    if (
      [follow, snooze].some((n) => n && (!/^\d{1,3}$/.test(n) || Number(n) < 1)) ||
      (repeats && !/^[1-4]$/.test(repeats))
    )
      return Alert.alert('Check snooze and follow-up values')
    const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    if (
      [due, end].some(
        (d) =>
          d &&
          (!/^\d{4}-\d\d-\d\d$/.test(d) ||
            d < '1900-01-01' ||
            d > '2200-12-31' ||
            day(local(d)) !== d),
      ) ||
      [time, reminder].some((t) => t && !clock.safeParse(t).success) ||
      (!due && (habit || time || reminder || (repeat && repeat !== 'Once'))) ||
      (end && due && end < due) ||
      (frequency && !/^[1-7]$/.test(frequency)) ||
      (goal && !/^[1-9]\d{0,4}$/.test(goal))
    )
      return Alert.alert('Check dates, times and target values')
    patch(
      schedule(x, {
        due,
        end,
        time,
        reminder,
        frequency,
        goal,
        repeat,
        early,
        deadline,
        snooze,
        follow,
        repeats,
      }),
    )
    Alert.alert('Schedule saved')
  }
  return (
    <>
      {!habit && (
        <>
          <Row>
            <B
              label="High priority"
              on={x.important}
              act={() => patch({ important: !x.important })}
            />
            <B label="In progress" on={x.progress} act={() => patch({ progress: !x.progress })} />
          </Row>
          <T>Linked note</T>
          <Row>
            {items
              .filter((n) => n.kind === 'notes' || n.kind === 'checklists')
              .map((n) => (
                <B
                  key={n.id}
                  label={n.title || 'Untitled'}
                  on={x.note === n.id}
                  act={() => patch({ note: x.note === n.id ? undefined : n.id })}
                />
              ))}
          </Row>
        </>
      )}
      <T size={20}>Schedule</T>
      {input('due', (habit ? 'Start' : 'Due') + ' · YYYY-MM-DD')}
      {input('time', (habit ? 'Preferred' : 'Due') + ' time · HH:mm')}
      {input('reminder', 'Reminder · HH:mm')}
      {!habit && (
        <Card>
          <T size={19}>Alert sequence</T>
          {input('early', 'Early minutes · 30,5 or 0 for none')}
          <B
            label="At deadline"
            on={draft.deadline !== false}
            act={() => set({ ...draft, deadline: draft.deadline === false })}
          />
          {input('follow', 'Follow-up interval · minutes, optional')}
          {input('repeats', 'Follow-ups · 1–4')}
          {input('snooze', 'Snooze · minutes, default 10')}
        </Card>
      )}
      <Row>
        {(habit ? ['Daily', 'Weekly'] : ['Once', 'Daily', 'Weekly']).map((r) => (
          <B
            key={r}
            label={r}
            on={(draft.repeat || 'Once') === r}
            act={() => set({ ...draft, repeat: r })}
          />
        ))}
      </Row>
      {habit && (
        <>
          {input('end', 'Optional end · YYYY-MM-DD')}
          {draft.repeat === 'Weekly' && input('frequency', 'Days per week · 1–7')}
          {input('goal', 'Streak goal')}
        </>
      )}
      <B label="Save schedule" on act={apply} />
      {x.history?.map((h, i) => (
        <T soft key={i}>
          {h}
        </T>
      ))}
    </>
  )
}
