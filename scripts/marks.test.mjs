import assert from 'node:assert/strict'
import test from 'node:test'
import { channels, portfolios, problemKey, problemOf } from '../src/catalog.ts'
import {
  catchUp,
  forgetRetired,
  gains,
  importPreview,
  joinMarks,
  noMarks,
  restoreSaved,
  shelfOf,
  takeBack,
  toggleSaved,
  writeCrux,
  writeNote,
} from '../src/marks.ts'
import { blank, filterClimbs, readView, writeView } from '../src/view.ts'

const rose = portfolios.adistefano91.filter((c) => c.name === 'La Marie Rose')
const [a, b] = rose.map((c) => c.id)

/** Enough of the Storage interface for these tests, in key order. */
function storage(entries = {}) {
  const items = new Map(Object.entries(entries))
  return {
    items,
    get length() {
      return items.size
    },
    key: (i) => [...items.keys()][i] ?? null,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
  }
}

test('Undo returns each climb to its place, whatever another tab did since', () => {
  const marks = (...saved) => ({ ...noMarks, saved })
  // Two tabs took one off each, and undo it in turn.
  const first = restoreSaved(marks('0', '3', '4'), ['1'], ['0', '1', '2', '3', '4'])
  assert.deepEqual(first.saved, ['0', '1', '3', '4'])
  assert.deepEqual(restoreSaved(first, ['2'], ['0', '2', '3', '4']).saved, ['0', '1', '2', '3', '4'])
  // Several at once, the last one, and one that came back already.
  assert.deepEqual(restoreSaved(marks('c'), ['a', 'b', 'd'], ['a', 'b', 'c', 'd']).saved, [
    'a',
    'b',
    'c',
    'd',
  ])
  assert.deepEqual(restoreSaved(marks('a', 'new'), ['b'], ['a', 'b']).saved, ['a', 'b', 'new'])
  assert.deepEqual(restoreSaved(marks(), ['b', 'a'], ['a', 'b']).saved, ['a', 'b'])
  assert.deepEqual(restoreSaved(marks('a'), ['a'], ['a']).saved, ['a'])
})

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

test('angles keep their own bookmarks, and a note saves its climb', () => {
  const saved = toggleSaved(noMarks, a)
  assert.deepEqual(saved.saved, [a])
  assert.deepEqual(toggleSaved(saved, b).saved, [a, b])
  assert.deepEqual(toggleSaved(saved, a), noMarks)
  const noted = writeNote(noMarks, b, 'Chalk up')
  assert.deepEqual(noted, { saved: [b], notes: { [b]: 'Chalk up' } })
  assert.deepEqual(writeNote(noted, b, ' ').notes, {})
  assert.deepEqual(filterClimbs(rose, { ...blank, page: 'Saved', q: 'chalk' }, noted), [rose[1]])
})

test('link counts and undo include only the selected videos and notes', () => {
  const incoming = { saved: ['x', 'y'], notes: { y: 'Good landing' } }
  assert.equal(importPreview(incoming).details, '1 note')
  assert.equal(importPreview({ ...noMarks, saved: ['x'] }).details, '')
  const { brought, details } = importPreview(incoming, ['y'])
  assert.equal(details, '1 note')
  assert.deepEqual(brought, { saved: ['y'], notes: incoming.notes })
  const before = { ...noMarks, saved: ['y'], notes: { y: 'Mine' } }
  const after = joinMarks(before, brought)
  assert.equal(after.notes.y, 'Mine\nGood landing')
  assert.equal(gains(before, after), '1 note')
  assert.deepEqual(takeBack(after, before, after), before)
  const fresh = joinMarks(noMarks, importPreview(incoming).brought)
  assert.equal(gains(noMarks, fresh), '2 saved, 1 note')
  assert.deepEqual(takeBack(fresh, noMarks, fresh), noMarks)
})

test('undo keeps the bookmark of a climb noted since the import', () => {
  const after = joinMarks(noMarks, { ...noMarks, saved: [a, b] })
  const noted = writeNote(after, b, 'personal beta')
  assert.deepEqual(takeBack(noted, noMarks, after), { ...noted, saved: [b] })
})

test('undoing an import takes back the cruxes it brought and keeps newer ones', () => {
  const crux = (id) => ({ id, start: 1, end: 5, cue: id })
  const empty = { saved: [], notes: {} }
  const before = { ...empty, cruxes: { v1: [crux('mine')] } }
  const after = {
    ...empty,
    saved: ['a'],
    cruxes: { v1: [crux('mine'), crux('theirs')], v2: [crux('only')] },
  }
  const now = { ...after, cruxes: { ...after.cruxes, v3: [crux('later')] } }
  assert.deepEqual(takeBack(now, before, after).cruxes, { v1: [crux('mine')], v3: [crux('later')] })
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

test('older versions’ sessions, sends and attempt notes are deleted, and saves stay', () => {
  const kept = {
    'rockfolio:@BetaByJ': '["a"]',
    'rockfolio:@BetaByJ:notes': '{"a":"Heel"}',
    'rockfolio:@BetaByJ:cruxes': '{}',
    'rockfolio:@BetaByJ:seen': '{}',
    'rockfolio:@BetaByJ:shortlist': '[]',
    'rockfolio:outing': '2026-12-19',
    'rockfolio:quick-sessions-are-not-a-key': '1',
    'someone-else:sent': '1',
  }
  const retired = {
    'rockfolio:@BetaByJ:sent': '["a","b"]',
    'rockfolio:outing:Bishop': '2026-12-19',
    'rockfolio:@BetaByJ:dates': '{"a":"2026-12-01"}',
    'rockfolio:@BetaByJ:repeats': '{}',
    'rockfolio:@BetaByJ:practice': '{}',
    'rockfolio:@jaredsartini:sessions': '{"active":null,"finished":[]}',
    'rockfolio:@jaredsartini:warmups': '3',
    'rockfolio:@BetaByJ:weekend-votes': '["Bishop"]',
    'rockfolio:@jaredsartini:warmupPair': 'a.b',
    'rockfolio:quick-session': '["16:00","18:00"]',
    'rockfolio:quick-session:betabyj:Bishop': '{}',
  }
  const store = storage({ ...retired, ...kept })
  forgetRetired(() => store)
  assert.deepEqual(Object.fromEntries(store.items), kept)
  forgetRetired(() => store)
  assert.deepEqual(Object.fromEntries(store.items), kept)
  // Disabled storage can throw on access. The app goes on without it.
  forgetRetired(() => {
    throw new DOMException('Denied', 'SecurityError')
  })
})

test('a climb only marked sent disappears, and one saved and sent stays saved with its note', () => {
  const profile = channels.find((c) => c.key === 'adistefano91')
  const [other] = portfolios.adistefano91.filter((c) => c.area !== rose[0].area)
  const key = 'rockfolio:' + profile.handle
  const item = { id: 'heel', start: 1, end: 5, cue: 'Right heel' }
  const store = storage({
    [key]: JSON.stringify([a]),
    [key + ':sent']: JSON.stringify([a, other.id]),
    [key + ':dates']: JSON.stringify({ [a]: '2026-07-05', [other.id]: '2026-07-06' }),
    [key + ':notes']: JSON.stringify({ [a]: 'High foot' }),
    [key + ':cruxes']: JSON.stringify({ [rose[0].videoId]: [item] }),
    [key + ':practice']: JSON.stringify({ [a]: [{ at: 1, day: '2026-07-05', kind: 'star' }] }),
  })
  Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true })
  try {
    forgetRetired(() => localStorage)
    const marks = shelfOf(profile).read()
    assert.deepEqual(marks, {
      saved: [a],
      notes: { [a]: 'High foot' },
      cruxes: { [rose[0].videoId]: [item] },
    })
    shelfOf(profile).write(toggleSaved(marks, b))
    assert.deepEqual([...store.items.keys()].sort(), [key, key + ':cruxes', key + ':notes'])
  } finally {
    delete globalThis.localStorage
  }
})

test('a link from an older version imports its saves, notes and cues and ignores the rest', () => {
  // Cues count against the open channel's videos.
  const [first, second] = portfolios.betabyj
  const [a, b] = [first.id, second.id]
  const item = { id: 'heel', start: 1, end: 5, cue: 'Right heel' }
  const old = new URLSearchParams({
    page: 'saved',
    list: [a, b].join('.'),
    done: a,
    dates: '20260705,20260706',
    show: 'sent',
    day: '2026-07-05',
    bucket: '1',
    sort: 'Last sent',
    ['note.' + b]: 'Chalk up',
    cruxes: JSON.stringify({ [first.videoId]: [item] }),
    practice: JSON.stringify({
      [a]: [{ at: 1, day: '2026-07-05', kind: 'star', move: 'heel', text: '' }],
    }),
  })
  const query = '?' + old
  // Older versions moved private parts behind the #, starting with whichever came first.
  for (const [search, hash] of [
    [query, ''],
    ['?page=saved', '#dates=20260705&practice=%7B%7D&list=' + [a, b].join('.')],
  ]) {
    const view = readView(search, hash, portfolios.betabyj)
    assert.deepEqual(view.list, [a, b])
    assert.equal(view.page, 'Saved')
    assert.equal(view.sort, blank.sort)
    for (const gone of ['done', 'dates', 'repeats', 'practice', 'show', 'day', 'bucket'])
      assert.equal(gone in view, false, gone)
  }
  const view = readView(query, '', portfolios.betabyj)
  assert.deepEqual(view.notes, { [b]: 'Chalk up' })
  assert.deepEqual(view.cruxes, { [first.videoId]: [item] })
  const incoming = { saved: view.list, notes: view.notes, cruxes: view.cruxes }
  assert.equal(importPreview(incoming).details, '1 note · 1 crux')
  const after = joinMarks(noMarks, importPreview(incoming).brought)
  assert.deepEqual(after, incoming)
  // Writing any view over that address clears the old parts.
  const rewritten = new URLSearchParams(writeView({ ...blank, page: 'Saved' }, query + '&channel=x'))
  assert.deepEqual([...rewritten.keys()], ['channel', 'page'])
})

test('a page that could not store its marks takes in what other tabs stored', () => {
  const cue = (id, text) => ({ id, start: 10, end: 14, cue: text })
  const base = { saved: ['a', 'b'], notes: { a: 'Old' }, cruxes: { v: [cue('1', 'Heel')] } }
  const mine = { saved: ['a', 'b', 'c'], notes: { a: 'Older still', c: 'Mine' }, cruxes: base.cruxes }
  // Nothing happened elsewhere, so a note typed here letter by letter isn't joined with the stored one.
  assert.deepEqual(catchUp(mine, base, base), mine)
  const now = {
    saved: ['b', 'd'],
    notes: { a: 'Old', d: 'Theirs' },
    cruxes: { v: [cue('1', 'Heel'), cue('2', 'Toe')] },
  }
  assert.deepEqual(catchUp(mine, base, now), {
    saved: ['b', 'c', 'd'],
    notes: { a: 'Older still', c: 'Mine', d: 'Theirs' },
    cruxes: now.cruxes,
  })
  const both = catchUp(mine, base, { ...base, notes: { a: 'Dry' } })
  assert.equal(both.notes.a, 'Older still\nDry')
})
test('a cue corrected on one device reaches the other beside the first', () => {
  const cued = (text) => ({ ...noMarks, cruxes: { v: [{ id: '1', start: 10, end: 14, cue: text }] } })
  const joined = joinMarks(cued('Left heel'), cued('Right heel'))
  assert.deepEqual(
    joined.cruxes.v.map(({ cue }) => cue),
    ['Left heel', 'Right heel'],
  )
  assert.equal(new Set(joined.cruxes.v.map(({ id }) => id)).size, 2)
  assert.equal(gains(cued('Left heel'), joined), '1 crux')
  // Once is enough.
  assert.deepEqual(joinMarks(joined, cued('Right heel')), joined)
  assert.deepEqual(joinMarks(joined, cued('Left heel')), joined)
})
