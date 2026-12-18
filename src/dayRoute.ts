import type { Climb } from './catalog.ts'
import { planWalk } from './geo.ts'
import { sorts, walking } from './view.ts'

// Use the same starting order as a shared list. Adding a pick can change both the
// starting lot and the direction of the walk, so compare complete round trips.
/** @param kept Whether the order is settled, as in a shared plan. */
export function dayRoute(items: Climb[], kept = false) {
  const walk = planWalk(kept ? items : items.slice().sort(sorts[walking]), null, undefined, kept)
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
  return {
    walk,
    stops,
    unknown,
    driveMeters: stops.reduce((sum, s) => sum + (s.driveMeters ?? 0), 0),
    longDrive: stops.some((s) => (s.driveMeters ?? 0) > 60 * 1609.344),
    partial: !!unknown.length || stops.some((s) => !s.parking),
  }
}
