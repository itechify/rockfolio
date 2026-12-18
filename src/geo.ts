import { facts, groupBy, mapRegion, type Climb, type Point } from './catalog.ts'
import { pinSize, type Obstacle } from './mapGeometry.ts'
import { heightLabel } from './heights.ts'
import { number } from './here.ts'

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
for (const [area, places] of Object.entries(
  facts.parking as Record<string, [number, number, string?][]>,
))
  lots[area] = places.map(([x, y, name]) => ({ at: [x, y] as Point, name: String(name), reach: drive }))
for (const [area, places] of Object.entries(facts.starts as Record<string, Omit<Lot, 'reach'>[]>))
  lots[area] = [...places.map((place) => ({ ...place, reach: 2 * drive })), ...(lots[area] ?? [])]

/** Names the pin of climbs known to be somewhere in an area, beside others with an exact spot. */
export const unplaced = 'Approximate'
/** Follows the name of the area where pins of several show. */
const unplacedIn = ', approximate'
export const isUnplaced = (label: string) => label === unplaced || label.endsWith(unplacedIn)
/** Could be anywhere in its area. One in a far part is at least known to be there. */
export const isAdrift = (c: Climb) => !c.precise && !c.around
export type Cluster = {
  label: string
  items: Climb[]
  point: Point
  /** All of them are somewhere around this point, not at it. */
  vague: boolean
  /** The pins that this one stands for, where the map has no room for each. */
  parts?: Cluster[]
}
/** A pin in the middle of an area for climbs that could be anywhere in it. */
const isLoose = (pin: Cluster) => pin.vague && pin.items.some(isAdrift)
/** West, south, east, north. */
export type Box = [number, number, number, number]
/** The most exact name that fits a pin: its climb, boulder, or the sector most of it sits in. */
function pinName(items: Climb[], whole: boolean) {
  const [{ name, crag, area }] = items
  if (items.length === 1) return name
  if (crag && items.every((c) => c.crag === crag)) return crag
  const places = (of: (c: Climb) => string) =>
    groupBy(items.filter(of), of).sort((a, b) => b[1].length - a[1].length)
  const count = (groups: [string, Climb[]][]) => groups.reduce((sum, [, list]) => sum + list.length, 0)
  // A few climbs have no sector on record, but a pin needs enough that do.
  const enough = (groups: [string, Climb[]][]) => count(groups) * 3 >= items.length
  let sectors = places((c) => c.sector || c.around)
  if (!enough(sectors) && !whole) sectors = places((c) => c.sector || c.around || c.crag)
  if (!enough(sectors)) return area
  const known = count(sectors)
  const [sector, most] = sectors[0] ?? ['', []]
  if (most.length * 3 >= known * 2) return sector
  // Several sectors share the pin. Beside others of the same area, its name would say nothing.
  return whole ? area : sector + ' +' + (sectors.length - 1)
}
function middle(items: Climb[]) {
  const point: Point = [0, 0]
  for (const c of items) {
    point[0] += c.point![0] / items.length
    point[1] += c.point![1] / items.length
  }
  return point
}
/** How wide a place one pin covers, from a region (3) down to a single area (8). */
const levels = [3, 5, 6, 7, 8]
const levelOf = (zoom: number) => (zoom < 4 ? 3 : zoom < 5.5 ? 5 : zoom < 6.9 ? 6 : zoom < 8 ? 7 : 8)
/** The places that these climbs fall into at one of the levels, by name. */
export function placesAt(climbs: Climb[], level: number) {
  const mapped = climbs.filter((c) => c.point)
  const bigBear = mapped.some((m) => m.group === 'Big Bear')
  const southernUtah = mapped.some((m) => m.group === 'Southern Utah')
  // One area by itself keeps its own name.
  const flagstaff = new Set(mapped.filter((c) => c.group === 'Flagstaff').map((c) => c.area)).size > 1
  const groupOf = (c: Climb) => (c.group === 'Flagstaff' && !flagstaff ? '' : c.group)
  const inSouthernUtah = (c: Climb) => southernUtah && c.region === 'UT' && c.point![1] < 37.7
  return groupBy(mapped, (c) => {
    const region = mapRegion(c)
    if (level < 5) return region
    if (level < 6) {
      if (region === 'NorCal & Sierra') return 'NorCal & Sierra'
      if (['Southeast', 'Northeast', 'Colorado'].includes(region)) return region
      if (c.region === 'CA') return c.point![1] > 36 ? 'Eastern Sierra' : 'SoCal'
      if (c.region === 'WA') return 'Washington'
      if (c.region === 'OR') return 'Oregon'
      if (inSouthernUtah(c)) return 'Southern Utah'
      return groupOf(c) === 'Flagstaff' ? 'Flagstaff' : c.area
    }
    if (level < 7) {
      if (c.group === 'Big Bear' || (c.group === 'Idyllwild' && bigBear)) return 'Inland Empire'
      if (c.group === 'High Sierra') return 'High Sierra'
      if (inSouthernUtah(c)) return 'Southern Utah'
    }
    return (level < 8 && groupOf(c)) || c.area
  })
}
/** The level that the pins for these climbs are drawn at. One pin for all of them would lead nowhere,
 * so places split until there are two. */
export function levelFor(climbs: Climb[], zoom: number) {
  const from = levelOf(zoom)
  return levels.find((level) => level >= from && placesAt(climbs, level).length > 1) ?? 8
}
export function clusters(climbs: Climb[], zoom: number) {
  const mapped = climbs.filter((c) => c.point)
  const perArea = groupBy(mapped, (c) => c.area)
  // One area alone splits into its sectors as soon as it is opened, however far out that is.
  const fine = zoom >= 10.5 || perArea.length === 1
  const located = new Set(mapped.filter((c) => c.precise).map((c) => c.area))
  const vague = (c: Climb) => isAdrift(c) && located.has(c.area)
  const groups = fine
    ? groupBy(mapped, (c) => {
        // These all sit at the center of the area, which is no reason to count them with its climbs.
        if (vague(c)) return c.area + '-vague'
        const grid = 360 / (512 * Math.pow(2, Math.floor(zoom)))
        const [x, y] = c.point!
        return c.area + '-' + Math.round(x / (grid * 84)) + '-' + Math.round(y / (grid * 66))
      })
    : placesAt(mapped, levelFor(mapped, zoom))
  const sizes = new Map(perArea.map(([area, items]) => [area, items.length]))
  const pins = groups.map(([key, items]): Cluster => {
    const [{ area }] = items
    const whole = items.length === sizes.get(area)
    const apart = items.length > 1 && vague(items[0])
    const nowhere = perArea.length > 1 ? area + unplacedIn : unplaced
    const label = !fine ? key : apart ? nowhere : pinName(items, whole)
    return { label, items, point: middle(items), vague: fine && !items.some((c) => c.precise) }
  })
  if (fine)
    for (const [, same] of groupBy(pins, (p) => p.label))
      if (same.length > 1) for (const pin of same) pin.label = boulderName(pin)
  return pins
}
/** Pins of one sector side by side would carry one name. Each takes that of its main boulder. */
function boulderName({ label, items }: Cluster) {
  if (items.length === 1) return label
  const boulders = groupBy(
    items.filter((c) => c.crag),
    (c) => c.crag,
  ).sort((a, b) => b[1].length - a[1].length)
  if (!boulders.length) return label
  return boulders[0][0] + (boulders.length > 1 ? ' +' + (boulders.length - 1) : '')
}
/** How close the map has to come for these climbs to be more than one pin, if it can. */
export function splitZoom(items: Climb[], zoom: number) {
  for (let z = Math.floor(zoom) + 1; z <= 16; z++) if (clusters(items, z).length > 1) return z
}

/** Splits “The Beach +5” into its name and the number of other places. */
export function nameParts(label: string): [string, number] {
  const [, name, more] = label.match(/^(.+) \+(\d+)$/) ?? ['', label, 0]
  return [name, Number(more)]
}
/** One pin for both, named after the larger and how many more it covers: “Southern Utah +2”. */
function join(a: Cluster, b: Cluster, list: Cluster[]): Cluster {
  const parts = [a, b].flatMap((p) => p.parts ?? [p]).sort((a, b) => b.items.length - a.items.length)
  const items = parts.flatMap((p) => p.items)
  const [{ area }] = items
  const rest = list.filter((p) => !isLoose(p) && !parts.includes(p))
  const more = parts.reduce((sum, p) => sum + 1 + nameParts(p.label)[1], -1)
  const label = items.every((c) => c.area === area)
    ? pinName(items, !rest.some((p) => p.items.some((c) => c.area === area)))
    : nameParts(parts[0].label)[0] + ' +' + more
  return { label, items, point: middle(items), vague: parts.every((p) => p.vague), parts }
}

/** Closer than this, a tap could not zoom in far enough to separate joined pins. */
const closest = 17
type Placed = Cluster & { x: number; y: number; left: number; top: number }
/**
 * Finds a spot for each pin, close to its place and clear of the others, the controls and the edge
 * of the map. Where there is none, the pin joins its nearest neighbor. The pins in `apart` never do.
 */
export function arrange(
  list: Cluster[],
  project: (p: Point) => { x: number; y: number },
  zoom: number,
  small: boolean,
  measure: (name: string) => number,
  controls: Obstacle[] = [],
  frame = { width: Infinity, height: Infinity },
  apart = false,
): Placed[] {
  /** A pin further than this from its place would seem to be somewhere else. */
  const reach = small ? 85 : 120
  const bounded = Number.isFinite(frame.width + frame.height)
  const onMap = ({ x, y }: Placed) => !bounded || (x > 0 && x < frame.width && y > 0 && y < frame.height)
  // The largest go first, so that they are the ones to keep their true position. An approximate one
  // has none to keep. Pins for places past the edge take what is left.
  const sorted = (pins: Placed[]) =>
    pins.sort(
      (a, b) =>
        Number(onMap(b)) - Number(onMap(a)) ||
        Number(a.vague) - Number(b.vague) ||
        b.items.length - a.items.length,
    )
  const start = (pin: Cluster): Placed => {
    const { x, y } = project(pin.point)
    return { ...pin, x, y, left: x, top: y }
  }
  const joins = (pin: Placed) => !apart && zoom < closest && !isLoose(pin) && onMap(pin)

  /** Places the pins in this order, and tells which found no spot. */
  function pack(order: Placed[]) {
    const taken = controls.slice()
    const spots = new Map<Placed, Placed>()
    const stuck: Placed[] = []
    const several = order.filter(joins).length > 1
    for (const pin of order) {
      const { x, y } = pin
      const { half, above, below } = pinSize(measure(pin.label), small)
      const overlaps = (a: number, b: number) =>
        taken.some(
          (p) => a + half > p.left && a - half < p.right && b + below > p.top && b - above < p.bottom,
        )
      const [right, bottom] = [frame.width - half, frame.height - below]
      const hidden = (a: number, b: number) =>
        bounded ? Math.max(0, half - a, a - right) + Math.max(0, above - b, b - bottom) : 0
      const limit = several && joins(pin) ? reach : Infinity
      let best = Infinity
      let [left, top] = [x, y]
      if (!onMap(pin)) {
        // Panning there brings the pin back.
        if (overlaps(x, y)) continue
      } else if (overlaps(x, y) || hidden(x, y)) {
        // The closest free position always lines up with the edge of the map or of something on it.
        const rows = [y, ...taken.flatMap((p) => [p.top - below, p.bottom + above])]
        const columns = [x, ...taken.flatMap((p) => [p.left - half, p.right + half])]
        if (bounded) {
          rows.push(above, bottom)
          columns.push(half, right)
        }
        const near = rows.filter((b) => Math.abs(b - y) <= limit)
        for (const a of columns) {
          if (Math.abs(a - x) > limit) continue
          for (const b of near) {
            // A pin that can't join another may have to hide in part, but not to save a few pixels.
            const cut = hidden(a, b)
            const far = Math.hypot(a - x, b - y) + (cut && limit < Infinity ? Infinity : 2 * cut)
            if (far >= best || far > limit || overlaps(a, b)) continue
            best = far
            left = a
            top = b
          }
        }
        if (best === Infinity && limit < Infinity) {
          stuck.push(pin)
          continue
        }
      }
      taken.push({ left: left - half, right: left + half, top: top - above, bottom: top + below })
      spots.set(pin, { ...pin, left, top })
    }
    return { spots, stuck }
  }

  let pins = sorted(list.map(start))
  for (;;) {
    const { spots, stuck } = pack(pins)
    let found = spots
    // Often a larger neighbor only has to make way a little. That is no help to many at once.
    let [order, left] = [pins, stuck]
    for (let tries = 0; left.length && left.length < 4 && tries < 4; tries++) {
      const first = left
      order = [...first, ...order.filter((p) => !first.includes(p))]
      ;({ spots: found, stuck: left } = pack(order))
    }
    if (!left.length) return pins.flatMap((p) => found.get(p) ?? [])
    const alone = stuck.at(-1)!
    const gap = (p: Placed) => Math.hypot(p.x - alone.x, p.y - alone.y)
    const other = pins
      .filter((p) => p !== alone && joins(p))
      .reduce((best, p) => (gap(p) < gap(best) ? p : best))
    pins = sorted([...pins.filter((p) => p !== alone && p !== other), start(join(alone, other, list))])
  }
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
/** Parking with a name that serves any of these climbs. */
export const namedLots = (area: string, items: Climb[]) => {
  const served = new Set(items.flatMap((c) => parkingAround(c).map((lot) => lot.at)))
  return (lots[area] ?? []).filter((lot) => lot.name && served.has(lot.at))
}
/** The closest of them. Trails can take a longer way. */
export const parkingNear = (c: Climb) => parkingAround(c)[0] ?? null
type Start = { at: Point; name: string; parking: boolean; park?: Point }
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
function walkFrom(start: Start | null, climbs: Climb[], find: Finder, kept: boolean): Walk {
  const list = kept ? climbs : walkingOrder(climbs, start?.at)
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
/**
 * The quickest day among these climbs from any of the places to start.
 * @param kept Whether to take them in the order given, as a partner planned them.
 */
export function planWalk(climbs: Climb[], here: Point | null, find = straight, kept = false): Walk {
  if (kept)
    climbs = [
      ...climbs.filter((c) => c.precise && c.point),
      ...climbs.filter((c) => !c.precise || !c.point),
    ]
  const plan = startsOf(climbs, here)
    .map((start) => walkFrom(start, climbs, straight, kept))
    .reduce((best, walk) => (walk.time < best.time ? walk : best))
  // The order depends on the start, so it holds when the trails load after the list is shown.
  return find === straight ? plan : walkFrom(plan.start, climbs, find, kept)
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
