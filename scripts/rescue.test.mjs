import assert from 'node:assert/strict'
import { test } from 'node:test'
import { climbs, gradeFilters, otherBeta, portfolios } from '../src/catalog.ts'
import { noMarks } from '../src/marks.ts'
import { neighbours, ranked, rescue } from '../src/rescue.ts'
import { blank, filterClimbs } from '../src/view.ts'

let count = 0
const climb = (grade, patch = {}) => ({
  id: 'climb-' + count++,
  name: 'Unnamed',
  grade,
  filters: gradeFilters(grade),
  area: 'Tramway',
  joined: '',
  search: 'roof',
  type: 'Boulder',
  rating: 3,
  precise: true,
  point: null,
  rank: 1,
  ...patch,
})
const area = { kind: 'area', label: 'Tramway' }
const map = { kind: 'map', label: 'Map view', box: [-1, -1, 1, 1] }
const chips = (items, grade) => neighbours(items, grade).map(({ grade, items }) => [grade, items.length])

test('nearest matches use the box centre, keep every filter and skip missing positions', () => {
  const list = [
    climb('V5', { point: [0, 3] }),
    climb('V5', { point: [2, 0] }),
    climb('V4', { point: [1.1, 0] }),
    climb('V5', { point: [0, -1.5] }),
    climb('V5', { point: [1.1, 0], rating: 2 }),
    climb('V5', { point: [1.1, 0], search: 'slab' }),
    climb('V5'),
  ]
  const view = { ...blank, scope: map, grade: 'V5', rating: 3, q: 'roof' }
  const { nearby, wider } = rescue(list, view)
  assert.equal(wider, 4)
  assert.deepEqual(
    nearby.map(({ c }) => c),
    [list[3], list[1]],
  )
  assert.equal(nearby[0].distance, '104 mi')
  assert.equal(rescue(list, view, noMarks, true).nearby[0].distance, '167 km')
  assert.deepEqual(rescue([list[6]], view).nearby, [])
})

test('area estimates are labelled and do not outrank the last precise pin there', () => {
  const list = [
    climb('V3', { area: 'Bishop', point: [-118.4, 37.36] }),
    climb('V3', { area: 'Joshua Tree', point: [-116.3, 34.0], precise: false }),
    climb('V3', { area: 'Joshua Tree', point: [-116.1, 34.0] }),
  ]
  const result = rescue(list, { ...blank, scope: area })
  assert.deepEqual(
    result.nearby.map(({ c }) => c),
    [list[2], list[1]],
  )
  assert.match(result.nearby[1].distance, /^About /)
  assert.deepEqual(rescue(list, { ...blank, scope: { kind: 'area', label: 'Unknown' } }).nearby, [])
})

test('grade neighbours span the selected range, counting both ends of splits and skipping unknowns', () => {
  const list = ['V-Easy', 'V1', 'V2/3', 'V3+', 'V6-7', '6C', '5.10a', 'V-Blue', ''].map((g) => climb(g))
  assert.deepEqual(chips(list, 'V4'), [
    ['V3', 2],
    ['V5', 1],
  ])
  assert.deepEqual(chips(list, 'V4-V5'), [
    ['V3', 2],
    ['V6', 1],
  ])
  assert.deepEqual(chips(list, 'V0'), [
    ['V-Easy', 1],
    ['V1', 1],
  ])
  assert.deepEqual(chips(list, 'V9'), [['V7', 1]])
  for (const grade of ['Ungraded', 'V-Blue', '']) assert.deepEqual(chips(list, grade), [])
  assert.deepEqual(chips([climb(''), climb('V-Green'), climb('5.11')], 'V3'), [])
})
test('route grades use their own scale including intermediate letters', () => {
  assert.deepEqual(
    chips(
      ['5.9', '5.10a/b', '5.10c', '5.11a', 'V0', ''].map((g) => climb(g)),
      '5.10b',
    ),
    [
      ['5.10a/b', 1],
      ['5.10c', 1],
    ],
  )
})

test('the best single change has the exact count reached by applying it', () => {
  const view = { ...blank, grade: 'V3', type: 'Boulder', q: 'roof', rating: 3, scope: area }
  const variations = [
    [climb('V3', { rating: null }), 'Any rating'],
    [climb('V3', { type: 'Route' }), 'Any type'],
    [climb('V2/4'), 'Any grade'],
  ]
  for (const [best, label] of variations) {
    const list = [
      ...variations.map(([c]) => c),
      best,
      best,
      { ...best, area: 'Bishop' },
      climb('V4', { rating: 1 }),
    ]
    assert.equal(filterClimbs(list, view).length, 0)
    const { relax } = rescue(list, view)
    assert.equal(relax.label, label)
    assert.equal(relax.count, 3)
    assert.equal(filterClimbs(list, { ...view, ...relax.patch }).length, relax.count)
  }
  assert.equal(rescue([climb('V4', { rating: 1 })], view).relax, undefined)
  assert.equal(rescue([climb('V3', { search: 'slab' })], view).relax, undefined)
})
test('zero stars and unrated are both active rating filters', () => {
  for (const rating of [null, 0]) {
    const { relax } = rescue([climb('V3')], { ...blank, grade: 'V3', rating })
    assert.deepEqual(relax, { label: 'Any rating', patch: { rating: -1 }, count: 1 })
  }
})
test('suggestions respect saved notes, shared ids and comparison eligibility', () => {
  const list = ['a', 'b', 'c'].map((id) => climb('V2/3', { id }))
  const marks = {
    saved: ['a', 'b'],
    notes: { a: 'heel', b: 'chalk' },
  }
  const view = {
    ...blank,
    page: 'Saved',
    q: 'heel',
    grade: 'V4',
  }
  const help = rescue(list, view, marks)
  assert.equal(help.relax.count, 1)
  assert.deepEqual(help.grades[0].items, [list[0]])
  assert.deepEqual(rescue(list, { ...view, list: ['c'], notes: { c: 'heel' } }, marks).grades[0].items, [
    list[2],
  ])
  const comparison = rescue(climbs, { ...blank, page: 'Compare', grade: 'V99' })
  assert.equal(comparison.relax.count, climbs.filter(otherBeta).length)
})
test('a matching recording outranks a spelling correction', () => {
  const list = [climb('V2', { search: 'space wrangler' })]
  const view = { ...blank, scope: area, q: 'spcae wrangler' }
  const help = rescue(list, view)
  assert.equal(help.correction, 'space wrangler')
  assert.equal(ranked(help, view, 0)[0], 'spelling')
  assert.deepEqual(ranked(help, view, 2).slice(0, 2), ['channels', 'spelling'])
  assert.equal(rescue(list, { ...view, grade: 'V3' }).correction, '')
})
test('at most three kinds, preferring local grades and the best change for combined filters', () => {
  const list = [climb('V2'), climb('V4'), climb('V3', { area: 'Bishop' })]
  const view = { ...blank, scope: area, grade: 'V3', rating: 3 }
  const help = rescue(list, view)
  assert.deepEqual(ranked(help, view, 3), ['grades', 'relax', 'outside'])
  assert.deepEqual(ranked(help, { ...view, rating: -1 }, 3), ['grades', 'outside', 'channels'])
  assert.deepEqual(ranked(rescue([], view), view, 0), [])
  assert.deepEqual(ranked(rescue([], view), view, 1), ['channels'])
})

test('the nearest matches are two climbs, not two videos of one', () => {
  const list = portfolios.rockclimbingaddict11
  const view = { ...blank, q: 'dyno', scope: { kind: 'area', label: 'Bishop' } }
  const { nearby } = rescue(list, view)
  assert.equal(nearby.length, 2)
  assert.notEqual(nearby[0].c.name, nearby[1].c.name)
})
