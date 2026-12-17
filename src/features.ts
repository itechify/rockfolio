import { use } from 'react'
import type { Page } from './view'

// Start on intent. Let React use the same promise for cold links and every retry.
// Mark warmed promises as fulfilled so a synchronous view transition can capture
// the new page or player on the very first render.
function feature<T>(load: () => Promise<T>) {
  let pending: Promise<T | null>
  let ready = false
  function preload() {
    if (!pending) {
      pending = load().catch(() => null)
      pending.then((value) => {
        ready = true
        Object.assign(pending, { status: 'fulfilled', value })
      })
    }
    return pending
  }
  return { preload, wait: () => (ready ? undefined : preload()), read: () => use(preload()) }
}

export const playback = feature(() => import('./playback'))
export const savedTools = feature(() => import('./savedTools'))
export const places = feature(() => import('./places'))

export function preparePage(page: Page) {
  if (page === 'Saved') return savedTools.wait()
  if (page === 'Areas') return places.wait()
  if (page === 'Compare') return playback.wait()
}
