import { sandstone, type Climb } from './catalog.ts'
import type { Check } from './downloadTrip.ts'
import { precipitation, rainWindow, sky, type Day } from './forecast.ts'
import { distanceLabel, planWalk, type Finder } from './geo.ts'
import { celsius, metric } from './here.ts'
import { land } from './season.ts'
import { directions } from './share.ts'
import { covers, estimate } from './trip.ts'

export type Item = {
  title: string
  detail: string
  // No issue means ready. Null means the check doesn't apply to this outing.
  issue?: string | null
  /** Heads information that has nothing to confirm, so it is shown but not counted. */
  note?: string
  link?: string
}

/**
 * Ask only about a pass, permit, reservation or closure that applies to this day and parking (all of
 * it, on a day with drives in between). With
 * either unknown, it might. A requirement for some hours doesn't say that you need the document, since
 * a plan has no arrival time.
 */
export function accessCheck(area: string, confirmed: boolean, date = '', parking: string[] = []) {
  const access = land[area]
  const need = access?.need
  const rule = access?.requirement
  const month = Number(date.slice(5, 7))
  const possible =
    rule &&
    (!rule.months || !month || rule.months.includes(month)) &&
    !(parking.length && parking.every((name) => rule.elsewhere?.includes(name)))
  const applies = possible && (!rule.months || !!month) && !rule.from && !rule.until && !rule.elsewhere
  const ask = !!need && (access.restricted || (rule ? possible : !access.advice))
  return {
    title: 'Access',
    detail: need || (access ? 'No special requirements listed.' : 'No access notes. Check locally.'),
    issue: !ask
      ? null
      : confirmed
        ? undefined
        : applies
          ? rule.document + ' not confirmed'
          : 'Check access',
    ...(!ask && (need || !access) && { note: need ? 'Good to know' : 'Check locally' }),
    action: applies ? 'I have it' : 'I checked',
    link: access?.page,
  }
}

/** @param busy What a download that hasn't finished is doing. */
export function downloadCheck(check?: Check, busy = '') {
  const title = 'Offline'
  if (!check) return { title, detail: 'Checking this device…', issue: 'Checking download' }
  const { plan, pinned, catalog, have } = check
  const missing = [
    !catalog && 'catalog',
    !covers(plan.photos, pinned) && 'photos',
    !covers(plan.map, pinned) && 'walking map',
    !covers(plan.approach, pinned) && 'trails',
  ].filter(Boolean)
  const saved = plan.files.some((file) => pinned.has(file))
  const issue = !missing.length ? undefined : busy || (saved ? 'Partially saved' : 'Not saved offline')
  const detail = !issue
    ? plan.map.length
      ? 'Photos, walking map, trails and catalog saved.'
      : 'Photos and catalog saved. No mapped approach.'
    : (check.status === 'cached' ? 'Browsing cache only. ' : '') +
      'Still to save · ' +
      missing.join(', ')
  // Files can be here from another trip, before this one has started.
  const action = check.started ? 'Resume download' : saved ? 'Finish download' : 'Download for offline'
  return { title, issue, detail, action, bytes: estimate(plan.files, have) }
}

/** Use circuit anchors in the same order as the planner, including meet-only stops. */
export function parkingCheck(
  items: Climb[],
  find: Finder,
  meeting?: Climb,
): Item & { places?: string[] } {
  const title = 'Parking & start'
  const walk = planWalk(meeting ? [meeting] : items, null)
  const first = walk.list[0]
  const lot = walk.start
  if (!lot || !first?.precise || !first.point) {
    const gym = items.every((c) => c.type === 'Gym')
    return {
      title,
      detail: gym ? 'Indoor climbing' : 'No mapped parking. Check the approach locally.',
      issue: gym ? null : 'Find parking',
    }
  }
  const point = lot.park ?? lot.at
  const way = find(lot.at, first.point, first.area)
  const drives = [...walk.legs.values()].flatMap(({ drive }) => (drive ? [drive.lot?.name ?? ''] : []))
  return {
    title,
    places: [lot.name, ...drives],
    link: directions(point),
    detail:
      (drives.length ? 'First stop · ' : '') +
      (lot.name || 'Mapped parking') +
      '\n' +
      point[1] +
      ', ' +
      point[0] +
      '\n' +
      distanceLabel(way.meters, metric) +
      (lot.park ? ' from the top' : '') +
      ' to ' +
      first.name +
      (way.onTrail ? ' · trail estimate' : ' · straight line'),
  }
}

export function weatherCheck(
  area: string,
  date: string,
  days: Day[] = [],
  fell?: number,
  age?: number,
  partial?: boolean,
  online = true,
  last?: string,
): Item {
  const title = 'Weather'
  const day = days.find((d) => d.date === date)
  const { recent, forecast, incomplete } = rainWindow(days, fell, day, last)
  const wet = sandstone(area) && (recent || (day && (forecast || precipitation(day))))
  const minutes = Math.floor((age ?? 0) / 60000)
  const when =
    minutes < 1 ? 'just now' : minutes < 60 ? minutes + ' min ago' : Math.floor(minutes / 60) + ' h ago'
  const stale = minutes >= 60
  const detail = [
    day
      ? [
          sky(day.code),
          day.low + '–' + day.high + (celsius ? '°C' : '°F'),
          day.rain == null ? 'Rain chance unknown' : day.rain + '% rain or snow',
          day.wind >= (metric ? 40 : 25) && 'Wind ' + day.wind + (metric ? ' km/h' : ' mph'),
        ]
          .filter(Boolean)
          .join(' · ')
      : 'No forecast for this day.',
    age !== undefined &&
      'Forecast from ' + when + (stale && online ? ' — refresh before you lose signal.' : ''),
    recent ? 'Rain or snow in the last 3 days.' : fell == null && 'Recent rain unknown.',
    partial && 'Some readings missing.',
    day && forecast && 'Rain or snow possible before arrival.',
    wet && 'Wet sandstone breaks. Wait at least 72 hours after rain, longer in cold or shade.',
  ]
    .filter(Boolean)
    .join('\n')
  const issue = wet
    ? 'Check wet sandstone'
    : !day
      ? 'Forecast missing'
      : stale && online
        ? 'Refresh forecast'
        : precipitation(day)
          ? 'Check rain or snow'
          : day.rain == null || incomplete || (sandstone(area) && fell == null)
            ? 'Check rain risk'
            : undefined
  // Without a signal there is nothing to do about its age.
  if (!issue && stale) return { title, detail, issue: null, note: 'Saved forecast' }
  return { title, detail, issue }
}

/** @param own Planned here, not opened from a partner's link, which has nothing left to share. */
export function groupCheck(meeting: string, status?: string, own = false): Item {
  if (!status && !own) return { title: 'Plan link', detail: meeting, issue: null, note: 'Good to know' }
  return {
    title: 'Plan link',
    detail:
      meeting +
      '\nPlan link ' +
      (status
        ? status + ' on this device. Confirm with your group.'
        : 'not copied or shared from this device.'),
    issue: status ? undefined : 'Share the plan',
  }
}

export function checklist(place: string, rows: Item[]) {
  const applicable = rows.filter((row) => row.issue !== null)
  const pending = applicable.filter((row) => row.issue)
  const summary =
    applicable.length -
    pending.length +
    ' of ' +
    applicable.length +
    ' ready' +
    (pending.length ? ' · ' + pending[0].issue : '')
  const text = [
    'Before you leave · ' + place,
    summary + '\nCheck access and downloads on your own device too.',
    ...rows
      .filter((row) => row.issue !== null || row.note)
      .map(({ title, issue, note, detail, link }) =>
        [
          (note ? '' : issue ? '[ ] ' : '[x] ') + title + (note || issue ? ' · ' + (note || issue) : ''),
          detail,
          link,
        ]
          .filter(Boolean)
          .join('\n'),
      ),
  ].join('\n\n')
  return { summary, text }
}
