// Photographs of saved climbs, stored ahead of time for places without a signal.
import { climbs } from './catalog.ts'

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
