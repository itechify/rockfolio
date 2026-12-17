import assert from 'node:assert/strict'
import { test } from 'node:test'
import { featuredPhotos, gradeBuckets } from '../src/area.ts'
import { gradeFilters, portfolios } from '../src/catalog.ts'
import { noMarks } from '../src/marks.ts'
import { seasonMonths } from '../src/season.ts'
import { matchesGrade } from '../src/view.ts'

test('each grade counts matching climbs, including split grades, routes and ungraded climbs', () => {
  const items = ['5.10a', 'V5-6', '6c', '5.9', '', 'V-Easy'].map((g, i) => ({
    filters: gradeFilters(g),
    id: String(i),
    gradeFrom: i === 1 ? 'OpenBeta' : '',
  }))
  const marks = { ...noMarks, saved: ['1', '3'], sent: ['1', '2'] }
  const buckets = gradeBuckets(items, marks)
  assert.deepEqual(
    buckets.map(({ grade, count, sent }) => [grade, count, sent]),
    [
      ['V-Easy', 1, 0],
      ['V5', 2, 1],
      ['V6', 1, 1],
      ['5.9', 1, 0],
      ['5.10a', 1, 0],
      ['Ungraded', 1, 0],
    ],
  )
  assert.deepEqual(buckets[1].sources, ['OpenBeta'])
  assert.deepEqual(gradeBuckets([], noMarks), [])
})
test('Fontainebleau uses V grades and matches the grade filter', () => {
  const items = portfolios.adistefano91.filter((c) => c.area === 'Fontainebleau')
  const buckets = gradeBuckets(items, noMarks)
  assert.ok(buckets.some((b) => b.grade === 'V5'))
  for (const { grade, count } of buckets) {
    assert.match(grade, /^(V\d+|Ungraded)$/)
    assert.equal(count, items.filter((c) => matchesGrade(c, grade)).length)
  }
})
test('the mosaic keeps the featured order and one frame per video', () => {
  const items = ['d', 'b', 'a', 'a', 'c'].map((videoId, i) => ({ videoId, rank: [4, 2, 1, 0, 3][i] }))
  assert.deepEqual(featuredPhotos(items), [items[3], items[1], items[4]])
  assert.deepEqual(featuredPhotos(items.slice(2, 4)), [items[3]])
})
test('the season strip highlights each mild, dry month including the limits', () => {
  assert.deepEqual(
    seasonMonths({
      high: [48, 47, 53, 78, 79, 80, 90, 86, 70, 65, 60, 50],
      wet: [45, 0, 46, 10, 20, 25, 20, 20, 10, 46, 44, 30],
    }),
    [true, false, false, true, false, false, false, false, true, false, true, true],
  )
})
