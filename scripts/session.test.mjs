import assert from 'node:assert/strict'
import test from 'node:test'
import { portfolios } from '../src/catalog.ts'
import {
  lastAttempts,
  movesFor,
  nextStops,
  projects,
  remainingProjects,
  saveProjects,
} from '../src/sessionStops.ts'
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
  samePlan,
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

test('pocket topo follows only mapped trail segments between successive precise stops', () => {
  const items = [...list, { id: 'd' }].map((c, i) => ({
    ...c,
    area: 'Bishop',
    point: [i, 2],
    precise: true,
  }))
  const trail = [
    [1.3, 2.1],
    [1.8, 2.2],
  ]
  const find = (from, to) => ({ path: [from, ...trail, to], onTrail: 25, meters: 40, up: 0 })
  const stops = nextStops(items, 'a', find)
  assert.deepEqual(
    stops.map((s) => s.number),
    [1, 2, 3],
  )
  assert.deepEqual(
    stops.map((s) => s.trail),
    [undefined, trail, trail],
  )
  assert.deepEqual(
    nextStops(items, 'd', find).map((s) => s.c.id),
    ['d'],
  )
  assert.deepEqual(nextStops(items, 'gone', find), [])
  for (const patch of [{ precise: false }, { point: null }, { area: 'Tramway' }]) {
    const gap = [items[0], { ...items[1], ...patch }, items[2]]
    assert.ok(nextStops(gap, 'a', assert.fail).every((s) => !s.trail && s.meters === undefined))
  }
  assert.ok(nextStops(items, 'a', () => ({ meters: 40, onTrail: 0 })).every((s) => !s.trail))
})

test('projects exclude skips, sends and untouched stops, and pin only selected projects', () => {
  const day = run(start, 'attempt', 'next', 'attempt', 'skip', 'sent', { type: 'end', time: 5000 })
  assert.deepEqual(projects(day, list, noMarks), [list[0]])
  assert.deepEqual(projects(run(start, 'attempt'), list, noMarks), [list[0]])
  const restore = (pin) => restoreSession({ ...day, pin }, new Set(start.ids)).pin
  assert.deepEqual(restore({ name: ' Return ', ids: ['a', 'b', 'c', 'd', 'a'] }), {
    name: 'Return',
    ids: ['a'],
  })
  assert.equal(restore({ name: '  ', ids: ['a'] }), undefined)
  assert.equal(restore({ name: 'Damaged', ids: 'a' }), undefined)
})

test('projects and previous attempts follow the problem while bookmarks and cues stay on their angle', () => {
  const [a, b] = portfolios.adistefano91.filter((c) => c.name === 'La Marie Rose')
  const day = run(startSession([a, b], 1000), 'attempt', 'attempt', { type: 'end', time: 2000 })
  const marks = {
    ...noMarks,
    notes: { [b.id]: 'hips in' },
    cruxes: { [b.videoId]: [{ start: 1, end: 3, cue: 'toe', id: 'one' }] },
  }
  assert.deepEqual(projects(day, [a, b], marks), [a])
  assert.equal(lastAttempts([start, day], b.id), 2)
  assert.equal(lastAttempts([day], list[0].id), undefined)
  assert.deepEqual(projects(day, [a, b], toggleSent(marks, b.id)), [])
  const kept = saveProjects(marks, [b, a])
  assert.deepEqual(kept, { ...marks, saved: [b.id] })
  assert.deepEqual(saveProjects(kept, [a]), kept)
  assert.deepEqual(saveProjects(kept, [list[0]]), { ...kept, saved: [b.id, 'a'] })
})

test('move card cues overlap the current chapter and are ordered by timestamp', () => {
  const moves = [
    { start: 12, end: 13 },
    { start: 1, end: 10 },
    { start: 15, end: 20 },
    { start: 9, end: 11 },
  ]
  const marks = { ...noMarks, cruxes: { film: moves } }
  assert.deepEqual(movesFor({ videoId: 'film', start: 10, length: 5 }, marks), [moves[3], moves[0]])
})

test('resume requires all the same climbs in the same order', () => {
  assert.ok(samePlan(start, list))
  assert.ok(!samePlan(start, list.toReversed()))
  assert.ok(!samePlan(start, list.slice(0, 2)))
  assert.ok(!samePlan(start, [...list, { id: 'd' }]))
})

test('a restored circuit breaks the trail at a drive even when a trail exists', () => {
  const items = list.map((c, i) => ({ ...c, precise: true, point: [i, 2] }))
  const drive = { parking: 'Four Mile Trail Parking Lot', back: 80, approach: 200 }
  const itinerary = [
    { name: 'West', ids: ['a'] },
    { name: 'East', ids: ['b', 'c'], drive },
  ]
  const saved = JSON.parse(JSON.stringify(startSession(items, 1000, itinerary)))
  const known = new Set(start.ids)
  const day = restoreSession(saved, known)
  assert.deepEqual(day.stops, itinerary)
  const steps = nextStops(
    items,
    'a',
    (from, to) => {
      assert.deepEqual(from, items[1].point)
      return { meters: 20, onTrail: 10, path: [from, [1.5, 2], to] }
    },
    day.stops,
  )
  assert.deepEqual(
    steps.map((s) => s.stop),
    [1, 2, 2],
  )
  assert.deepEqual(
    steps.map((s) => s.number),
    [1, 2, 3],
  )
  assert.equal(steps[2].name, 'East')
  assert.deepEqual(steps[1].drive, drive)
  assert.equal(steps[1].trail, undefined)
  assert.equal(steps[1].meters, undefined)
  assert.equal(steps[2].drive, undefined)
  assert.equal(steps[2].meters, 20)
  assert.deepEqual(steps[2].trail, [[1.5, 2]])
  assert.equal(nextStops(items, 'b', () => ({ meters: 20 }), day.stops)[0].drive, undefined)
  for (const stops of [
    null,
    {},
    [null],
    itinerary.toReversed(),
    [{ name: 'West', ids: ['a', 'b', 'c'], drive: { parking: [] } }],
  ])
    assert.equal(restoreSession({ ...saved, stops }, known).stops, undefined)
})

test('only unfinished projects start again, in pin order, including sends on other angles', () => {
  const [a, b] = portfolios.adistefano91.filter((c) => c.name === 'La Marie Rose')
  const pin = ['b', a.id, 'a']
  const sent = toggleSent(noMarks, b.id)
  assert.deepEqual(remainingProjects(pin, sent), ['b', 'a'])
  assert.deepEqual(remainingProjects(pin, toggleSent(toggleSent(sent, 'a'), 'b')), [])
  assert.deepEqual(remainingProjects(pin, toggleSent(sent, b.id)), pin)
  assert.deepEqual(pin, ['b', a.id, 'a'])
})
