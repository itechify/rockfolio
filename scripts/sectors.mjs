// Where the far parts of an area lie, for climbs known to be in one without an exact position:
// `node scripts/sectors.mjs`. Any channel's climbs there place it. src/sectors.json gets those that
// the middle of the whole area would put somewhere else entirely.
import { readFileSync, writeFileSync } from 'node:fs'
import { areas, portfolios } from '../src/catalog.ts'

/** In meters. From here on it is another hike or another drive. */
const far = 1500
const all = Object.values(portfolios).flat()
// The weekly check runs this before it installs any package, which src/geo.ts would need.
const middle = (points) => [0, 1].map((i) => points.reduce((sum, p) => sum + p[i], 0) / points.length)
/** In meters, accurate enough within an area. */
function distance(a, b) {
  const x = (a[0] - b[0]) * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180)
  return Math.hypot(x, a[1] - b[1]) * 111195
}
/** [area, name, point] for each part that an unplaced climb needs. */
export function farParts() {
  const found = new Map()
  for (const c of all) {
    const { center } = areas[c.area] ?? {}
    if (c.precise || !center) continue
    for (const name of [c.crag, c.sector]) {
      if (!name || found.has(c.area + '|' + name)) continue
      const there = all.filter(
        (o) => o.precise && o.area === c.area && [o.crag, o.sector].includes(name),
      )
      const spots = [...new Map(there.map((o) => [o.point.join(), o])).values()]
      if (!spots.length) continue
      const point = middle(spots.map((o) => o.point)).map((n) => Number(n.toFixed(5)))
      const wide = Math.max(...spots.map((o) => distance(o.point, point)))
      // A part nearly as wide as it is far would only trade one guess for another.
      if (distance(point, center) >= Math.max(far, 2 * wide)) found.set(c.area + '|' + name, point)
    }
  }
  return [...found].map(([key, point]) => [...key.split('|'), point])
}
if (import.meta.main) {
  const table = {}
  for (const [area, name, point] of farParts().sort()) (table[area] ??= {})[name] = point
  const file = new URL('../src/sectors.json', import.meta.url)
  // One line each, as Prettier has it.
  const text = JSON.stringify(table, null, 2).replace(/\[\s+(\S+)\s+(\S+)\s+\]/g, '[$1 $2]') + '\n'
  if (text !== readFileSync(file, 'utf8')) writeFileSync(file, text)
  console.log(farParts().length, 'far parts')
}
