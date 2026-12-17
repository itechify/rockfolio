import assert from 'node:assert/strict'
import test from 'node:test'
import { portfolios } from '../src/catalog.ts'
import { circuit } from '../src/circuit.ts'
import { joinGroup, myStops, reduceSession, restoreSession, startSession } from '../src/session.ts'
import { blank, gradeOrder, readView, writeView } from '../src/view.ts'

const bands = [
  ['V1', 'V3'],
  ['V4', 'V6'],
]
const catalog = portfolios.jaredsartini
const scope = { kind: 'area', label: 'Horse Flats' }
const plan = circuit(
  catalog.filter((c) => c.area === scope.label),
  bands,
  gradeOrder(catalog),
)
const initial = startSession(plan.climbs, 1000, plan.itinerary)
const known = new Set(initial.ids)
const partner = (band) => ({
  bands,
  type: '',
  band,
  mine: plan.stops.flatMap((s) => s.options[band].map((c) => c.id)),
})

test('the plan determines stop numbers, names and photos, including empty stops', () => {
  for (const band of [0, 1]) {
    const day = joinGroup(initial, partner(band))
    const stops = myStops(day)
    assert.deepEqual(
      stops.map((s) => [s.number, s.name, s.anchor]),
      plan.stops.map((s, i) => [i + 1, s.name, s.anchor.id]),
    )
    assert.deepEqual(
      stops.flatMap((s) => s.ids),
      day.group.mine,
    )
    assert.equal(stops[band ? 2 : 3].ids.length, 0)
    assert.deepEqual(
      myStops(restoreSession(JSON.parse(JSON.stringify(day)), known)),
      JSON.parse(JSON.stringify(stops)),
    )
  }
})

test('meeting jumps preserve skips, attempts and the other climbs at the same stop', () => {
  const day = joinGroup(initial, partner(1))
  const skipped = reduceSession(day, { type: 'skip' })
  const tried = reduceSession(skipped, { type: 'attempt' })
  const met = joinGroup(tried, partner(1), 3)
  assert.equal(met.current, plan.stops[2].anchor.id)
  assert.equal(met.entries[day.current].skipped, true)
  assert.equal(met.entries[tried.current].attempts, 1)
  assert.equal(reduceSession(met, { type: 'attempt' }), met)
  assert.equal(reduceSession(met, { type: 'skip' }), met)
  assert.equal(reduceSession(met, { type: 'next' }).current, partner(1).mine.at(-1))
  const back = reduceSession(met, { type: 'choose', id: day.current })
  assert.deepEqual(back.entries, tried.entries)
  assert.equal(back.current, day.current)
  const changed = joinGroup(back, partner(0))
  assert.equal(changed.current, partner(0).mine[0])
  const summary = reduceSession(changed, { type: 'end', time: 2000 })
  assert.deepEqual(summary.ids, [tried.current])
  assert.equal(summary.group, undefined)
})

test('a partner without any climbs can walk the entire circuit and end without a logbook entry', () => {
  let day = joinGroup(initial, { ...partner(1), mine: [] })
  for (const stop of plan.stops) {
    assert.equal(day.current, stop.anchor.id)
    day = reduceSession(day, { type: 'next' })
  }
  assert.deepEqual(reduceSession(day, { type: 'end', time: 2000 }).ids, [])
})

test('older walks use their first photos, malformed group data cannot redirect the walk', () => {
  const stops = initial.stops.map(({ ids, name }) => ({ ids, name }))
  const legacy = restoreSession({ ...initial, stops }, known)
  assert.deepEqual(
    myStops(legacy).map((s) => s.anchor),
    stops.map((s) => s.ids[0]),
  )
  for (const group of [
    { ...partner(0), mine: ['missing'] },
    { ...partner(1), bands: [] },
    { band: 3 },
    null,
  ]) {
    assert.equal(restoreSession({ ...initial, group }, known).group, undefined)
  }
})

test('only valid circuit links carry meeting stops, and leaving the circuit clears the stop', () => {
  const view = { ...blank, scope, circuit: bands, meet: 3 }
  const url = writeView(view, '?channel=jaredsartini')
  assert.deepEqual(readView(url, '', catalog), view)
  assert.equal(writeView(blank, url), '?channel=jaredsartini')
  for (const value of ['0', '5', '1.5', '2a', '-1'])
    assert.equal(readView(url.replace('meet=3', 'meet=' + value), '', catalog).meet, undefined)
  assert.equal(readView('?area=Horse+Flats&meet=3', '', catalog).meet, undefined)
})
