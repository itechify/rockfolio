import { sandstone, type Climb } from './catalog.ts'
import type { Check } from './downloadTrip.ts'
import { precipitation, rainWindow, sky, type Day } from './forecast.ts'
import { distanceLabel, planWalk, type Finder } from './geo.ts'
import { celsius, metric } from './here.ts'
import type { QuickPlan } from './sessionWindow.ts'
import { land } from './season.ts'
import { directions } from './share.ts'
import { covers, estimate } from './trip.ts'

export type Item = {
  title: string
  detail: string
  // No issue means ready. Null means the check doesn't apply to this outing.
  issue?: string | null
  link?: string
}

export function accessCheck(area: string, confirmed: boolean, date = '', arrival = '', point = '') {
  const access = land[area]
  const need = access?.need
  const rule = access?.requirement
  const applies =
    rule &&
    (!rule.months || rule.months.includes(Number(date.slice(5, 7)))) &&
    (!rule.from || arrival >= rule.from) &&
    (!rule.until || (!!arrival && arrival < rule.until)) &&
    (!rule.point || point === rule.point)
  return {
    title: 'Access',
    detail: need || (access ? 'No special requirements listed.' : 'No access notes. Check locally.'),
    issue:
      access && !need
        ? null
        : confirmed
          ? undefined
          : applies
            ? rule.document + ' not confirmed'
            : 'Check access',
    action: applies ? 'I have it' : 'I checked',
    link: access?.page,
  }
}

export function downloadCheck(check?: Check) {
  const title = 'Offline'
  if (!check) return { title, detail: 'Checking this device…', issue: 'Checking download' }
  const { plan, pinned, catalog, weather, have } = check
  const missing = [
    !catalog && 'catalog',
    !covers(plan.photos, pinned) && 'photos',
    !covers(plan.map, pinned) && 'topo',
    !covers(plan.approach, pinned) && 'trails',
    plan.weather.some((name) => !weather.has(name)) && 'forecast',
  ].filter(Boolean)
  const saved = plan.files.some((file) => pinned.has(file))
  const issue = !missing.length ? undefined : saved ? 'Partially saved' : 'Download incomplete'
  const detail = !issue
    ? plan.map.length
      ? 'Photos, topo, trails and catalog saved.'
      : 'Photos and catalog saved. No mapped approach.'
    : (check.status === 'cached' ? 'Browsing cache only. ' : '') +
      'Still to save · ' +
      missing.join(', ')
  return { title, issue, detail, bytes: estimate(plan.files, have) }
}

/** Use circuit anchors in the same order as the planner, including meet-only stops. */
export function parkingCheck(
  items: Climb[],
  find: Finder,
  meeting?: Climb,
  quick?: QuickPlan,
): Item & { point?: string } {
  const title = 'Parking & start'
  const walk = planWalk(meeting ? [meeting] : items, null)
  const first = quick ? items[0] : walk.list[0]
  const lot = quick?.lot ?? walk.start
  if (!lot || !first?.precise || !first.point) {
    const gym = items.every((c) => c.type === 'Gym')
    return {
      title,
      detail: gym ? 'Indoor session' : 'No mapped parking. Check the approach locally.',
      issue: gym ? null : 'Find parking',
    }
  }
  const point = lot.park ?? lot.at
  const way = quick?.approach ?? find(lot.at, first.point, first.area)
  return {
    title,
    point: lot.name,
    link: directions(point),
    detail:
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
): Item {
  const title = 'Weather'
  const day = days.find((d) => d.date === date)
  const { recent, forecast, incomplete } = rainWindow(days, fell, day)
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
    age !== undefined && 'Forecast from ' + when + (stale ? ' — refresh before you lose signal.' : ''),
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
      : stale
        ? 'Refresh forecast'
        : precipitation(day)
          ? 'Check rain or snow'
          : day.rain == null || incomplete || (sandstone(area) && fell == null)
            ? 'Check rain risk'
            : undefined
  return { title, detail, issue }
}

export function groupCheck(meeting: string, status?: string): Item {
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
    ...applicable.map(({ title, issue, detail, link }) =>
      [(issue ? '[ ] ' : '[x] ') + title + (issue ? ' · ' + issue : ''), detail, link]
        .filter(Boolean)
        .join('\n'),
    ),
  ].join('\n\n')
  return { summary, text }
}
