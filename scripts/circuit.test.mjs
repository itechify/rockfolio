import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gradeFilters, portfolios } from '../src/catalog.ts'
import {
  circuit,
  clustersForDay,
  matchesBand,
  nearestBand,
  rankedStops,
  scales,
} from '../src/circuit.ts'
import { planWalk, waysOf } from '../src/geo.ts'
import { blank, gradeOrder, readView, writeView } from '../src/view.ts'

const scale = ['V-Easy', ...Array.from({ length: 12 }, (_, i) => 'V' + i)]
const group = [
  ['V1', 'V3'],
  ['V5', 'V7'],
]
function climb(id, grade, meters, crag = '') {
  return {
    id,
    name: id,
    area: 'Test',
    grade,
    filters: gradeFilters(grade),
    crag,
    sector: '',
    point: [0, meters / 111320],
    precise: true,
  }
}

test('bands include both endpoints, split grades and Font conversions, but never ungraded climbs', () => {
  const inRange = (g) => matchesBand(climb('x', g, 0), group[0], scale)
  for (const g of ['V1', 'V2-', 'V3+', 'V3/4', '6A']) assert.ok(inRange(g), g)
  for (const g of ['V0', 'V4', 'V10', '5.10a', '']) assert.ok(!inRange(g), g)
  assert.ok(matchesBand(climb('x', 'V-easy', 0), ['V-Easy', 'V0'], scale))
})

test('grade order separates V grades from routes and puts 5.9 before 5.10', () => {
  const items = ['5.11a', '5.10a/b', 'V10', '5.9', 'V2', '5.10b', 'V-Blue', ''].map((g) =>
    climb(g, g, 0),
  )
  const [v, route] = scales(items)
  assert.deepEqual(v, ['V2', 'V10'])
  assert.deepEqual(route, ['5.9', '5.10a/b', '5.10b', '5.11a'])
  assert.deepEqual(
    items.filter((c) => matchesBand(c, ['5.9', '5.10b'], route)).map((c) => c.grade),
    ['5.10a/b', '5.9', '5.10b'],
  )
})

test('suggestions expand only the closest end, with easier grades first on ties', () => {
  const items = [climb('high', 'V8', 0), climb('low', 'V1', 0)]
  assert.deepEqual(nearestBand(items, ['V3', 'V6'], scale), ['V1', 'V6'])
  assert.deepEqual(nearestBand(items, ['V4', 'V7'], scale), ['V4', 'V8'])
  assert.equal(nearestBand(items, ['V0', 'V2'], scale), undefined)
  assert.equal(nearestBand([], group[0], scale), undefined)
})

test('a named boulder stays together even with one missing location', () => {
  const a = { ...climb('a', 'V1', 0, 'One'), precise: false, point: null }
  const b = climb('b', 'V5', 120, 'One')
  const c = climb('c', 'V5', 200, 'One')
  assert.deepEqual(clustersForDay([a, b, c]), [{ anchor: b, climbs: [a, b, c] }])
})

test('combine neighboring rocks within 40 m without chaining the entire hillside', () => {
  const rows = [0, 39, 41, 78].map((m, i) => climb(String(i), 'V2', m, 'Rock ' + i))
  assert.deepEqual(
    clustersForDay(rows).map((g) => g.climbs),
    [rows.slice(0, 2), rows.slice(2)],
  )
})

test('an area center gives neither a common stop nor a walking distance', () => {
  const rows = ['West', 'East', 'West', '', ''].map((sector, i) => ({
    ...climb(String(i), 'V2', 0),
    sector,
    precise: false,
  }))
  const { walk, stops, moves } = circuit(rows, group, scale)
  assert.equal(stops.length, 4)
  assert.equal(stops[0].name, 'West')
  assert.equal(stops[0].climbs.length, 2)
  assert.equal(walk.legs.size, 0)
  assert.equal(moves, 3)
})

test('coverage beats quantity, then count distinct problems in range only', () => {
  const rows = [['V2', 'V2', 'V2', 'V2'], ['V1', 'V7', 'V9'], ['V3', 'V6', 'V7'], ['V9']].flatMap(
    (gs, i) => gs.map((g, j) => climb(i + '-' + j, g, 100 * i, 'Rock ' + i)),
  )
  const ranked = rankedStops(rows, group, scale)
  assert.deepEqual(
    ranked.map((s) => [s.name, s.coverage, s.climbs.length]),
    [
      ['Rock 2', 2, 3],
      ['Rock 1', 2, 2],
      ['Rock 0', 1, 4],
    ],
  )
})

test('overlapping bands share a chip choice without repeating it in a session', () => {
  const c = climb('c', 'V3', 0)
  const plan = circuit([c], [group[0], ['V3', 'V5']], scale)
  assert.deepEqual(plan.stops[0].options, [[c], [c]])
  assert.deepEqual(plan.climbs, [c])
  assert.equal(plan.moves, 0)
})

test('reserve a stop for each of four climbers and cap the day at three moves', () => {
  const rows = [1, 1, 1, 1, 2, 3, 4].map((g, i) => climb(String(i), 'V' + g, 100 * i))
  const bands = [1, 2, 3, 4].map((i) => ['V' + i, 'V' + i])
  const plan = circuit(rows, bands, scale)
  assert.equal(plan.moves, 3)
  assert.deepEqual(plan.climbs.map((c) => c.grade).sort(), ['V1', 'V2', 'V3', 'V4'])
})

test('no matches produce an empty day with no moves or legs', () => {
  const plan = circuit([climb('c', 'V9', 0)], group, scale)
  assert.deepEqual(plan.stops, [])
  assert.equal(plan.moves, 0)
  assert.equal(plan.walk.onFoot, 0)
})

test('walkable stops serve the same group without a cross-park drive, including a return to parking', () => {
  const catalog = portfolios.jaredsartini
  const rows = catalog.filter((c) => c.area === 'Joshua Tree')
  const plan = circuit(rows, [group[0], ['V4', 'V6']], gradeOrder(catalog))
  const anchors = plan.stops.map((s) => s.anchor)
  assert.equal(plan.walk.start.parking, true)
  assert.equal(plan.walk.drives, 0)
  assert.deepEqual(plan.walk, planWalk(anchors, null))
  const [path] = waysOf(plan.walk).walks
  assert.deepEqual(path, [plan.walk.start.at, ...anchors.map((c) => c.point), plan.walk.start.at])
})

test('a trail finder can refine distances without changing stop order', () => {
  const items = [0, 300, 100].map((m, i) => climb(String(i), 'V2', m))
  const plan = circuit(items, group, scale, () => ({ meters: 225, onTrail: 175, up: 0 }))
  assert.deepEqual(plan.walk.list, [items[0], items[2], items[1]])
  assert.equal(plan.walk.onTrail, 350)
  assert.equal(plan.walk.onFoot, 450)
})

test('circuit links round-trip on the current catalog with only an area and 2–4 bands', () => {
  const catalog = portfolios.jaredsartini
  const scope = { kind: 'area', label: 'Joshua Tree' }
  const bands = [...group, ['V-Easy', 'V1'], ['5.9', '5.10a/b']]
  for (const n of [0, 2, 3, 4]) {
    const view = { ...blank, scope, circuit: bands.slice(0, n) }
    const query = writeView(view, '?channel=jaredsartini&note.private=secret&done=something')
    assert.deepEqual([...new URLSearchParams(query).keys()], ['channel', 'circuit', 'area'])
    assert.deepEqual(readView(query, '', catalog), view)
    assert.equal(writeView(blank, query), '?channel=jaredsartini')
  }
})

test('ignore malformed bands, mixed scales, missing areas and circuits on other pages', () => {
  const read = (s) => readView('?' + s, '', portfolios.jaredsartini).circuit
  for (const invalid of [
    'V1~V2',
    'V1~V2,V8~V1',
    'V2~5.9,V1~V3',
    'V1~V3,V0~V99',
    'V1~V2,V1~V2,V1~V2,V1~V2,V1~V2',
  ])
    assert.equal(read('area=Joshua+Tree&circuit=' + invalid), undefined)
  for (const invalid of ['', 'area=unknown', 'area=Joshua+Tree&page=saved'])
    assert.equal(read(invalid + '&circuit=V1~V2,V3~V4'), undefined)
})

test('route setup and shared plans keep the discipline even for a YDS-graded boulder', () => {
  const catalog = portfolios.boulderinggems
  const scope = { kind: 'area', label: 'Yosemite Valley' }
  const local = catalog.filter((c) => c.area === scope.label)
  const bands = [
    ['5.9', '5.11c'],
    ['5.9', '5.11c'],
  ]
  for (const setup of [[], bands]) {
    const view = { ...blank, scope, type: 'Route', circuit: setup }
    assert.deepEqual(readView(writeView(view, ''), '', catalog), view)
  }
  const routes = circuit(local, bands, gradeOrder(catalog), undefined, 'Route')
  assert.deepEqual(routes.climbs.map((c) => c.name).sort(), ['Butterballs', 'The Nose'])
  assert.ok(routes.climbs.every((c) => c.type === 'Route'))
  const mixed = circuit(local, bands, gradeOrder(catalog))
  assert.ok(mixed.climbs.some((c) => c.name === 'Circuit Breaker' && c.type === 'Boulder'))
})

test('the circuit preserves its parking transfers and groups selected climbs once per stop', () => {
  const catalog = portfolios.boulderinggems
  const plan = circuit(
    catalog.filter((c) => c.area === 'Yosemite Valley'),
    [group[0], ['V4', 'V6']],
    gradeOrder(catalog),
  )
  assert.deepEqual(
    plan.itinerary.flatMap((s) => s.ids),
    plan.climbs.map((c) => c.id),
  )
  assert.deepEqual(
    plan.itinerary.map((s) => s.ids.length),
    [1, 1, 2, 1],
  )
  assert.equal(plan.itinerary.filter((s) => s.drive).length, plan.walk.drives)
  const leg = plan.walk.legs.get(plan.stops[1].anchor.id)
  assert.deepEqual(plan.itinerary[1].drive, {
    parking: leg.drive.lot.name,
    back: leg.back.meters,
    approach: leg.meters,
  })
})
