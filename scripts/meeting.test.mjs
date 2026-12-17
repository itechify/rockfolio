import assert from 'node:assert/strict'
import test from 'node:test'
import { portfolios } from '../src/catalog.ts'
import { circuit, matchesBand } from '../src/circuit.ts'
import { blank, gradeOrder, readView, writeView } from '../src/view.ts'

const bands = [
  ['V1', 'V3'],
  ['V4', 'V6'],
]
const catalog = portfolios.jaredsartini
const scope = { kind: 'area', label: 'Horse Flats' }
const scale = gradeOrder(catalog)
const plan = circuit(
  catalog.filter((c) => c.area === scope.label),
  bands,
  scale,
)

test('the plan numbers its stops with names and photos, including a stop to meet at only', () => {
  assert.equal(plan.stops.length, 4)
  assert.deepEqual(
    plan.itinerary.map((s) => [s.name, s.anchor]),
    plan.stops.map((s) => [s.name, s.anchor.id]),
  )
  for (const [band, empty] of [
    [0, 3],
    [1, 2],
  ]) {
    const mine = plan.stops.map((s) => s.options[band])
    assert.equal(mine[empty].length, 0)
    assert.ok(mine.flat().every((c) => matchesBand(c, bands[band], scale)))
  }
  // Each stop lists every climb on it once, whoever it suits.
  assert.deepEqual(
    plan.itinerary.flatMap((s) => s.ids),
    plan.climbs.map((c) => c.id),
  )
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
