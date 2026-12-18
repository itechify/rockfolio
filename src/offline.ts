// What this device keeps for places without a signal: photographs of saved climbs, and whole
// areas a visitor asks for before a trip.
import { useSyncExternalStore } from 'react'
import type { Check } from './downloadTrip.ts'
import { covers } from './trip.ts'
import { channel, climbs, loadAllIds, slug } from './catalog.ts'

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

let installing = false
/**
 * Installs the offline shell, a few megabytes, once the first view no longer needs the connection.
 * The map asks once it has drawn its first view or failed.
 */
export function installOffline() {
  if (installing) return
  installing = true
  void loadAllIds()
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const register = () =>
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* The site works without offline support. */
    })
  // Let the pins' photos and the first tiles go ahead. Safari has no idle callback.
  if ('requestIdleCallback' in window) requestIdleCallback(register, { timeout: 2000 })
  else setTimeout(register, 500)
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

/** Retry mounted photographs when the signal returns, without retaining rows that left the index. */
export function watchPhotos() {
  const failed = (e: Event) => {
    if (!(e.target instanceof HTMLImageElement)) return
    // Flipbook stills are discarded on failure and retried on the next hover.
    if (e.target.closest('.frames')) return
    e.target.style.visibility = 'hidden'
    e.target.dataset.missing = ''
  }
  // Neither event bubbles, but both can be caught on the way down.
  document.addEventListener('error', failed, true)
  document.addEventListener(
    'load',
    (e) => {
      if (e.target instanceof HTMLImageElement && e.target.hasAttribute('data-missing')) {
        delete e.target.dataset.missing
        e.target.style.visibility = ''
      }
    },
    true,
  )
  window.addEventListener('online', () => {
    for (const photo of document.querySelectorAll<HTMLImageElement>('img[data-missing][src]'))
      photo.src = photo.src
  })
}

/** Development has no service worker to answer with what is stored. */
export const canKeep = import.meta.env?.PROD && 'caches' in globalThis && 'serviceWorker' in navigator

export type Trip = {
  key: string
  channel: string
  names: string[]
  ids: string[]
  files: string[]
  time: number
  bytes: number
  ready: boolean
  legacy?: string
  /** Another tab is downloading it. */
  elsewhere?: boolean
}

export const tripCache = 'rockfolio-trips'
export const indexCache = 'rockfolio-trip-index'
const prefix = 'rockfolio-area-' + channel.key + '-'
let trips: Trip[] = []
let kept: Record<string, number> = {}
const listeners = new Set<() => void>()
let looked = false
let elsewhere = false
let waits = false
let reads = 0
/** The lock on the files, named after their cache, can be held by this page or by another tab. */
export const lock = { mine: false }
const tabs = canKeep && 'BroadcastChannel' in globalThis ? new BroadcastChannel(tripCache) : undefined
/** Other tabs list the same trips, and can be in view while this one changes them. */
export const tellTabs = () => tabs?.postMessage('')

/** Read across channels for reference counting, but show only this channel's trips. */
export async function records(): Promise<Trip[]> {
  if (!(await caches.has(indexCache))) return []
  const index = await caches.open(indexCache)
  return Promise.all((await index.matchAll()).map((response) => response.json()))
}
export async function refreshTrips() {
  const turn = ++reads
  const found = (await records()).filter((t) => t.channel === channel.key)
  if (found.length) {
    const files = new Set((await (await caches.open(tripCache)).keys()).map((r) => r.url))
    for (const trip of found) trip.ready = covers(trip.files, files)
  }
  const { held = [] } = (await navigator.locks?.query()) ?? {}
  const busy = !lock.mine && held.some(({ name, mode }) => name === tripCache && mode === 'exclusive')
  // Look again once the files are free, even if that tab was closed and can't say so.
  if (busy && !waits) {
    waits = true
    void navigator.locks
      .request(tripCache, { mode: 'shared' }, () => void (waits = false))
      .then(refreshTrips)
      .catch(() => {})
  }
  // Pre-checklist downloads are still served by the worker and can be removed here.
  const legacy = (await caches.keys()).filter((name) => name.startsWith(prefix))
  if (legacy.length)
    for (const name of new Set(climbs.map((c) => c.area))) {
      const key = prefix + slug(name)
      if (!legacy.includes(key)) continue
      const cache = await caches.open(key)
      const files = (await cache.keys()).map((r) => r.url)
      found.push({
        key,
        legacy: key,
        channel: channel.key,
        names: [name],
        ids: climbs.filter((c) => c.area === name).map((c) => c.id),
        time: 0,
        bytes: 0,
        ready: !!(await cache.match('./complete')),
        files,
      })
    }
  // A later read has newer answers, and can finish first.
  if (turn !== reads) return
  elsewhere = busy
  trips = found.sort((a, b) => b.time - a.time)
  // Only one trip downloads at a time, so it is the last to have started.
  if (elsewhere && trips[0] && !trips[0].ready) trips[0].elsewhere = true
  kept = {}
  for (const trip of trips) if (trip.ready) for (const name of trip.names) kept[name] = 1
  for (const changed of listeners) changed()
}

function watch(changed: () => void) {
  listeners.add(changed)
  if (canKeep && !looked) {
    looked = true
    const read = () => refreshTrips().catch(() => {})
    read()
    window.addEventListener('focus', read)
    tabs?.addEventListener('message', read)
  }
  return () => void listeners.delete(changed)
}
export const useKept = () => useSyncExternalStore(watch, () => kept)
export const useTrips = () => useSyncExternalStore(watch, () => trips)
/** Whether another tab is changing the files. */
export const useElsewhere = () => useSyncExternalStore(watch, () => elsewhere)

/**
 * A download outlives the checklist that started it, so the page holds it for whatever shows those
 * climbs. Without a control it has stopped, and the message says why. It waits while another has the files.
 */
export type Download = {
  control?: AbortController
  waiting?: boolean
  check?: Check
  message: string
}
export const selectionOf = (ids: string[]) => [...ids].sort().join()
const downloads = new Map<string, Download>()
let running = 0
export function setDownload(key: string, next?: Download) {
  if (next) downloads.set(key, next)
  else downloads.delete(key)
  running = [...downloads.values()].filter((d) => d.control).length
  for (const changed of listeners) changed()
}
export const downloadOf = (key: string) => downloads.get(key)
export const useDownload = (key: string) => useSyncExternalStore(watch, () => downloads.get(key))
/** How many downloads are running. */
export const useRunning = () => useSyncExternalStore(watch, () => running)
/** "Downloading 34%". The forecast follows the files, so only the finished trip is complete. */
export function progressOf({ control, waiting, check }: Download) {
  if (!control) return ''
  if (waiting) return 'Waiting to download'
  const files = check?.plan.files ?? []
  const done = files.filter((file) => check!.pinned.has(file)).length
  return 'Downloading ' + Math.min(99, Math.floor((100 * done) / (files.length || 1))) + '%'
}
