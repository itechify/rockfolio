import assert from 'node:assert/strict'
import test from 'node:test'
import { portfolios, problemKey, problemOf } from '../src/catalog.ts'
import {
  dedupeSends,
  gains,
  importPreview,
  isSent,
  joinMarks,
  noMarks,
  removeSend,
  sendId,
  siblingSend,
  sentOn,
  takeBack,
  toggleSaved,
  toggleSent,
  undoSent,
  writeDate,
  writeCrux,
  writeNote,
} from '../src/marks.ts'
import { logbook } from '../src/sendStats.ts'
import { startSession, restoreSession, sessionStats } from '../src/session.ts'
import { blank, filterClimbs } from '../src/view.ts'

const rose = portfolios.adistefano91.filter((c) => c.name === 'La Marie Rose')
const [a, b] = rose.map((c) => c.id)
const day = '2026-07-05'
const later = '2026-07-06'
const legacy = {
  saved: [a, b],
  sent: [a, b],
  dates: { [a]: day, [b]: day },
  notes: { [a]: 'High foot', [b]: 'Chalk up' },
}
const sent = { ...blank, page: 'Saved', show: 'sent' }

test('guide identities ignore slugs and camera angle labels but preserve variants and channels', () => {
  assert.equal(rose.length, 2)
  assert.equal(problemOf(a), problemOf(b))
  const [c] = rose
  assert.equal(
    problemKey(c),
    problemKey({ ...c, guide: c.guide.replace('506-la-marie-rose', '506-rose') }),
  )
  assert.notEqual(problemKey(c), problemKey({ ...c, name: 'La Marie Rose Sit', aka: c.name }))
  assert.notEqual(problemKey(c), problemKey({ ...c, type: 'Route' }))
  assert.notEqual(problemKey(c), problemKey({ ...c, guide: c.guide.replace('506', '507') }))
  const jared = portfolios.jaredsartini
  for (const name of ['Fallen Arch', 'Stunt Double']) {
    const angles = jared.filter((c) => c.name.startsWith(name))
    assert.equal(angles.length, 2)
    assert.equal(new Set(angles.map((c) => problemOf(c.id))).size, 1)
  }
  const variants = portfolios.betabyj.filter((c) => c.name.startsWith('Titanic'))
  assert.equal(new Set(variants.map((c) => problemOf(c.id))).size, 2)
  const peanuts = Object.values(portfolios)
    .flat()
    .filter((c) => c.name === 'The Peanut')
  assert.equal(new Set(peanuts.map((c) => problemOf(c.id))).size, 2)
  assert.notEqual(problemKey({ ...c, id: a, guide: '' }), problemKey({ ...c, id: b, guide: '' }))
})

test('both angles share one editable send while bookmarks stay independent', () => {
  const marks = toggleSent(noMarks, a, day)
  assert.equal(isSent(marks, b), true)
  assert.equal(sentOn(marks, b), day)
  const edited = writeDate(marks, b, later)
  assert.deepEqual(edited.saved, [a])
  assert.deepEqual(edited.dates, { [a]: later })
  assert.deepEqual(toggleSent(edited, b), { ...noMarks, saved: [a] })
  const other = toggleSaved(toggleSaved(edited, b), a)
  assert.deepEqual(other.saved, [b])
  assert.equal(sentOn(other, b), later)
  assert.equal(sentOn(other, a), later)
})

test('same-day migration retains bookmarks and both searchable notes, counting one ascent', () => {
  const migrated = dedupeSends(legacy)
  assert.deepEqual(migrated, { ...legacy, sent: [a], dates: { [a]: day } })
  assert.deepEqual(dedupeSends(migrated), migrated)
  assert.equal(sentOn(migrated, b), day)
  const book = logbook(rose, legacy, later)
  assert.deepEqual([book.boulders, book.sent.length, book.calendar.total, book.todo], [1, 1, 1, 0])
  assert.deepEqual(filterClimbs(rose, sent, migrated), [rose[0]])
  assert.deepEqual(filterClimbs(rose, { ...sent, day, q: 'chalk up' }, migrated), [rose[1]])
  assert.deepEqual(filterClimbs(rose, { ...sent, show: 'todo' }, migrated), [])
})

test('different dates remain repeat sends on one boulder, independently selectable', () => {
  const repeats = { ...legacy, dates: { [a]: day, [b]: later } }
  assert.deepEqual(dedupeSends(repeats), repeats)
  assert.deepEqual(undoSent(toggleSent(repeats, b), repeats, b), repeats)
  const book = logbook(rose, repeats, later)
  assert.deepEqual([book.boulders, book.sent.length, book.calendar.active, book.thisYear], [1, 2, 2, 2])
  assert.deepEqual(filterClimbs(rose, { ...sent, day: later }, repeats), [rose[1]])
  assert.deepEqual(filterClimbs(rose, { ...sent, day }, repeats), [rose[0]])
  assert.deepEqual(dedupeSends({ ...legacy, dates: { [b]: later } }).sent, [a, b])
})

test('link counts and undo include only the selected videos, dates and notes', () => {
  const incoming = {
    saved: ['x', 'y'],
    sent: ['x', 'y'],
    dates: { x: day, y: later },
    notes: { y: 'Good landing' },
  }
  assert.equal(importPreview(incoming).details, '2 sends · 1 note')
  assert.equal(importPreview({ ...noMarks, saved: ['x'] }).details, '')
  const { brought, details } = importPreview(incoming, ['y'])
  assert.equal(details, '1 send · 1 note')
  assert.deepEqual(brought, { saved: ['y'], sent: ['y'], dates: { y: later }, notes: incoming.notes })
  const before = { ...noMarks, saved: ['y'], notes: { y: 'Mine' } }
  const after = joinMarks(before, brought)
  assert.equal(gains(before, after), '1 marked sent, 1 note')
  assert.deepEqual(takeBack(after, before, after), before)
})

test('a filtered angle brings the shared date, and importing the rest adds no extra send', () => {
  const all = importPreview(legacy)
  assert.equal(all.details, '1 send · 2 notes')
  const one = importPreview(all.brought, [b]).brought
  assert.deepEqual(one, { saved: [b], sent: [b], dates: { [b]: day }, notes: { [b]: 'Chalk up' } })
  const after = joinMarks(one, all.brought)
  assert.equal(gains(one, after), '1 saved, 1 note')
  assert.deepEqual(takeBack(after, one, after), one)
  assert.equal(gains(one, joinMarks(one, toggleSent(noMarks, a, later))), '1 saved, 1 marked sent')
})

test('sessions stop once per problem and restore old attempts without doubling sends', () => {
  const start = startSession(rose, 1000)
  assert.deepEqual(start.ids, [a])
  const restored = restoreSession(
    {
      ...start,
      ids: [a, b],
      current: b,
      entries: { [a]: { attempts: 2, sent: true }, [b]: { attempts: 1, sent: true } },
    },
    new Set([a, b]),
  )
  assert.deepEqual(restored.ids, [a])
  assert.equal(restored.current, a)
  const summary = sessionStats(restored, rose)
  assert.equal(summary.attempts, 3)
  assert.equal(summary.sent.length, 1)
})

test('undoing an import that reveals a hidden duplicate restores the visible send', () => {
  const before = { ...legacy, saved: [b] }
  const joined = joinMarks(before, { ...noMarks, saved: [a] })
  assert.equal(joined.sent.length, 1)
  assert.deepEqual(takeBack(joined, before, joined), before)
})

test('undoing an import takes back the cruxes it brought and keeps newer ones', () => {
  const crux = (id) => ({ id, start: 1, end: 5, cue: id })
  const empty = { saved: [], sent: [], notes: {}, dates: {} }
  const before = { ...empty, cruxes: { v1: [crux('mine')] } }
  const after = {
    ...empty,
    saved: ['a'],
    cruxes: { v1: [crux('mine'), crux('theirs')], v2: [crux('only')] },
  }
  const now = { ...after, cruxes: { ...after.cruxes, v3: [crux('later')] } }
  assert.deepEqual(takeBack(now, before, after).cruxes, { v1: [crux('mine')], v3: [crux('later')] })
})

test('a removal targets a specific ascent and date, even if another angle takes over', () => {
  const repeats = { ...legacy, dates: { [a]: day, [b]: later } }
  const owner = sendId(repeats, b)
  const left = removeSend(repeats, owner, later)
  assert.deepEqual(left.sent, [a])
  assert.equal(sendId(left, b), a)
  assert.equal(sentOn(left, b), day)
  assert.equal(removeSend(left, owner, later), left)
  assert.equal(removeSend(repeats, owner, day), repeats)
  assert.deepEqual(undoSent(left, repeats, owner), repeats)
  assert.deepEqual(removeSend(repeats, a, day).sent, [b])
})

test('undo keeps bookmarks for later sends, notes and corrections to imported dates', () => {
  const after = joinMarks(noMarks, { ...noMarks, saved: [a, b] })
  for (const change of [toggleSent(after, b, day), writeNote(after, b, 'personal beta')]) {
    assert.deepEqual(takeBack(change, noMarks, after), { ...change, saved: [b] })
  }
  const imported = toggleSent(after, a, day)
  for (const date of [later, '']) {
    const edited = writeDate(imported, a, date)
    assert.deepEqual(takeBack(edited, noMarks, imported), { ...edited, saved: [a] })
  }
})

test('undo keeps a bookmark for an edited or new crux and removes untouched imports', () => {
  const [c] = rose
  const item = { id: 'heel', start: 1, end: 5, cue: 'Right heel' }
  const after = writeCrux(writeCrux(noMarks, c, item), c, { ...item, id: 'untouched' })
  for (const edit of [{ cue: 'Match feet first' }, { start: 1.5 }, { end: 6 }, { id: 'new' }]) {
    const changed = { ...item, ...edit }
    const now = writeCrux(after, c, changed)
    assert.deepEqual(takeBack(now, noMarks, after), writeCrux(noMarks, c, changed))
  }
  const deleted = writeCrux(after, c, item, true)
  assert.deepEqual(takeBack(deleted, noMarks, after), { ...noMarks, cruxes: {} })
})

test('one upload needs only one bookmarked chapter to retain a later cue', () => {
  const [first, second] = portfolios.jaredsartini.filter((c) => c.videoId === 'rFzC2cHpHGo' && c.chapter)
  const before = { ...noMarks, saved: [first.id] }
  const after = joinMarks(before, { ...noMarks, saved: [second.id] })
  const item = { id: 'heel', start: 1, end: 5, cue: 'Right heel' }
  const now = writeCrux(after, second, item)
  assert.deepEqual(takeBack(now, before, after), writeCrux(before, first, item))
})

test('a filtered crux preview describes exactly the intervals that will be imported', () => {
  const [first, second] = portfolios.betabyj
  const item = { id: 'heel', start: 1.5, end: 5, cue: 'Right heel' }
  const incoming = writeCrux(writeCrux(noMarks, first, item), second, { ...item, cue: 'Left heel' })
  const { videos, brought, details } = importPreview(incoming, [first.id])
  assert.equal(details, '1 crux')
  assert.deepEqual(videos, [{ video: first.videoId, names: [first.name], intervals: [item] }])
  assert.deepEqual(brought.cruxes, { [first.videoId]: [item] })
})

test('editing a repeat never merges dates without an explicit removal and Undo restores the owner', () => {
  const repeats = { ...legacy, dates: { [a]: day, [b]: later } }
  for (const [owner, other] of [
    [a, b],
    [b, a],
  ]) {
    const target = repeats.dates[other]
    assert.equal(siblingSend(repeats, owner, target), other)
    assert.equal(writeDate(repeats, owner, target), repeats)
    const merged = removeSend(repeats, owner, repeats.dates[owner])
    assert.deepEqual(merged.sent, [other])
    assert.deepEqual(merged.dates, { [other]: target })
    const restored = undoSent(merged, repeats, owner)
    assert.deepEqual(restored.dates, repeats.dates)
    assert.deepEqual(new Set(restored.sent), new Set(repeats.sent))
    assert.deepEqual(restored.notes, repeats.notes)
  }
  const undated = writeDate(repeats, b, '')
  assert.equal(writeDate(undated, a, ''), undated)
  assert.equal(siblingSend({ ...repeats, saved: [a] }, a, later), undefined)
})
