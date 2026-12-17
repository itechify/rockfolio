import assert from 'node:assert/strict'
import test from 'node:test'
import { portfolios } from '../src/catalog.ts'
import { nextMove } from '../src/crux.ts'
import { noMarks } from '../src/marks.ts'
import { lastVisits, repeatCorrection } from '../src/visits.ts'

const [a, b] = portfolios.boulderinggems.filter((c) => c.name === 'Tour de France')
const c = { ...a, start: 10, length: 10 }
const first = '2025-02-28'
const second = '2025-03-02'
const session = (day, attempts, id = c.id) => ({
  started: new Date(day + 'T23:30').getTime(),
  entries: { [id]: { attempts } },
})
const days = [session(second, 2), session(first, 3)]
const heel = { id: 'heel', start: 9, end: 12, cue: 'Updated wording' }
const toe = { id: 'toe', start: 15, end: 19, cue: 'Flag right' }
const foreign = { id: 'before', start: 3, end: 10, cue: 'Earlier chapter' }
const star = (at, day, move, text) => ({ at, day, kind: 'star', move, text })
const change = (at, day, move, text) => ({ at, day, kind: 'correction', move, text })
const marks = (...events) => ({
  ...noMarks,
  cruxes: { [c.videoId]: [heel, toe, foreign] },
  practice: { [c.id]: events, [b.id]: [change(1, second, '', 'Other angle')] },
})

test('the last two local days merge same-day attempts across angles, even after a send', () => {
  const visits = lastVisits(
    c,
    {
      ...noMarks,
      saved: [c.id],
      sent: [c.id],
      dates: { [c.id]: first },
    },
    [
      session('2025-03-03', 5, 'unrelated'),
      session('2025-03-04', 0),
      session(first, 4, b.id),
      session('2025-02-01', 2),
      ...days,
    ],
  )
  assert.deepEqual(
    visits.map(({ day, attempts }) => [day, attempts]),
    [
      [first, 7],
      [second, 2],
    ],
  )
})

test('one visit needs no cue, and a cue, note or skipped stop cannot create a visit', () => {
  const data = { ...marks(change(1, first, '', 'Rest more')), notes: { [c.id]: 'No date' } }
  assert.deepEqual(lastVisits(c, data, [session(second, 0)]), [])
  const [only] = lastVisits(c, data, [session(second, 1)])
  assert.equal(only.move, undefined)
  assert.deepEqual(only.corrections, [])
  assert.deepEqual(only.notes, [])
})

test('shows every correction in order and flags only changes from the previous day', () => {
  const retained = change(2, second, '', 'Rest')
  const addition = change(3, second, 'toe', 'Keep hips low')
  const data = marks(
    change(1, first, '', 'Rest'),
    retained,
    addition,
    change(4, '2025-03-03', '', 'After'),
  )
  data.notes = {
    [c.id]: 'Undated\n2025-02-28: Cold day\n2025-03-02 · Dry\n2025-03-03 Later',
    [b.id]: '2025-03-02 Other note',
  }
  const [old, recent] = lastVisits(c, data, days)
  assert.equal(old.corrections[0].fresh, false)
  assert.deepEqual(recent.corrections, [
    { event: retained, fresh: false },
    { event: addition, fresh: true },
  ])
  assert.deepEqual(old.notes, ['Cold day'])
  assert.deepEqual(recent.notes, ['Dry'])
})

test('carries a prior star forward with its original wording and respects switches and clearing', () => {
  const before = star(1, '2025-02-01', 'heel', 'High heel')
  const swap = star(2, second, 'toe', toe.cue)
  const after = star(3, '2025-03-03', '', '')
  const [old, recent] = lastVisits(c, marks(before, swap, after), days)
  assert.deepEqual(old.move, { ...heel, cue: 'High heel' })
  assert.equal(old.newMove, false)
  assert.deepEqual(recent.move, toe)
  assert.equal(recent.newMove, true)
  assert.equal(lastVisits(c, marks(before), days)[1].newMove, false)
  assert.equal(lastVisits(c, marks(before, swap, star(3, second, '', '')), days)[1].move, undefined)
})

test('a missing or out-of-chapter move cannot bring its text or corrections into either day', () => {
  const data = marks(
    star(1, first, 'before', 'Other chapter'),
    change(2, first, 'before', 'Other correction'),
    star(3, second, 'deleted', 'Missing cue'),
    change(4, second, 'deleted', 'Old correction'),
  )
  for (const visit of lastVisits(c, data, days)) {
    assert.equal(visit.move, undefined)
    assert.deepEqual(visit.corrections, [])
  }
})

test('using a correction appends a dated reminder for the current focus without replacing history', () => {
  const now = new Date('2025-03-04T23:45').getTime()
  const previous = change(2, first, 'heel', 'Hold the pinch')
  const data = marks(
    star(1, first, 'heel', 'Heel'),
    previous,
    star(3, second, 'toe', toe.cue),
    change(now, second, 'toe', 'Hips in'),
  )
  const result = repeatCorrection(data, c, previous, now)
  assert.deepEqual(result.practice[c.id].slice(0, -1), data.practice[c.id])
  assert.deepEqual(nextMove(result, c), {
    move: toe,
    correction: change(now + 1, '2025-03-04', 'toe', previous.text),
  })
  const unstarred = repeatCorrection(marks(previous), c, previous, now)
  assert.deepEqual(nextMove(unstarred, c).correction, change(now, '2025-03-04', '', previous.text))
})

test('restoring the original move adds a star and reminder without rewriting either visit', () => {
  const now = new Date('2025-03-04T09:00').getTime()
  const event = change(2, first, 'heel', 'Press through the left heel')
  const data = marks(star(1, first, 'heel', 'Heel'), event, star(3, second, 'toe', toe.cue))
  const result = repeatCorrection(data, c, event, now, event.move)
  assert.deepEqual(lastVisits(c, result, days), lastVisits(c, data, days))
  assert.deepEqual(nextMove(result, c), {
    move: heel,
    correction: change(now, '2025-03-04', 'heel', event.text),
  })
  assert.equal(repeatCorrection(data, c, event, now, 'before'), data)
  const whole = repeatCorrection(data, c, change(2, first, '', 'Rest'), now, '')
  assert.equal(nextMove(whole, c).move, undefined)
  assert.equal(nextMove(whole, c).correction.text, 'Rest')
})
