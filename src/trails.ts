// Ways on foot along mapped trails and roads, worked out on the device from an area's small file.
import type { Point } from './catalog.ts'
import { distance, type Finder, type Way } from './geo.ts'
import type { Ground } from './ground.ts'

/** Meters between points along a trail, and how close two trails have to be to count as joined. */
const step = 12
/** Meters that a climb can be from a trail. */
const reach = 500
/** How much further a trail can be before open ground beats it. More for a longer walk. */
const patience = (meters: number) => 1.6 + Math.min(1, Math.max(0, meters - 300) / 1000)
/** Roads are fine to walk along, but a trail is nicer. Motorways are left out. */
const cost: Record<string, number> = { path: 1, minor_road: 1.1, major_road: 1.4 }

type Height = [number, number, number?]
export type Trails = {
  /** Meters east and north, on a sheet flat enough for one area. */
  x: number[]
  y: number[]
  /** Meters above the sea, where known. */
  z: number[]
  /** The same at climbs and parking. */
  heights: Record<string, number>
  wide: number
  links: { to: number; meters: number; cost: number }[][]
  cells: Map<string, number[]>
}
const high = 111320
const cell = 60
const cellOf = (x: number, y: number) => Math.floor(x / cell) + ',' + Math.floor(y / cell)

/** Points on every trail, linked along it and to any other trail that touches or crosses it. */
export function trailsOf(ground: Ground): Trails | null {
  const lines = ground.features.flatMap(({ geometry, properties }) =>
    geometry.type === 'MultiLineString' && cost[properties?.kind]
      ? geometry.coordinates.map((line) => ({ line: line as Height[], price: cost[properties!.kind] }))
      : [],
  )
  if (!lines.length) return null
  const wide = high * Math.cos((lines[0].line[0][1] * Math.PI) / 180)
  const { heights = {} } = ground
  const trails: Trails = { x: [], y: [], z: [], heights, wide, links: [], cells: new Map() }
  const { x, y, z, links, cells } = trails
  const lineOf: number[] = []
  function join(a: number, b: number, price: number) {
    const meters = Math.hypot(x[a] - x[b], y[a] - y[b])
    links[a].push({ to: b, meters, cost: meters * price })
    links[b].push({ to: a, meters, cost: meters * price })
  }
  lines.forEach(({ line, price }, index) => {
    line.forEach(([lng, lat, pz = NaN], i) => {
      const [px, py] = [lng * wide, lat * high]
      const parts = i ? Math.ceil(Math.hypot(px - x.at(-1)!, py - y.at(-1)!) / step) || 1 : 1
      const [fx, fy, fz] = i ? [x.at(-1)!, y.at(-1)!, z.at(-1)!] : [px, py, pz]
      for (let part = 1; part <= parts; part++) {
        const node = x.push(fx + ((px - fx) * part) / parts) - 1
        y.push(fy + ((py - fy) * part) / parts)
        z.push(fz + ((pz - fz) * part) / parts)
        links.push([])
        lineOf.push(index)
        if (i || part > 1) join(node - 1, node, price)
        const key = cellOf(x[node], y[node])
        const there = cells.get(key)
        if (there) there.push(node)
        else cells.set(key, [node])
      }
    })
  })
  for (let a = 0; a < x.length; a++)
    for (const b of around(trails, x[a], y[a], step)) if (b > a && lineOf[a] !== lineOf[b]) join(a, b, 1)
  return trails
}
function around({ x, y, cells }: Trails, px: number, py: number, meters: number) {
  const found: number[] = []
  for (let cx = Math.floor((px - meters) / cell); cx <= Math.floor((px + meters) / cell); cx++)
    for (let cy = Math.floor((py - meters) / cell); cy <= Math.floor((py + meters) / cell); cy++)
      for (const node of cells.get(cx + ',' + cy) ?? [])
        if (Math.hypot(x[node] - px, y[node] - py) <= meters) found.push(node)
  return found
}
/** A list that gives its smallest entry first. */
function heap() {
  const items: [number, number][] = []
  return {
    push(item: [number, number]) {
      let i = items.push(item) - 1
      for (let up = (i - 1) >> 1; i > 0 && items[up][0] > items[i][0]; i = up, up = (i - 1) >> 1)
        [items[up], items[i]] = [items[i], items[up]]
    },
    pop() {
      const first = items[0]
      const last = items.pop()
      if (!items.length || !last) return first
      items[0] = last
      for (let i = 0; ;) {
        let next = 2 * i + 1
        if (next + 1 < items.length && items[next + 1][0] < items[next][0]) next++
        if (next >= items.length || items[next][0] >= items[i][0]) return first
        ;[items[next], items[i]] = [items[i], items[next]]
        i = next
      }
    },
  }
}
/** Meters uphill. Less than this much at a time can be an error in the heights. */
const bump = 5
function climbed(heights: number[]) {
  let up = 0
  let low = NaN
  for (const height of heights.filter((h) => h === h)) {
    if (height > low + bump) {
      up += height - low
      low = height
    } else if (!(height >= low)) low = height
  }
  return up
}
/** The way between two places, along trails as far as they help. */
export function route(trails: Trails, from: Point, to: Point): Way {
  const { x, y, z, heights, wide, links } = trails
  const [ax, ay, bx, by] = [from[0] * wide, from[1] * high, to[0] * wide, to[1] * high]
  const left = (node: number) => Math.hypot(x[node] - bx, y[node] - by)
  const straight = Math.hypot(ax - bx, ay - by)
  const rough = patience(straight)
  let best = straight * rough
  let end = -1
  const spent = new Map<number, number>()
  const before = new Map<number, number>()
  const open = heap()
  const visit = (node: number, total: number, last: number) => {
    if (total + left(node) >= best || total >= (spent.get(node) ?? Infinity)) return
    spent.set(node, total)
    before.set(node, last)
    open.push([total + left(node), node])
  }
  for (const node of around(trails, ax, ay, reach))
    visit(node, Math.hypot(x[node] - ax, y[node] - ay) * rough, -1)
  const done = new Set<number>()
  for (let next = open.pop(); next && next[0] < best; next = open.pop()) {
    const node = next[1]
    if (done.has(node)) continue
    done.add(node)
    const total = spent.get(node)!
    const off = left(node)
    if (off <= reach && total + off * rough < best) {
      best = total + off * rough
      end = node
    }
    for (const link of links[node]) visit(link.to, total + link.cost, node)
  }
  const nodes: number[] = []
  for (let node = end; node >= 0; node = before.get(node)!) nodes.unshift(node)
  let onTrail = 0
  for (let i = 1; i < nodes.length; i++)
    onTrail += Math.hypot(x[nodes[i]] - x[nodes[i - 1]], y[nodes[i]] - y[nodes[i - 1]])
  const [first, last] = [nodes[0], nodes.at(-1)]
  const off =
    first === undefined || last === undefined
      ? straight
      : Math.hypot(x[first] - ax, y[first] - ay) + left(last)
  /** Points along a straight stretch add nothing to a line. */
  const bends = nodes.filter((node, i) => {
    const [a, b] = [nodes[i - 1], nodes[i + 1]]
    if (a === undefined || b === undefined) return true
    const across = (x[b] - x[a]) * (y[node] - y[a]) - (y[b] - y[a]) * (x[node] - x[a])
    return Math.abs(across) > 0.5 * Math.hypot(x[b] - x[a], y[b] - y[a])
  })
  const points = bends.map((node): Point => [x[node] / wide, y[node] / high])
  const [start, stop] = [from, to].map((place) => heights[place.join()] ?? NaN)
  const up = climbed([start, ...nodes.map((node) => z[node]), stop])
  return { path: [from, ...points, to], meters: onTrail + off, onTrail, up }
}
/** Closer than this, a climb is in sight of the last. Further than this, nobody walks. */
const [near, far] = [40, 5000]
/** Finds ways along the trails around each area. Where none are known they stay straight. */
export function trailFinder(known: Record<string, Trails>): Finder {
  const found = new Map<string, Way>()
  return (from, to, area) => {
    const key = from + ' ' + to
    let way = found.get(key)
    if (!way) {
      way = { meters: distance(from, to), onTrail: 0, up: 0 }
      if (known[area] && way.meters > near && way.meters < far) {
        const along = route(known[area], from, to)
        way = along.onTrail ? along : { ...along, path: undefined }
      }
      found.set(key, way)
    }
    return way
  }
}
