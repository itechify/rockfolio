import { use, useSyncExternalStore } from 'react'
import type { Page } from './view'

type Loading<T> = Promise<T | null>
let retries = 0
const listeners = new Set<() => void>()
/** Draws again once a try after a failure has an answer. */
export const useRetries = () =>
  useSyncExternalStore(
    (changed) => {
      listeners.add(changed)
      return () => void listeners.delete(changed)
    },
    () => retries,
  )
// Start on intent. Let React use the same promise for cold links and every retry.
// Mark warmed promises as fulfilled so a synchronous view transition can capture
// the new page or player on the very first render.
function feature<T>(load: () => Promise<T>) {
  /** What the page draws with. A failure stays until a later try has an answer, so nothing goes blank. */
  let current: Loading<T> | undefined
  /** On its way, for the first time or again after a failure. */
  let coming: Loading<T> | undefined
  let ready = false
  function preload() {
    if (ready) return current!
    if (coming) return coming
    const next: Loading<T> = load().catch(() => null)
    coming = next
    current ??= next
    next.then((value) => {
      Object.assign(next, { status: 'fulfilled', value })
      coming = undefined
      ready = !!value
      if (current === next) return
      current = next
      retries++
      for (const changed of listeners) changed()
    })
    return next
  }
  return { preload, wait: () => (ready ? undefined : preload()), read: () => use(current ?? preload()) }
}

export const playback = feature(() => import('./playback'))
export const savedTools = feature(() => import('./savedTools'))
export const places = feature(() => import('./places'))

export function preparePage(page: Page) {
  if (page === 'Saved') return savedTools.wait()
  if (page === 'Areas') return places.wait()
  if (page === 'Compare') return playback.wait()
}
