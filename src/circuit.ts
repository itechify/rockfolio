import { oneVideoEach, type Climb } from './catalog.ts'
import { distance, planWalk, type Finder } from './geo.ts'
import { gradeOrder, isBoulderGrade, type Band } from './view.ts'

/** One numbered stop can have several climbs. Distances are on foot, in meters. */
export type CircuitStop = {
  anchor?: string
  name: string
  ids: string[]
  drive?: { back?: number; parking: string | null; approach?: number }
}
/** The discipline and each climber's grades, which is all a shared circuit link carries. */
export type Group = { type: string; bands: Band[] }

export function scales(items: Climb[]) {
  const grades = gradeOrder(items)
  return [grades.filter(isBoulderGrade), grades.filter((g) => g.startsWith('5.'))].filter(
    (s) => s.length,
  )
}

export function matchesBand(c: Climb, [low, high]: Band, scale: string[]) {
  const from = scale.indexOf(low)
  const to = scale.indexOf(high)
  return (
    from >= 0 &&
    c.filters.some((g) => {
      const at = scale.indexOf(g)
      return at >= from && at <= to
    })
  )
}

/** The smallest change to either end that brings a local grade into reach. */
export function nearestBand(items: Climb[], band: Band, scale: string[]): Band | undefined {
  const grades = new Set(items.flatMap((c) => c.filters))
  const from = scale.indexOf(band[0])
  const to = scale.indexOf(band[1])
  const gap = (g: string) => Math.max(from - scale.indexOf(g), scale.indexOf(g) - to, 0)
  const closest = scale.filter((g) => grades.has(g)).sort((a, b) => gap(a) - gap(b))[0]
  if (!closest || !gap(closest)) return
  return scale.indexOf(closest) < from ? [closest, band[1]] : [band[0], closest]
}

function near(a: Climb, b: Climb) {
  return a.precise && b.precise && a.point && b.point && distance(a.point, b.point) <= 40
}

/** Keep named rocks intact, then combine adjacent rocks around a fixed anchor.
 * Never infer proximity from a shared area center or chain a long line of rocks together. */
export function clustersForDay(items: Climb[]) {
  const rocks = new Map<string, Climb[]>()
  for (const c of items) {
    const name = c.crag || (!c.precise && c.sector)
    const key = name ? 'rock:' + name : 'climb:' + c.id
    if (!rocks.has(key)) rocks.set(key, [])
    rocks.get(key)!.push(c)
  }
  const groups: { anchor: Climb; climbs: Climb[] }[] = []
  for (const climbs of rocks.values()) {
    const anchor = climbs.find((c) => c.precise && c.point) ?? climbs[0]
    const group = groups.find((g) => near(g.anchor, anchor))
    if (group) group.climbs.push(...climbs)
    else groups.push({ anchor, climbs })
  }
  return groups
}

function stopName(anchor: Climb, climbs: Climb[]) {
  const names = [...new Set(climbs.map((c) => c.crag || c.sector || c.name))]
  if (names.length === 1) return names[0]
  if (anchor.sector && climbs.every((c) => c.sector === anchor.sector)) return anchor.sector
  return names.join(' & ')
}

export function rankedStops(items: Climb[], bands: Band[], scale: string[]) {
  const matches = oneVideoEach(items.filter((c) => bands.some((b) => matchesBand(c, b, scale))))
  return clustersForDay(matches)
    .map(({ anchor, climbs }) => {
      const options = bands.map((b) => climbs.filter((c) => matchesBand(c, b, scale)))
      const coverage = options.filter((list) => list.length).length
      return { anchor, climbs, options, coverage, name: stopName(anchor, climbs) }
    })
    .sort(
      (a, b) =>
        b.coverage - a.coverage ||
        b.climbs.length - a.climbs.length ||
        Number(b.anchor.precise) - Number(a.anchor.precise),
    )
}

export function forDiscipline(items: Climb[], type: string) {
  return type ? items.filter((c) => c.type === type) : items
}

/** A short day with at most three moves. Reserve a stop for anyone who
 * would otherwise miss out, then fill the remaining places in score order. */
export function circuit(items: Climb[], bands: Band[], scale: string[], find?: Finder, type = '') {
  const ranked = rankedStops(forDiscipline(items, type), bands, scale)
  const chosen = new Set<(typeof ranked)[number]>()
  for (const stop of ranked)
    if (
      stop.options.some((options, i) => options.length && ![...chosen].some((s) => s.options[i].length))
    )
      chosen.add(stop)
  // Prefer another stop within walking distance of the best rock over a
  // drive across the area for a few more options for the same number of people.
  const first = ranked[0]?.anchor
  const nearby = ({ anchor }: (typeof ranked)[number]) =>
    !!(
      first.precise &&
      first.point &&
      anchor.precise &&
      anchor.point &&
      distance(first.point, anchor.point) <= 1500
    )
  const candidates = ranked.sort(
    (a, b) => b.coverage - a.coverage || Number(nearby(b)) - Number(nearby(a)),
  )
  for (const stop of candidates) {
    if (chosen.size >= 4) break
    chosen.add(stop)
  }
  const byAnchor = new Map([...chosen].map((stop) => [stop.anchor, stop]))
  const walk = planWalk([...byAnchor.keys()], null, find)
  const stops = walk.list.map((c) => byAnchor.get(c)!)
  const selected = stops.map((s) => [...new Set(s.options.flat())])
  const itinerary: CircuitStop[] = stops.map(({ anchor, name }, i) => {
    const leg = walk.legs.get(anchor.id)
    return {
      name,
      anchor: anchor.id,
      ids: selected[i].map((c) => c.id),
      drive: leg?.drive && {
        back: leg.back?.meters,
        parking: leg.drive.lot?.name ?? null,
        approach: leg.meters,
      },
    }
  })
  return {
    itinerary,
    walk,
    stops,
    names: stops.map((s) => s.name),
    climbs: selected.flat(),
    moves: Math.max(0, stops.length - 1),
  }
}
