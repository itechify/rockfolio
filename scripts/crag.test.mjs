import test from 'node:test'
import assert from 'node:assert/strict'
import { cragIndex, relativeDay } from '../src/crag.ts'
import { anglesOf, portfolios } from '../src/catalog.ts'
import { noMarks } from '../src/marks.ts'

const climb = (id, crag, sector = '') => ({ id, name: id, videoId: id, crag, sector })
function visit(day, entries) {
  return { started: new Date(day + 'T12:00').getTime(), ids: Object.keys(entries), entries }
}

test('only visited rocks appear, newest first, with projects and untried saves in the walk', () => {
  const [a, b, c, d, e, f, g, h] = [
    climb('a', 'Rim'),
    climb('b', 'Rim'),
    climb('c', '', 'North'),
    climb('d', 'East'),
    climb('e', 'East'),
    climb('f', 'South'),
    climb('g', ''),
    climb('h', ''),
  ]
  const entries = [
    visit('2025-02-01', {
      a: { attempts: 2 },
      c: { attempts: 3 },
      d: { attempts: 1 },
      f: { attempts: 0 },
    }),
    visit('2025-02-03', { a: { attempts: 1 }, b: { attempts: 1 }, outside: { attempts: 4 } }),
  ]
  const marks = {
    ...noMarks,
    saved: ['b', 'g', 'outside'],
    sent: ['b'],
    dates: { b: '2025-01-01' },
    repeats: { b: ['2025-03-02'] },
  }
  const index = cragIndex([a, b, c, d, e, f, g, h], marks, entries, new Set())
  assert.deepEqual(
    index.groups.map((g) => g.name),
    ['Rim', 'North', 'East', 'Rock unknown'],
  )
  assert.deepEqual(
    index.groups[0].climbs.map((r) => [r.c, r.day, r.status, r.attempts]),
    [
      [b, '2025-03-02', 'Sent', 1],
      [a, '2025-02-03', 'Project', 3],
    ],
  )
  assert.deepEqual(index.todo, [a, c, g])
  assert.deepEqual(index.projects, [a, c])
  assert.equal(index.tried, 1)
  assert.equal(index.untried, 1)
  assert.equal(index.sent, 1)
  assert.deepEqual(index.groups[2].more, [e])
  assert.deepEqual(index.groups[3].more, [])
})

test('one try, pinned tries, skips, and legacy sends stay distinct', () => {
  const items = ['one', 'pinned', 'skip', 'sent', 'hidden'].map((id) => climb(id, 'Rock'))
  const day = visit('2025-02-04', {
    one: { attempts: 1 },
    pinned: { attempts: 1 },
    skip: { attempts: 2, skipped: true },
    sent: { attempts: 3, sent: true },
    hidden: { attempts: 2 },
  })
  day.pin = { ids: ['pinned'] }
  const index = cragIndex(items, { ...noMarks, sent: ['hidden'] }, [day], new Set())
  assert.deepEqual(index.projects, [items[1]])
  assert.equal(index.sent, 2)
  assert.equal(index.tried, 2)
  assert.equal(index.groups[0].climbs.find((r) => r.c.id === 'sent').day, '2025-02-04')
})

test('the latest correction wins over the note, and Scout hides both for the entire upload', () => {
  const items = ['one', 'two'].map((id) => ({ ...climb(id, 'Rock'), videoId: 'upload' }))
  const marks = {
    ...noMarks,
    notes: { one: 'old note', two: 'fallback' },
    practice: {
      one: [
        { kind: 'correction', text: 'old' },
        { kind: 'correction', text: 'new' },
        { kind: 'star', text: 'starred cue' },
      ],
    },
  }
  const entries = [visit('2025-02-04', { one: { attempts: 2 }, two: { attempts: 3 } })]
  const hints = (hidden) =>
    cragIndex(items, marks, entries, new Set(hidden)).groups[0].climbs.map((r) => r.hint)
  assert.deepEqual(hints([]), ['new', 'fallback'])
  assert.deepEqual(hints(['upload']), [undefined, undefined])
})

test('alternate videos share a project and a send, but hints belong to the video opened', () => {
  const catalog = portfolios.jaredsartini
  const a = catalog.find((c) => anglesOf(c.id))
  const b = catalog.find((c) => c.id === anglesOf(a.id)[1])
  const marks = { ...noMarks, saved: [a.id], notes: { [a.id]: 'other angle' } }
  const entries = [
    visit('2025-02-05', { [b.id]: { attempts: 1 } }),
    visit('2025-02-04', { [a.id]: { attempts: 1 } }),
  ]
  const index = cragIndex([a, b], marks, entries, new Set())
  assert.deepEqual(index.projects, [b])
  assert.deepEqual(index.todo, [b])
  assert.equal(index.groups[0].climbs[0].hint, undefined)
  assert.equal(index.groups[0].climbs[0].attempts, 2)
  const sent = cragIndex([a, b], { ...marks, sent: [a.id] }, entries, new Set())
  assert.equal(sent.sent, 1)
  assert.deepEqual(sent.todo, [])
  assert.equal(sent.groups[0].climbs[0].day, '')
})

test('last tried uses the local calendar even across month and year boundaries', () => {
  const now = new Date(2026, 0, 1, 0, 30)
  assert.equal(relativeDay('2026-01-01', now), 'today')
  assert.equal(relativeDay('2025-12-31', now), 'yesterday')
  assert.equal(relativeDay('2025-12-30', now), undefined)
})
