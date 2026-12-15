import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { climbs, parseTitle, normalize } from '../src/catalog.ts'
import { clusters } from '../src/geo.ts'
test('ratings use the channel scale including Classic and no stars', () => {
  for (const [n, mark] of ['', '⭐', '⭐⭐', '⭐⭐⭐', '🌟'].entries()) {
    assert.equal(parseTitle('Arete (V5) ' + mark + ' - Bishop, CA').rating, n)
  }
  assert.equal(parseTitle('How not to mantle (ft. The Chube) #bouldering #fail'), null)
})
test('international grades, variants and routes', () => {
  const v = parseTitle("Don's Dyno (aka The Outcast) (V5) ⭐⭐⭐ - Tramway, CA")
  assert.equal(v.name, "Don's Dyno (aka The Outcast)")
  assert.equal(parseTitle('Spiral Tree Face (5.9) ⭐⭐⭐ - Humber Park, CA').type, 'Route')
  assert.equal(
    parseTitle('Gatorade in a Wine Glass (6B+ / V4) | MoonBoard 2024 Benchmark').type,
    'MoonBoard',
  )
  assert.equal(parseTitle('Ninho de Cucos (6b+) 🌟 - Sintra, Portugal').type, 'Boulder')
  assert.equal(normalize('Albarracín'), 'albarracin')
  assert.equal(parseTitle('Solarium (V4) 🌟 - Bishop, CA (Happy Boulders)').sector, 'Happy Boulders')
})
test('every entry has a unique video and thumbnail, with no placeholder pins', () => {
  assert.equal(new Set(climbs.map((c) => c.id)).size, climbs.length)
  for (const c of climbs) {
    assert.match(c.id, /^[\w-]{11}$/)
    assert.ok(existsSync(new URL('../public/' + c.thumb, import.meta.url)))
    if (c.point) assert.ok(Math.abs(c.point[0]) <= 180 && Math.abs(c.point[1]) <= 85)
    if (c.precise) assert.ok(c.guide)
    if (c.type === 'MoonBoard') assert.equal(c.point, null)
  }
})
test('zooming preserves the exact set of mapped climbs across clusters', () => {
  const ids = climbs
    .filter((c) => c.point)
    .map((c) => c.id)
    .sort()
  for (const z of [2, 4.6, 6, 8.5, 12, 15, 18]) {
    assert.deepEqual(
      clusters(climbs, z)
        .flatMap((p) => p.items.map((c) => c.id))
        .sort(),
      ids,
    )
  }
})

import { portfolios, gradeFilters, otherBeta } from '../src/catalog.ts'
import { parseJaredTitle } from '../src/jared.ts'
test('Jared uses asterisks, including Classic, and missing ratings stay unranked', () => {
  for (const [stars, expected] of [
    ['', null],
    ['*', 1],
    ['**', 2],
    ['***', 3],
    ['****', 4],
  ]) {
    assert.equal(parseJaredTitle('Face V5 ' + stars + ' - Bishop Bouldering')[0].rating, expected)
  }
  const [first, second] = parseJaredTitle("Cole Arete ** / Yabba Dabba Don't *** Joshua Tree Bouldering")
  assert.deepEqual(
    [first.name, first.rating, second.name, second.rating],
    ['Cole Arete', 2, "Yabba Dabba Don't", 3],
  )
  assert.equal(parseJaredTitle('Emerald City ****  Tramway Bouldering')[0].area, 'Tramway')
  assert.equal(parseJaredTitle('Holds V8/9 - Red Rocks Bouldering')[0].grade, 'V8/9')
  assert.deepEqual(gradeFilters('V8/9'), ['V8', 'V9'])
  assert.deepEqual(gradeFilters('V10'), ['V10'])
  assert.deepEqual(gradeFilters('6b+'), ['6b+'])
})
test('Jared entries preserve media IDs, per-climb links, stars and map grouping', () => {
  const js = portfolios.jaredsartini
  assert.ok(js.length > 1100)
  assert.equal(new Set(js.map((c) => c.id)).size, js.length)
  for (const c of js) {
    assert.match(c.videoId, /^[\w-]{11}$/)
    assert.ok(existsSync(new URL('../public/' + c.thumb, import.meta.url)))
    assert.ok(c.name && c.area && c.seconds > 0)
    if (c.point) assert.ok(Math.abs(c.point[0]) <= 180 && Math.abs(c.point[1]) <= 85)
    if (c.precise) assert.ok(c.guide || c.creatorPoint)
    if (c.guideGrade) assert.ok(c.guide)
  }
  const pair = js.filter((c) => c.title.startsWith('Cole Arete ** /'))
  assert.equal(pair.length, 2)
  assert.equal(pair[0].videoId, pair[1].videoId)
  assert.deepEqual(
    pair.map((c) => c.rating),
    [2, 3],
  )
  assert.ok(js.filter((c) => c.rating === 4).length >= 24)
  assert.equal(otherBeta(climbs.find((c) => c.name === 'Emerald City')).climb.area, 'Tramway')
  for (const zoom of [2, 5, 6, 8, 11, 16]) {
    assert.equal(clusters(js, zoom).flatMap((c) => c.items).length, js.filter((c) => !!c.point).length)
  }
})

test('beta pairs link distinct videos in the same area', () => {
  const paired = climbs.filter(otherBeta)
  assert.ok(paired.length >= 46)
  for (const c of paired) {
    const alt = otherBeta(c)
    assert.notEqual(alt.climb.videoId, c.videoId)
    assert.equal(alt.climb.area, c.area)
    assert.ok(
      normalize(alt.climb.name) === normalize(c.name) || (c.guide && alt.climb.guide === c.guide),
    )
  }
})

import { areaInfo } from '../src/catalog.ts'
test('area previews show both ends of split grades and include V-Easy', () => {
  const boulders = ['V-Easy', 'V3/4', 'V5/6', ''].map((grade) => ({
    filters: gradeFilters(grade),
    type: 'Boulder',
    rating: 4,
  }))
  assert.deepEqual(areaInfo(boulders), { range: 'V-Easy–V6', classics: 4 })
  assert.equal(areaInfo([{ filters: ['5.9'], type: 'Route' }]).range, '')
})
