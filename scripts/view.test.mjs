import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { climbs, difficulty, mapRegion, portfolios } from '../src/catalog.ts'
import { channelFor, channels, untracked } from '../src/channels.ts'
import { added } from '../src/news.ts'
import {
  arrange,
  awayLabel,
  clusters,
  nearestOrder,
  distance,
  distanceLabel,
  nearby,
  legLabel,
  parkingNear,
  planWalk,
  unplaced,
  isAdrift,
  walkingOrder,
  waysOf,
} from '../src/geo.ts'
import {
  blank,
  cutShort,
  extendGrade,
  filterClimbs,
  gradeLabel,
  gradeOrder,
  matchesGrade,
  readView,
  fold,
  scopeItems,
  savedMatch,
  scopeOf,
  seal,
  searchTest,
  sorts,
  suggest,
  rankText,
  nameRank,
  walking,
  writeView,
} from '../src/view.ts'
import { pinSize } from '../src/mapGeometry.ts'
import { gains, joinMarks, joinNotes, noMarks, takeBack } from '../src/marks.ts'
import { toggleSaved, writeNote } from '../src/marks.ts'
import { european } from '../src/grades.ts'
import routes from '../src/routes.json' with { type: 'json' }
import { gpx } from '../src/share.ts'
import { marksFrom, readExport, unfilmed } from '../src/ticks.ts'
import { trailFinder, trailsOf } from '../src/trails.ts'
import { spreadsheet } from '../src/sheet.ts'
import { seasonName, years } from '../src/season.ts'
import { heightLabel, heightOf, sharedHeight, warmth } from '../src/heights.ts'
import heights from '../src/heights.json' with { type: 'json' }
import { daylight, sunTimes } from '../src/sun.ts'
import {
  amount,
  dayName,
  fromToday,
  inUnits,
  readForecast,
  sky,
  soaked,
  weekend,
  weekendChance,
  weekendRain,
  weekendTitle,
} from '../src/forecast.ts'

const jared = portfolios.jaredsartini
const names = (list) => list.map((c) => c.id).sort()
const order = (list, sort) => [...list].sort(sorts[sort])

test('seasons run through the new year and leave out hot, cold and wet months', () => {
  const year = (high, wet = Array(12).fill(10)) => ({ elevation: 0, high, wet })
  const desert = [60, 64, 70, 77, 86, 96, 101, 99, 92, 78, 66, 58]
  assert.equal(seasonName(year(desert)), 'Oct–Apr')
  assert.equal(seasonName(year([38, 40, 43, 52, 58, 71, 75, 73, 67, 58, 47, 40])), 'Apr–Oct')
  assert.equal(seasonName(year([40, 45, 55, 65, 75, 85, 88, 86, 78, 66, 47, 41])), 'Mar–May and Sep–Oct')
  assert.equal(seasonName(year(Array(12).fill(65))), 'All year')
  assert.equal(seasonName(year(Array(12).fill(90))), '')
  const rain = [60, 55, 50, 48, 30, 20, 12, 12, 25, 50, 62, 60]
  assert.equal(seasonName(year(Array(12).fill(65), rain)), 'May–Sep')
  // A single good month says more about the limits than about the place.
  assert.equal(seasonName(year([60, ...Array(11).fill(85)])), '')
})
test('a stored forecast starts from today, after the rain of three days', () => {
  const dates = ['27', '28', '29', '30', '31'].map((d) => '2026-12-' + d).concat('2027-01-01')
  const days = dates.map((date, i) => ({
    date,
    code: 0,
    high: 60,
    low: 40,
    rain: 0,
    wind: 3,
    fell: 2 ** i,
  }))
  const places = { Nevada: { offset: -8 * 3600, days }, Portugal: { offset: 0, days } }
  // Late on December 30 in Nevada, which is already the 31st in Portugal.
  const { forecasts, fell } = fromToday(places, Date.parse('2026-12-31T05:00Z'))
  assert.deepEqual(forecasts, { Nevada: days.slice(3), Portugal: days.slice(4) })
  assert.equal(dayName(forecasts.Nevada, days[3]), 'Today')
  assert.deepEqual(fell, { Nevada: 1 + 2 + 4, Portugal: 2 + 4 + 8 })
  // Node reports an American locale, so these are inches.
  assert.deepEqual([0, 0.03, 0.04].map(soaked), [false, false, true])
  assert.deepEqual([0.04, 1.26].map(amount), ['0.1 in', '1.3 in'])
})

test('a saved forecast reads the same in other units', () => {
  const day = { date: '2026-12-18', code: 61, high: 50, low: 32, rain: 80, fell: 0.5, wind: 10 }
  const american = { celsius: false, metric: false }
  const metric = { celsius: true, metric: true }
  const shown = (to) => inUnits({ Bishop: { offset: 0, days: [day] } }, american, to).Bishop.days[0]
  assert.deepEqual(shown(metric), { ...day, high: 10, low: 0, fell: 12.7, wind: 16 })
  // Britain: rain in millimeters beside °C, and wind in miles.
  assert.deepEqual(shown({ celsius: true, metric: false }), { ...day, high: 10, low: 0, fell: 12.7 })
  assert.deepEqual(shown(american), day)
})

test('routes and boulders sort on one difficulty scale', () => {
  const rising = ['5.4', '5.9', 'V0', 'V1-2', 'V2', 'V3-', 'V3', 'V3+', 'V3/4', 'V4', 'V5', 'V10']
  assert.deepEqual(
    rising.map(difficulty),
    rising.map(difficulty).sort((a, b) => a - b),
  )
  assert.ok(difficulty('5.10a/b') < difficulty('5.10b/c'))
  assert.ok(difficulty('5.12a') > difficulty('5.11c'))
  assert.equal(difficulty(''), null)
  assert.equal(difficulty('V-Blue'), null)
  for (const list of [climbs, jared]) {
    const top = Math.max(...list.map((c) => c.difficulty ?? -1))
    assert.equal(order(list, 'Hardest')[0].difficulty, top)
  }
})
test('climbs without a difficulty come last in both directions', () => {
  for (const sort of ['Hardest', 'Easiest']) {
    const list = order(jared, sort).map((c) => c.difficulty === null)
    assert.ok(list.indexOf(true) > 0)
    assert.equal(list.lastIndexOf(false), list.indexOf(true) - 1, sort)
  }
})
test('two grade choices make a range and a third starts over', () => {
  assert.equal(extendGrade('', 'V3'), 'V3')
  assert.equal(extendGrade('V5', 'V3'), 'V3-V5')
  assert.equal(extendGrade('V2', 'V-Easy'), 'V-Easy-V2')
  assert.equal(extendGrade('V3-V5', 'V7'), 'V7')
  assert.equal(extendGrade('V3', 'V3'), '')
  assert.equal(extendGrade('V3', '5.9'), '5.9')
  assert.equal(extendGrade('Ungraded', 'V4'), 'V4')
  assert.equal(gradeLabel('V-Easy-V2'), 'V-Easy–V2')
  assert.equal(gradeLabel('V-Blue'), 'V-Blue')
  const range = filterClimbs(climbs, { ...blank, grade: 'V3-V5' })
  const each = ['V3', 'V4', 'V5'].flatMap((grade) => filterClimbs(climbs, { ...blank, grade }))
  assert.deepEqual(names(range), names(new Set(each).values().toArray()))
  assert.ok(filterClimbs(climbs, { ...blank, grade: 'V-Easy-V0' }).length >= 6)
  assert.deepEqual(gradeOrder(climbs).slice(0, 3), ['V-Easy', 'V0', 'V1'])
})
test('a search finds a climb in the words that people use for it', () => {
  const all = Object.values(portfolios).flat()
  const found = (q) => all.filter(searchTest(q))
  const named = (q, name) =>
    assert.ok(
      found(q).some((c) => c.name.includes(name)),
      q,
    )
  // As in the title of a video, with "The" where there is none, and other words for a sit start.
  named('iron man (v4)', 'Iron Man')
  named('The Visor', 'Visor')
  named('flyboy sit start', 'Flyboy')
  named('perception deceptio/capstone', 'Perception Deception')
  named('false blockhead sds', 'False Blockhead')
  for (const [one, other] of [
    ['the buttermilks', 'buttermilks'],
    ['mt rubidoux', 'mount rubidoux'],
    ['mount baldy', 'mt. baldy'],
    ['j-tree', 'joshua tree'],
    ['lcc', 'little cottonwood canyon'],
    ['druids', 'druid stones'],
  ]) {
    assert.ok(found(one).length, one)
    assert.equal(found(one).length, found(other).length, one)
  }
  // However a name is spaced, it finds every channel's video of the climb.
  for (const [one, other] of [
    ['swingdance', 'swing dance'],
    ['crack-o-pop', 'crack o pop'],
  ]) {
    const spaced = found(other).filter((c) => c.name.toLowerCase().startsWith(other))
    assert.ok(spaced.length > 1, other)
    assert.ok(
      spaced.every((c) => found(one).includes(c)),
      one,
    )
  }
  // So does the name of a place, even where a climb has the same name.
  for (const [one, other] of [
    ['blackmountain', 'Black Mountain'],
    ['stoney-point', 'Stoney Point'],
    ['happyboulders', 'Happy Boulders'],
  ])
    for (const c of all.filter((c) => c.area === other || c.sector === other))
      assert.ok(searchTest(one)(c), one + ': ' + c.name)
  // "The" alone is still a word, and grades still mean grades.
  assert.ok(found('the').length)
  assert.ok(found('the v3').every((c) => c.filters.includes('V3')))
})
test('the climb whose name was typed comes first, with its area or without', () => {
  const rank = (name, q) => nameRank(rankText(name), rankText(q))
  assert.equal(rank('The Mandala', 'mandala'), 0)
  assert.equal(rank('Iron Man (stand)', 'iron man stand'), 0)
  assert.ok(rank('Swing Dance', 'swing dance tramway') < rank('Swing Dance Left', 'swing dance tramway'))
  assert.ok(rank('NRA', 'nra black mountain') < rank('Black NRA Arete', 'nra black mountain'))
  assert.equal(rank('', 'bishop'), 3)
})
test('a suggested spelling holds for the search as a whole', () => {
  const all = Object.values(portfolios).flat()
  for (const [typed, name] of [
    ['humping the walrus', 'walrus'],
    ['yaba daba dont', 'yabba dabba dont'],
    ['soulslinger', 'soul slinger'],
    ['midnight lightening', 'midnight lightning'],
    ['stone of cld fire', 'stone of cold fire'],
    ['leap off logic', 'leap logic'],
    ['sharrp-verse', 'sharp verse'],
    ['gatorade in aa wine glass', 'gatorade in wine glass'],
    ['perception decepton/capstone', 'perception deception capstone'],
  ]) {
    const fixed = suggest(typed, all)
    assert.ok(fixed.includes(name), typed + ' → ' + fixed)
    assert.ok(all.some(searchTest(fixed)), fixed)
  }
  // A short word alone could be anything.
  assert.equal(suggest('xzq', all), '')
  assert.equal(suggest('xzq v4', all), '')
  // A number says which one it is, so it is never left out.
  assert.equal(suggest('site 588 slab', all), '')
  // Nothing to fix is no reason to suggest the same again.
  assert.equal(suggest('the mandala', all), '')
})
test('search reads grades as grades and suggests a spelling', () => {
  const entry = (grade, search) => ({ filters: [grade], search })
  assert.ok(searchTest('v1')(entry('V1', 'slab v1 bishop')))
  assert.ok(!searchTest('v1')(entry('V10', 'roof v10 bishop')))
  assert.ok(searchTest('v3-5 bishop')(entry('V4', 'face v4 bishop')))
  // Ranges the way people type them, and the words around a place.
  for (const q of ['v3 - v5', 'v3 to v5', 'V3 – 5', 'v3 to 5 bishop', 'v4 near bishop']) {
    assert.ok(searchTest(q)(entry('V4', 'face v4 bishop')), q)
    assert.ok(!searchTest(q)(entry('V6', 'face v6 bishop')), q)
  }
  for (const q of ['vb', 'vb-1', 'VB to v1']) assert.ok(searchTest(q)(entry('V-Easy', 'slab')), q)
  assert.ok(!searchTest('vb')(entry('V1', 'slab v1')))
  assert.ok(!searchTest('near')(entry('V4', 'face v4 bishop')))
  // Rows say "Joshua Tree, CA", so commas come along, and a thumb can slip on the space bar.
  for (const q of ['bishop, v4', 'V4, Bishop', 'bishop;v4', 'v 4 bishop', 'Bishop , V 3-5'])
    assert.ok(searchTest(q)(entry('V4', 'face v4 bishop')), q)
  assert.ok(!searchTest('v 5')(entry('5.8+', 'route 5.8+ v gully 5')))
  for (const grade of ['V4', 'V5', 'V12']) assert.ok(searchTest('v4+')(entry(grade, 'slab')), grade)
  assert.ok(!searchTest('v4+')(entry('V3', 'slab v4+')))
  // A place typed as one word needs no suggestion.
  const there = portfolios.jaredsartini.filter(searchTest('redrock v3'))
  assert.ok(there.length)
  assert.deepEqual(there, portfolios.jaredsartini.filter(searchTest('red rock v3')))
  assert.equal(suggest('ironman', portfolios.jaredsartini), 'iron man')
  assert.equal(suggest('huntsmen grafiti', climbs), 'huntsman graffiti')
  assert.equal(suggest('bihsop', climbs), 'bishop')
  assert.equal(suggest('xqzjwv', climbs), '')
  assert.equal(suggest('bishop', climbs), '')
  // Ratings aren't searched, and “start” is no better.
  assert.equal(suggest('3 stars', portfolios.jaredsartini), '')
})
test('views survive a trip through the address', () => {
  const map = { kind: 'map', label: 'Map view', box: [-118.5, 37.2, -118.1, 37.5] }
  const boulder = clusters(climbs, 13).find((p) => p.items.length > 1 && p.label !== p.items[0].area)
  const spot = scopeOf(boulder.label, boulder.items, climbs, 13)
  assert.equal(spot.kind, 'spot')
  const shared = [climbs[3].id, climbs[1].id]
  for (const patch of [
    {},
    { page: 'Areas', grade: 'V3-V5' },
    { q: 'black dot', rating: 3, type: 'Boulder', sort: 'Hardest' },
    { grade: 'V-Easy-V2', scope: { kind: 'area', label: "Moe's Valley" } },
    { scope: map },
    { scope: { kind: 'place', label: 'SoCal', level: 5 } },
    { scope: spot },
    { scope: { kind: 'climb', label: climbs[0].name, id: climbs[0].id } },
    { page: 'Saved', list: shared },
  ]) {
    const view = { ...blank, ...patch }
    assert.deepEqual(readView(writeView(view, ''), '', climbs), view)
  }
  assert.equal(readView('?rating=unrated', '', jared).rating, null)
  assert.equal(readView('?area=moes-valley', '', climbs).scope.label, "Moe's Valley")
  assert.equal(readView('', '#compare/abc', climbs).page, 'Compare')
  assert.equal(writeView(blank, '?channel=jaredsartini&q=old'), '?channel=jaredsartini')
})
test('a shared day survives changing sort, while sorting an ordinary list keeps it a list', () => {
  const ids = climbs.slice(0, 4).map((c) => c.id)
  const legacy = '?page=saved&sort=Walking+order&list=' + ids.join('.')
  const plan = readView(legacy, '', climbs)
  assert.equal(plan.plan, true)
  assert.equal(writeView(plan, ''), legacy)
  for (const sort of ['Hardest', blank.sort, walking]) {
    const sorted = { ...plan, sort, grade: 'V4' }
    const url = writeView(sorted, legacy)
    assert.deepEqual(readView(url, '', climbs), sorted)
    assert.equal(writeView(blank, url), '')
    const list = { ...blank, page: 'Saved', list: ids, sort }
    assert.deepEqual(readView(writeView(list, url), '', climbs), list)
  }
  assert.deepEqual(readView('?plan=1&list=missing', '', climbs), blank)
})

test('a list too long for a server stays out of what it sees', () => {
  const list = jared.slice(0, 900).map((c) => c.id)
  const view = { ...blank, page: 'Saved', list }
  const address = new URL('https://example.com/' + fold(writeView(view, '?channel=jaredsartini')))
  assert.ok((address.pathname + address.search).length < 200)
  assert.deepEqual(readView(address.search, address.hash, jared), view)
  assert.equal(fold('?list=a.b'), '?list=a.b')
})
test('an address with unknown values falls back to the whole catalog', () => {
  assert.equal(readView('?map=37.2,-118.5,37.5,-118.1', '', climbs).scope, null)
  assert.equal(readView('?page=areas&sort=Most+saved', '', climbs).sort, 'Most saved')
  // Sorts and filters that older versions offered fall back quietly, or to what replaced them.
  assert.equal(readView('?page=areas&sort=Most+to+do', '', climbs).sort, 'Most saved')
  assert.equal(readView('?page=saved&sort=Last+sent&show=sent', '', climbs).sort, blank.sort)
  const query = '?page=nope&grade=V99x&rating=9&type=Ice&sort=Best&area=Nowhere&map=1,2,x,4&list=bad'
  assert.deepEqual(readView(query, '', climbs), blank)
  // Two channels give no stars, so there is nothing for a rating to choose.
  assert.equal(readView('?rating=3', '', climbs).rating, 3)
  // A route grade stays after a switch to a channel without routes, which says that nothing matches.
  for (const grade of ['5.10a', '5.9', '5.10b/c', 'V17'])
    assert.equal(readView('?grade=' + grade, '', climbs).grade, grade)
  for (const grade of ['5.', '5.10z', 'nonsense'])
    assert.equal(readView('?grade=' + grade, '', climbs).grade, '')
  assert.equal(readView('?rating=3', '', portfolios.boulderinggems).rating, -1)
})
test('a pin scopes to its whole place even when chosen through a filter', () => {
  for (const list of [climbs, jared])
    for (const zoom of [3, 4.6, 6, 7.2, 9, 11, 13, 16]) {
      const pins = clusters(list, zoom)
      for (const pin of pins) {
        if (pin.items.length < 2) continue
        const scope = scopeOf(pin.label, pin.items, list, zoom)
        const found = new Set(names(scopeItems(scope, list)))
        assert.ok(
          pin.items.every((c) => found.has(c.id)),
          pin.label + ' at ' + zoom,
        )
        const { scope: restored } = readView(writeView({ ...blank, scope }, ''), '', list)
        assert.deepEqual(names(scopeItems(restored, list)), [...found], pin.label + ' at ' + zoom)
      }
    }
  const classics = climbs.filter((c) => c.rating === 4)
  const bishop = clusters(classics, 9).find((p) => p.label === 'Bishop')
  const scope = scopeOf(bishop.label, bishop.items, classics, 9)
  assert.ok(scopeItems(scope, climbs).length > bishop.items.length)
})
test('pins name the boulder or sector that their climbs share', () => {
  const at = (name, crag, sector) => ({
    ...climbs[0],
    name,
    crag,
    sector,
    area: 'Tramway',
    point: [-116.63, 33.81],
  })
  const label = (...items) => clusters(items, 13)[0].label
  const beach = at('One', 'Wave', 'The Beach')
  assert.equal(label(beach), 'One')
  assert.equal(label(beach, at('Two', 'Wave', 'The Beach')), 'Wave')
  assert.equal(label(beach, at('Two', 'Pier', 'The Beach')), 'The Beach')
  assert.equal(label(beach, at('Two', '', 'The Beach'), at('Three', '', '')), 'The Beach')
  // An even split, or one known sector among many climbs, is not enough to name the pin.
  assert.equal(label(beach, at('Two', '', 'Long Valley')), 'Tramway')
  assert.equal(label(beach, ...['Two', 'Three', 'Four'].map((n) => at(n, '', ''))), 'Tramway')
  // Far enough apart for two pins, so the area's name would say nothing on either.
  const far = { ...at('Far', '', 'Flash Gordon Area'), point: [-116.6, 33.81] }
  assert.equal(
    label(beach, at('Two', '', 'Long Valley'), at('Three', '', 'The Beach'), far),
    'The Beach',
  )
  assert.equal(label(beach, at('Two', '', 'Long Valley'), far), 'The Beach +1')
  const labels = clusters(jared, 13).map((p) => p.label)
  assert.ok(labels.includes('Undiscovered Country'))
  // Two pins of one sector take the names of their boulders.
  const tut = [
    at('One', 'Tut', 'The Beach'),
    at('Two', 'Tut', 'The Beach'),
    at('Three', 'Wave', 'The Beach'),
  ]
  const hero = ['Hero', 'Roof'].map((crag) => ({
    ...at(crag, crag, 'The Beach'),
    point: [-116.6, 33.81],
  }))
  assert.deepEqual(
    clusters([...tut, ...hero], 13).map((p) => p.label),
    ['Tut +1', 'Hero +1'],
  )
})
test('one area splits into its sectors, apart from climbs without an exact spot', () => {
  for (const area of ['Joshua Tree', 'Idyllwild', 'Bishop']) {
    const list = jared.filter((c) => c.area === area && c.point)
    const pins = clusters(list, 9.8)
    assert.ok(pins.length >= 4, area)
    const vague = pins.filter((p) => p.items.some(isAdrift))
    assert.equal(vague.length, 1, area)
    assert.equal(vague[0].label, unplaced)
    assert.deepEqual(names(vague[0].items), names(list.filter(isAdrift)))
    // Choosing either kind of pin lists its own climbs only.
    for (const pin of pins.filter((p) => p.items.length > 1)) {
      const found = scopeItems(scopeOf(pin.label, pin.items, list, 9.8), jared)
      assert.ok(
        found.every((c) => isAdrift(c) === (pin === vague[0])),
        pin.label,
      )
    }
    assert.equal(clusters(jared, 9.8).filter((p) => p.label === area).length, 1)
  }
})
test('a pin beside others of its area does not just repeat the name of the area', () => {
  for (const { key } of channels)
    for (const [area, list] of Map.groupBy(
      portfolios[key].filter((c) => c.point),
      (c) => c.area,
    ))
      for (const zoom of [10, 12, 13, 14]) {
        const pins = clusters(list, zoom).filter((p) => p.items.length > 1)
        if (pins.length < 2) continue
        for (const { label, items } of pins)
          if (label === area)
            // Unless hardly any of its climbs have a boulder or sector on record.
            assert.ok(
              items.filter((c) => c.sector || c.crag).length * 3 < items.length,
              key + ' ' + area,
            )
      }
  const gems = portfolios.boulderinggems.filter((c) => c.area === 'Idyllwild')
  assert.ok(clusters(gems, 13).some((p) => p.label === 'Willow Creek Trail'))
})
test('climbs known to be in a far part share its pin and are listed with it', () => {
  const gems = portfolios.boulderinggems.filter((c) => c.area === 'Idyllwild')
  const there = gems.filter((c) => c.around === 'Laws Caramba Trail')
  assert.ok(there.length > 10)
  for (const zoom of [10, 12, 14, 16]) {
    const pins = clusters(gems, zoom)
    const pin = pins.find((p) => p.items.includes(there[0]))
    assert.ok(there.every((c) => pin.items.includes(c)))
    assert.ok(distance(pin.point, there[0].point) < 2500, pin.label)
    // A pin that says nothing of its climbs' true position has a dashed ring.
    assert.equal(
      pin.vague,
      pin.items.every((c) => !c.precise),
    )
    for (const { label, items } of pins) {
      const found = scopeItems(scopeOf(label, items, gems, zoom), gems)
      assert.ok(
        items.every((c) => found.includes(c)),
        label,
      )
      assert.ok(
        found.every((c) => isAdrift(c) === isAdrift(items[0])),
        label,
      )
    }
  }
  // With no room for both, it joins its neighbor. The pin for the rest of the area never does.
  const crowd = [
    pins(there, 'Laws'),
    pins(
      gems.filter((c) => c.precise),
      'Peak',
    ),
  ]
  const tight = { width: 120, height: 120 }
  const joined = arrange(
    crowd,
    () => ({ x: 60, y: 60 }),
    11,
    true,
    () => 60,
    [],
    tight,
  )
  assert.equal(joined.length, 1)
  assert.equal(joined[0].items.length, crowd[0].items.length + crowd[1].items.length)
  function pins(items, label) {
    return { label, items, point: [0, 0], vague: items.every((c) => !c.precise) }
  }
})
test('crowded pins move to the nearest free spot', () => {
  const pin = (name, count) => ({
    label: name,
    items: Array(count).fill(climbs[0]),
    point: [0, 0],
    vague: false,
  })
  const at = { few: { x: 190, y: 200 }, many: { x: 200, y: 200 }, apart: { x: 600, y: 200 } }
  const list = [pin('few', 2), pin('many', 9), pin('apart', 1)]
  const placed = arrange(
    list.map((p) => ({ ...p, point: p.label })),
    (label) => at[label],
    12,
    false,
    () => 32,
  )
  const find = (label) => placed.find((p) => p.label === label)
  for (const label of ['many', 'apart'])
    assert.deepEqual([find(label).left, find(label).top], [at[label].x, at[label].y])
  // Left, away from its neighbor, instead of around it.
  const few = find('few')
  assert.deepEqual([few.top, few.left < 190, 190 - few.left < 110], [200, true, true])
})
test('a crowded pin stays on the map while there is room', () => {
  const pins = [5, 1].map((count, i) => ({
    label: String(i),
    items: Array(count).fill(climbs.find((c) => c.precise)),
    point: [200, 60 - i * 20],
  }))
  const place = (frame) =>
    arrange(
      pins,
      ([x, y]) => ({ x, y }),
      5,
      true,
      () => 60,
      [{ left: 0, right: 400, top: 130, bottom: 170 }],
      frame,
    )[1]
  const size = { width: 400, height: 400 }
  const { left, top } = place(size)
  assert.ok(left >= 39 && left <= 361 && top >= 27 && top <= 352, left + ', ' + top)
  // With no room left on the map, the other pin takes it in.
  assert.equal(place({ width: 205, height: 80 }), undefined)
})
/** Lays out pins at [x, y] on a phone's map, 400 by 400 unless it says otherwise. */
const layOut = (pins, { zoom = 5, controls = [], size = { width: 400, height: 400 }, apart } = {}) =>
  arrange(
    pins,
    ([x, y]) => ({ x, y }),
    zoom,
    true,
    () => 60,
    controls,
    size,
    apart,
  )
const pinAt = (label, count, x, y, rest) => ({
  label,
  items: Array.from({ length: count }, (_, i) => ({
    ...climbs[0],
    id: label + i,
    area: label,
    point: [x, y],
  })),
  point: [x, y],
  vague: false,
  ...rest,
})
test('a pin without room near its place joins its nearest neighbor', () => {
  // Room for one row of pins only.
  const size = { width: 200, height: 80 }
  const pins = [
    pinAt('West', 9, 50, 40),
    pinAt('East', 5, 130, 40),
    pinAt('Far East +2', 2, 150, 40),
    pinAt('Next', 1, 155, 40),
  ]
  const [west, east, ...none] = layOut(pins, { size })
  assert.deepEqual(none, [])
  assert.equal(west.label, 'West')
  // Two pins and the two that one of them covers already.
  assert.equal(east.label, 'East +4')
  assert.equal(east.items.length, 8)
  assert.deepEqual(
    east.parts.map((p) => p.label),
    ['East', 'Far East +2', 'Next'],
  )
  assert.ok(Math.abs(east.x - (130 * 5 + 150 * 2 + 155) / 8) < 1e-9)
  // The same places further apart have room for all.
  const closer = pins.map((p) => pinAt(p.label, p.items.length, p.point[0] * 4, 40))
  assert.equal(layOut(closer, { size: { width: 800, height: 400 } }).length, 4)
})
test('pins join only where a tap can separate them, and never with climbs that have no exact spot', () => {
  const size = { width: 100, height: 80 }
  const pins = [pinAt('One', 3, 40, 40), pinAt('Two', 2, 60, 40)]
  assert.equal(layOut(pins, { size }).length, 1)
  for (const options of [{ zoom: 18 }, { apart: true }])
    assert.equal(layOut(pins, { size, ...options }).length, 2)
  const vague = layOut(
    [pins[0], { ...pins[1], label: unplaced, vague: true, items: [jared.find(isAdrift)] }],
    { size },
  )
  assert.deepEqual(
    vague.map((p) => p.label),
    ['One', unplaced],
  )
})
test('a larger pin makes a little way for one that would have to go far', () => {
  // The largest is in the way below, the next above and buttons on either side.
  const controls = [
    { left: 0, right: 130, top: 60, bottom: 400 },
    { left: 250, right: 400, top: 60, bottom: 400 },
  ]
  const pins = [pinAt('Large', 9, 170, 228), pinAt('Middle', 5, 205, 90), pinAt('Small', 2, 205, 160)]
  const placed = layOut(pins, { controls })
  assert.equal(placed.length, 3)
  for (const p of placed) assert.ok(Math.hypot(p.left - p.x, p.top - p.y) < 45, p.label)
})
test('a pin for a place past the edge takes only room that is left', () => {
  const pins = [pinAt('Here', 1, 370, 200), pinAt('Past', 9, 410, 200), pinAt('Below', 4, 200, 410)]
  const placed = layOut(pins)
  assert.deepEqual(
    placed.map((p) => [p.label, p.top]),
    [
      ['Here', 200],
      ['Below', 410],
    ],
  )
})
test('every channel starts with calm pins on a phone that cover all the climbs on its map', () => {
  // The visible map and its buttons at each size, with the credits closed and open.
  const button = (left, top, right, bottom) => ({
    left: left - 4,
    top: top - 4,
    right: right + 4,
    bottom: bottom + 4,
  })
  for (const [width, height, short] of [
    [320, 184, true],
    [360, 286],
    [390, 364],
    [412, 398],
  ])
    for (const credits of [false, true])
      for (const [channel, list] of Object.entries(portfolios)) {
        const beta = channel === 'betabyj'
        const controls = [button(12, 12, 133, 56), button(width - 56, 12, width - 12, 56)]
        if (!short)
          controls.push(
            button(width - 108, height - 160, width - 12, height - 64),
            button(12, height - 106 * (credits ? 1 : 0.56), 114, height - 12),
          )
        controls.push(button(width - (credits ? 155 : 46), height - 24, width - 10, height))
        const scale = Math.max(
          4,
          Math.log2(Math.min((height + 20) / 14.6, width / (beta ? 12.5 : 15.2))),
        )
        const world = 512 * 2 ** scale
        const flat = ([lng, lat]) => [
          (lng / 360) * world,
          (-Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / 2 / Math.PI) * world,
        ]
        const center = flat(beta ? [-116.08, 35.1] : [-115.8, 35.95])
        const project = (point) => {
          const [x, y] = flat(point)
          return { x: x - center[0] + width / 2, y: y - center[1] + (height + 20) / 2 }
        }
        const visible = ({ point }) => {
          const { x, y } = project(point)
          return x > 0 && x < width && y > 0 && y < height
        }
        const measure = (label) => label.length * 6.6
        const groups = clusters(list, scale)
        const size = { width, height }
        const pins = arrange(groups, project, scale, true, measure, controls, size).filter(visible)
        const where = [channel, width, credits].join(' ')
        const ids = (some) => some.flatMap((p) => p.items.map((c) => c.id)).sort()
        assert.deepEqual(ids(pins), ids(groups.filter(visible)), where)
        const boxes = pins.map((pin) => {
          const { half, above, below } = pinSize(measure(pin.label), true)
          const { left, top } = pin
          return { left: left - half, right: left + half, top: top - above, bottom: top + below, pin }
        })
        for (const [i, a] of boxes.entries()) {
          const { label, x, y, left, top } = a.pin
          assert.ok(Math.hypot(left - x, top - y) <= 85, where + ' ' + label + ' is far from its place')
          const shown = a.left >= 0 && a.right <= width && a.top >= 0 && a.bottom <= height
          assert.ok(shown, where + ' ' + label + ' is cut off')
          for (const b of [...boxes.slice(i + 1), ...controls])
            assert.ok(
              a.left >= b.right - 1e-6 ||
                a.right <= b.left + 1e-6 ||
                a.top >= b.bottom - 1e-6 ||
                a.bottom <= b.top + 1e-6,
              where + ' ' + label + ' is covered',
            )
        }
      }
})
test('distances and nearby climbs use verified points only', () => {
  const bishop = [-118.39, 37.36]
  const vegas = [-115.14, 36.17]
  assert.ok(Math.abs(distance(bishop, vegas) / 1000 - 318) < 5)
  assert.equal(distanceLabel(16093.44), '10 mi')
  assert.equal(distanceLabel(1500, true), '1.5 km')
  assert.equal(distanceLabel(130, true), '150 m')
  assert.equal(distanceLabel(980, true), '1.0 km')
  assert.equal(distanceLabel(20), 'Within 500 ft')
  for (const c of jared) {
    const near = nearby(c, jared)
    if (!c.precise) assert.deepEqual(near, [])
    for (const { climb, meters } of near) {
      assert.ok(climb.precise && climb.area === c.area && climb.videoId !== c.videoId && meters < 800)
    }
  }
  assert.ok(jared.filter((c) => nearby(c, jared).length).length > 300)
})
test('parking is offered close to climbs with an exact spot only', () => {
  const groundwater = jared.find((c) => c.name === 'Groundwater')
  assert.equal(parkingNear(groundwater).name, 'Happy Boulders Parking Lot')
  const found = [...climbs, ...jared].filter(parkingNear)
  assert.ok(found.length > 900, String(found.length))
  assert.ok(found.every((c) => c.precise && parkingNear(c).meters < 5000))
  // The tramway goes on from its parking to the top, where the walk begins.
  const { at, park } = parkingNear(jared.find((c) => c.area === 'Tramway' && c.precise))
  assert.ok(distance(at, park) > 3000)
})
test('a note saves its climb, can be searched and survives taking the climb off the list', () => {
  const [a, b] = climbs.map((c) => c.id)
  let marks = writeNote(toggleSaved(noMarks, b), a, 'Left heel, then Ünder-cling')
  assert.deepEqual(marks.saved, [b, a])
  const saved = { ...blank, page: 'Saved', q: '' }
  assert.deepEqual(filterClimbs(climbs, { ...saved, q: 'under-cling heel' }, marks), [climbs[0]])
  // Notes are private to the saved list, so they never change what Explore finds.
  assert.deepEqual(filterClimbs(climbs, { ...saved, page: 'Explore', q: 'ünder-cling heel' }, marks), [])
  marks = toggleSaved(marks, a)
  assert.deepEqual(marks.saved, [b])
  assert.ok(marks.notes[a])
  assert.deepEqual(writeNote(marks, a, '  \n'), { ...noMarks, saved: [b] })
})
test('notes travel after the # and never replace ones written here', () => {
  const [a, b, c] = climbs.map((climb) => climb.id)
  const notes = { [a]: 'Pads: 2 & a spotter\n50% luck #1', [c]: 'Not on the list' }
  const address = fold(writeView({ ...blank, page: 'Saved', list: [a, b], notes }, ''))
  const [query, hash] = address.split('#')
  assert.ok(query.includes(a) && !/note|spotter/.test(query))
  const back = readView(query, '#' + hash, climbs)
  assert.deepEqual([back.list, back.notes], [[a, b], { [a]: notes[a] }])
  assert.deepEqual(readView('', '#' + hash, climbs).notes, {})

  assert.deepEqual(joinNotes({ [a]: 'Mine' }, { [a]: 'Theirs', [b]: 'New' }), {
    [a]: 'Mine\nTheirs',
    [b]: 'New',
  })
  // Opening the same link twice adds nothing.
  assert.deepEqual(joinNotes({ [a]: 'Mine\nTheirs' }, { [a]: 'Theirs' }), { [a]: 'Mine\nTheirs' })
  assert.deepEqual(joinNotes({ [a]: 'Start' }, { [a]: 'Start left' }), { [a]: 'Start left' })
})
test('a Mountain Project file saves every climb in it, with its notes in order', () => {
  const [a, b, c] = climbs.filter((climb) => climb.guide.includes('/route/'))
  const head =
    'Date,Route,Rating,Notes,URL,Pitches,Location,"Avg Stars","Your Stars",Style,"Lead Style","Route Type"'
  const line = (climb, day, style, lead = '', note = '') =>
    `${day},"${climb.name}",V4,${note},${climb.guide},1,"California > Here",3.1,-1,${style},${lead},Boulder`
  const file = [
    head,
    line(a, '2024-03-02', 'Send', '', '"Second go\r\nCold, ""crisp"""'),
    line(a, '2022-01-05', 'Attempt'),
    line(a, '2023-02-01', 'Flash', '', 'Left foot first'),
    line(b, '2024-03-02', 'Attempt'),
    line(c, '2024-03-02', 'Lead', 'Fell/Hung'),
    '2024-01-01,Elsewhere,V1,,https://www.mountainproject.com/route/1/elsewhere,1,X,3,-1,Send,,Boulder',
    '',
  ].join('\r\n')
  const ticks = readExport('﻿' + file)
  assert.equal(ticks.length, 6)
  const marks = marksFrom(ticks, climbs, noMarks)
  assert.deepEqual(marks, {
    saved: [a.id, b.id, c.id],
    notes: { [a.id]: 'Left foot first\nSecond go\r\nCold, "crisp"' },
  })
  assert.equal(gains(noMarks, joinMarks(noMarks, marks)), '3 saved, 1 note')
  assert.equal(gains(marks, joinMarks(marks, marks)), '')
  // A to-do list has no days or styles.
  const todo = readExport(`Route,Location,URL\n${a.name},Here,${a.guide}\n`)
  assert.deepEqual(marksFrom(todo, climbs, noMarks), { ...noMarks, saved: [a.id] })
  for (const other of ['', 'Name,Grade\nShark,V1', '"URL', 'PK\u0003\u0004"""",,,\n"']) {
    assert.equal(readExport(other), null)
  }
})
test('a page on Mountain Project shared by several climbs saves the one it names', () => {
  const list = portfolios.jaredsartini
  const tick = (name, climb) => ({
    ...{ name, day: '2024-03-02', note: '' },
    route: String(routes[climb.id] ?? climb.guide.match(/route\/(\d+)/)?.[1]),
  })
  const named = (name) => list.find((c) => c.name === name)
  const [posse, right] = [named('Posse'), named('Posse Right')]
  assert.deepEqual(marksFrom([tick('Posse', posse)], list, noMarks).saved, [posse.id])
  assert.deepEqual(marksFrom([tick('Posse Right', right)], list, noMarks).saved.length, 1)
  // Two videos of one climb count once, on the one already saved.
  const arch = named('Fallen Arch')
  const angle = named('Fallen Arch (alt. angle)')
  assert.deepEqual(marksFrom([tick('Fallen Arch', arch)], list, noMarks).saved, [arch.id])
  const own = { ...noMarks, saved: [angle.id] }
  assert.deepEqual(marksFrom([tick('Fallen Arch', arch)], list, own).saved, [angle.id])
  // Two finishes share this page, and the tick doesn't say which was climbed.
  const demon = named('Checkered Demon Crack Finish')
  assert.deepEqual(marksFrom([tick('Checkered Demon', demon)], list, noMarks).saved, [])
})
test('route numbers belong to climbs that link to OpenBeta', () => {
  const all = Object.values(portfolios).flat()
  const linked = new Set(all.filter((c) => c.guide.includes('openbeta.io')).map((c) => c.id))
  assert.ok(Object.keys(routes).every((id) => linked.has(id)))
  assert.ok(Object.keys(routes).length > linked.size * 0.95, 'run node scripts/routes.mjs')
})
test('European grades follow the usual table, and leave titles that have one alone', () => {
  const pairs = {
    ...{ 'V-Easy': '3', V0: '4', 'V1+': '5', V5: '6C/6C+', 'V5-': '6C', 'V5+': '6C+', 'V5?': '6C/6C+' },
    ...{ 'V3-4': '6A–6B+', 'V8/9': '7B–7C', 'V2, V0': '4–5+', 'V-Easy–V7': '3–7A+', 'V3–V5': '6A–6C+' },
    ...{ 5.9: '5c', '5.10a': '6a', '5.10b/c': '6a+–6b', '5.11a/b': '6c', '5.12a': '7a+' },
    ...{ '5.10': '', '6C/V5': '', '6b+': '', 'V-Green': '', Ungraded: '', '': '' },
  }
  for (const [grade, equal] of Object.entries(pairs)) assert.equal(european(grade), equal, grade)
  const found = (q) => filterClimbs(climbs, { ...blank, q }).map((c) => c.id)
  assert.ok(found('V6').length)
  assert.deepEqual(found('7a'), found('V6'))
  assert.ok(found('6c').length >= found('V5').length)
})
test('undoing an import leaves what was saved since', () => {
  const [a, b, c, d] = climbs.map((climb) => climb.id)
  const before = { saved: [a], notes: { [a]: 'Mine' } }
  const after = joinMarks(before, { saved: [a, b, c], notes: { [a]: 'Theirs', [c]: 'Low' } })
  assert.deepEqual(takeBack(after, before, after), before)
  const since = writeNote(toggleSaved(after, d), c, 'Low, then left')
  assert.deepEqual(takeBack(since, before, after), {
    saved: [a, c, d],
    notes: { [a]: 'Mine', [c]: 'Low, then left' },
  })
})
test('the way back to the car follows the trails of the area it is in', () => {
  const spots = portfolios.jaredsartini.filter((c) => c.precise && parkingNear(c))
  const pick = (area) => spots.filter((c) => c.area === area).slice(0, 4)
  const find = (from, to, area) => ({ meters: distance(from, to), onTrail: 0, up: 0, area })
  const { list, legs } = planWalk([...pick('Mt. Woodson'), ...pick('Santee')], null, find)
  const crossing = list.findIndex((c, i) => i && c.area !== list[i - 1].area)
  assert.equal(legs.get(list[crossing].id).back.area, list[crossing - 1].area)
})
test('a workbook keeps grades and notes as they are', () => {
  const route = jared.find((c) => c.grade === '5.10')
  const marks = writeNote(noMarks, route.id, '=SUM(A1) & "tres"\nsí\u0007')
  const parts = spreadsheet([route, climbs[0]], marks, { includeNotes: true })
  const file = Buffer.concat(parts)
  // Stored without compression, so its contents can be read directly.
  const text = file.toString('utf8')
  assert.ok(text.includes('<t xml:space="preserve">5.10</t>'))
  assert.ok(text.includes('=SUM(A1) &amp; &quot;tres&quot;\nsí</t>'))
  // The list at the end says where each file starts.
  const end = file.length - 22
  assert.equal(file.readUInt32LE(end), 0x06054b50)
  assert.equal(file.readUInt32LE(end + 16) + file.readUInt32LE(end + 12), end)
  assert.equal(file.readUInt32LE(file.readUInt32LE(end + 16)), 0x02014b50)
})
test('climbs without a position follow the located ones in their area', () => {
  const at = (name, area, point, precise = true) => ({ ...climbs[0], name, area, point, precise })
  const center = [-116.65, 33.815]
  const list = [
    at('vague', 'Tramway', center, false),
    at('far', 'Tramway', [-116.63, 33.815]),
    at('close', 'Tramway', [-116.651, 33.815]),
    at('next area', 'Idyllwild', [-116.72, 33.744]),
  ]
  assert.deepEqual(
    nearestOrder(list, center).map((c) => c.name),
    ['close', 'far', 'vague', 'next area'],
  )
  assert.equal(awayLabel(center, list[0]), '')
  assert.equal(awayLabel([-118.39, 37.36], list[0]), 'About 264 mi')
  assert.equal(awayLabel(center, list[2]), 'Within 500 ft')
})
test('nicknames find their area', () => {
  for (const [q, area] of [
    ['jtree', 'Joshua Tree'],
    ['HP40', 'Horse Pens 40'],
    ['black mtn', 'Black Mountain'],
    ['LRC', 'Stone Fort'],
  ])
    assert.ok(
      filterClimbs(jared, { ...blank, q }).some((c) => c.area === area),
      q,
    )
})
test('GPX has one escaped waypoint for each mapped climb', () => {
  const file = gpx(jared, 'A & B')
  assert.equal(file.match(/<wpt /g).length, jared.filter((c) => c.point).length)
  assert.match(file, /<name>A &amp; B<\/name>/)
  assert.doesNotMatch(file, /&(?!amp;|lt;|gt;|quot;)/)
  assert.match(file, /Approximate area, not the climb itself/)
})

test('forecasts read in order, find the weekend and rank dry areas first', () => {
  const daily = (time, rain) => ({
    utc_offset_seconds: 0,
    daily: {
      time,
      weather_code: time.map(() => 3),
      temperature_2m_max: time.map((_, i) => 60.4 + i),
      temperature_2m_min: time.map(() => 31.6),
      precipitation_probability_max: rain,
      wind_speed_10m_max: time.map(() => 5),
    },
  })
  // 2026-12-19 is a Saturday.
  const week = ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21']
  const wet = daily(week, [90, 90, 10, 60, 90])
  const dry = daily(week, [90, 90, 0, 5, 90])
  const read = (names, replies) =>
    fromToday(readForecast(names, replies), Date.parse(replies[0].daily.time[0])).forecasts
  const data = read(['Wet', 'Dry', 'Missing'], [wet, dry])
  assert.deepEqual(
    weekend(data.Wet).map((d) => [dayName(data.Wet, d), d.high, d.rain]),
    [
      ['Sat', 62, 10],
      ['Sun', 63, 60],
    ],
  )
  assert.ok(weekendRain(data.Dry) < weekendRain(data.Wet))
  assert.ok(weekendRain(data.Wet) < weekendRain(data.Missing))
  // On a Sunday, the weekend to plan is the next one, not today and a Saturday six days on.
  const sunday = ['20', '21', '22', '23', '24', '25', '26', '27'].map((d) => '2026-12-' + d)
  const { A } = read(
    ['A'],
    [
      daily(
        sunday,
        sunday.map(() => 0),
      ),
    ],
  )
  assert.deepEqual(
    weekend(A).map((d) => [dayName(A, d), d.date]),
    [
      ['Sat', '2026-12-26'],
      ['Sun', '2026-12-27'],
    ],
  )
  // Without the Sunday, Saturday stands alone and the weekend counts as incomplete.
  const short = read(
    ['A'],
    [
      daily(
        sunday.slice(0, 7),
        sunday.slice(0, 7).map(() => 0),
      ),
    ],
  ).A
  assert.deepEqual(
    weekend(short).map((d) => d.date),
    ['2026-12-26'],
  )
  assert.equal(weekendChance(short), undefined)
  assert.equal(weekendTitle(A), 'next weekend, Dec 26–27')
  assert.equal(weekendTitle(data.Wet), 'this weekend, Dec 19–20')
  assert.equal(weekendTitle(short), 'next weekend, Dec 26')
  // Without a forecast, the calendar still knows which weekend comes next.
  assert.equal(weekendTitle(undefined, new Date(2026, 11, 18)), 'this weekend, Dec 19–20')
  assert.equal(weekendTitle(undefined, new Date(2026, 11, 20)), 'next weekend, Dec 26–27')
  const gap = daily(week, [0, 0, 0, 0, 0])
  gap.daily.temperature_2m_max[4] = null
  assert.equal(read(['A'], [gap]).A.length, 4)
  assert.deepEqual([0, 2, 3, 45, 61, 75, 81, 86, 95].map(sky), [
    'Clear',
    'Partly cloudy',
    'Cloudy',
    'Fog',
    'Rain',
    'Snow',
    'Rain',
    'Snow',
    'Thunderstorms',
  ])
})

test('walking order keeps every climb and shortens the route between boulders', () => {
  const tramway = jared.filter((c) => c.area === 'Tramway')
  const walk = walkingOrder(tramway)
  assert.deepEqual(names(walk).sort(), names(tramway).sort())
  const length = (list) => {
    const points = list.filter((c) => c.precise).map((c) => c.point)
    return points.slice(1).reduce((sum, p, i) => sum + distance(points[i], p), 0)
  }
  assert.ok(length(walk) < length(tramway) / 4)
  // A boulder's climbs stay together, and climbs without a position come last.
  const stops = walk.filter((c) => c.precise).map((c) => c.point.join())
  assert.equal(stops.filter((p, i) => p !== stops[i - 1]).length, new Set(stops).size)
  const first = walk.findIndex((c) => !c.precise)
  assert.ok(walk.slice(first).every((c) => !c.precise))
  const last = walk[first - 1].point
  assert.ok(distance(walkingOrder(tramway, last)[0].point, last) < 1)
  assert.deepEqual(walkingOrder([]), [])
})
test('a day on foot starts by the visitor or at parking, and counts its drives', () => {
  const bishop = jared.filter((c) => c.area === 'Bishop')
  const walk = planWalk(bishop, null)
  assert.deepEqual(names(walk.list), names(bishop))
  assert.ok(walk.start.parking && walk.drives > 0 && walk.onFoot > 0)
  const [first, second] = walk.list
  assert.match(legLabel(walk, first), / from parking$/)
  assert.match(legLabel(walk, second), /last$|^Same spot$/)
  const vague = bishop.find((c) => !c.precise)
  assert.equal(legLabel(walk, vague), '')
  // A drive ends at the parking for the next climb, which is closer to it than the last one was.
  const rides = [...walk.legs.values()].filter((leg) => leg.drive)
  assert.equal(rides.length, walk.drives)
  for (const { drive, meters } of rides) {
    assert.ok(drive.lot ? meters < drive.meters : meters === undefined)
    assert.ok(drive.from && drive.meters > 0)
  }
  const away = walk.list.find((c) => walk.legs.get(c.id)?.drive?.lot)
  assert.match(legLabel(walk, away), / parking$/)
  // Someone at home in Los Angeles parks there too. Someone among the boulders starts where they are.
  assert.ok(planWalk(bishop, [-118.24, 34.05]).start.parking)
  const there = planWalk(bishop, second.point)
  assert.deepEqual([there.start.at, there.start.parking], [second.point, false])
  // Parking in one area says nothing about a list that spans several.
  assert.equal(planWalk(jared, null).start, null)
  const trip = planWalk([...climbs.filter((c) => c.area === 'Red Rock'), ...bishop], null)
  const { drive } = trip.legs.get(trip.list[0].id)
  assert.deepEqual([drive.from, !!drive.lot], [undefined, true])
  assert.deepEqual(planWalk([], null).list, [])
})
test('a walk follows the trails that help', () => {
  // One degree is 111,320 meters here, at the equator.
  const at = (x, y) => [x / 111320, y / 111320]
  const line = (kind, ...points) => ({
    type: 'Feature',
    properties: { kind },
    geometry: { type: 'MultiLineString', coordinates: [points.map(([x, y]) => at(x, y))] },
  })
  const way = (features, from, to) => {
    const trails = trailsOf({ type: 'FeatureCollection', features })
    return trailFinder(trails ? { Here: trails } : {})(at(...from), at(...to), 'Here')
  }
  const near = (meters, expected, slack = 1) =>
    assert.ok(Math.abs(meters - expected) < slack, meters + ' m')
  // Two trails that almost touch lead around a corner.
  const corner = [line('path', [0, 0], [400, 0]), line('path', [405, 5], [405, 300])]
  const along = way(corner, [0, 10], [415, 300])
  // Corners are cut a little.
  near(along.meters, 10 + 400 + 300 + 10, 50)
  near(along.onTrail, 650, 50)
  assert.deepEqual([along.path[0], along.path.at(-1)], [at(0, 10), at(415, 300)])
  assert.ok(along.path.length < 9, 'Straight stretches need no points')
  // A detour is worse than open ground, and nobody walks along a motorway.
  const detour = [line('path', [0, 0], [0, 400], [200, 400], [200, 0])]
  assert.deepEqual(way(detour, [0, 0], [200, 0]).path, undefined)
  near(way(detour, [0, 0], [200, 0]).meters, 200)
  assert.equal(way([line('highway', [0, 0], [400, 0])], [0, 10], [400, 10]).onTrail, 0)
  // Over a hill it goes up once, and a step of a few meters may be an error in the map.
  const hill = line('path', [0, 0], [100, 0], [200, 0], [300, 0], [400, 0])
  const set = (heights) => hill.geometry.coordinates[0].forEach((point, i) => (point[2] = heights[i]))
  set([100, 160, 157, 161, 100])
  assert.equal(Math.round(way([hill], [0, 0], [400, 0]).up), 60)
  set([100, 103, 100, 104, 100])
  assert.equal(way([hill], [0, 0], [400, 0]).up, 0)

  const bishop = jared.filter((c) => c.area === 'Bishop' && c.precise)
  const file = readFileSync(new URL('../public/trails/bishop.json', import.meta.url), 'utf8')
  const walk = planWalk(bishop, null, trailFinder({ Bishop: trailsOf(JSON.parse(file)) }))
  assert.ok(walk.onTrail > walk.onFoot / 2)
  assert.ok(walk.up > 150 && walk.up < 600, walk.up + ' m up')
  const sum = [...walk.legs.values()].reduce(
    (m, leg) => m + (leg.meters ?? 0) + (leg.back?.meters ?? 0),
    0,
  )
  near(sum + (walk.home?.meters ?? 0), walk.onFoot)
  // Trails load after the list is shown, and must not shuffle it.
  assert.deepEqual(walk.list, planWalk(bishop, null).list)
  const { walks } = waysOf(walk)
  assert.equal(walks.length, walk.drives + 1)
  const tracks = gpx(bishop, 'Bishop', {}, walks)
  assert.match(tracks, /<trkpt lat="37\.\d+" lon="-118\.\d+"\/>/)
  assert.match(tracks, /OpenStreetMap contributors/)
})
test('climbs far above or below their area say how the weather differs', () => {
  const all = Object.values(portfolios).flat()
  const spots = new Map(all.map((c) => [c.precise && c.point.join(), c.area]))
  for (const [spot, meters] of Object.entries(heights)) {
    assert.ok(spots.has(spot), 'Run scripts/heights.mjs, since no climb is at ' + spot)
    assert.ok(Math.abs(meters - years[spots.get(spot)].elevation) >= 300, spot)
  }
  const crown = jared.find((c) => c.name === 'The Crown')
  assert.equal(heightLabel(heightOf(crown)).replace(/\s/, ' '), '10,350 ft')
  assert.equal(warmth(heightOf(crown), 'Bishop'), '21° cooler')
  assert.equal(
    heightOf(jared.find((c) => c.crag === 'Happy Boulders' || c.sector === 'Happy Boulders')),
    0,
  )
  // A heading speaks for every climb under it or for none.
  assert.equal(sharedHeight([crown, crown]), heightOf(crown))
  assert.equal(sharedHeight([crown, jared.find((c) => c.name === 'Grip the Lip')]), 0)
})
test('the sun rises and sets on time', () => {
  const at = (place, date, offset) => {
    const { rise, set } = daylight(place, date)
    return [rise, set].map((time) => new Date(time + offset * 3600000).toISOString().slice(11, 16))
  }
  const close = (times, expected) =>
    times.forEach((time, i) => {
      const minutes = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3))
      assert.ok(Math.abs(minutes(time) - minutes(expected[i])) <= 1, times + ' for ' + expected)
    })
  // Las Vegas and Greenwich at the solstices, from the US Naval Observatory:
  // https://aa.usno.navy.mil/data/api
  close(at([-115.14, 36.17], '2026-12-21', -8), ['06:48', '16:30'])
  close(at([-115.14, 36.17], '2026-06-21', -7), ['05:24', '20:01'])
  close(at([0, 51.48], '2026-12-21', 0), ['08:03', '15:53'])
  // Every outdoor area has a clock, and a day that begins at its own midnight.
  for (const c of [...climbs, ...jared]) if (c.point && c.type !== 'Gym') assert.ok(sunTimes(c.area))
  const late = Date.parse('2026-12-22T06:00Z')
  assert.equal(sunTimes('Red Rock', late).set.replace(/\s/, ' '), '4:30 PM')
  // The far north has no sunset in June.
  assert.equal(daylight([18.95, 69.65], '2026-06-21'), null)
})

test('news counts only what came after the last climb seen', () => {
  const newest = climbs.toSorted(sorts.Newest)
  assert.deepEqual(added(null), [])
  assert.deepEqual(added({ id: newest[0].videoId, day: '2026-01-05' }), [])
  // A video that has been taken down leaves nothing to count from.
  assert.deepEqual(added({ id: 'gone', day: '2026-01-05' }), [])
  assert.deepEqual(
    added({ id: newest[3].videoId, day: '2026-01-05' }).toSorted(sorts.Newest),
    newest.slice(0, 3),
  )
})

test('the app opens the channel used last, and links open their own', () => {
  const open = (search, hash = '') => channelFor(search, hash, 'jaredsartini').key
  assert.equal(open(''), 'jaredsartini')
  assert.equal(open('?page=saved&show=todo'), 'jaredsartini')
  assert.equal(open('?channel=betabyj'), 'betabyj')
  // Links to the first channel have never named it.
  assert.equal(open('?area=Bishop'), 'betabyj')
  assert.equal(open('?page=saved&list=JevxefOyzNc'), 'betabyj')
  assert.equal(open('', '#climb/JevxefOyzNc'), 'betabyj')
  assert.equal(channelFor('', '', null).key, 'betabyj')
  // What Facebook adds to a link is not a place.
  assert.equal(open(untracked('?fbclid=abc&utm_source=mail')), 'jaredsartini')
  assert.equal(untracked('?area=Bishop&fbclid=a%2Cb&map=1,2'), '?area=Bishop&map=1,2')
  assert.equal(untracked('?area=Bishop'), '?area=Bishop')
  assert.equal(untracked(''), '')
})

test('region filters travel with the view and include only the selected region', () => {
  for (const page of ['Explore', 'Areas']) {
    const view = { ...blank, page, grade: 'V4', scope: { kind: 'region', label: 'Europe' } }
    const parsed = readView(writeView(view, ''), '', climbs)
    assert.deepEqual(parsed.scope, view.scope)
    assert.deepEqual(
      filterClimbs(climbs, parsed)
        .map((c) => c.area)
        .sort(),
      ['Albarracín', 'Sintra'],
    )
    assert.equal(readView('?region=Unknown', '', climbs).scope, null)
    assert.deepEqual(scopeItems({ kind: 'region', label: 'World' }, climbs), climbs)
  }
})

test('pin placement leaves room for measured names and map controls', () => {
  const pins = ['Eastern Sierra', 'Moe’s Valley'].map((label, i) => ({
    label,
    items: [climbs[0]],
    point: [120 + i * 80, 200],
  }))
  const controls = [{ left: 0, right: 180, top: 240, bottom: 284 }]
  const [a, b] = arrange(
    pins,
    ([x, y]) => ({ x, y }),
    5,
    true,
    () => 92,
    controls,
  )
  assert.ok(a.top + 45 < controls[0].top)
  assert.ok(b.left - a.left >= 104)
})

test('a private link cut off anywhere is noticed', () => {
  const list = climbs.slice(0, 4).map((c) => c.id)
  const [video] = list[0].split('~')
  const full = { ...blank, page: 'Saved', list, notes: { [list[1]]: 'Crimp … 指 👍' } }
  const cruxes = { [video]: [{ id: 'one', start: 1, end: 3, cue: 'Heel é' }] }
  for (const view of [{ ...full, notes: {} }, full, { ...full, cruxes }]) {
    const link = '?channel=betabyj&' + fold(seal(writeView(view, ''))).slice(1)
    const read = (text) => text.replace('#', '&')
    assert.equal(cutShort(read(link)), false)
    for (let end = link.indexOf('&list=') + 1; end < link.length; end++)
      assert.ok(cutShort(read(link.slice(0, end))), link.slice(0, end))
  }
  // Older links don't say what they held.
  assert.equal(cutShort(writeView(full, '')), false)
})
test('a match late in a long note starts just before it', () => {
  const [c] = climbs
  const note = 'one two three four five six '.repeat(10) + 'then the Zébra hold'
  const found = (q, text) => savedMatch(q, { ...noMarks, notes: { [c.id]: text } })(c)
  assert.equal(found('zebra', note), 'Note · … six then the Zébra hold')
  assert.equal(found('two', note), 'Note · ' + note)
  assert.equal(found('指', note + ' 指'), 'Note · … the Zébra hold 指')
})
test('an import counts the routes without a video and ends with the last one climbed', () => {
  const [a, b] = climbs.filter((c) => /mountainproject\.com\/route\/\d+/.test(c.guide))
  const line = (c, day) => `${day},${c.name},${c.guide}`
  const other = { name: 'Elsewhere', guide: 'https://www.mountainproject.com/route/1' }
  const ticks = readExport(
    ['Date,Route,URL', line(a, '2026-05-02'), line(other, '2026-05-01'), line(b, '2026-04-30')].join(
      '\n',
    ),
  )
  assert.deepEqual(marksFrom(ticks, climbs, noMarks).saved, [b.id, a.id])
  assert.deepEqual(unfilmed(ticks, [climbs]), { total: 3, missing: 1 })
})

test('a pin lists what it counts, and never stands alone for several areas', () => {
  const ids = (list) => list.map((c) => c.id).sort()
  for (const [channel, list] of Object.entries(portfolios)) {
    const regions = [...new Set(list.map(mapRegion))].map((label) => ({ kind: 'region', label }))
    // Every place that can be open, from the first pins to those inside each.
    const open = [null, ...regions]
    const seen = new Set(open.map((scope) => JSON.stringify(scope)))
    for (let i = 0; i < open.length; i++)
      for (const grade of ['', 'V4']) {
        const shown = (scope) => filterClimbs(list, { ...blank, scope, grade }).filter((c) => c.point)
        const here = shown(open[i])
        for (const zoom of [3, 4.6, 6, 7.2, 9]) {
          const pins = clusters(here, zoom)
          for (const pin of pins) {
            const several = pin.items.some((c) => c.area !== pin.items[0].area)
            const where = [channel, open[i]?.label, grade, zoom, pin.label].join(' ')
            if (several) assert.ok(pins.length > 1, where)
            if (pin.items.length < 2 || pins.length < 2) continue
            const scope = scopeOf(pin.label, pin.items, here, zoom)
            assert.deepEqual(ids(shown(scope)), ids(pin.items), where)
            const key = JSON.stringify(scope)
            if (scope.kind !== 'place' || seen.has(key)) continue
            seen.add(key)
            open.push(scope)
          }
        }
      }
  }
})
test('approximate pins of several areas say which is which', () => {
  const list = jared.filter((c) => c.group === 'Idyllwild' && c.point)
  const pins = clusters(list, 11).filter((p) => p.vague && p.items.length > 1)
  assert.ok(pins.length > 1)
  assert.equal(new Set(pins.map((p) => p.label)).size, pins.length)
  for (const pin of pins) {
    assert.equal(pin.label, pin.items[0].area + ', approximate')
    const scope = scopeOf(pin.label, pin.items, list, 11)
    assert.deepEqual(names(scopeItems(scope, jared)).sort(), names(pin.items).sort())
  }
})

test('everyday names find the whole of a place, whatever its sectors are called', () => {
  const find = (key, q) =>
    portfolios[key].filter(
      (c) => c.group !== 'Idyllwild' && c.area !== 'Black Mountain' && searchTest(q)(c),
    ).length
  for (const key of Object.keys(portfolios)) {
    assert.ok(find(key, 'buttermilks') >= find(key, 'buttermilk'), key)
    assert.ok(find(key, 'happies') >= find(key, 'happy boulders'), key)
    assert.ok(find(key, 'kraft boulders') >= find(key, 'kraft'), key)
    const inRedRock = portfolios[key].filter((c) => c.area === 'Red Rock').length
    assert.ok(find(key, 'red rock canyon') >= inRedRock, key)
  }
  assert.ok(find('betabyj', 'happies') > 0 && find('betabyj', 'buttermilks') > 0)
})

test('"&" and "and" find each other', () => {
  for (const c of Object.values(portfolios).flat()) {
    if (!/ (&|and) /i.test(c.name)) continue
    const swapped = c.name.replace(/ (&|and) /gi, (_, word) => (word === '&' ? ' and ' : ' & '))
    assert.ok(searchTest(swapped)(c), swapped)
  }
})

test('a region holds only climbs that are known to be there', () => {
  for (const list of Object.values(portfolios)) {
    const southwest = scopeItems({ kind: 'region', label: 'Southwest' }, list)
    assert.ok(southwest.length && southwest.every((c) => c.point))
    assert.equal(scopeItems({ kind: 'region', label: 'World' }, list).length, list.length)
  }
})
test('a route grade by its number takes every letter of it', () => {
  const routes = portfolios.boulderinggems.filter((c) => c.type === 'Route')
  const letters = routes.filter((c) => matchesGrade(c, '5.10c')).length
  const all = routes.filter((c) => matchesGrade(c, '5.10')).length
  assert.ok(letters > 0 && all > letters)
  assert.equal(all, routes.filter((c) => c.filters.some((g) => /^5\.10/.test(g))).length)
  assert.ok(!matchesGrade({ filters: ['5.11a'] }, '5.1'))
})
