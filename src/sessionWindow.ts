import { areas, type Climb } from './catalog.ts'
import { parkingNear, walkingOrder, walkTime, type Finder } from './geo.ts'
import { areaDate, dateLabel } from './outingDate.ts'
import { sessionClimbs } from './session.ts'
import { daylight, zones } from './sun.ts'
import type { Day } from './forecast.ts'

/** Work in local wall minutes. All of these areas change clocks outside daylight hours. */
export function localDay(area: string, now: number, days?: Day[], date = areaDate(area, now)) {
  const { center, region } = areas[area] ?? {}
  const timeZone = zones[region]
  if (!center || !timeZone) return
  const today = areaDate(area, now)
  const sun = daylight(center, date)
  const civil = daylight(center, date, -6)
  if (!sun || !civil) return
  const local = (time: number) => minutes(new Date(time).toLocaleTimeString('sv', { timeZone }))
  const label = dateLabel(date)
  const sunset = local(sun.set)
  const dusk = local(civil.set)
  // Respect the earlier closing times in the area access notes.
  const closes =
    area === 'Mt. Woodson' || area === 'Albarracín' ? sunset : area === 'Simpson Park' ? 20 * 60 : dusk
  return {
    label,
    date,
    today,
    elapsed: date < today ? 1440 : date === today ? local(now) : 0,
    sunrise: local(Math.ceil(sun.rise / 60000) * 60000),
    sunset,
    dusk,
    closes,
    forecast: days?.find((d) => d.date === date),
  }
}

export const validTime = (value: string) =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
function minutes(value: string) {
  const [h, m] = value.split(':')
  return Number(h) * 60 + Number(m)
}

export function windowFor(
  day: Pick<NonNullable<ReturnType<typeof localDay>>, 'sunrise' | 'closes' | 'dusk' | 'elapsed'>,
  arrive: string,
  back: string,
) {
  if (!validTime(arrive) || !validTime(back)) return
  const arrival = minutes(arrive)
  const nextDay = minutes(back) < arrival
  const deadline = minutes(back) + (nextDay ? 1440 : 0)
  const start = Math.max(day.sunrise, arrival, day.elapsed)
  const end = Math.min(day.dusk, day.closes, deadline)
  const limit = end === day.dusk ? 'Civil dusk' : end === day.closes ? 'Access ends' : 'At car'
  const reason =
    deadline === arrival
      ? 'Arrival and return are the same.'
      : arrival >= day.dusk || deadline <= day.sunrise
        ? 'No daylight in this window.'
        : arrival >= day.closes
          ? 'Access ends by arrival.'
          : ''
  return {
    reason,
    passed: day.elapsed >= end,
    end,
    nextDay,
    limit,
    available: Math.max(0, end - start),
    early: arrival < day.sunrise && deadline > day.sunrise,
  }
}

export const climbMinutes = (c: Climb) => (c.type === 'Route' ? 60 : 30)

/** Short, single-lot walks only. A tram trip has no reliable car-to-car time here. */
export function shortWalks(items: Climb[], find: Finder) {
  const lots = new Map<string, { climb: Climb; lot: NonNullable<ReturnType<typeof parkingNear>> }[]>()
  for (const climb of sessionClimbs(items.filter((c) => c.precise && c.point))) {
    const lot = parkingNear(climb)
    if (!lot || lot.park) continue
    const key = lot.at.join()
    const group = lots.get(key) ?? []
    group.push({ climb, lot })
    lots.set(key, group)
  }
  // Limit trail searches to three nearby climbs per lot, including in a large area.
  return [...lots.values()]
    .flatMap((group) => {
      group.sort((a, b) => a.lot.meters - b.lot.meters)
      const {
        lot,
        climb: { area },
      } = group[0]
      const order = walkingOrder(
        group.slice(0, 3).map((g) => g.climb),
        lot.at,
      )
      let between = 0,
        budget = 0
      const moves: number[] = []
      const approach = find(lot.at, order[0].point!, area)
      const inbound = Math.ceil(walkTime(approach))
      return order.map((climb, i) => {
        if (i) {
          const move = Math.ceil(walkTime(find(order[i - 1].point!, climb.point!, area)))
          moves.push(move)
          between += move
        }
        const outbound = Math.ceil(walkTime(find(climb.point!, lot.at, area)))
        budget += climbMinutes(climb)
        return {
          list: order.slice(0, i + 1),
          lot,
          approach,
          inbound,
          moves: moves.slice(),
          between,
          outbound,
          budget,
          walking: inbound + between + outbound,
        }
      })
    })
    .sort(
      (a, b) =>
        b.list.length - a.list.length || a.walking - b.walking || a.approach.meters - b.approach.meters,
    )
}

export function fitWalk(walks: ReturnType<typeof shortWalks>, available: number) {
  const fit = walks.find((w) => w.walking + w.budget <= available)
  const walk = fit ?? walks.find((w) => w.list.length === 1)
  return walk && { ...walk, fits: !!fit, rock: Math.max(0, available - walk.walking) }
}

export const clock = (minutes: number) =>
  new Date(minutes * 60000).toLocaleTimeString([], {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
  })

export type QuickPlan = {
  ids: string[]
  date: string
  arrive: string
  back: string
  turn: number
  end: number
  lot: Pick<NonNullable<ReturnType<typeof parkingNear>>, 'name' | 'at' | 'park'>
  approach: { meters: number; up: number; onTrail: number }
  inbound: number
  outbound: number
  between: number
  budget: number
}
export function quickPlan(
  walk: ReturnType<typeof shortWalks>[number],
  date: string,
  arrive: string,
  back: string,
  end: number,
): QuickPlan {
  const { lot, approach, inbound, outbound, between, budget } = walk
  return {
    ids: walk.list.map((c) => c.id),
    date,
    arrive,
    back,
    turn: end - outbound,
    end,
    lot: { name: lot.name, at: lot.at },
    approach: { meters: approach.meters, onTrail: approach.onTrail, up: approach.up },
    inbound,
    outbound,
    between,
    budget,
  }
}
export const displayTime = (value: string) => clock(minutes(value))
export function returnTimes(plan: QuickPlan) {
  return 'Head back by ' + clock(plan.turn) + ' · At car ' + clock(plan.end)
}
