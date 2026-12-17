import test from 'node:test'
import assert from 'node:assert/strict'
import { areas, climbs } from '../src/catalog.ts'
import { parkingNear } from '../src/geo.ts'
import { fitWalk, localDay, shortWalks, windowFor } from '../src/sessionWindow.ts'
import { trailFinder } from '../src/trails.ts'

const now = Date.parse('2026-06-19T01:00Z')
const joshua = localDay('Joshua Tree', now)
const inArea = (area) => climbs.filter((c) => c.area === area)

test('the daylight and daily forecast belong to the crag even across UTC midnight', () => {
  const days = [
    { date: '2026-06-18', rain: null },
    { date: '2026-06-19', rain: 0 },
  ]
  const ca = localDay('Joshua Tree', now, days)
  assert.equal(ca.forecast, days[0])
  assert.equal(localDay('Fontainebleau', now, days).forecast, days[1])
  assert.ok(Math.abs(ca.sunset - 20 * 60) < 5)
  assert.ok(Math.abs(ca.dusk - (20 * 60 + 27)) < 5)
  assert.equal(localDay('Joshua Tree', now, days.slice(1)).forecast, undefined)
  assert.equal(joshua.forecast, undefined)
  for (const [area, data] of Object.entries(areas)) {
    const day = localDay(area, now)
    if (!data.center) assert.equal(day, undefined)
    else assert.ok(day.sunrise < day.sunset && day.sunset < day.dusk, area)
  }
})

test('a two-hour outing needs no forecast and ends by the earlier of the deadline, dusk or closing', () => {
  assert.equal(windowFor(joshua, '17:30', '19:30').available, 90)
  const overnight = windowFor(joshua, '19:00', '00:30')
  assert.equal(overnight.nextDay, true)
  assert.equal(overnight.available, joshua.dusk - 19 * 60)
  const woodson = localDay('Mt. Woodson', now)
  assert.equal(windowFor(woodson, '19:00', '23:45').end, woodson.sunset)
  assert.equal(windowFor(joshua, '21:00', '23:00').available, 0)
  assert.equal(windowFor(joshua, '23:00', '01:00').available, 0)
  assert.equal(windowFor(joshua, '15:00', '15:00').available, 0)
  assert.equal(windowFor(joshua, '01:00', '07:00').available, 0)
  assert.equal(windowFor(joshua, '', '14:00'), undefined)
  assert.equal(windowFor(joshua, '12:00', '25:00'), undefined)
})

test('walk in, move, climb and return to the same car with uphill minutes counted separately', () => {
  const pair = inArea('Bishop')
    .filter((c) => parkingNear(c)?.name === 'Happy Boulders Parking Lot')
    .slice(0, 2)
  const lot = parkingNear(pair[0]).at
  const walks = shortWalks(pair, (from, to) => ({
    meters: from === lot ? 670 : to === lot ? 335 : 201,
    onTrail: 100,
    up: from === lot ? 100 : 0,
  }))
  const both = fitWalk(walks, 120)
  assert.equal(both.list.length, 2)
  assert.equal(both.inbound, 20)
  assert.equal(both.outbound, 5)
  assert.equal(both.between, 3)
  assert.equal(both.rock, 92)
  assert.equal(both.budget, 60)
  assert.ok(fitWalk(walks, 88).fits)
  assert.equal(fitWalk(walks, 87).list.length, 1)
  const tight = fitWalk(walks, 54)
  assert.equal(tight.rock, 29)
  assert.equal(tight.fits, false)
  assert.equal(tight.list[0], pair.sort((a, b) => parkingNear(a).meters - parkingNear(b).meters)[0])
  assert.equal(fitWalk(walks, 20).rock, 0)
})

test('straight-line fallback never treats area centers or tram rides as walks from the car', () => {
  const find = trailFinder({})
  assert.deepEqual(shortWalks(inArea('Tramway'), find), [])
  const c = inArea('Bishop').find(parkingNear)
  assert.deepEqual(shortWalks([{ ...c, precise: false }], find), [])
  const [walk] = shortWalks([{ ...c, type: 'Route' }], find)
  assert.equal(walk.approach.onTrail, 0)
  assert.equal(walk.approach.meters, parkingNear(c).meters)
  assert.equal(walk.budget, 60)
  assert.equal(fitWalk([], 120), undefined)
})

test('use remaining wall time today, the full window tomorrow and preserve the return walk', async () => {
  const { quickPlan, returnTimes } = await import('../src/sessionWindow.ts')
  const late = Date.parse('2026-06-19T05:00Z')
  const today = localDay('Red Rock', late)
  const tomorrow = localDay('Red Rock', late, [], '2026-06-19')
  const expired = windowFor(today, '17:30', '19:30')
  assert.equal(expired.available, 0)
  assert.equal(expired.passed, true)
  const slot = windowFor(tomorrow, '17:30', '19:30')
  assert.equal(slot.available, 120)
  const walk = fitWalk(shortWalks(inArea('Red Rock'), trailFinder({})), slot.available)
  const draft = quickPlan(walk, tomorrow.date, '17:30', '19:30', slot.end)
  assert.equal(draft.turn + walk.outbound, 19 * 60 + 30)
  assert.deepEqual(
    draft.ids,
    walk.list.map((c) => c.id),
  )
  assert.deepEqual(draft.lot.at, walk.lot.at)
  assert.equal(draft.approach.meters, walk.approach.meters)
  assert.match(returnTimes(draft), /Head back by .*At car/)
})
