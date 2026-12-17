import assert from 'node:assert/strict'
import test from 'node:test'
import { elapsed, startSession, reduceSession, restoreSession, sessionStats } from '../src/session.ts'

const list = [
  { id: 'a', area: 'Bishop', filters: ['V2'], grade: 'V2', difficulty: 2 },
  { id: 'b', area: 'Bishop', filters: ['V5'], grade: 'V5', difficulty: 5, gradeFrom: 'OpenBeta' },
  { id: 'c', area: 'Bishop', filters: ['5.10'], grade: '5.10', type: 'Route', difficulty: 10 },
]
const run = (day, ...actions) =>
  actions.reduce((s, a) => reduceSession(s, typeof a === 'string' ? { type: a } : a), day)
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
  assert.deepEqual(day.entries.a, { attempts: 1, sent: true })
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
  assert.deepEqual(restoreSession(empty, new Set()).ids, [])
})
test('restore only known climbs; tolerate stale and damaged progress', () => {
  const known = new Set(['b', 'c'])
  assert.equal(restoreSession(null, known), undefined)
  assert.equal(restoreSession(start, new Set()), undefined)
  const restored = restoreSession({ ...start, entries: { b: { attempts: -1 } } }, known)
  assert.equal(restored.current, 'b')
  assert.deepEqual(restored.entries, {})
})
