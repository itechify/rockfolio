import { test } from 'node:test'
import assert from 'node:assert/strict'
import { portfolios } from '../src/catalog.ts'
import { walkingTiles, planTrip, unshared, estimate, coverage } from '../src/trip.ts'
const base = 'https://example.org/rockfolio/'
const flats = portfolios.jaredsartini.filter((c) => c.area === 'Horse Flats')
test('walking coverage fills the box between points, including a phone margin', () => {
  const tiles = walkingTiles(
    [
      [-90, 0],
      [90, 0],
    ],
    3,
    3,
  )
  assert.equal(tiles.length, 7 * 4)
  assert.ok(tiles.includes('3/4/4'))
  assert.ok(tiles.includes('3/1/2'))
  assert.deepEqual(walkingTiles([]), [])
  assert.equal(walkingTiles([[0, 0]]).length, 72)
})
test('a trip keeps both frames, the walking basemap, relief and only visited vector detail in bounds', () => {
  const first = planTrip(flats, base, [])
  const xyz = first.map[0].match(/(\d+\/\d+\/\d+)\.png/)[1]
  const planet = 'https://tiles.openfreemap.org/planet'
  const tile = planet + '/' + xyz + '.pbf'
  const p = planTrip([...flats, flats[0]], base, [planet, tile, planet + '/10/0/0.pbf'])
  assert.equal(p.photos.length, new Set(flats.map((c) => c.videoId)).size * 2)
  assert.ok(p.photos.includes(new URL(flats[0].thumb, base).href))
  assert.ok(p.photos.includes(new URL(flats[0].small, base).href))
  assert.deepEqual(p.approach, [base + 'trails/horse-flats.json'])
  assert.deepEqual(p.weather, ['Horse Flats'])
  assert.deepEqual(p.map, [...first.map, planet, tile])
  assert.equal(p.files.length, new Set(p.files).size)
})
test('separate areas do not download the country between them', () => {
  const away = portfolios.jaredsartini.find((c) => c.area === 'Horse Pens 40')
  const both = planTrip([...flats, away], base, [])
  const left = planTrip(flats, base, []),
    right = planTrip([away], base, [])
  assert.deepEqual(new Set(both.map), new Set([...left.map, ...right.map]))
  assert.equal(both.approach.length, 2)
})
test('only missing files cost data and a shared tile survives until the last trip goes', () => {
  const tile = '14/1/2.png',
    photo = base + 'small/a.webp'
  assert.equal(estimate([tile, tile, photo], new Set([photo])), 100000)
  assert.deepEqual(unshared([tile, photo], [{ files: [tile] }]), [photo])
  assert.deepEqual(unshared([tile], []), [tile])
})

test('coverage follows actual files, catalog and weekend even without an exact trip record', () => {
  const area = portfolios.betabyj.filter((c) => c.area === 'Joshua Tree')
  const whole = planTrip(area, base, [])
  const subset = planTrip(
    area.filter((c) => c.filters.includes('V4')),
    base,
    ['https://tiles.openfreemap.org/planet'],
  )
  const pinned = new Set(whole.files)
  const have = new Set([...pinned, ...subset.map.filter((key) => key.endsWith('/planet'))])
  const weather = new Set(whole.weather)
  const state = { pinned, have, catalog: true, weather }
  assert.equal(coverage(subset, state), 'pinned')
  assert.equal(coverage(subset, { ...state, catalog: false }), 'missing')
  assert.equal(coverage(subset, { ...state, weather: new Set() }), 'missing')
  for (const file of [subset.approach[0], subset.map[0], subset.photos[0]]) {
    pinned.delete(file)
    assert.equal(coverage(subset, state), 'cached')
    have.delete(file)
    assert.equal(coverage(subset, state), 'missing')
    pinned.add(file)
    have.add(file)
  }
})
