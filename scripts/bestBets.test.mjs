import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bestBets, washedOut, weekendScore } from '../src/bestBets.ts'
import { years } from '../src/season.ts'

test('conditions dominate the capped bonuses for more climbs and unfinished saves', () => {
  assert.equal(weekendScore(true, 0, 50, 5), 100)
  assert.equal(weekendScore(true, 0, 200, 50), 100)
  assert.equal(weekendScore(false, 100, 5, 1), 3)
  assert.ok(weekendScore(true, 0, 1, 0) > weekendScore(false, 0, 200, 50))
  assert.ok(weekendScore(true, 0, 1, 0) > weekendScore(true, 80, 200, 50))
})

const weekend = (rain) => [
  { date: '2026-12-19', rain: 0 },
  { date: '2026-12-20', rain },
]
const group = (area, days, saved = 0) => ({ area, items: [{ region: 'CA' }], days, saved })
test('use typical wet days until both days are known, then rank by the wetter day', () => {
  const tree = group('Joshua Tree', weekend(90).slice(0, 1))
  const bishop = group('Bishop')
  const rank = () => bestBets([bishop, tree], 11)
  assert.equal(rank()[0].area, tree.area)
  assert.equal(rank()[0].wet, years[tree.area].wet[11])
  assert.equal(rank()[0].rain, undefined)
  tree.days = weekend(null)
  assert.equal(rank()[0].rain, undefined)
  tree.days = weekend(90)
  bishop.days = weekend(0)
  assert.equal(rank()[0].area, bishop.area)
  assert.equal(rank()[1].rain, 90)
  tree.days = weekend(0)
  tree.saved = 1
  assert.equal(rank()[0].area, tree.area)
})

test('rank the supplied areas, skip wet sandstone and unknown places, and keep the list order intact', () => {
  const groups = [
    { ...group('Red Rock', weekend(0)), fell: 5 },
    group('Area unknown'),
    group('Bishop'),
    { ...group('Squamish'), items: [{ region: 'BC' }] },
  ]
  const names = groups.map((g) => g.area)
  assert.deepEqual(
    bestBets(groups, 11).map((p) => p.area),
    ['Bishop', 'Squamish'],
  )
  assert.deepEqual(
    groups.map((g) => g.area),
    names,
  )
})

test('a dry weekend does not outweigh Friday rain on sandstone', () => {
  const friday = { date: '2026-12-18', rain: 95, code: 63, fell: 0.75 }
  const days = [friday, ...weekend(0)]
  const rock = { ...group('Red Rock', days), fell: 0 }
  const tree = { ...group('Joshua Tree', days), fell: 0 }
  assert.deepEqual(
    bestBets([rock, tree], 11).map((p) => p.area),
    ['Joshua Tree'],
  )
  rock.days = [{ ...friday, rain: 0, code: 0, fell: 0 }, ...weekend(0)]
  assert.equal(bestBets([rock], 11)[0].rain, 0)
})

test('a weekend is washed out once its wetter day is more likely wet than dry', () => {
  assert.equal(washedOut(weekend(49)), false)
  assert.equal(washedOut(weekend(50)), true)
  // A day without a forecast, or no forecast at all, rules nothing out.
  assert.equal(washedOut(weekend(null)), false)
  assert.equal(washedOut(undefined), false)
})
