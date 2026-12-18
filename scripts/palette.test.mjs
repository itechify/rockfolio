import assert from 'node:assert/strict'
import test from 'node:test'
import { channel, channels, gradeFilters, portfolios } from '../src/catalog.ts'
import { entryKey, highlights, lookup, uploadDates } from '../src/quickSearch.ts'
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

test('quick search knows how many it leaves out, and lists every channel that has a match', () => {
  const { local, other, totals, found, places } = lookup('joshua tree v4')
  assert.deepEqual(
    totals,
    Object.fromEntries(
      channels.map(({ key }) => [key, portfolios[key].filter(searchTest('joshua tree v4')).length]),
    ),
  )
  assert.ok(local.length < totals[channel.key])
  assert.equal(other.length, 5)
  assert.equal(new Set(other.map((entry) => entry.channel)).size, channels.length - 1)
  assert.equal(places.length, 0)
  assert.equal(
    found,
    Object.values(totals).reduce((a, b) => a + b),
  )
  assert.ok(lookup('california').found > lookup('california').places.length)
  // Only the channels whose climbs have arrived are counted.
  assert.deepEqual(Object.keys(lookup('joshua tree v4', [channel]).totals), [channel.key])
})

test('results that look the same say when each was uploaded, and others do not', () => {
  const twins = lookup('midnight lightning').other
  assert.deepEqual([...uploadDates(twins).values()], ['Oct 2021', 'Nov 2021'])
  const dated = (...dates) =>
    uploadDates(
      dates.map((date, i) => ({ ...twins[0], climb: { ...twins[0].climb, date, id: 'x' + i } })),
    )
  assert.deepEqual([...dated('2021-10-24', '2023-10-24').values()], ['2021', '2023'])
  assert.deepEqual([...dated('2021-10-24', '2021-10-27').values()], ['Oct 24, 2021', 'Oct 27, 2021'])
  // A date they share says nothing, and neither does a missing one.
  assert.equal(dated('2021-10-24', '2021-10-24').size, 0)
  assert.equal(dated('2021-10-24', '').size, 0)
  assert.equal(uploadDates(lookup('mf doom').other).size, 0)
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
  const here = portfolios.adistefano91.filter((c) => c.area === 'Fontainebleau')
  assert.equal(places[0].count, here.length)
  const shared = lookup('Joshua Tree').places
  assert.equal(shared[0].channel, channel)
  assert.equal(new Set(shared.map((place) => place.channel)).size, channels.length)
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

test('French route grades and Font boulder grades find the right climbs in both searches', () => {
  const gems = portfolios.boulderinggems
  const found = gems.filter(searchTest('7b'))
  const white = gems.find((c) => c.name === 'White Mamba' && c.grade)
  assert.ok(found.includes(white))
  assert.equal(lookup('7B white mamba').other[0].climb.name, white.name)
  assert.ok(!lookup('7b+ white mamba').other.length)
  assert.ok(!searchTest('7')(white))
  assert.ok(found.some((c) => c.type === 'Boulder' && c.grade === 'V8'))
  assert.ok(!searchTest('7b')({ ...white, type: 'Boulder' }))
  assert.ok(!searchTest('7b')({ ...white, grade: 'V8', filters: ['V8'] }))
})

test('grade searches distinguish plus grades, split grades and explicit Font grades', () => {
  for (const [type, grade, yes, no] of [
    ['Route', '5.12a/b', ['7a+', '7b'], ['7a', '7b+']],
    ['Route', '5.12b/c', ['7b', '7b+'], ['7a+']],
    ['Route', '5.12c', ['7b+'], ['7b']],
    ['Route', '5.11a/b', ['6c'], ['6c+']],
    ['Route', '5.10b/c', ['6a+', '6b'], ['6a', '6b+']],
    ['Boulder', 'V8/9', ['7b', '7b+', '7c'], ['7c+']],
    ['Boulder', 'V8+', ['7b+'], ['7b']],
    ['Boulder', '7a/+', ['7a', '7a+'], ['7b']],
    ['Boulder', '7b+', ['7b+'], ['7b']],
  ]) {
    const climb = { type, grade, filters: gradeFilters(grade), search: grade.toLowerCase() }
    for (const q of yes) assert.ok(searchTest(q)(climb), grade + ' matches ' + q)
    for (const q of no) assert.ok(!searchTest(q)(climb), grade + ' excludes ' + q)
  }
})
