import { useSyncExternalStore } from 'react'

let waits = 0
const listeners = new Set<() => void>()
function count(by: number) {
  waits += by
  for (const changed of listeners) changed()
}
/**
 * Shows that a tap was heard while the code it needs is on its way. Code that is almost here would
 * only make it flash.
 */
export function waitFor<T>(work: Promise<T>) {
  let shown = false
  const timer = setTimeout(() => {
    shown = true
    count(1)
  }, 150)
  const done = () => {
    clearTimeout(timer)
    if (shown) count(-1)
  }
  work.then(done, done)
  return work
}
function watch(changed: () => void) {
  listeners.add(changed)
  return () => void listeners.delete(changed)
}
export function Waiting() {
  const waiting = useSyncExternalStore(watch, () => waits > 0)
  return (
    <div className="waiting" role="status">
      {waiting && <span>Loading…</span>}
    </div>
  )
}
