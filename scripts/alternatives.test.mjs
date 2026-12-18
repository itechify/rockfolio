import assert from 'node:assert/strict'
import test from 'node:test'
import { alternatives } from '../src/alternatives.ts'
import { fromToday, readForecast } from '../src/forecast.ts'
import { blank } from '../src/view.ts'

const dry = ['2026-12-19', '2026-12-20'].map((date) => ({ date, rain: 10, code: 0, fell: 0 }))
const area = (name, ...grades) =>
  grades.map((grade) => ({ area: name, id: name + grade, filters: [grade], search: '' }))
const source = 'Red Rock'
const nearby = "Moe's Valley"
const far = 'Joshua Tree'
const catalog = [...area(source, 'V3', 'V4'), ...area(nearby, 'V3', 'V4'), ...area(far, 'V3', 'V8')]
const weather = {
  forecasts: { [source]: dry, [nearby]: dry, [far]: dry },
  fell: { [source]: 1, [nearby]: 0, [far]: 0 },
}
test('grade charts must overlap, then shortlisted areas come before nearer ones', () => {
  const pick = (list, view = blank, items = catalog) =>
    alternatives(items, view, list, weather).get(source)
  assert.equal(pick([]).area, nearby)
  assert.equal(pick([far]).area, far)
  assert.equal(pick([far], { ...blank, grade: 'V4' }).area, nearby)
  assert.equal(pick([far], { ...blank, q: 'V3-V5' }).items.length, 1)
  assert.equal(pick([far], blank, [...area(source, 'V4'), ...area(far, 'V3', 'V8')]), undefined)
})
test('only places within a day’s drive are suggested, shortlisted or not', () => {
  const wet = (from, to, list = []) =>
    alternatives([...area(from, 'V3'), ...area(to, 'V3')], blank, list, {
      forecasts: { [from]: dry, [to]: dry },
      fell: { [from]: 1, [to]: 0 },
    }).get(from)
  // San Diego to St. George takes most of a day.
  assert.equal(Math.round(wet('Mt. Woodson', nearby).meters / 1609.344), 338)
  for (const from of ['Squamish', 'Index', 'Albarracín']) {
    assert.equal(wet(from, nearby), undefined)
    assert.equal(wet(from, nearby, [nearby]), undefined)
  }
})
test('wet weekend forecasts trigger suggestions but incomplete or conflicting evidence cannot qualify', () => {
  const pick = (days, recent, other = far) =>
    alternatives([...area(source, 'V3'), ...area(other, 'V3')], blank, [], {
      forecasts: { [source]: dry.map((day) => ({ ...day, rain: 20 })), [other]: days },
      fell: { [source]: 0, [other]: recent },
    }).get(source)
  assert.equal(pick(dry, 0).dates, 'Dec 19–20')
  for (const [days, recent, other] of [
    [dry, undefined],
    [dry, 1],
    [dry, 0, 'Index'],
    [dry, 0, 'Cedar Creek Falls'],
    [dry.slice(0, 1), 0],
    [[dry[0], { ...dry[1], rain: null }], 0],
    [[dry[0], { ...dry[1], code: 61 }], 0],
    [[dry[0], { ...dry[1], fell: 0.1 }], 0],
    [[dry[0], { ...dry[1], date: '2026-12-27' }], 0],
  ])
    assert.equal(pick(days, recent, other), undefined)
})
test('a missing observation cannot turn into three dry days', () => {
  const places = readForecast(
    [source],
    [
      {
        utc_offset_seconds: 0,
        daily: {
          time: ['2026-12-16', '2026-12-17', '2026-12-18'],
          temperature_2m_max: [50, 55, 60],
          precipitation_sum: [0, null, 0],
        },
      },
    ],
  )
  const now = Date.parse('2026-12-19')
  assert.equal(fromToday(places, now).fell[source], undefined)
  places[source].days[0].fell = 1
  const { fell, partial } = fromToday(places, now)
  assert.equal(fell[source], 1)
  assert.ok(partial.has(source))
})

test('Friday rain disqualifies sandstone as a fallback and prompts an alternative for it', () => {
  const friday = { date: '2026-12-18', rain: 95, code: 63, fell: 0.75 }
  const forecasts = { [source]: [friday, ...dry], [nearby]: dry, [far]: [friday, ...dry] }
  const fell = { [source]: 0, [nearby]: 1, [far]: 0 }
  const timing = { [far]: { check: 'Check again Friday evening' } }
  const picks = alternatives(catalog, blank, [source], { forecasts, fell, timing })
  for (const area of [source, nearby]) {
    const pick = picks.get(area)
    assert.equal(pick.area, far)
    assert.match(pick.advice, /Rain forecast Friday · Check again Friday evening/)
    assert.doesNotMatch(pick.advice, /sandstone/)
  }
  forecasts[far] = [{ ...friday, fell: null, rain: null, code: 0 }, ...dry]
  assert.equal(alternatives(catalog, blank, [], { forecasts, fell }).size, 0)
})
