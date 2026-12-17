// What this device keeps for places without a signal: photographs of saved climbs, and whole
// areas a visitor asks for before a trip.
import { useSyncExternalStore } from 'react'
import { channel, climbs, slug } from './catalog.ts'
import { tilesAround } from './geo.ts'
import { groundFile } from './ground.ts'
import { elevationTiles } from './style.ts'

const most = 100
let timer = 0
/** The worker stores what passes through it, so asking for a photograph is enough. */
export function keepPhotos(saved: string[]) {
  clearTimeout(timer)
  const connection = (navigator as { connection?: { saveData?: boolean } }).connection
  if (!saved.length || !navigator.serviceWorker?.controller || connection?.saveData) return
  // Wait for the list and map, and for a run of saves to finish.
  timer = window.setTimeout(async () => {
    const latest = new Set(saved.slice(-most))
    for (const c of climbs.filter((climb) => latest.has(climb.id)))
      for (const photo of [c.small, c.thumb]) {
        if (!navigator.onLine) return
        try {
          if (!(await caches.match(photo, { ignoreVary: true }))) await (await fetch(photo)).blob()
        } catch {
          return
        }
      }
  }, 4000)
}

// Vector tiles load in MapLibre workers, outside the page's resource timing buffer.
const firstMap = new Set<string>()
export function trackMapRequest(url: string) {
  if (canKeep && !navigator.serviceWorker.controller && firstMap.size < 64) firstMap.add(url)
  return { url }
}

/** The first visit draws the map and index while the offline shell is still installing. */
export function keepFirstView() {
  if (!canKeep || navigator.serviceWorker.controller) return
  const workers = navigator.serviceWorker
  workers.addEventListener(
    'controllerchange',
    () => {
      const photos = new Set<string>()
      for (const image of document.images) {
        const url = image.currentSrc || (image.loading !== 'lazy' && image.src)
        if (url && /\/(small|thumbs)\//.test(url)) photos.add(url)
      }
      // Include photos already scrolled away, and backgrounds used by the players.
      for (const { name } of performance.getEntriesByType('resource'))
        if (/\/(small|thumbs)\//.test(name)) photos.add(name)
      workers.controller?.postMessage({
        type: 'first-view',
        urls: [...[...photos].slice(0, 64), ...firstMap],
      })
      firstMap.clear()
    },
    { once: true },
  )
}

/** A photograph that can't load leaves its plain background, and comes back with the signal. */
export function watchPhotos() {
  const lost = new Set<HTMLImageElement>()
  const failed = (e: Event) => {
    if (!(e.target instanceof HTMLImageElement) || lost.has(e.target)) return
    // Flipbook stills are discarded on failure and retried on the next hover.
    if (e.target.closest('.frames')) return
    e.target.style.visibility = 'hidden'
    lost.add(e.target)
  }
  // Neither event bubbles, but both can be caught on the way down.
  document.addEventListener('error', failed, true)
  document.addEventListener(
    'load',
    (e) => {
      if (e.target instanceof HTMLImageElement && lost.delete(e.target)) e.target.style.visibility = ''
    },
    true,
  )
  window.addEventListener('online', () => {
    for (const photo of lost)
      if (photo.isConnected) photo.src = photo.src
      else lost.delete(photo)
  })
}

/** Development has no service worker to answer with what is stored. */
export const canKeep = import.meta.env?.PROD && 'caches' in globalThis && 'serviceWorker' in navigator
const prefix = 'rockfolio-area-' + channel.key + '-'
/** Stored last, so its presence means that the area is complete. */
const complete = './complete'

/**
 * Photographs of the area's climbs, the terrain around them, and the roads and trails there. The
 * rest of the map comes from a service that does not allow a web page to fetch it in bulk, so it is
 * kept as it is seen.
 */
function filesOf(area: string) {
  const items = climbs.filter((c) => c.area === area)
  const points = items.filter((c) => c.point).map((c) => c.point!)
  const terrain = tilesAround(points, 10, 14).map((tile) => {
    const [z, x, y] = tile.split('/')
    return elevationTiles.replace('{z}', z).replace('{x}', x).replace('{y}', y)
  })
  const photos = [...new Set(items.flatMap((c) => [c.small, c.thumb]))]
  const full = (path: string) => new URL(path, document.baseURI).href
  return { photos: photos.map(full), terrain, ground: full(groundFile(area)) }
}
/** In megabytes, from the average file. */
export function sizeOf(area: string) {
  const { photos, terrain } = filesOf(area)
  return Math.max(1, Math.round(photos.length * 0.044 + terrain.length * 0.1))
}

/** How much of each area is on this device, from 0 to 1. Areas that were never kept are missing. */
export type Kept = Record<string, number>
let kept: Kept = {}
let looked = false
const listeners = new Set<() => void>()
function note(area: string, part?: number) {
  const { [area]: _, ...rest } = kept
  kept = part === undefined ? rest : { ...rest, [area]: part }
  for (const changed of listeners) changed()
}
/** Reads what earlier visits kept. The caches are the only record, so it can't go out of date. */
async function look() {
  looked = true
  const names = new Set(await caches.keys())
  for (const area of new Set(climbs.map((c) => c.area)))
    if (names.has(prefix + slug(area)) && kept[area] === undefined)
      note(area, (await (await caches.open(prefix + slug(area))).match(complete)) ? 1 : 0)
}
function watch(changed: () => void) {
  listeners.add(changed)
  if (canKeep && !looked) look().catch(() => {})
  return () => void listeners.delete(changed)
}
export const useKept = () => useSyncExternalStore(watch, () => kept)

const running = new Map<string, AbortController>()
export const isKeeping = (area: string) => running.has(area)
/** Goes on from where an earlier attempt stopped. Rejects if the signal or the space runs out. */
export async function keepArea(area: string) {
  if (running.has(area)) return
  const control = new AbortController()
  running.set(area, control)
  const { photos, terrain, ground } = filesOf(area)
  const files = [ground, ...photos, ...terrain]
  try {
    // Browsers clear sites they think are unimportant when space is short.
    navigator.storage?.persist?.().catch(() => {})
    const cache = await caches.open(prefix + slug(area))
    const have = new Set((await cache.keys()).map((request) => request.url))
    const left = files.filter((file) => !have.has(file))
    // An area that was complete stays so while photographs of new climbs are added.
    const whole = kept[area] === 1
    const progress = () => {
      if (!whole) note(area, Math.min(0.99, 1 - left.length / files.length))
    }
    const next = async () => {
      for (let file; (file = left.shift());) {
        // This mode also tells the worker not to store a second copy.
        const response = await fetch(file, { cache: 'force-cache', signal: control.signal })
        if (response.ok) await cache.put(file, response)
        else if (response.status === 429 || response.status >= 500) throw new Error('Unavailable')
        if (running.get(area) === control) progress()
      }
    }
    progress()
    await Promise.all(Array.from({ length: 4 }, next))
    if (!whole) await cache.put(complete, new Response(''))
    kept = { ...kept, [area]: 1 }
  } catch (error) {
    if (control.signal.aborted) return
    control.abort()
    throw error
  } finally {
    if (running.get(area) === control) {
      running.delete(area)
      note(area, kept[area])
    }
  }
}
export async function dropArea(area: string) {
  running.get(area)?.abort()
  running.delete(area)
  note(area)
  await caches.delete(prefix + slug(area))
}
