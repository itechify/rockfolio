import { problemOf, type Climb } from './catalog.ts'
import { matchesBand, scales } from './circuit.ts'
import { planWalk } from './geo.ts'
import type { Marks } from './marks.ts'
import { encodeReply, overlap, type Reply } from './replies.ts'
import { sorts, walking, type Band } from './view.ts'

/** A split grade that reaches the band isn't strictly below it. Never compare routes with V grades. */
export function warmUp(items: Climb[], band: Band, scale: string[]) {
  const easy = items.slice().sort(sorts.Easiest)
  const below = easy.find(
    (c) =>
      c.filters.length &&
      c.filters.every((g) => {
        const index = scale.indexOf(g)
        return index >= 0 && index < scale.indexOf(band[0])
      }),
  )
  const climb = below ?? easy.find((c) => matchesBand(c, band, scale))
  if (climb) return { climb, below: !!below }
}

// Use the same starting order as a shared list. Adding a pick can change both the
// starting lot and the direction of the walk, so compare complete round trips.
function route(items: Climb[]) {
  const walk = planWalk(items.slice().sort(sorts[walking]), null)
  const stops: { parking?: string; driveMeters?: number; climbs: Climb[] }[] = []
  const unknown: Climb[] = []
  for (const c of walk.list) {
    const leg = walk.legs.get(c.id)
    if (!leg) {
      unknown.push(c)
      continue
    }
    if (!stops.length || leg.drive) {
      const lot = leg.drive ? leg.drive.lot : walk.start
      stops.push({
        parking: lot ? lot.name || 'Mapped parking' : undefined,
        driveMeters: leg.drive?.from ? leg.drive.meters : undefined,
        climbs: [],
      })
    }
    stops.at(-1)!.climbs.push(c)
  }
  return { walk, stops, unknown, partial: !!unknown.length || stops.some((s) => !s.parking) }
}

export function compromise(
  replies: Reply[],
  included: string[],
  catalog: Climb[],
  marks: Marks,
  only?: string,
) {
  const shared = new Map<string, Climb>()
  const picks = replies.map((reply) => {
    const key = encodeReply(reply)
    const match = overlap(reply, catalog, marks)
    if (!only || reply.area === only) for (const c of match.shared) shared.set(problemOf(c.id), c)
    return { reply, key, selected: included.includes(key), ...match }
  })
  const chosen = new Map(shared)
  for (const { selected, reply } of picks) {
    if (!selected || (only && reply.area !== only)) continue
    for (const c of reply.problems) if (!chosen.has(problemOf(c.id))) chosen.set(problemOf(c.id), c)
  }
  const base = route([...shared.values()])
  const day = chosen.size === shared.size ? base : route([...chosen.values()])
  const grades = scales(catalog)
  const partners = picks.map((pick) => {
    const { band, problems } = pick.reply
    const scale = band && grades.find((g) => g.includes(band[0]))
    const missing = problems.filter((c) => !chosen.has(problemOf(c.id)))
    const warmup = band && scale ? warmUp(day.walk.list, band, scale) : undefined
    return { ...pick, missing, warmup }
  })
  const drives = day.walk.drives - base.walk.drives
  // A new stop can come first. Check the effect of dropping the added requests
  // at each stop together (two picks might share the same additional parking).
  // With no shared starting point, the first stop is free.
  const stops = day.stops.map((stop, i) => {
    const additions = stop.climbs.filter((c) => !shared.has(problemOf(c.id)))
    const extra =
      drives > 0 &&
      additions.length > 0 &&
      (base.stops.length
        ? route(day.walk.list.filter((c) => !additions.includes(c))).walk.drives < day.walk.drives
        : i > 0)
    const requests = extra
      ? partners
          .filter(
            (p) =>
              p.selected &&
              p.reply.problems.some((c) => additions.some((a) => problemOf(a.id) === problemOf(c.id))),
          )
          .map((p) => p.reply)
      : []
    return { ...stop, requests }
  })
  return {
    partners,
    stops,
    driveMeters: stops.reduce((sum, s) => sum + (s.driveMeters ?? 0), 0),
    longDrive: stops.some((s) => (s.driveMeters ?? 0) > 60 * 1609.344),
    unknown: day.unknown,
    partial: base.partial || day.partial,
    climbs: day.walk.list,
    shared: shared.size,
    drives,
    meters: day.walk.onFoot - base.walk.onFoot,
  }
}

export type Compromise = ReturnType<typeof compromise>
