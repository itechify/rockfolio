import { groupBy, mapRegion, type Climb, type Point } from './catalog.ts'
import { pinSize, type Obstacle } from './mapGeometry.ts'
import { heightLabel } from './heights.ts'
import { number } from './here.ts'
import parking from './parking.json' with { type: 'json' }
import starts from './starts.json' with { type: 'json' }

/** Meters in a straight line that few would walk between climbs. */
const drive = 2500
type Lot = {
  at: Point
  name: string
  /** Where to leave the car, if a lift goes on from there to `at`. */
  park?: Point
  /** In meters. Places found by hand serve climbs further away than others do. */
  reach: number
}
/** Places to start from around each area. Those from OpenStreetMap can have no name. */
export const lots: Record<string, Lot[]> = {}
for (const [area, places] of Object.entries(parking))
  lots[area] = places.map(([x, y, name]) => ({ at: [x, y] as Point, name: String(name), reach: drive }))
for (const [area, places] of Object.entries(starts as unknown as Record<string, Omit<Lot, 'reach'>[]>))
  lots[area] = [...places.map((place) => ({ ...place, reach: 2 * drive })), ...(lots[area] ?? [])]

/** Names the pin of climbs known to be somewhere in an area, beside others with an exact spot. */
export const unplaced = 'Approximate'
export type Cluster = {
  label: string
  items: Climb[]
  point: Point
  /** Somewhere around this point, not at it. */
  vague: boolean
}
/** West, south, east, north. */
export type Box = [number, number, number, number]
/** The most exact name that fits a pin: its climb, boulder, or the sector most of it sits in. */
function pinName(items: Climb[], whole: boolean) {
  const [{ name, crag, area }] = items
  if (items.length === 1) return name
  if (crag && items.every((c) => c.crag === crag)) return crag
  const sectors = groupBy(
    items.filter((c) => c.sector),
    (c) => c.sector,
  ).sort((a, b) => b[1].length - a[1].length)
  const known = sectors.reduce((sum, [, list]) => sum + list.length, 0)
  const [sector, most] = sectors[0] ?? ['', []]
  // A few climbs have no sector on record, but a pin needs enough that do.
  if (known * 3 < items.length) return area
  if (most.length * 3 >= known * 2) return sector
  // Several sectors share the pin. Beside others of the same area, its name would say nothing.
  return whole ? area : sector + ' +' + (sectors.length - 1)
}
export function clusters(climbs: Climb[], zoom: number) {
  const mapped = climbs.filter((c) => c.point)
  const bigBear = mapped.some((m) => m.group === 'Big Bear')
  const southernUtah = mapped.some((m) => m.group === 'Southern Utah')
  // One area by itself keeps its own name.
  const flagstaff = new Set(mapped.filter((c) => c.group === 'Flagstaff').map((c) => c.area)).size > 1
  const groupOf = (c: Climb) => (c.group === 'Flagstaff' && !flagstaff ? '' : c.group)
  const inSouthernUtah = (c: Climb) => southernUtah && c.region === 'UT' && c.point![1] < 37.7
  const perArea = groupBy(mapped, (c) => c.area)
  // One area alone splits into its sectors as soon as it is opened, however far out that is.
  const fine = zoom >= 10.5 || perArea.length === 1
  const located = new Set(mapped.filter((c) => c.precise).map((c) => c.area))
  const vague = (c: Climb) => !c.precise && located.has(c.area)
  const groups = groupBy(mapped, (c) => {
    if (fine) {
      // These all sit at the center of the area, which is no reason to count them with its climbs.
      if (vague(c)) return c.area + '-vague'
      const grid = 360 / (512 * Math.pow(2, Math.floor(zoom)))
      const [x, y] = c.point!
      return c.area + '-' + Math.round(x / (grid * 84)) + '-' + Math.round(y / (grid * 66))
    }
    const region = mapRegion(c)
    if (zoom < 4) return region
    if (zoom < 5.5) {
      if (region === 'NorCal & Sierra') return 'NorCal & Sierra'
      if (['Southeast', 'Northeast', 'Colorado'].includes(region)) return region
      if (c.region === 'CA') return c.point![1] > 36 ? 'Eastern Sierra' : 'SoCal'
      if (c.region === 'WA') return 'Washington'
      if (c.region === 'OR') return 'Oregon'
      if (inSouthernUtah(c)) return 'Southern Utah'
      return groupOf(c) === 'Flagstaff' ? 'Flagstaff' : c.area
    }
    if (zoom < 6.9) {
      if (c.group === 'Big Bear' || (c.group === 'Idyllwild' && bigBear)) return 'Inland Empire'
      if (c.group === 'High Sierra') return 'High Sierra'
      if (inSouthernUtah(c)) return 'Southern Utah'
    }
    return (zoom < 8 && groupOf(c)) || c.area
  })
  const sizes = new Map(perArea.map(([area, items]) => [area, items.length]))
  return groups.map(([key, items]): Cluster => {
    const point: Point = [0, 0]
    for (const c of items) {
      point[0] += c.point![0] / items.length
      point[1] += c.point![1] / items.length
    }
    const whole = items.length === sizes.get(items[0].area)
    const apart = items.length > 1 && vague(items[0])
    const label = !fine ? key : apart ? unplaced : pinName(items, whole)
    return { label, items, point, vague: fine && !items[0].precise }
  })
}

export function arrange(
  list: Cluster[],
  project: (p: Point) => { x: number; y: number },
  zoom: number,
  small: boolean,
  measure: (name: string) => number,
  controls: Obstacle[] = [],
  frame = { width: Infinity, height: Infinity },
) {
  const placed = controls.slice()
  const gap = small ? 69 : 102
  const nudges: Record<string, Point> = {
    'Inland Empire': [-0.65, -0.16],
    Idyllwild: [-0.6, -0.15],
    'Joshua Tree': [0.4, -0.23],
    'Anza-Borrego': [0.48, 0.19],
    'San Diego': [-0.35, 0.22],
    Index: [0.2, -0.24],
    'North Bend': [-0.2, 0.23],
  }
  const wideRegion: Record<string, Point> = {
    'Southern Utah': [0.12, -0.27],
    'Priest Draw': [-0.76, 0.68],
    Flagstaff: [-0.76, 0.68],
    'Eastern Sierra': [0.34, 0.5],
    'NorCal & Sierra': [0.45, 0.14],
    'Red Rock': [0.1, 0.21],
  }
  const mobileWest =
    list.length > 1 && zoom < 5.5 && small && list.some((m) => m.label === 'NorCal & Sierra')
  // The largest go first, so that they are the ones to keep their true position. An approximate one
  // has none to keep.
  return [...list]
    .sort((a, b) => Number(a.vague) - Number(b.vague) || b.items.length - a.items.length)
    .map((marker) => {
      const { x, y } = project(marker.point)
      const [dx, dy] = mobileWest
        ? (wideRegion[marker.label] ?? [0, 0])
        : zoom >= 5.5 && zoom < 7.5 && list.length > 1
          ? (nudges[marker.label] ?? [0, 0])
          : [0, 0]
      let left = x + dx * gap,
        top = y + dy * gap
      // Displace nearby markers in screen space, keeping their geographic anchor. The closest free
      // position always lines up with the edge of a marker that is already there.
      const { half, above, below } = pinSize(measure(marker.label), small)
      const overlaps = (a: number, b: number) =>
        placed.some(
          (p) => a + half > p.left && a - half < p.right && b + below > p.top && b - above < p.bottom,
        )
      if (overlaps(left, top)) {
        const [fromX, fromY] = [left, top]
        // Past the edge of the map, part of the pin is hidden. Moving a little further is better than
        // that, but not a long way from its place. A place out there keeps its pin there.
        const [right, bottom] = [frame.width - half, frame.height - below]
        const onMap = x > 0 && x < frame.width && y > 0 && y < frame.height
        const hidden = (a: number, b: number) =>
          onMap ? Math.max(0, half - a, a - right) + Math.max(0, above - b, b - bottom) : 0
        const edges = onMap && Number.isFinite(right + bottom)
        let best = Infinity
        const rows = [fromY, ...placed.flatMap((p) => [p.top - below, p.bottom + above])]
        const columns = [fromX, ...placed.flatMap((p) => [p.left - half, p.right + half])]
        if (edges) {
          rows.push(above, bottom)
          columns.push(half, right)
        }
        for (const a of columns)
          for (const b of rows) {
            const far = Math.hypot(a - fromX, b - fromY) + 2 * hidden(a, b)
            if (far >= best || overlaps(a, b)) continue
            best = far
            left = a
            top = b
          }
      }
      placed.push({ left: left - half, right: left + half, top: top - above, bottom: top + below })
      return { ...marker, x, y, left, top }
    })
}

/** Map tiles, as zoom/x/y, that show the ground around each point on a phone. */
export function tilesAround(points: Point[], from: number, to: number) {
  const tiles = new Set<string>()
  for (let zoom = from; zoom <= to; zoom++)
    for (const [lng, lat] of points) {
      const across = 2 ** zoom
      const sin = Math.sin((lat * Math.PI) / 180)
      const x = ((lng + 180) / 360) * across
      const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * across
      // Screens are taller than they are wide.
      for (let column = Math.floor(x - 1); column <= x + 1; column++)
        for (let row = Math.floor(y - 1.5); row <= y + 1.5; row++)
          tiles.add([zoom, column, row].join('/'))
    }
  return [...tiles]
}

/** Great-circle distance in meters. */
export function distance([lng1, lat1]: Point, [lng2, lat2]: Point) {
  const rad = Math.PI / 180
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2
  return 12742000 * Math.asin(Math.sqrt(a))
}
export function distanceLabel(meters: number, metric = false) {
  // Coordinates are not precise enough to tell apart anything closer than this.
  if (meters < (metric ? 100 : 160.9344)) return metric ? 'Within 100 m' : 'Within 500 ft'
  if (metric && meters < 975) return Math.round(meters / 50) * 50 + ' m'
  const far = meters / (metric ? 1000 : 1609.344)
  return number(far, far < 10 ? 1 : 0) + (metric ? ' km' : ' mi')
}
/** Nothing where an area's center would pass for the climb itself. From further away it will do. */
export function awayLabel(from: Point | null, c: Climb, metric = false) {
  if (!from || !c.point) return ''
  const meters = distance(from, c.point)
  if (c.precise) return distanceLabel(meters, metric)
  return meters < 16000 ? '' : 'About ' + distanceLabel(meters, metric)
}
/** Closest first. Climbs with only an area's position follow the last one located there. */
export function nearestOrder(list: Climb[], from: Point) {
  const furthest = new Map<string, number>()
  const away = new Map<Climb, number>()
  for (const c of list) {
    const meters = c.point ? distance(from, c.point) : Infinity
    away.set(c, meters)
    if (c.precise && c.point) furthest.set(c.area, Math.max(furthest.get(c.area) ?? 0, meters))
  }
  for (const c of list)
    if (!c.precise && c.point) away.set(c, Math.max(away.get(c)!, (furthest.get(c.area) ?? 0) + 1))
  return [...list].sort((a, b) => away.get(a)! - away.get(b)! || a.rank - b.rank)
}
/** Mapped places to park for a climb, the closest first, in a straight line. */
function parkingAround(c: Climb) {
  if (!c.precise || !c.point) return []
  const { point } = c
  return (lots[c.area] ?? [])
    .map((lot) => ({ ...lot, meters: distance(point, lot.at) }))
    .filter((lot) => lot.meters < lot.reach)
    .sort((a, b) => a.meters - b.meters)
}
/** The closest of them. Trails can take a longer way. */
export const parkingNear = (c: Climb) => parkingAround(c)[0] ?? null
export type Start = { at: Point; name: string; parking: boolean; park?: Point }
/** The way to a climb, in a straight line unless `path` knows better. */
export type Leg = {
  /** On foot. Unknown after a drive to a climb without mapped parking. */
  meters?: number
  up?: number
  from: 'start' | 'parking' | 'last'
  /** On foot to the car before a drive. */
  back?: Way
  /** A drive before the walk. Where a list starts, `from` is unknown. */
  drive?: { from?: Point; to: Point; meters: number; lot: Omit<Lot, 'reach'> | null }
  /** On foot along mapped trails, from where the walk before it ended. */
  path?: Point[]
}
export type Walk = {
  list: Climb[]
  start: Start | null
  legs: Map<string, Leg>
  /** Meters in all, with every way back to the car. */
  onFoot: number
  /** The last way back, unless nobody knows where the car is. */
  home?: Way
  /** How much of it follows mapped trails, and how much goes up. */
  onTrail: number
  up: number
  drives: number
  /** Minutes in all, on foot and by car. */
  time: number
}
/** Trying every lot takes too long for more climbs than this, which is no day anyway. */
const whole = 60
/** In one area a day starts where the visitor is, once they are there, or at some parking. */
function startsOf(list: Climb[], here: Point | null): (Start | null)[] {
  const points = list.flatMap((c) => (c.precise && c.point ? [c.point] : []))
  const gap = (from: Point) => Math.min(...points.map((point) => distance(from, point)))
  const visitor = here && { at: here, name: '', parking: false }
  if (!points.length || list.some((c) => c.area !== list[0].area)) return [visitor]
  if (here && gap(here) < 2 * drive) return [visitor]
  const close = (lots[list[0].area] ?? [])
    .map((lot) => ({ ...lot, parking: true }))
    .filter(({ at, reach }) => gap(at) < reach)
    .sort((a, b) => gap(a.at) - gap(b.at))
  return close.length ? close.slice(0, points.length > whole ? 1 : 12) : [null]
}
/** A way on foot. Some of its meters follow a mapped trail, and some go up as far as is known. */
export type Way = { meters: number; onTrail: number; up: number; path?: Point[] }
/** Finds the way between two places around an area. */
export type Finder = (from: Point, to: Point, area: string) => Way
const straight: Finder = (from, to) => ({ meters: distance(from, to), onTrail: 0, up: 0 })
/** Minutes on foot with pads: four kilometers an hour, and ten minutes for each 100 meters up. */
export const walkTime = ({ meters, up }: Pick<Way, 'meters' | 'up'>) => meters / 67 + up / 10
/** Minutes by car. It starts with packing up, and no road is straight. */
const rideTime = (meters: number) => 6 + meters / 450
function lotFor(c: Climb, find: Finder, tries: number): [Lot, Way] | [null] {
  const ways = parkingAround(c)
    .slice(0, tries)
    .map((lot): [Lot, Way] => [lot, find(lot.at, c.point!, c.area)])
  if (!ways.length) return [null]
  return ways.reduce((best, way) => (walkTime(way[1]) < walkTime(best[1]) ? way : best))
}
function walkFrom(start: Start | null, climbs: Climb[], find: Finder): Walk {
  const list = walkingOrder(climbs, start?.at)
  const legs = new Map<string, Leg>()
  const walk: Walk = { list, start, legs, onFoot: 0, onTrail: 0, up: 0, drives: 0, time: 0 }
  function go(way?: Way) {
    walk.onFoot += way?.meters ?? 0
    walk.onTrail += way?.onTrail ?? 0
    walk.up += way?.up ?? 0
    walk.time += way ? walkTime(way) : 0
    return way
  }
  let at = start?.at
  /** Where the car is. */
  let car = start?.parking ? start.at : undefined
  /** The area whose trails lead back there. */
  let around = list[0]?.area ?? ''
  for (const c of list) {
    if (!c.precise || !c.point) break
    const { point, area } = c
    const first = c === list[0]
    const on = at && find(at, point, area)
    // The closest lot can be on the wrong side of a ridge, so a few more are worth a look.
    const [lot, up] = first && car ? [null] : lotFor(c, find, list.length > whole ? 1 : 4)
    let moves = !!at && !first
    if (up && car && at && on)
      // Either way the day goes back to the car, wherever it is by then.
      moves =
        lot!.at !== car &&
        walkTime(find(at, car, around)) + rideTime(distance(car, lot!.at)) + 2 * walkTime(up) <
          walkTime(on) + walkTime(find(point, car, area))
    else if (at && distance(at, point) < drive) moves = false
    else if (up) moves = up.meters < (on?.meters ?? Infinity) / 2
    const leg: Leg = { from: moves ? 'parking' : first ? 'start' : 'last' }
    if (moves) {
      if (car && at) leg.back = go(find(at, car, around))
      const from = car ?? at
      const to = lot?.at ?? point
      const between = from ? distance(from, to) : 0
      leg.drive = { from, to, meters: between, lot }
      if (from) {
        walk.drives++
        walk.time += rideTime(between)
      }
      car = lot?.at
    }
    const way = go(moves ? up : on)
    legs.set(c.id, { ...leg, meters: way?.meters, up: way?.up, path: way?.path })
    at = point
    around = area
  }
  if (car && at && legs.size) walk.home = go(find(at, car, around))
  return walk
}
/** The quickest day among these climbs from any of the places to start. */
export function planWalk(climbs: Climb[], here: Point | null, find = straight): Walk {
  const plan = startsOf(climbs, here)
    .map((start) => walkFrom(start, climbs, straight))
    .reduce((best, walk) => (walk.time < best.time ? walk : best))
  // The order depends on the start, so it holds when the trails load after the list is shown.
  return find === straight ? plan : walkFrom(plan.start, climbs, find)
}
/** The ways on foot and by car through a walk's climbs. A drive starts a new way on foot. */
export function waysOf({ list, start, legs, home }: Walk) {
  const walks: Point[][] = [start?.parking ? [start.at] : []]
  const drives: Point[][] = []
  let car = start?.parking ? start.at : undefined
  const add = (to: Point, path?: Point[]) => walks.at(-1)!.push(...(path?.slice(1) ?? [to]))
  for (const c of list) {
    if (!c.precise || !c.point) break
    const { back, drive, meters, path } = legs.get(c.id) ?? {}
    if (back && car) add(car, back.path)
    if (drive) {
      car = drive.lot?.at
      if (drive.from) drives.push([drive.from, drive.to])
      walks.push(meters === undefined ? [] : [drive.to])
    }
    add(c.point, path)
  }
  if (home && car) add(car, home.path)
  return { walks, drives }
}
export function legLabel({ start, legs }: Walk, c: Climb, metric = false) {
  const { meters, up = 0, from, drive } = legs.get(c.id) ?? {}
  if (meters === undefined) return ''
  if (from === 'last' && meters < 1) return 'Same spot'
  // Closer than this, the distance reads “Within 500 ft”.
  const link = meters < (metric ? 100 : 160) ? ' of ' : ' from '
  const lot = drive ? drive.lot : start?.parking && start
  const origin = lot ? (lot.park ? 'the top' : 'parking') : 'you'
  const steep = up >= 30 ? ', ' + heightLabel(up) + ' up' : ''
  return distanceLabel(meters, metric) + link + (from === 'last' ? 'the last' : origin) + steep
}
/** Other filmed climbs within a short walk. Area centers are too coarse to compare. */
export function nearby(c: Climb, list: Climb[], limit = 3) {
  if (!c.precise || !c.point) return []
  const { point } = c
  const seen = new Set([c.videoId])
  return list
    .filter(
      (other) => other.precise && other.point && other.area === c.area && other.videoId !== c.videoId,
    )
    .map((other) => ({ climb: other, meters: distance(point, other.point!) }))
    .filter(({ meters }) => meters < 800)
    .sort((a, b) => a.meters - b.meters || a.climb.rank - b.climb.rank)
    .filter(({ climb }) => !seen.has(climb.videoId) && seen.add(climb.videoId))
    .slice(0, limit)
}

/**
 * Climbs boulder by boulder, each followed by one close to it. Starts near the visitor, or at the
 * boulder with the most climbs. Climbs without a position of their own come last.
 */
export function walkingOrder(list: Climb[], from: Point | null = null) {
  const placed = list.filter((c) => c.precise && c.point)
  const left = groupBy(placed, (c) => c.point!.join())
    .map(([, items]) => ({ items, point: items[0].point! }))
    .sort((a, b) => b.items.length - a.items.length)
  // Straight lines on a flat sheet are close enough to compare distances within a region.
  const shrink = Math.cos(((left[0]?.point[1] ?? 0) * Math.PI) / 180)
  const gap = (a: Point, b: Point) => Math.hypot((a[0] - b[0]) * shrink, a[1] - b[1])
  const route: typeof left = []
  let at = from ?? left[0]?.point
  while (left.length) {
    let next = 0
    for (let i = 1; i < left.length; i++)
      if (gap(at, left[i].point) < gap(at, left[next].point)) next = i
    const [stop] = left.splice(next, 1)
    route.push(stop)
    at = stop.point
  }
  // Going to the closest boulder each time skips some. Reverse stretches while that saves walking.
  for (let pass = 0, better = route.length < 400; better && pass < 20; pass++) {
    better = false
    for (let i = 0; i < route.length - 2; i++)
      for (let j = i + 2; j < route.length; j++) {
        const [a, b, c, d] = [route[i], route[i + 1], route[j], route[j + 1]].map((s) => s?.point)
        const now = gap(a, b) + (d ? gap(c, d) : 0)
        const then = gap(a, c) + (d ? gap(b, d) : 0)
        if (then < now - 1e-9) {
          route.splice(i + 1, j - i, ...route.slice(i + 1, j + 1).reverse())
          better = true
        }
      }
  }
  return [...route.flatMap((stop) => stop.items), ...list.filter((c) => !placed.includes(c))]
}
