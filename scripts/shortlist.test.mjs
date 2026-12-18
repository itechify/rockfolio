import { mergeAreas, selectArea, sameAreas } from '../src/areaSelection.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { climbs, portfolios } from '../src/catalog.ts'
import { noMarks } from '../src/marks.ts'
import { blank, readView, writeView, filterClimbs } from '../src/view.ts'
import { bestBets } from '../src/bestBets.ts'
import { compareAreas } from '../src/shortlist.ts'
import { gradeBuckets } from '../src/area.ts'

const pair = (rain) => [
  { date: '2026-12-19', rain: 0 },
  { date: '2026-12-20', rain },
]
const names = ['Joshua Tree', 'Bishop', 'Red Rock']
const weather = {
  forecasts: { 'Joshua Tree': pair(60), Bishop: pair(20), 'Red Rock': pair(0) },
  fell: { 'Joshua Tree': 0, Bishop: 1, 'Red Rock': 4 },
}
const compare = (view = blank, marks = noMarks, conditions = weather) =>
  compareAreas(names, climbs, view, marks, conditions, 11)

test('a shared shortlist keeps filters and selection order, and only resolves known, distinct areas', () => {
  const view = { ...blank, page: 'Areas', shortlist: names, grade: 'V3-V6' }
  const query = writeView(view, '?channel=betabyj')
  assert.equal(query, '?channel=betabyj&page=areas&shortlist=joshua-tree.bishop.red-rock&grade=V3-V6')
  assert.deepEqual(readView(query, '', climbs), view)
  assert.equal(writeView(blank, query), '?channel=betabyj')
  const read = (text) => readView('?page=areas&shortlist=' + text, '', climbs).shortlist
  assert.equal(read('unknown.bishop.bishop'), undefined)
  assert.deepEqual(read('bishop.bishop.unknown.joshua-tree.tramway.red-rock.squamish'), [
    'Bishop',
    'Joshua Tree',
    'Tramway',
    'Red Rock',
  ])
})

test('the verdict follows Best bets including wet sandstone exclusions and the wetter day', () => {
  const { columns, best, title, verdict, winner } = compare()
  assert.equal(title, 'this weekend, Dec 19–20')
  assert.equal(winner, bestBets(columns, 11)[0].area)
  assert.match(verdict, /^Bishop is the best bet .*20%/)
  assert.equal(columns[2].warning, true)
  assert.equal(columns[1].warning, false)
  assert.deepEqual([...best.forecast], ['Red Rock'])
  assert.deepEqual([...best.recent], ['Joshua Tree'])
  assert.match(columns[0].access.need, /pass/)
})

test('grade buckets, classics and saves are drawn from the same matching climbs as the cards', () => {
  const view = { ...blank, grade: 'V3-V6' }
  const matches = filterClimbs(climbs, view).filter((c) => c.area === 'Bishop')
  const all = climbs.filter((c) => c.area === 'Bishop')
  // A save outside the filters doesn't count.
  const outside = all.find((c) => !matches.includes(c))
  const marks = { ...noMarks, saved: [...matches.slice(1), outside].map((c) => c.id) }
  const { columns, best, verdict } = compare(view, marks)
  const bishop = columns[1]
  assert.equal(bishop.saved, matches.length - 1)
  assert.deepEqual([...best.saved], ['Bishop'])
  assert.equal(bishop.items.length, matches.length)
  assert.deepEqual(bishop.buckets, gradeBuckets(matches))
  assert.equal(bishop.classics.length, matches.filter((c) => c.rating === 4).length)
  assert.ok(verdict.includes(bishop.saved + ' of your saved climbs'))
})

test('a tie for most saved climbs names no other area', () => {
  const two = ['Red Rock', 'Bishop'].flatMap((area) => climbs.filter((c) => c.area === area).slice(0, 2))
  const marks = { ...noMarks, saved: two.map((c) => c.id) }
  assert.match(compare(blank, marks).verdict, /^Bishop is the best bet · 2 of your saved climbs$/)
  for (const order of [names, names.toReversed()])
    assert.match(
      compareAreas(order, climbs, blank, marks, weather, 11).verdict,
      /^Bishop is the best bet · 2 of your saved climbs$/,
    )
})

test('partial forecasts and missing data do not win as zero rain', () => {
  const days = [{ date: '2026-12-13', rain: 0 }, pair(0)[0]]
  const { columns, best, winner, verdict } = compare(blank, noMarks, {
    forecasts: { Bishop: days },
    fell: {},
  })
  assert.equal(columns[1].pair.length, 1)
  assert.equal(columns[1].chance, undefined)
  assert.equal(winner, bestBets(columns, 11)[0].area)
  assert.match(verdict, /wet days in a typical December/)
  assert.equal(best.forecast.size + best.recent.size + best.saved.size, 0)
  const empty = compare({ ...blank, grade: 'V99' })
  assert.equal(empty.winner, undefined)
  assert.match(empty.verdict, /No climbs/)
})

test('unrated catalogs retain grade provenance and have no classics', () => {
  const {
    columns: [area],
  } = compareAreas(['Joshua Tree', 'Bishop'], portfolios.boulderinggems, blank, noMarks, weather, 11)
  assert.equal(area.classics.length, 0)
  assert.ok(area.buckets.some((b) => b.sources.length))
})

test('typing a V grade gives the same plan and share query as selecting it', () => {
  for (const [q, grade] of [
    [' V4 ', 'V4'],
    ['v3–6', 'V3-V6'],
    ['V3-v6', 'V3-V6'],
  ]) {
    const typed = compare({ ...blank, q })
    assert.deepEqual(typed, compare({ ...blank, grade }))
    assert.equal(writeView(typed.filters, ''), '?grade=' + grade)
  }
  const fours = climbs.filter((c) => c.area === names[0] && c.filters.includes('V4'))
  const { items } = compare({ ...blank, q: 'v4' }).columns[0]
  assert.deepEqual(new Set(items), new Set(fours))
})

test('comparison links preserve combined and European grade constraints and omit free text', () => {
  for (const view of [
    { ...blank, q: 'V4', grade: 'V2-V5' },
    { ...blank, q: '6b+' },
  ]) {
    const plan = compare(view)
    assert.deepEqual(plan, compare(readView(writeView(plan.filters, ''), '', climbs)))
    const matches = filterClimbs(climbs, view).filter((c) => c.area === names[0])
    assert.deepEqual(new Set(plan.columns[0].items), new Set(matches))
  }
  const plan = compare({ ...blank, q: 'white flight', grade: 'V3' })
  assert.equal(plan.omitted, true)
  assert.equal(writeView(plan.filters, ''), '?grade=V3')
})

test('a merge can accept one new area and preserves existing choices as other tabs edit', () => {
  const local = ['Tramway', 'Joshua Tree', 'Bishop']
  const draft = ['Red Rock', 'Squamish']
  assert.equal(mergeAreas(local, draft, []).length, 5)
  const merged = mergeAreas(local, draft, ['Red Rock'])
  assert.deepEqual(merged, [...local, 'Squamish'])
  assert.deepEqual(mergeAreas(merged, draft, ['Squamish']), [...merged, 'Red Rock'])
  assert.equal(selectArea(merged, 'Squamish', true), merged)
  const next = selectArea(merged, 'Tramway', false)
  assert.deepEqual(next, ['Joshua Tree', 'Bishop', 'Squamish'])
  assert.ok(!sameAreas(next, merged))
  assert.ok(!sameAreas(merged, merged.toReversed()))
  assert.ok(sameAreas(merged, merged.slice()))
})

test('the shortlist warns about Friday rain separately from observed sandstone rain', () => {
  const days = [{ date: '2026-12-18', rain: 95, code: 63, fell: 0.75 }, ...pair(0)]
  const { columns, winner, verdict } = compare(blank, noMarks, {
    forecasts: { ...weather.forecasts, 'Red Rock': days },
    fell: { ...weather.fell, 'Red Rock': 0 },
  })
  assert.equal(columns[2].warning, true)
  assert.equal(columns[2].fell, 0)
  assert.equal(columns[2].chance, 0)
  assert.equal(winner, 'Bishop')
  assert.doesNotMatch(verdict, /dry forecast/)
})

test('a washout everywhere has no best bet, like Areas, and the verdict says so', () => {
  const washout = { forecasts: {}, fell: {} }
  for (const [i, area] of names.entries()) {
    washout.forecasts[area] = pair(90 - 10 * i)
    washout.fell[area] = 0
  }
  const marks = { ...noMarks, saved: climbs.filter((c) => c.area === 'Bishop').map((c) => c.id) }
  for (const kept of [noMarks, marks]) {
    const { winner, verdict, columns } = compare(blank, kept, washout)
    assert.equal(winner, undefined)
    assert.deepEqual(bestBets(columns, 11), [])
    assert.equal(verdict, 'No best bet. Rain or snow is likely in all of these areas.')
  }
  const two = compareAreas(names.slice(0, 2), climbs, blank, noMarks, washout, 11)
  assert.equal(two.verdict, 'No best bet. Rain or snow is likely in both of these areas.')
  // One dry area is enough for a pick.
  washout.forecasts.Bishop = pair(0)
  assert.equal(compare(blank, noMarks, washout).winner, 'Bishop')
})

test('without a pick, the verdict blames the rain or the sandstone and not missing seasons', () => {
  const only = (fell, rain = 0) =>
    compareAreas(
      ['Red Rock', 'Joshua Tree'],
      climbs,
      blank,
      noMarks,
      { forecasts: { 'Red Rock': pair(0), 'Joshua Tree': pair(rain) }, fell },
      11,
    )
  const mixed = only({ 'Red Rock': 5, 'Joshua Tree': 0 }, 80)
  assert.equal(mixed.verdict, 'No clear pick. Rain or snow is likely, or sandstone may be wet.')
  // Recent rain is unknown, so the sandstone has no warning of its own in the table.
  const unknown = only({ 'Joshua Tree': 0 }, 80)
  assert.equal(unknown.columns[0].warning, false)
  assert.match(unknown.verdict, /sandstone may be wet/)
})

test('an area where it is Sunday already shows its dates and is not ranked with the others', () => {
  const next = pair(0).map((d, i) => ({ ...d, date: '2026-12-2' + (6 + i) }))
  const forecasts = { Bishop: next, 'Joshua Tree': pair(30), 'Red Rock': pair(40) }
  const { columns, best, title, winner } = compare(blank, noMarks, { forecasts, fell: {} })
  assert.equal(title, 'this weekend, Dec 19–20')
  assert.deepEqual(
    columns.map((c) => c.dates),
    ['', 'Dec 26–27', ''],
  )
  assert.deepEqual([...best.forecast], ['Joshua Tree'])
  assert.equal(winner, 'Joshua Tree')
})
