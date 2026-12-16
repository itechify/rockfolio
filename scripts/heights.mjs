// How high the climbs are that sit far above or below the point of their area's weather:
// `node scripts/heights.mjs` writes src/heights.json from the elevation tiles behind the map's relief.
import { writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { portfolios } from '../src/catalog.ts'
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
