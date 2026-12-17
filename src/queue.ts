import type { Climb } from './catalog'

/** Show the current climb followed by one window of Next presses, wrapping at most once.
 * A nearby climb or a newly unsaved one may be outside the list. In either case Next
 * already knows where to resume. */
export function upNext(c: Climb, results: Climb[], next?: Climb) {
  const queue = [c]
  if (!next) return queue
  const start = results.indexOf(next)
  for (let i = 0; i < results.length && queue.length < 12; i++) {
    const climb = results[(start + i) % results.length]
    if (climb === c) break
    queue.push(climb)
  }
  return queue
}
