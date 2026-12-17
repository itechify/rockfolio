import assert from 'node:assert/strict'
import test from 'node:test'
import { portfolios } from '../src/catalog.ts'
import {
  noMarks,
  removeRecordedSend,
  toggleSent,
  toggleSaved,
  writeDate,
  undoSent,
} from '../src/marks.ts'
import {
  syncSend,
  elapsed,
  startSession,
  reduceSession,
  restoreSession,
  sessionStats,
} from '../src/session.ts'

const list = [
  { id: 'a', area: 'Bishop', filters: ['V2'], grade: 'V2', difficulty: 2 },
  { id: 'b', area: 'Bishop', filters: ['V5'], grade: 'V5', difficulty: 5, gradeFrom: 'OpenBeta' },
  { id: 'c', area: 'Bishop', filters: ['5.10'], grade: '5.10', type: 'Route', difficulty: 10 },
]
const date = '2026-12-16'
const mark = (s, id = s.current) => syncSend(s, id, noMarks, toggleSent(noMarks, id, date), true)
const run = (day, ...actions) =>
  actions.reduce(
    (s, a) => (a === 'sent' ? mark(s) : reduceSession(s, typeof a === 'string' ? { type: a } : a)),
    day,
  )
const start = startSession(list, 1000)
test('walking order, skipping and revisiting preserve attempts and the original list', () => {
  const day = run(start, 'attempt', 'skip', 'next', 'next')
  assert.equal(day.current, 'a')
  assert.deepEqual(day.entries.a, { attempts: 1, skipped: true })
  assert.deepEqual(start.entries, {})
  assert.deepEqual(run(day, 'attempt').entries.a, { attempts: 2 })
  assert.equal(run(day, { type: 'choose', id: 'missing' }), day)
})
test('direct send counts once, repeated taps cannot add sends or attempts', () => {
  const day = run(start, 'sent', 'sent', 'attempt', 'skip')
  assert.deepEqual(day.entries.a, { attempts: 1, sent: { owner: 'a', day: date, implicit: true } })
  assert.equal(day.current, 'a')
  const done = run(day, 'next', 'skip', { type: 'end', time: 5000 })
  assert.equal(done.ended, 5000)
  assert.deepEqual(done.ids, ['a'])
  assert.equal(run(done, 'attempt'), done)
})
test('total attempts include projects, hardest ascents stay on separate scales', () => {
  const day = run(start, 'attempt', 'attempt', 'next', 'attempt', 'sent', 'next', 'sent')
  const stats = sessionStats(day, list)
  assert.equal(stats.attempts, 4)
  assert.equal(stats.tried.length, 3)
  assert.equal(stats.perSend, 2)
  assert.deepEqual(
    stats.records.map((r) => r.climb),
    [list[1], list[2]],
  )
  assert.equal(
    sessionStats(run(day, { type: 'choose', id: 'a' }, 'sent'), list).records[0].climb.gradeFrom,
    'OpenBeta',
  )
})
test('empty session, no send and clock changes', () => {
  assert.equal(sessionStats(start, list).perSend, null)
  assert.equal(elapsed(-50), '00:00:00')
  assert.equal(elapsed(3661000), '01:01:01')
  const empty = run(start, { type: 'end', time: 0 })
  assert.equal(empty.ended, start.started)
  assert.equal(restoreSession(empty, new Set()), undefined)
})
test('restore only known climbs; tolerate stale and damaged progress', () => {
  const known = new Set(['b', 'c'])
  assert.equal(restoreSession(null, known), undefined)
  assert.equal(restoreSession(start, new Set()), undefined)
  const restored = restoreSession({ ...start, entries: { b: { attempts: -1 } } }, known)
  assert.equal(restored.current, 'b')
  assert.deepEqual(restored.entries, {})
})

test('viewer sends stay at their walk stops and corrections preserve explicit attempts', () => {
  const day = run(start, 'attempt', 'attempt', 'next')
  const both = mark(mark(day, 'a'), 'b')
  const restored = restoreSession(JSON.parse(JSON.stringify(both)), new Set(start.ids))
  assert.equal(restored.current, 'b')
  assert.equal(sessionStats(restored, list).attempts, 3)
  const before = toggleSent(noMarks, 'a', date)
  const after = toggleSent(before, 'a')
  const one = syncSend(restored, 'a', before, after, false)
  assert.equal(one.entries.a.attempts, 2)
  assert.deepEqual(sessionStats(one, list).sent, [list[1]])
  const undo = syncSend(one, 'a', after, undoSent(after, before, 'a'), true)
  assert.equal(sessionStats(undo, list).sent.length, 2)
  const corrected = syncSend(one, 'b', toggleSent(noMarks, 'b', date), noMarks, false)
  const done = run(corrected, { type: 'end', time: 5000 })
  assert.deepEqual(done.ids, ['a'])
  assert.equal(sessionStats(done, list).attempts, 2)
  assert.equal(sessionStats(done, list).sent.length, 0)
  assert.equal(mark(done), done)
})

test('prior, hidden, restored, backdated and off-walk sends are not new ascents', () => {
  const day = startSession(list, +new Date(date + 'T12:00'))
  const sent = toggleSent(noMarks, 'a', date)
  const hidden = toggleSaved(sent, 'a')
  assert.equal(syncSend(day, 'a', sent, sent, true), day)
  assert.equal(syncSend(day, 'a', hidden, sent, true), day)
  assert.equal(syncSend(day, 'a', noMarks, sent, false), day)
  assert.equal(mark(day, 'other'), day)
  const yesterday = writeDate(sent, 'a', '2026-12-15')
  assert.equal(syncSend(day, 'a', noMarks, yesterday, true), day)
  assert.deepEqual(syncSend(mark(day), 'a', sent, yesterday, false).entries, {})
  assert.equal(run(mark(day), 'next', { type: 'end', time: day.started }).ids.length, 1)
})

test('same-problem angles share a stop, but removing another repeat leaves its send alone', () => {
  const rose = portfolios.adistefano91.filter((c) => c.name === 'La Marie Rose')
  const [a, b] = rose.map((c) => c.id)
  const day = startSession(rose, 1000)
  const sent = toggleSent(noMarks, b, date)
  const logged = syncSend(day, b, noMarks, sent, true)
  assert.equal(logged.entries[a].sent.owner, b)
  const repeat = { ...sent, saved: [a, b], sent: [a, b], dates: { [a]: '2025-01-01', [b]: date } }
  assert.equal(syncSend(logged, a, repeat, toggleSent(repeat, a), false), logged)
  const corrected = syncSend(logged, b, repeat, toggleSent(repeat, b), false)
  assert.deepEqual(corrected.entries, {})
  const saved = toggleSaved(sent, a)
  const moved = syncSend(logged, b, saved, toggleSaved(saved, b), false)
  assert.equal(moved.entries[a].sent.owner, a)
})

test('undo a hidden session send without restoring its bookmark or removing a corrected date', () => {
  const sent = toggleSent(noMarks, 'a', date)
  const hidden = toggleSaved(sent, 'a')
  const day = syncSend(mark(start), 'a', sent, hidden, false)
  assert.equal(removeRecordedSend(hidden, 'a', '2025-01-01'), hidden)
  const undone = removeRecordedSend(hidden, 'a', date)
  assert.deepEqual(undone, noMarks)
  assert.deepEqual(syncSend(day, 'a', hidden, undone, false).entries, {})
})
