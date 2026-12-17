import assert from 'node:assert/strict'
import test from 'node:test'
import { tourStops } from '../src/tour.ts'

const climb = (area, x) => ({ area, point: x == null ? null : [x, 0] })
test('starts at the busiest mapped area and measures the next leg from each stop', () => {
  const items = [
    climb('West', -3),
    climb('East', 4),
    climb('Further west', -5),
    climb('Start', 0),
    climb('Start', 1),
    climb('Missing'),
    climb('Missing'),
    climb('Missing'),
  ]
  const stops = tourStops(items)
  assert.deepEqual(
    stops.map((s) => s.area),
    ['Start', 'West', 'Further west', 'East'],
  )
  assert.equal(stops[0].items.length, 2)
  assert.equal(items[0].area, 'West')
  assert.deepEqual(tourStops([climb('Missing')]), [])
})
test('counts all climbs at mapped stops, crosses the date line and stops at eight', () => {
  const other = Array.from({ length: 10 }, (_, i) => climb('Area ' + i, 170 - i))
  const stops = tourStops([...other, climb('Start'), climb('Start', 179), climb('Across', -179)])
  assert.equal(stops.length, 8)
  assert.deepEqual(
    stops.slice(0, 2).map((s) => s.area),
    ['Start', 'Across'],
  )
})
