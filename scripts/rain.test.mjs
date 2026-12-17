import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fromToday, rainAdvice, rainWindow, weekend } from '../src/forecast.ts'

const day = (n, values) => ({ date: '2026-12-' + n, code: 0, fell: 0, rain: 0, ...values })
const week = (start) => Array.from({ length: 8 }, (_, i) => day(start + i))
const rain = { code: 63, fell: 0.75, rain: 95 }

test('from Sunday, only the three calendar days before the proposed day count', () => {
  const days = week(13)
  const [saturday, sunday] = weekend(days)
  days[2] = day(15, rain)
  assert.equal(rainWindow(days, 0).wet, false)
  days[3] = day(16, rain)
  assert.equal(rainWindow(days, 0, saturday).forecast, days[3])
  assert.equal(rainWindow(days, 0, sunday).wet, false)
  days[6] = day(19, rain)
  assert.equal(rainWindow(days, 0, sunday).forecast, days[6])
  assert.equal(rainWindow(days, 0, saturday).forecast, days[3])
})

test('amount, weather code and probability can each flag forecast risk without reporting recent rain', () => {
  for (const values of [{ code: 63 }, { fell: 0.01 }, { rain: 20 }]) {
    const days = [day(17), day(18, values), ...week(19)]
    const window = rainWindow(days, 0)
    assert.equal(window.forecast, days[1])
    assert.equal(window.recent, false)
    assert.equal(window.wet, true)
  }
  assert.equal(rainWindow([day(18, { rain: 19 }), ...week(19)], 0).wet, false)
  assert.equal(rainWindow([day(17), ...week(19)], 0).incomplete, true)
  assert.equal(rainWindow([day(18, { rain: null }), ...week(19)], 0).incomplete, true)
  assert.equal(rainWindow(week(19), 0).incomplete, false)
  assert.equal(rainWindow([], 1).wet, true)
})

test('use local dates for recent rain, Friday forecast and the next check, even across UTC midnight', () => {
  const days = [day(14, rain), day(15, rain), day(16), day(17), day(18, rain), day(19), day(20)]
  const places = { Nevada: { offset: -8 * 3600, days } }
  const now = Date.parse('2026-12-18T04:00Z')
  const { forecasts, fell, timing } = fromToday(places, now)
  assert.equal(fell.Nevada, 1.5)
  assert.equal(timing.Nevada.last, '2026-12-15')
  assert.equal(
    rainAdvice(forecasts.Nevada, fell.Nevada, timing.Nevada, true),
    'Last rain or snow Tuesday · Rain forecast Friday · sandstone may still be wet Saturday · Check again Friday evening',
  )
  const late = Date.parse('2026-12-19T03:00Z')
  assert.equal(fromToday(places, late).timing.Nevada.check, 'Check again Saturday morning')
  const saturday = Date.parse('2026-12-19T18:00Z')
  const fresh = fromToday(places, saturday)
  assert.equal(fresh.timing.Nevada.last, '2026-12-18')
  assert.equal(fresh.timing.Nevada.check, 'Check again before climbing')
  assert.equal(rainWindow(fresh.forecasts.Nevada, fresh.fell.Nevada).recent, true)
  const cached = fromToday(places, saturday, now)
  assert.equal(cached.timing.Nevada.last, undefined)
  assert.equal(cached.fell.Nevada, undefined)
  assert.equal(cached.timing.Nevada.check, 'Check again when online')
})
