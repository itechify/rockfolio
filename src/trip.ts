// Cache keys for a walking trip. The caller supplies the site root and the map keys
// already seen by this browser, so planning never makes a network request.
import { areas, groupBy, type Climb, type Point } from './catalog.ts'
import { parkingNear } from './geo.ts'
import { groundFile } from './ground.ts'
import { elevationTiles } from './style.ts'

/** A screen of margin around each area's bounds. Keep distant areas separate. */
export function walkingTiles(points: Point[], from = 10, to = 14) {
  const tiles: string[] = []
  if (!points.length) return tiles
  for (let z = from; z <= to; z++) {
    const n = 2 ** z
    const xs = points.map(([lng]) => (n * (lng + 180)) / 360)
    const ys = points.map(
      ([, lat]) => (n * (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI)) / 2,
    )
    const right = Math.min(n - 1, Math.floor(Math.max(...xs) + 1))
    const bottom = Math.min(n - 1, Math.floor(Math.max(...ys) + 1.5))
    for (let x = Math.max(0, Math.floor(Math.min(...xs) - 1)); x <= right; x++)
      for (let y = Math.max(0, Math.floor(Math.min(...ys) - 1.5)); y <= bottom; y++)
        tiles.push([z, x, y].join('/'))
  }
  return tiles
}

export function planTrip(items: Climb[], base: string, seen: string[]) {
  const full = (path: string) => new URL(path, base).href
  const photos = new Set(items.flatMap((c) => [full(c.small), full(c.thumb)]))
  const tiles = new Set<string>()
  const approach: string[] = []
  const weather: string[] = []
  const groups = groupBy(items, (c) => c.area)
  for (const [name, group] of groups) {
    if (areas[name]?.center) weather.push(name)
    const points: Point[] = []
    for (const c of group) {
      if (!c.point || c.type === 'Gym') continue
      points.push(c.point)
      const lot = parkingNear(c)
      if (lot) points.push(lot.at)
      if (lot?.park) points.push(lot.park)
    }
    if (!points.length) continue
    approach.push(full(groundFile(name)))
    for (const tile of walkingTiles(points)) tiles.add(tile)
  }
  const map = [...tiles].map((tile) => elevationTiles.replace('{z}/{x}/{y}', tile))
  // MapLibre tiles the local road and trail data on device. OpenFreeMap doesn't
  // permit bulk requests from browsers. Pin visited detail at the worker's keys.
  if (map.length)
    for (const key of seen) {
      if (!key.startsWith('https://tiles.openfreemap.org/')) continue
      const xyz = key.match(/\/(\d+\/\d+\/\d+)(?:\.pbf)?$/)?.[1]
      if (key.endsWith('/planet') || key.includes('/fonts/') || (xyz && tiles.has(xyz))) map.push(key)
    }
  const files = [...new Set([...approach, ...photos, ...map])]
  return { photos: [...photos], map, approach, weather, files, names: groups.map(([name]) => name) }
}

export function unshared(files: string[], others: { files: string[] }[]) {
  const shared = new Set(others.flatMap((t) => t.files))
  return files.filter((key) => !shared.has(key))
}

/** Planning estimates based on typical file sizes, in bytes. */
export function estimate(files: string[], have = new Set<string>()) {
  let bytes = 0
  for (const file of new Set(files))
    if (!have.has(file))
      bytes += file.includes('/small/')
        ? 16000
        : file.includes('/thumbs/')
          ? 72000
          : file.includes('/trails/')
            ? 100000
            : file.endsWith('.png')
              ? 100000
              : 45000
  return bytes
}

/** Extra detail from browsing OpenFreeMap is optional. The local walking map is required. */
export function covers(files: string[], pinned: Set<string>) {
  return files.every((file) => pinned.has(file) || file.startsWith('https://tiles.openfreemap.org/'))
}

export function coverage(
  plan: ReturnType<typeof planTrip>,
  {
    catalog,
    weather,
    pinned,
    have,
  }: { catalog: boolean; weather: Set<string>; pinned: Set<string>; have: Set<string> },
) {
  if (!catalog || !plan.weather.every((name) => weather.has(name))) return 'missing'
  if (covers(plan.files, pinned)) return 'pinned'
  return covers(plan.files, have) ? 'cached' : 'missing'
}
