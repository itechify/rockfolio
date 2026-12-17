import { test } from 'node:test'
import assert from 'node:assert/strict'
import { climbs } from '../src/catalog.ts'
import { planTrip } from '../src/trip.ts'
import { trailFinder } from '../src/trails.ts'
import {
  accessCheck,
  checklist,
  downloadCheck,
  groupCheck,
  parkingCheck,
  weatherCheck,
} from '../src/departure.ts'

const tramway = climbs.filter((c) => c.area === 'Tramway')
test('a protected subset is complete only for that outing, even if the rest was browsed', () => {
  const base = 'https://example.org/'
  const plan = planTrip(tramway.slice(0, 1), base, [])
  const whole = planTrip(tramway, base, [])
  const check = {
    plan,
    pinned: new Set(plan.files),
    have: new Set(whole.files),
    weather: new Set(['Tramway']),
    catalog: true,
  }
  assert.equal(downloadCheck(check).issue, undefined)
  assert.equal(downloadCheck({ ...check, plan: whole }).issue, 'Partially saved')
  assert.match(downloadCheck({ ...check, catalog: false }).detail, /catalog/)
  assert.match(downloadCheck({ ...check, weather: new Set() }).detail, /forecast/)
  for (const [file, label] of [
    [plan.photos[0], 'photos'],
    [plan.map[0], 'topo'],
    [plan.approach[0], 'trails'],
  ]) {
    const pinned = new Set(plan.files)
    pinned.delete(file)
    const cached = downloadCheck({ ...check, pinned, status: 'cached' })
    assert.equal(cached.issue, 'Partially saved')
    assert.equal(cached.bytes, 0)
    assert.ok(cached.detail.includes(label))
    assert.ok(downloadCheck({ ...check, pinned, have: pinned }).bytes > 0)
  }
})

test('the permit leads the summary, and checking it keeps the full closure note', () => {
  const permit = accessCheck('Smith Rock', false)
  const checked = accessCheck('Smith Rock', true)
  assert.match(checked.detail, /Jan 15 to Aug 1/)
  assert.equal(checked.detail, permit.detail)
  assert.equal(permit.action, 'I have it')
  assert.equal(checked.issue, undefined)
  assert.equal(accessCheck('Whitney Portal', false).action, 'I checked')
  assert.match(accessCheck('Mt. Woodson', false).detail, /\$5/)
  const group = groupCheck('Stop 2', 'copied')
  const offline = {
    title: 'Offline',
    detail: 'Missing photos',
    issue: 'Partially saved',
    notes: 'secret',
  }
  const result = checklist('Smith Rock', [permit, offline, group])
  assert.equal(result.summary, '1 of 3 ready · Permit not confirmed')
  assert.match(result.text, /\[ \] Offline · Partially saved/)
  assert.match(result.text, /\[x\] Plan link\nStop 2\nPlan link copied/)
  assert.doesNotMatch(result.text, /secret/)
  assert.equal(
    checklist('Smith Rock', [checked, offline, group]).summary,
    '2 of 3 ready · Partially saved',
  )
  assert.equal(
    checklist('Horse Flats', [accessCheck('Horse Flats', false), groupCheck('Stop 1')]).summary,
    '0 of 1 ready · Share the plan',
  )
})

test('Tramway directions lead to parking and the walk starts at the top, never at a centroid', () => {
  const find = trailFinder({})
  const start = parkingCheck(tramway, find)
  assert.match(start.link, /destination=33.83936,-116.61341$/)
  assert.match(start.detail, /from the top/)
  const unknown = parkingCheck([{ ...tramway[0], precise: false }], find)
  assert.equal(unknown.link, undefined)
  assert.equal(unknown.issue, 'Find parking')
})

test('use the selected day, retain old forecasts and flag missing data and wet sandstone', () => {
  const clear = { date: '2026-12-18', code: 0, high: 55, low: 40, rain: 0, fell: 0, wind: 5 }
  const rain = { ...clear, date: '2026-12-17', code: 61, rain: 90 }
  const area = 'Red Rock'
  const day = (days, fell = 0, age = 0) => weatherCheck(area, clear.date, days, fell, age)
  assert.equal(day([clear]).issue, undefined)
  assert.match(day([rain]).issue, /missing/)
  assert.match(day([rain, clear]).detail, /Wet sandstone breaks/)
  assert.match(day([clear], 2).detail, /72 hours/)
  assert.match(day([{ ...clear, rain: null }]).issue, /rain risk/)
  const old = day([clear], 0, 7200000)
  assert.equal(old.issue, 'Refresh forecast')
  assert.match(old.detail, /Clear.*55°/)
  assert.match(old.detail, /2 h ago/)
})

test('conditional access is an advisory unless the date, entry time and access point all match', () => {
  const advisory = (date, time, point) => accessCheck('Red Rock', false, date, time, point)
  for (const item of [
    advisory('2026-06-18', '10:00', 'Scenic Drive'),
    advisory('2026-12-18', '17:00', 'Scenic Drive'),
    advisory('2026-12-18', '07:59', 'Scenic Drive'),
    advisory('2026-12-18', '10:00', 'Unknown parking'),
    advisory('2026-12-18'),
    accessCheck('Cottonwood Lakes', false),
  ]) {
    assert.equal(item.action, 'I checked')
    assert.equal(item.issue, 'Check access')
    const { text } = checklist('Outing', [item])
    assert.match(text, /Access · Check access/)
    assert.ok(text.includes(item.detail))
    assert.doesNotMatch(text, /not confirmed/)
  }
  assert.equal(advisory('2026-12-18', '08:00', 'Scenic Drive').issue, 'Reservation not confirmed')
})

test('copy history belongs to one meeting and date, outing dates span grade choices and stop changes', async () => {
  const { meetingKey } = await import('../src/groupLink.ts')
  const { outingKey } = await import('../src/outingDate.ts')
  const url = 'https://example.org/?channel=jaredsartini&area=Horse+Flats'
  const saturday = meetingKey(url, '2026-12-19')
  assert.equal(meetingKey(url + '&meet=1', '2026-12-19'), saturday)
  assert.notEqual(meetingKey(url, '2026-12-18'), saturday)
  assert.notEqual(meetingKey(url + '&meet=3', '2026-12-19'), saturday)
  const group = {
    type: '',
    bands: [
      ['V1', 'V3'],
      ['V4', 'V6'],
    ],
  }
  assert.equal(outingKey('Horse Flats', [], group), outingKey('Horse Flats', [], { ...group, band: 1 }))
  assert.equal(outingKey('Tramway', tramway), outingKey('Tramway', tramway.toReversed()))
  assert.notEqual(outingKey('Tramway', tramway.slice(0, 5)), outingKey('Tramway', tramway.slice(-5)))
})
