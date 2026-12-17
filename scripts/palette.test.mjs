import assert from 'node:assert/strict'
import test from 'node:test'
import { channel, channels, portfolios } from '../src/catalog.ts'
import { entryKey, highlights, lookup } from '../src/quickSearch.ts'
import { searchTest } from '../src/view.ts'

test('quick search ranks exact names before prefixes and keeps each channel with its video', () => {
  const { other, local } = lookup('Iron Man')
  assert.equal(local.length, 0)
  assert.equal(other[0].climb.name, 'Iron Man')
  assert.ok(other.some(({ climb }) => climb.name === 'Iron Man Traverse'))
  for (const entry of other) {
    assert.notEqual(entry.channel, channel)
    assert.ok(portfolios[entry.channel.key].includes(entry.climb))
  }
  assert.equal(lookup('mf doom').local[0].climb.name, 'MF Doom Memorial Problem')
})

test('quick search follows list grades, rock and place aliases', () => {
  for (const text of ['V1', '7a', 'V3-5 granite', 'jtree']) {
    const { local, other } = lookup(text)
    assert.ok(local.length && local.length <= 4)
    assert.ok(other.length && other.length <= 5)
    assert.ok([...local, ...other].every(({ climb }) => searchTest(text)(climb)))
  }
  assert.equal(lookup('jtree').places[0].label, 'Joshua Tree')
  assert.equal(lookup('albarracin').places[0].label, 'Albarracín')
  assert.equal(lookup('albarracin').areaFirst, true)
  assert.equal(lookup('Areas').actionFirst, true)
  assert.equal(lookup('Iron Man').areaFirst, false)
  assert.ok(lookup('sandstone').places[0].detail.includes('Sandstone'))
})

test('matches highlight the original spelling without interpreting special characters', () => {
  assert.deepEqual(highlights("Moe's Valley", ['moes', 'val']), [
    [0, 5],
    [6, 9],
  ])
  assert.deepEqual(highlights('Albarracín', ['cin']), [[7, 10]])
  assert.deepEqual(highlights('7a+ [7A+]', ['7a+']), [
    [0, 3],
    [5, 8],
  ])
  assert.deepEqual(highlights('Bishop', ['']), [])
})

test('area destinations include each channel, with exact local matches first', () => {
  const { places, areaFirst } = lookup('Fontainebleau')
  assert.ok(areaFirst)
  assert.equal(places[0].channel.key, 'adistefano91')
  assert.equal(places[0].count, 25)
  const shared = lookup('Joshua Tree').places
  assert.equal(shared[0].channel, channel)
  assert.equal(new Set(shared.map((place) => place.channel)).size, 4)
  for (const place of shared)
    assert.equal(
      place.count,
      portfolios[place.channel.key].filter((c) => c.area === 'Joshua Tree').length,
    )
})

test('partial results grow with each channel, with dedicated clips before compilations', () => {
  const alex = lookup('La Marie Rose').other[0].channel
  assert.deepEqual(lookup('La Marie Rose', [channel]).other, [])
  const matches = lookup('La Marie Rose', [channel, alex]).other
  assert.deepEqual(
    matches.map((e) => e.climb.chapter),
    [false, true],
  )
  assert.equal(matches[1].climb.timed, false)
  assert.equal(matches[1].climb.title, 'bleau 25')
})

test('a selected climb stays available even when later arrivals fill the result limit', () => {
  const top = lookup('').other.map(entryKey)
  const partial = channels.slice(1).flatMap((profile) => lookup('', [channel, profile]).other)
  const selected = partial.map(entryKey).find((key) => !top.includes(key))
  assert.ok(selected)
  assert.deepEqual(lookup('', channels, selected).other.map(entryKey), [...top, selected])
  assert.deepEqual(lookup('').other.map(entryKey), top)
})
