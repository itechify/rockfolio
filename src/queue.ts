import type { Climb } from './catalog'

/** Show one window of Next presses, wrapping at most once.
 * For a newly unsaved climb, Next already knows where to resume. */
export function upNext(c: Climb, results: Climb[], next?: Climb) {
  const queue: Climb[] = []
  if (next === undefined) return queue
  const start = results.indexOf(next)
  for (let i = 0; i < results.length && queue.length < 12; i++) {
    const climb = results[(start + i) % results.length]
    if (climb === c) break
    queue.push(climb)
  }
  return queue
}
