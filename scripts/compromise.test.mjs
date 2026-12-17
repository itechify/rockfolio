import assert from 'node:assert/strict'
import test from 'node:test'
import { climbs } from '../src/catalog.ts'
import { scales } from '../src/circuit.ts'
import { compromise, warmUp } from '../src/compromise.ts'
import { distance, parkingNear } from '../src/geo.ts'
import { noMarks } from '../src/marks.ts'
import { encodeReply } from '../src/replies.ts'

const [roof, migra, pearl, jenna] = ['o2rO_Xt-Yj0', 'qOQTDIcdLO8', 'QC47g2QT08c', '6GHqEHtsLhU'].map(
  (id) => climbs.find((c) => c.id === id),
)
const sam = { name: 'Sam', area: roof.area, problems: [roof, migra], band: ['V3', 'V5'] }
const jo = { name: 'Jo', area: pearl.area, problems: [pearl, jenna], band: ['V4', 'V6'] }
const marks = { ...noMarks, saved: [roof.id, migra.id], sent: [migra.id] }
const plan = (...included) => compromise([sam, jo], included.map(encodeReply), climbs, marks)

test('a warm-up is below the band or the easiest in-band climb on the same scale', () => {
  const v = scales(climbs).find((s) => s.includes('V3'))
  const route = climbs.find((c) => c.grade?.startsWith('5.'))
  const split = { ...migra, filters: ['V3', 'V4'] }
  assert.deepEqual(warmUp([route, pearl, migra], jo.band, v), { climb: migra, below: true })
  assert.deepEqual(warmUp([route, pearl, migra], sam.band, v), { climb: migra, below: false })
  assert.deepEqual(warmUp([split], jo.band, v), { climb: split, below: false })
  assert.equal(warmUp([route, pearl], ['V2', 'V3'], v), undefined)
})

test('only shared to-dos start in the plan, and a nearby addition walks back to the same car', () => {
  const original = plan()
  assert.deepEqual(original.climbs, [roof])
  assert.equal(original.meters, 0)
  assert.deepEqual(
    original.partners.map((p) => p.missing),
    [[migra], [pearl, jenna]],
  )
  const added = plan(sam)
  const lot = parkingNear(roof)
  const detour = distance(roof.point, migra.point) + distance(migra.point, lot.at) - lot.meters
  assert.ok(detour > 0 && Math.abs(added.meters - detour) < 0.01)
  assert.equal(added.drives, 0)
  assert.equal(added.stops.length, 1)
  assert.deepEqual(
    added.partners.map((p) => p.warmup.below),
    [false, true],
  )
})

test('an extra parking stop belongs to the new requests even if walking order starts there', () => {
  const combined = plan(jo, sam)
  assert.equal(combined.drives, 1)
  assert.equal(combined.partial, false)
  assert.deepEqual(combined.stops[0].requests, [jo])
  assert.equal(combined.stops[0].parking, parkingNear(pearl).name)
  assert.deepEqual(new Set(combined.stops[0].climbs), new Set(jo.problems))
  assert.deepEqual(combined.stops[1].requests, [])
  assert.ok(Math.abs(combined.meters - plan(sam).meters - 2 * parkingNear(pearl).meters) < 0.01)
})

test('shared requests count once and undo keeps another partner’s selection', () => {
  const other = { ...sam, name: 'Lee', band: null }
  const together = compromise([sam, other], [sam, other].map(encodeReply), climbs, noMarks)
  const undo = compromise([sam, other], [encodeReply(other)], climbs, noMarks)
  assert.equal(together.climbs.length, 2)
  assert.deepEqual(undo.climbs, together.climbs)
  assert.deepEqual(undo.partners[0].missing, [])
  assert.equal(undo.partners[1].warmup, undefined)
  assert.equal(undo.drives, 0)
  assert.ok(undo.meters > 0)
})

test('area centers and missing parking never invent a drive or a round trip', () => {
  for (const c of [
    { ...roof, precise: false },
    { ...roof, point: null },
    { ...roof, area: 'Unmapped' },
  ]) {
    const reply = { ...sam, area: c.area, problems: [c] }
    const day = compromise([reply], [encodeReply(reply)], climbs, noMarks)
    assert.equal(day.partial, true)
    assert.equal(day.meters, 0)
    assert.equal(day.drives, 0)
    assert.deepEqual(day.climbs, [c])
  }
})
