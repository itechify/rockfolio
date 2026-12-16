// Heights from the elevation tiles behind the map's relief: `node scripts/heights.mjs`.
// src/heights.json gets the climbs that sit far above or below the point of their area's weather.
// The files in public/trails get the heights of their trails, climbs and parking, for how far up a
// walk goes. Run this again after scripts/trails.mjs, which writes them without.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { portfolios, slug } from '../src/catalog.ts'
import { distance, lots } from '../src/geo.ts'
import { years } from '../src/season.ts'
import { elevationTiles } from '../src/style.ts'

/** In meters, worth about 3.5 °F. */
const apart = 300
// Pixels are about 8 meters wide here.
const zoom = 14
const tiles = new Map()
/** Red, green and blue hold the height in steps of 1/256 meter. */
function load(x, y) {
  const key = x + '/' + y
  if (!tiles.has(key)) {
    const url = elevationTiles.replace('{z}', zoom).replace('{x}', x).replace('{y}', y)
    const read = async () => {
      const response = await fetch(url)
      if (!response.ok) throw new Error(url + ': ' + response.status)
      const image = sharp(Buffer.from(await response.arrayBuffer()))
      return image.removeAlpha().raw().toBuffer()
    }
    tiles.set(key, read())
  }
  return tiles.get(key)
}
async function heightAt([lng, lat]) {
  const across = 2 ** zoom
  const sin = Math.sin((lat * Math.PI) / 180)
  const x = ((lng + 180) / 360) * across
  const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * across
  const data = await load(Math.floor(x), Math.floor(y))
  const i = (Math.floor((y % 1) * 256) * 256 + Math.floor((x % 1) * 256)) * 3
  return data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768
}

const heights = {}
const spots = new Set()
for (const { precise, point, area } of Object.values(portfolios).flat()) {
  if (!precise || spots.has(point.join()) || !years[area]) continue
  spots.add(point.join())
  const height = await heightAt(point)
  if (Math.abs(height - years[area].elevation) >= apart) heights[point.join()] = Math.round(height)
}
writeFileSync(
  new URL('../src/heights.json', import.meta.url),
  JSON.stringify(Object.fromEntries(Object.entries(heights).sort()), null, 2) + '\n',
)
console.log(
  Object.keys(heights).length,
  'of',
  spots.size,
  'spots are',
  apart,
  'm or more from their area’s',
)

/** Further from every climb than this, a trail is only there to look at. In meters. */
const reach = 2000
/** A hill in the middle of a straight stretch gets a point of its own from this many meters. */
const hump = 5
async function withHills([a, b]) {
  const long = distance(a, b)
  const [from, to] = [a[2], b[2]]
  let worst = null
  for (let at = 15; at < long - 10; at += 15) {
    const part = at / long
    const point = [0, 1].map((i) => a[i] + (b[i] - a[i]) * part)
    const height = await heightAt(point)
    const off = Math.abs(height - (from + (to - from) * part))
    if (off >= hump && off > (worst?.off ?? 0)) worst = { off, height, point }
  }
  if (!worst) return [a]
  const middle = [...worst.point.map((n) => Number(n.toFixed(5))), Math.round(worst.height)]
  return [...(await withHills([a, middle])), ...(await withHills([middle, b]))]
}
const all = Object.values(portfolios).flat()
for (const area of new Set(all.map((c) => c.area))) {
  const file = new URL('../public/trails/' + slug(area) + '.json', import.meta.url)
  if (!existsSync(file)) continue
  const ground = JSON.parse(readFileSync(file, 'utf8'))
  const placed = all.filter((c) => c.area === area && c.precise).map((c) => c.point)
  const near = (point) => placed.some((climb) => distance(climb, point) < reach)
  for (const { properties, geometry } of ground.features) {
    if (geometry.type === 'Point' || properties.kind === 'highway') continue
    geometry.coordinates = await Promise.all(
      geometry.coordinates.map(async (line) => {
        const plain = line.map((point) => point.slice(0, 2))
        if (!plain.some(near)) return plain
        const high = []
        for (const point of plain) high.push([...point, Math.round(await heightAt(point))])
        const whole = []
        for (let i = 1; i < high.length; i++) whole.push(...(await withHills([high[i - 1], high[i]])))
        return [...whole, high.at(-1)]
      }),
    )
  }
  ground.heights = {}
  for (const point of [...placed, ...(lots[area] ?? []).map((lot) => lot.at)])
    ground.heights[point.join()] = Math.round(await heightAt(point))
  writeFileSync(file, JSON.stringify(ground))
  console.log(area, tiles.size, 'tiles so far')
  tiles.clear()
}
