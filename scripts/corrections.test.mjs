import assert from 'node:assert/strict'
import test from 'node:test'
import { portfolios } from '../src/catalog.ts'
import {
  gains,
  importPreview,
  joinMarks,
  takeBack,
  noMarks,
  recordSend,
  removeRecordedSend,
  sendDays,
  toggleSaved,
  toggleSent,
  undoCorrection,
  undoSent,
  writeDate,
} from '../src/marks.ts'
import {
  correctSession,
  finishedSession,
  reduceSession,
  restoreSession,
  sessionStats,
  startSession,
  syncSend,
} from '../src/session.ts'
import { logbook } from '../src/sendStats.ts'
import { sendStory } from '../src/story.ts'
import { blank, filterClimbs, fold, readView, writeView } from '../src/view.ts'

const [a, b] = portfolios.adistefano91.filter((c) => c.name === 'La Marie Rose')
const friday = '2025-12-19'
const saturday = '2025-12-20'
const time = +new Date(saturday + 'T12:00')
const start = startSession([a], time)
const attempt = (day) => reduceSession(day, { type: 'attempt' })
const finish = (day) => reduceSession(day, { type: 'end', time: time + 60000 })
const stats = (session, marks) => sessionStats(finishedSession(session, marks), [a])
const first = toggleSent(noMarks, a.id, friday)
const hidden = toggleSaved(first, a.id)
const both = recordSend(hidden, a.id, saturday)

test('restoring a hidden send gives no session credit, a repeat gets exactly one', () => {
  assert.equal(syncSend(start, a.id, hidden, first, true), start)
  const active = syncSend(attempt(start), a.id, hidden, both, true)
  assert.equal(active.entries[a.id].sent.day, saturday)
  assert.equal(recordSend(both, a.id, saturday), both)
  assert.deepEqual(sendDays(both, a.id), [saturday, friday])
  const book = logbook([a], both, saturday)
  assert.deepEqual([book.boulders, book.thisYear, book.calendar.active], [1, 2, 2])
  for (const day of [friday, saturday])
    assert.deepEqual(filterClimbs([a], { ...blank, page: 'Saved', show: 'sent', day }, both), [a])
  assert.deepEqual(
    sendStory(a, both, [active]).timeline.map((e) => [e.day, e.milestone]),
    [
      [friday, 'Sent'],
      [saturday, 'Repeat'],
    ],
  )
  const undone = removeRecordedSend(both, a.id, saturday)
  assert.deepEqual(undone, first)
  assert.deepEqual(sessionStats(syncSend(active, a.id, both, undone, false), [a]).sent, [])
  assert.deepEqual(undoSent(undone, both, a.id, saturday), both)
})

test('a removed direct send drops its implicit try and record, including after reload', () => {
  const stored = finish(syncSend(start, a.id, hidden, both, true))
  const raw = restoreSession(JSON.parse(JSON.stringify(stored)), new Set([a.id]))
  const result = stats(raw, first)
  assert.equal(result.attempts, 0)
  assert.deepEqual(result.records, [])
  assert.deepEqual(result.tried, [])
  assert.equal(result.perSend, null)
  assert.deepEqual(stats(raw, both).sent, [a])
  assert.deepEqual(stats(raw, removeRecordedSend(both, a.id, friday)).sent, [a])
  assert.deepEqual(stats(raw, writeDate(both, a.id, '2025-12-21')).sent, [])
})

test('summary changes use the outing date, preserve explicit attempts, and undo only that climb', () => {
  const tried = finish(attempt(attempt(start)))
  const sent = correctSession(tried, hidden, a.id)
  assert.deepEqual(sent.marks, both)
  assert.equal(stats(sent.session, sent.marks).attempts, 2)
  const removed = correctSession(sent.session, sent.marks, a.id)
  assert.deepEqual(removed.marks, first)
  assert.deepEqual(stats(removed.session, removed.marks).sent, [])
  assert.equal(stats(removed.session, removed.marks).attempts, 2)
  const another = toggleSaved(first, b.id)
  const restored = undoCorrection(another, sent.marks, removed.marks, removed.owner)
  assert.deepEqual(restored, toggleSaved(both, b.id))
  assert.deepEqual(undoCorrection(both, hidden, both, sent.owner), hidden)
  assert.equal(correctSession(start, hidden, a.id), undefined)
})

test('the original day follows a moved bookmark without claiming another angle’s repeat', () => {
  const session = finish(syncSend(start, a.id, first, both, true))
  const moved = toggleSaved(toggleSaved(both, b.id), a.id)
  assert.deepEqual(sendDays(moved, b.id), [saturday, friday])
  const corrected = correctSession(session, moved, a.id)
  assert.deepEqual(sendDays(corrected.marks, b.id), [friday])
  assert.deepEqual(stats(session, corrected.marks).sent, [])
  assert.deepEqual(stats(session, toggleSaved(both, a.id)).sent, [a])
})

test('a legacy session without ascent ownership cannot remove a logbook send', () => {
  const session = finish(attempt(start))
  session.entries[a.id].sent = true
  const corrected = correctSession(session, first, a.id)
  assert.equal(corrected.marks, first)
  assert.deepEqual(stats(corrected.session, first).sent, [])
  assert.deepEqual(stats(session, first).sent, [a])
})

test('repeat dates stay in the private fragment, import together and undo together', () => {
  const [query, hash] = fold(
    writeView(
      {
        ...blank,
        page: 'Saved',
        list: both.saved,
        done: both.sent,
        dates: both.dates,
        repeats: both.repeats,
      },
      '',
    ),
  ).split('#')
  assert.doesNotMatch(query, /2025/)
  const view = readView(query, '#' + hash, [a, b])
  const { brought, details } = importPreview({
    ...noMarks,
    saved: view.list,
    sent: view.done,
    dates: view.dates,
    repeats: view.repeats,
  })
  assert.equal(details, '2 sends')
  assert.deepEqual(brought, both)
  for (const own of [noMarks, first]) {
    const imported = joinMarks(own, brought)
    assert.ok(gains(own, imported))
    assert.deepEqual(new Set(sendDays(imported, a.id)), new Set([friday, saturday]))
    assert.deepEqual(takeBack(imported, own, imported), own)
  }
})
