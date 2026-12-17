import assert from 'node:assert/strict'
import { test } from 'node:test'
import { climbs, difficulty, gradeFilters } from '../src/catalog.ts'
import { today } from '../src/marks.ts'
import { calendar, logbook, progress, pyramid, sendCharts } from '../src/sendStats.ts'
import { blank, filterClimbs, fold, readView, writeView } from '../src/view.ts'

function climb(id, grade, area = 'Bishop') {
  return {
    id,
    grade,
    area,
    type: grade.startsWith('5.') ? 'Route' : 'Boulder',
    difficulty: difficulty(grade),
    filters: gradeFilters(grade),
  }
}

test('the logbook counts only saved sends, including undated ones, in the active catalog', () => {
  const items = [
    climb('a', 'V3'),
    climb('b', 'V4'),
    climb('c', 'V6', 'Joshua Tree'),
    climb('d', 'V8'),
    climb('e', 'V9'),
  ]
  const book = logbook(
    items,
    {
      saved: ['a', 'b', 'c', 'd'],
      sent: ['a', 'b', 'c', 'e'],
      dates: { a: '2025-12-31', b: '2026-01-01', e: '2026-01-01' },
    },
    '2026-01-01',
  )
  assert.deepEqual(book.sent, items.slice(0, 3))
  assert.equal(book.thisYear, 1)
  assert.equal(book.todo, 1)
  assert.equal(book.records[0].climb, items[2])
  assert.equal(book.areas, 2)
  assert.equal(book.calendar.total, 2)
})

test('a split grade counts once at its first grade, retaining its original label', () => {
  const split = climb('a', 'V4/5')
  assert.equal(progress([split]).records[0].climb.grade, 'V4/5')
  assert.deepEqual(pyramid([split, climb('d', 'V5')], ['V3', 'V4', 'V5']), [
    { grade: 'V3', count: 0, fraction: 0 },
    { grade: 'V4', count: 1, fraction: 1 },
    { grade: 'V5', count: 1, fraction: 1 },
  ])
  assert.deepEqual(sendCharts([split]).charts[0].rows, [{ grade: 'V4', count: 1, fraction: 1 }])
  assert.equal(sendCharts([split]).split, true)
  assert.deepEqual(split.filters, ['V4', 'V5'])
})

test('mixed sends keep records within a discipline and scale and account for every ascent', () => {
  const route = climb('a', '5.12b')
  const yds = { ...climb('b', '5.9'), type: 'Boulder' }
  const unknown = climb('c', '', 'Area unknown')
  const split = climb('d', 'V4/5')
  const items = [unknown, split, route, yds, climb('e', 'V4'), climb('f', '5.10b')]
  const { records, ungraded, boulders, routes } = progress(items)
  assert.deepEqual(records, [
    { label: 'boulder', climb: split },
    { label: 'YDS boulder', climb: yds },
    { label: 'route', climb: route },
  ])
  assert.deepEqual([ungraded, boulders, routes], [1, 4, 2])
  const { charts } = sendCharts(items)
  assert.deepEqual(
    charts.map(({ title, total }) => [title, total]),
    [
      ['V grades', 2],
      ['YDS grades', 3],
    ],
  )
  assert.equal(
    charts.flatMap((c) => c.rows).reduce((n, row) => n + row.count, ungraded),
    items.length,
  )
  assert.equal(sendCharts([route]).charts[0].total, 1)
  assert.deepEqual(progress([unknown]).records, [])
  assert.equal(progress([unknown]).areas, 0)
  assert.equal(progress([unknown, climb('g', 'V-Easy')]).records[0].climb.grade, 'V-Easy')
})

test('a rolling calendar includes today and the leap day once, ignoring missing and out-of-range dates', () => {
  const year = calendar('2024-02-29', [
    '2023-02-28',
    '2023-03-01',
    '2024-02-29',
    '2024-02-29',
    '',
    '2024-03-01',
  ])
  assert.equal(year.days.length, 366)
  assert.equal(year.offset, 3)
  assert.deepEqual(year.days[0], { day: '2023-03-01', count: 1 })
  assert.deepEqual(year.days.at(-1), { day: '2024-02-29', count: 2 })
  assert.equal(year.active, 2)
  assert.equal(year.total, 3)
  assert.equal(calendar('2025-02-28', []).days.length, 366)
  assert.equal(calendar('2025-03-01', []).days.length, 365)
})

test('the local date determines the year, and daylight saving never shifts stored days', () => {
  const previous = process.env.TZ
  try {
    for (const [zone, last] of [
      ['America/Los_Angeles', '2024-12-31'],
      ['Pacific/Kiritimati', '2025-01-01'],
    ]) {
      process.env.TZ = zone
      const now = today(new Date('2025-01-01T05:00:00Z'))
      assert.equal(now, last)
      const { days } = calendar(now, ['2024-03-10', '2024-11-03', '2024-12-31', '2025-01-01'])
      assert.equal(days.at(-1).day, last)
      assert.deepEqual(
        days.filter((d) => d.count).map((d) => d.day),
        ['2024-03-10', '2024-11-03', '2024-12-31', ...(last === '2025-01-01' ? [last] : [])],
      )
    }
  } finally {
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  }
})

test('selecting a day lists that day alone, keeps dates private and cannot filter a shared list', () => {
  const [a, b] = climbs
  const day = '2024-12-31'
  const view = { ...blank, page: 'Saved', show: 'sent', day }
  const [query, fragment] = fold(writeView(view, '')).split('#')
  assert.ok(!query.includes(day))
  const restored = readView(query, '#' + fragment, climbs)
  const saved = [a.id, b.id]
  const marks = { saved, sent: saved, dates: { [a.id]: day, [b.id]: '2025-01-01' }, notes: {} }
  assert.deepEqual(filterClimbs(climbs, restored, marks), [a])
  assert.deepEqual(filterClimbs(climbs, { ...restored, list: saved }, marks), [a, b])
})

test('the record keeps the same original grade in photo order and catalog order', () => {
  const white = climb('white', '5.12b')
  const saturn = climb('saturn', '5.12+')
  for (const order of [
    [white, saturn],
    [saturn, white],
  ])
    assert.equal(progress(order).records[0].climb, saturn)
  const tied = [climb('b', 'V5'), climb('a', 'V5')]
  assert.deepEqual(progress(tied), progress(tied.toReversed()))
})

test('chart buckets survive reload while a regular grade still includes split grades', () => {
  const items = [climb('a', 'V4/5'), climb('b', 'V5')]
  const view = { ...blank, page: 'Saved', show: 'sent', grade: 'V5', bucket: true }
  const marks = { saved: ['a', 'b'], sent: ['a', 'b'], notes: {} }
  const restored = readView(writeView(view, ''), '', items)
  assert.deepEqual(filterClimbs(items, restored, marks), [items[1]])
  assert.deepEqual(filterClimbs(items, { ...restored, bucket: false }, marks), items)
  assert.deepEqual(filterClimbs(items, restored, marks, 'grade'), items)
})
