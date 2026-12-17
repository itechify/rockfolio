import assert from 'node:assert/strict'
import { test } from 'node:test'
import { climbs, difficulty, gradeFilters } from '../src/catalog.ts'
import { today } from '../src/marks.ts'
import { calendar, logbook, progress, pyramid } from '../src/sendStats.ts'
import { blank, filterClimbs, fold, readView, writeView } from '../src/view.ts'

function climb(id, grade, area = 'Bishop') {
  return { id, grade, area, difficulty: difficulty(grade), filters: gradeFilters(grade) }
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
  assert.equal(book.hardest, items[2])
  assert.equal(book.areas, 2)
  assert.equal(book.calendar.total, 2)
})

test('hardest compares route and split grades numerically and skips ungraded climbs', () => {
  const route = climb('a', '5.12b')
  const split = climb('b', 'V4/5')
  const unknown = climb('c', '', 'Area unknown')
  assert.equal(progress([unknown, split, route]).hardest, route)
  assert.equal(progress([unknown]).hardest, undefined)
  assert.equal(progress([unknown]).areas, 0)
  assert.equal(progress([unknown, climb('d', 'V-Easy')]).hardest.grade, 'V-Easy')
  assert.deepEqual(pyramid([split, climb('d', 'V5')], ['V3', 'V4', 'V5']), [
    { grade: 'V3', count: 0, fraction: 0 },
    { grade: 'V4', count: 1, fraction: 0.5 },
    { grade: 'V5', count: 2, fraction: 1 },
  ])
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
