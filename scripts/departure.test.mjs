import { test } from 'node:test'
import assert from 'node:assert/strict'
import { climbs, portfolios } from '../src/catalog.ts'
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
import { progressOf, selectionOf } from '../src/offline.ts'
import { lots } from '../src/geo.ts'
import { land } from '../src/season.ts'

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
  // Nothing is finished or resumed before it has begun, and a running download isn't ready.
  const fresh = { ...check, pinned: new Set() }
  assert.equal(downloadCheck(fresh).action, 'Download for offline')
  assert.equal(downloadCheck(fresh).issue, 'Not saved offline')
  assert.equal(downloadCheck({ ...check, plan: whole }).action, 'Finish download')
  assert.equal(downloadCheck({ ...fresh, started: true }).action, 'Resume download')
  assert.equal(downloadCheck({ ...check, plan: whole }, 'Downloading').issue, 'Downloading')
  // The forecast goes out of date by itself, and has its own row.
  assert.equal(downloadCheck({ ...check, weather: new Set() }).issue, undefined)
  for (const [file, label] of [
    [plan.photos[0], 'photos'],
    [plan.map[0], 'walking map'],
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
    checklist('Horse Flats', [accessCheck('Horse Flats', false), groupCheck('Stop 1', undefined, true)])
      .summary,
    '0 of 1 ready · Share the plan',
  )
  // A partner who opened the link has nothing left to share.
  assert.equal(checklist('Smith Rock', [checked, groupCheck('Stop 1')]).summary, '1 of 1 ready')
})

test('Tramway directions lead to parking and the walk starts at the top, never at a centroid', () => {
  const find = trailFinder({})
  const start = parkingCheck(tramway, find)
  assert.match(start.link, /destination=33.83936,-116.61341$/)
  assert.match(start.detail, /from the top/)
  assert.doesNotMatch(start.detail, /First stop/)
  // One car park isn't the parking for a day with drives in it.
  const bishop = portfolios.jaredsartini.filter((c) => c.area === 'Bishop')
  assert.match(parkingCheck(bishop, find).detail, /^First stop · /)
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
  // Without a signal there is nothing to refresh, so its age is shown and not counted.
  const away = (days, age) => weatherCheck(area, clear.date, days, 0, age, false, false)
  const saved = away([clear], 7200000)
  assert.equal(saved.issue, null)
  assert.equal(saved.note, 'Saved forecast')
  assert.match(saved.detail, /2 h ago/)
  assert.doesNotMatch(saved.detail, /refresh/)
  assert.equal(away([clear], 0).issue, undefined)
  assert.match(away([rain, clear], 7200000).issue, /wet sandstone/)
  assert.match(away([], 7200000).issue, /missing/)
})

test('access hours stay advisory, while a date and access point match makes the document required', () => {
  const redRock = (date, ...parking) => accessCheck('Red Rock', false, date, parking)
  // With the day or the parking unknown, the reservation may still apply.
  for (const item of [
    redRock('2026-12-18', 'Lost Creek Trailhead'),
    redRock('2026-12-18', 'Red Spring', 'Lost Creek Trailhead'),
    redRock('2026-12-18', 'Red Spring', ''),
    redRock('2026-12-18'),
    redRock(),
  ]) {
    assert.equal(item.action, 'I checked')
    assert.equal(item.issue, 'Check access')
    const { text } = checklist('Outing', [item])
    assert.match(text, /\[ \] Access · Check access/)
    assert.ok(text.includes(item.detail))
    assert.doesNotMatch(text, /not confirmed/)
  }
  assert.equal(redRock('2026-06-18', 'Lost Creek Trailhead').note, 'Good to know')
  assert.equal(redRock('2026-12-18', 'Red Spring', 'Kraft Mountain Parking Area').note, 'Good to know')
  // A name that OpenStreetMap has changed would ask about the reservation everywhere.
  const known = lots['Red Rock'].map((lot) => lot.name)
  for (const name of land['Red Rock'].requirement.elsewhere) assert.ok(known.includes(name), name)
  assert.equal(accessCheck('Smith Rock', false).issue, 'Permit not confirmed')
})

test('a note that asks nothing of a day visitor is shown and copied, but not counted', () => {
  for (const area of ['Bishop', 'Cottonwood Lakes', 'Nowhere']) {
    const item = accessCheck(area, false, '2026-12-18', ['Anywhere'])
    assert.equal(item.issue, null)
    const { summary, text } = checklist(area, [item, groupCheck('Stop 1', 'copied')])
    assert.equal(summary, '1 of 1 ready')
    assert.ok(text.includes('\nAccess · ' + item.note + '\n' + item.detail))
  }
  // An area with nothing listed has nothing to show.
  assert.equal(accessCheck('Horse Flats', false).note, undefined)
})

test('every closure, permit, pass and reservation is still asked about', () => {
  const overnight = ['Cottonwood Lakes', 'South Fork Lakes']
  for (const [area, { need, restricted, requirement, advice }] of Object.entries(land)) {
    if (advice) {
      assert.ok(need && !restricted && !requirement, area)
      if (!overnight.includes(area))
        assert.doesNotMatch(need, /permit|\bpass\b|reserv|clos(e|ed|es|ure)\b.*(rain|winter|for)/i, area)
    } else if (need) assert.ok(accessCheck(area, false).issue, area)
    if (restricted) assert.ok(accessCheck(area, false, '2026-07-01', ['Elsewhere']).issue, area)
  }
})

test('a download never counts as complete while it runs, and says nothing once it stops', () => {
  const plan = planTrip(tramway.slice(0, 1), 'https://example.org/', [])
  const control = new AbortController()
  const at = (files) => progressOf({ control, check: { plan, pinned: new Set(files) }, message: '' })
  assert.equal(progressOf({ control, message: '' }), 'Downloading 0%')
  assert.equal(at([]), 'Downloading 0%')
  assert.equal(at(plan.files), 'Downloading 99%')
  assert.equal(progressOf({ message: 'Paused' }), '')
  assert.equal(progressOf({ control, waiting: true, message: '' }), 'Waiting to download')
  assert.equal(selectionOf(['b', 'a']), selectionOf(['a', 'b']))
})

test('copy history belongs to one meeting and date', async () => {
  const { meetingKey } = await import('../src/groupLink.ts')
  const url = 'https://example.org/?channel=jaredsartini&area=Horse+Flats'
  const saturday = meetingKey(url, '2026-12-19')
  assert.equal(meetingKey(url + '&meet=1', '2026-12-19'), saturday)
  assert.notEqual(meetingKey(url, '2026-12-18'), saturday)
  assert.notEqual(meetingKey(url + '&meet=3', '2026-12-19'), saturday)
})

test('a chosen day counts until it has passed, and no further than the forecast', async () => {
  const { inReach, likelyDay } = await import('../src/outingDate.ts')
  for (const date of ['2026-12-18', '2026-12-19', '2026-12-25'])
    assert.ok(inReach(date, '2026-12-18'), date)
  for (const date of [undefined, null, '', 'soon', '2026-12-17', '2026-12-26', '2026-12-32'])
    assert.ok(!inReach(date, '2026-12-18'), String(date))
  // Without one it is the coming Saturday, and today on a weekend.
  for (const [today, day] of [
    ['2026-12-14', '2026-12-19'],
    ['2026-12-18', '2026-12-19'],
    ['2026-12-19', '2026-12-19'],
    ['2026-12-20', '2026-12-20'],
    ['2026-12-28', '2027-01-02'],
  ])
    assert.equal(likelyDay(today), day)
})
