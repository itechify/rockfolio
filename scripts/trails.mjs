// Roads, trails, parking and camps around every climb: `node scripts/trails.mjs`.
// The map's own tiles can't be stored ahead of a trip, so areas kept offline bring these along.
// They come from OpenStreetMap through Protomaps' daily build, which is meant to be cut up this way:
// https://docs.protomaps.com/pmtiles/cli#extract. Needs its `pmtiles` command, or PMTILES=/path/to/it.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { VectorTile } from '@mapbox/vector-tile'
import Pbf from 'pbf'
import { areas, portfolios, slug } from '../src/catalog.ts'
import starts from '../src/starts.json' with { type: 'json' }
import { distance } from '../src/geo.ts'

const folder = new URL('../public/trails/', import.meta.url)
const command = process.env.PMTILES ?? 'pmtiles'
/**
 * Small ways matter near the rock. Larger roads show the drive in, and need less detail.
 * `street` keeps whole neighborhoods out.
 */
const near = {
  zoom: 15,
  // As far as the app looks for parking.
  places: 2500,
  reach: 1500,
  street: 800,
  roads: ['highway', 'major_road', 'minor_road', 'path'],
}
const far = { zoom: 13, reach: 6000, places: 0, roads: ['highway', 'major_road'] }
/** What to show besides the ways, and how far apart two of a kind have to be, in meters. */
const apart = { parking: 120, toilets: 150, drinking_water: 150, camp_site: 400, trailhead: 150 }
/** Parking that isn't for climbers, by its name, a lot that closed in 2026, and a ranch behind a locked
 * gate that only guided tours pass (https://www.nps.gov/jotr/planyourvisit/ranchtour.htm). */
const closed =
  /\b(staff|student|employee|handicap|disabled|only|registration|library|school|church|drop.?off|garage|structure|golf|park and ride|moe.s valley climbing|desert queen ranch)\b/i
/** Single pitches and lots have numbers or letters for names. */
const spoken = (name) => (/[a-z]{3}/i.test(name ?? '') ? name : '')
const named = ({ name = '' }) => Number(!!spoken(name)) + Number(/camp|park|trail/i.test(name))

const climbs = Object.values(portfolios)
  .flat()
  .filter((c) => c.point && c.type !== 'Gym')
/** One point for each square of about this many meters. */
function thin(points, size) {
  const step = size / 111000
  return [...new Map(points.map((p) => [p.map((n) => Math.round(n / step)).join(), p])).values()]
}
function box([x, y], reach) {
  const high = reach / 111000
  const wide = high / Math.cos((y * Math.PI) / 180)
  return [x - wide, y - high, x + wide, y + high]
}
const column = (x, zoom) => Math.floor(((x + 180) / 360) * 2 ** zoom)
const row = (y, zoom) =>
  Math.floor(((1 - Math.asinh(Math.tan((y * Math.PI) / 180)) / Math.PI) / 2) * 2 ** zoom)
function tiles(points, { zoom, reach, places }) {
  const found = new Set()
  for (const point of points) {
    const [west, south, east, north] = box(point, Math.max(reach, places))
    for (let x = column(west, zoom); x <= column(east, zoom); x++)
      for (let y = row(north, zoom); y <= row(south, zoom); y++) found.add([zoom, x, y].join('/'))
  }
  return [...found]
}
/** Drop the points that move a line by less than `slack` meters. */
function simplify(line, slack = 3) {
  if (line.length < 3) return line
  const [[ax, ay], [bx, by]] = [line[0], line.at(-1)]
  const wide = 111320 * Math.cos((ay * Math.PI) / 180)
  const [dx, dy] = [(bx - ax) * wide, (by - ay) * 111320]
  let worst = 0
  let at = 0
  line.slice(1, -1).forEach(([x, y], i) => {
    const [px, py] = [(x - ax) * wide, (y - ay) * 111320]
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)))
    const off = Math.hypot(px - t * dx, py - t * dy)
    if (off > worst) [worst, at] = [off, i + 1]
  })
  if (worst < slack) return [line[0], line.at(-1)]
  return [...simplify(line.slice(0, at + 1), slack).slice(0, -1), ...simplify(line.slice(at), slack)]
}
/** The stretches of a line that pass a test, with one more point at each end so that they join up. */
function stretches(line, wanted) {
  const good = line.map(wanted)
  const parts = [[]]
  line.forEach((point, i) => {
    if (good[i - 1] || good[i] || good[i + 1]) parts.at(-1).push(point)
    if (!good[i] && !good[i + 1]) parts.push([])
  })
  return parts.filter((part) => part.length > 1)
}
const short = (point) => point.map((n) => Number(n.toFixed(5)))

const temporary = mkdtempSync(join(tmpdir(), 'trails-'))
try {
  const builds = await (await fetch('https://build-metadata.protomaps.dev/builds.json')).json()
  const planet = 'https://build.protomaps.com/' + builds.at(-1).key
  for (const level of [near, far]) {
    const spots = thin(
      climbs.map((c) => c.point),
      level.reach / 5,
    )
    const coordinates = spots.map((spot) => {
      const [w, s, e, n] = box(spot, Math.max(level.reach, level.places))
      return [
        [
          [w, s],
          [e, s],
          [e, n],
          [w, n],
          [w, s],
        ],
      ]
    })
    const region = join(temporary, level.zoom + '.geojson')
    writeFileSync(region, JSON.stringify({ type: 'MultiPolygon', coordinates }))
    level.file = join(temporary, level.zoom + '.pmtiles')
    const zooms = ['--minzoom=' + level.zoom, '--maxzoom=' + level.zoom]
    execFileSync(command, ['extract', planet, level.file, '--region=' + region, ...zooms, '--quiet'])
  }
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  const parking = {}
  for (const area of Object.keys(areas)) {
    const items = climbs.filter((c) => c.area === area)
    if (!items.length) continue
    const placed = items.filter((c) => c.precise)
    const points = thin(
      (placed.length ? placed : items).map((c) => c.point),
      200,
    )
    const lines = new Map()
    const spots = new Map()
    for (const level of [near, far])
      for (const tile of tiles(points, level)) {
        const [z, x, y] = tile.split('/').map(Number)
        const quiet = { stdio: ['ignore', 'pipe', 'ignore'] }
        let data = execFileSync(command, ['tile', level.file, z, x, y], quiet)
        if (data[0] === 0x1f) data = gunzipSync(data)
        const { roads, pois } = new VectorTile(new Pbf(data)).layers
        const reached = (point, reach) => points.some((c) => distance(c, point) < reach)
        for (let i = 0; i < (roads?.length ?? 0); i++) {
          const way = roads.feature(i)
          const { kind, kind_detail: detail, name = '', service } = way.properties
          if (!level.roads.includes(kind) || /sidewalk|crossing/.test(detail)) continue
          if (/driveway|parking_aisle|drive-through/.test(service)) continue
          const inside = (p) => p.x >= 0 && p.x <= way.extent && p.y >= 0 && p.y <= way.extent
          const shape = way.toGeoJSON(x, y, z).geometry.coordinates
          const parts = way.loadGeometry().length > 1 ? shape : [shape]
          const pixels = way.loadGeometry()
          parts.forEach((part, n) => {
            // Tiles overlap a little, and the larger roads near the rock come in both levels.
            const whole = part.map((point, k) => ({ point, kept: inside(pixels[n][k]) }))
            const reach = (kind === 'minor_road' && level.street) || level.reach
            const kept = stretches(whole, (p) => p.kept && reached(p.point, reach))
            for (const stretch of kept) {
              const line = simplify(stretch.map((p) => p.point)).map(short)
              if (level === far && line.every((p) => points.some((c) => distance(c, p) < near.reach)))
                continue
              const key = kind + '|' + name
              lines.set(key, [...(lines.get(key) ?? []), line])
            }
          })
        }
        for (let i = 0; level === near && i < (pois?.length ?? 0); i++) {
          const { properties } = pois.feature(i)
          const { kind, name } = properties
          if (!apart[kind] || (kind === 'parking' && closed.test(name))) continue
          const at = short(pois.feature(i).toGeoJSON(x, y, z).geometry.coordinates)
          if (reached(at, /parking|trail/.test(kind) ? level.places : level.reach))
            spots.set(at.join(), { at, kind, name: spoken(name) })
        }
      }
    const features = [...lines].map(([key, coordinates]) => {
      const [kind, name] = key.split('|')
      return {
        type: 'Feature',
        properties: name ? { kind, name } : { kind },
        geometry: { type: 'MultiLineString', coordinates },
      }
    })
    // A campground can list every pitch, and a trail every gate. The first with a real name will do.
    const places = (starts[area] ?? []).map(({ at, park, name }) => ({
      at: park ?? at,
      kind: 'parking',
      name,
    }))
    const byHand = places.length
    for (const spot of [...spots.values()].sort((a, b) => named(b) - named(a)))
      if (!places.some((p) => p.kind === spot.kind && distance(p.at, spot.at) < apart[spot.kind]))
        places.push(spot)
    for (const { at, kind, name } of places)
      features.push({
        type: 'Feature',
        properties: name ? { kind, name } : { kind },
        geometry: { type: 'Point', coordinates: at },
      })
    const text = JSON.stringify({ type: 'FeatureCollection', features })
    writeFileSync(new URL(slug(area) + '.json', folder), text)
    const lots = places
      .slice(byHand)
      .filter((p) => p.kind === 'parking')
      .map(({ at, name }) => [...at, name])
    if (lots.length) parking[area] = lots
    console.log(area, Math.round(text.length / 1024) + ' KB,', places.length, 'places')
  }
  writeFileSync(
    new URL('../src/parking.json', import.meta.url),
    '{\n' +
      Object.entries(parking)
        .map(([area, lots]) => JSON.stringify(area) + ': ' + JSON.stringify(lots))
        .join(',\n') +
      '\n}\n',
  )
  console.log(readdirSync(folder).length, 'areas from', planet)
} finally {
  rmSync(temporary, { recursive: true, force: true })
}
