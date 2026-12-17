import { areas, groupBy, type Climb, type Point } from './catalog.ts'
import { distance } from './geo.ts'

type Stop = { area: string; center: Point; items: Climb[] }

/** Start with the most footage, then always choose the closest unvisited area. */
export function tourStops(climbs: Climb[]) {
  const remaining: Stop[] = []
  for (const [area, items] of groupBy(climbs, (c) => c.area)) {
    const point = items.find((c) => c.point)?.point
    if (point) remaining.push({ area, center: areas[area]?.center ?? point, items })
  }
  remaining.sort((a, b) => b.items.length - a.items.length)
  const stops: Stop[] = []
  while (remaining.length && stops.length < 8) {
    const { center } = remaining[0]
    stops.push(remaining.shift()!)
    remaining.sort((a, b) => distance(center, a.center) - distance(center, b.center))
  }
  return stops
}
