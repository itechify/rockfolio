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
  writePractice,
  practiceTime,
  undoDraft,
} from '../src/marks.ts'
import {
  correctSession,
  adjustAttempts,
  otherCredits,
  undoSessionSend,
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

test('one credit per problem and date, with explicit transfers across angles', () => {
  const original = finish(syncSend(attempt(start), a.id, hidden, both, true))
  const later = finish(attempt(startSession([b], time + 1000)))
  const history = [later, original]
  assert.deepEqual(otherCredits(later, b.id, history), [{ outing: original, key: a.id }])
  assert.equal(correctSession(later, both, b.id, history), undefined)
  assert.equal(correctSession(later, both, b.id, history, [time + 1]), undefined)
  assert.equal(correctSession(later, both, b.id, [{ ...original, ended: undefined }], [time]), undefined)
  const moved = correctSession(later, both, b.id, history, [time])
  assert.equal(moved.marks, both)
  assert.equal(moved.session.entries[b.id].sent.owner, a.id)
  assert.equal(moved.moved[0].next.entries[a.id].sent, undefined)
  assert.equal(moved.moved[0].next.entries[a.id].attempts, 1)
  assert.equal(sendStory(a, both, [moved.session, moved.moved[0].next]).attempts, 2)
  assert.deepEqual(otherCredits({ ...later, started: time - 86400000 }, b.id, [original]), [])
  // Before exclusive credit, both of these entries could refer to the same ascent.
  const repair = correctSession(moved.session, both, b.id, [original, moved.session])
  assert.equal(repair.marks, both)
  assert.equal(repair.session.entries[b.id].sent, undefined)
  assert.deepEqual(stats(original, repair.marks).sent, [a])
})

test('undoing a send only changes the corrected project membership', () => {
  const project = finish(attempt(start))
  const before = {
    ...project,
    ids: [a.id, 'other'],
    entries: { ...project.entries, other: { attempts: 1 } },
  }
  const newer = { name: 'Return in spring', ids: ['other'] }
  const sent = correctSession(before, hidden, a.id)
  const removed = correctSession(sent.session, sent.marks, a.id)
  const restored = undoSessionSend({ ...removed.session, pin: newer }, sent.session, a.id)
  assert.deepEqual(restored.pin, newer)
  assert.deepEqual(restored.entries, sent.session.entries)
  const pinned = { ...before, pin: { name: 'Original', ids: [a.id] } }
  const added = correctSession(pinned, hidden, a.id)
  assert.equal(added.session.pin, undefined)
  assert.deepEqual(undoSessionSend(added.session, pinned, a.id).pin, pinned.pin)
  assert.deepEqual(undoSessionSend({ ...added.session, pin: newer }, pinned, a.id).pin, {
    ...newer,
    ids: [a.id, 'other'],
  })
})

test('attempt corrections persist at zero or the successful try minimum and update the story', () => {
  const undo = (day) => reduceSession(day, { type: 'undoAttempt' })
  assert.equal(undo(start), start)
  const single = undo(attempt(attempt(start)))
  assert.equal(single.entries[a.id].attempts, 1)
  const active = syncSend(single, a.id, hidden, both, true)
  assert.equal(undo(active), active)
  const sent = finish(active)
  assert.equal(adjustAttempts(sent, both, a.id, -1), sent)
  const two = adjustAttempts(sent, both, a.id, 1)
  assert.equal(stats(two, both).perSend, 2)
  const corrected = adjustAttempts(two, both, a.id, -1)
  assert.equal(sendStory(b, both, [corrected]).attempts, 1)
  const removed = correctSession(corrected, both, a.id)
  const zero = adjustAttempts(removed.session, removed.marks, a.id, -1)
  assert.equal(adjustAttempts(zero, removed.marks, a.id, -1), zero)
  const restored = restoreSession(JSON.parse(JSON.stringify(zero)), new Set([a.id]))
  assert.equal(stats(restored, removed.marks).attempts, 0)
  const again = correctSession(restored, removed.marks, a.id)
  assert.equal(stats(again.session, again.marks).attempts, 1)
  assert.equal(again.session.entries[a.id].sent.implicit, true)
})

test('live Undo survives reload and Scout and removes only the selected attempt’s correction', () => {
  const day = reduceSession(start, { type: 'attempt', draft: time })
  const next = reduceSession(day, { type: 'attempt', draft: null })
  const restored = restoreSession(JSON.parse(JSON.stringify(next)), new Set(start.ids))
  assert.deepEqual(restored.entries[a.id].drafts, [time, null])
  const visible = reduceSession(restored, { type: 'undoAttempt' })
  const at = visible.entries[a.id].drafts.at(-1)
  assert.equal(at, time)
  const event = { at, kind: 'correction', day: saturday, move: '', text: 'Discard me' }
  const original = writePractice(noMarks, a.id, { ...event, at: time - 1, text: 'Keep this' })
  const edited = writePractice(original, a.id, event)
  assert.equal(practiceTime(edited, a.id, time), time + 1)
  const newer = writePractice(edited, a.id, { ...event, at: time + 1, text: 'Another correction' })
  const undone = undoDraft(newer, a.id, at)
  assert.deepEqual(
    undone.practice[a.id].map((e) => e.text),
    ['Keep this', 'Another correction'],
  )
  assert.deepEqual(undoDraft(edited, a.id, at), original)
  assert.equal(reduceSession(visible, { type: 'undoAttempt' }).entries[a.id].attempts, 0)
  assert.equal(finish(visible).entries[a.id].drafts, undefined)
})
