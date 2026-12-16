// Climbs far above or below the point that their area's forecast and season are for.
import { climbs, type Climb } from './catalog.ts'
import heights from './heights.json' with { type: 'json' }
import { celsius, metric } from './here.ts'
import { years } from './season.ts'

const known: Record<string, number> = heights
/** In meters, or 0 for a climb that shares its area's weather. */
export const heightOf = (c: Climb) => (c.precise && c.point && known[c.point.join()]) || 0
/** What climbs that lie together have in common, or 0 if they don't. */
export function sharedHeight(items: Climb[]) {
  const all = items.map(heightOf)
  return all[0] && all.every((m) => Math.abs(m - all[0]) < 150) ? all[0] : 0
}
export const heightLabel = (meters: number) =>
  (metric ? Math.round(meters / 10) * 10 : Math.round((meters * 3.28084) / 50) * 50).toLocaleString(
    'en-US',
  ) + (metric ? ' m' : ' ft')
/** Air cools by about 6.5 °C with each kilometer. */
export function warmth(meters: number, area: string) {
  const cooler = ((meters - years[area].elevation) / 1000) * 6.5 * (celsius ? 1 : 1.8)
  return Math.round(Math.abs(cooler)) + '° ' + (cooler > 0 ? 'cooler' : 'warmer')
}
/** How far an area's forecast can be off, at the climb whose height differs the most. */
export function spread(area: string) {
  const base = years[area]?.elevation
  const found = climbs.filter((c) => c.area === area && heightOf(c)).map(heightOf)
  if (!found.length) return ''
  const most = found.reduce((a, b) => (Math.abs(b - base) > Math.abs(a - base) ? b : a))
  const end = most > base ? 'highest' : 'lowest'
  return `This is for ${heightLabel(base)}. The ${end} climbs here, at ${heightLabel(most)}, are usually ${warmth(most, area)}.`
}
