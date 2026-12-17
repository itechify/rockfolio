import { anglesOf, problemOf, type Climb } from './catalog.ts'
import type { Finder } from './geo.ts'
import type { Marks } from './marks.ts'
import { sessionClimbs, type Session } from './session.ts'

/** Keep the order fixed when a better location arrives. Stop at the end of the walk. */
export function nextStops(items: Climb[], current: string, find: Finder) {
  const start = items.findIndex((c) => c.id === current)
  if (start < 0) return []
  return items.slice(start, start + 3).map((c, i, list) => {
    const prev = list[i - 1]
    const way =
      prev?.precise && prev.point && c.precise && c.point && prev.area === c.area
        ? find(prev.point, c.point, c.area)
        : undefined
    // The first and last segments connect the trail to the rocks across unmapped ground.
    const trail = way?.onTrail ? way.path?.slice(1, -1) : undefined
    return { c, number: start + i + 1, trail, meters: way?.meters }
  })
}

export function lastAttempts(finished: Session[], id: string) {
  for (const day of finished) {
    for (const key of anglesOf(id) ?? [id]) {
      const attempts = day.entries[key]?.attempts
      if (attempts) return attempts
    }
  }
}

export function movesFor(c: Climb, marks: Marks) {
  return (marks.cruxes?.[c.videoId] ?? [])
    .filter((move) => move.end > c.start && move.start < c.start + c.length)
    .sort((a, b) => a.start - b.start)
}

export function projects(day: Session, items: Climb[], marks: Marks) {
  return sessionClimbs(
    items.filter(({ id }) => {
      const entry = day.entries[id]
      return (
        entry?.attempts &&
        !entry.skipped &&
        !entry.sent &&
        !(anglesOf(id) ?? [id]).some((key) => marks.sent.includes(key))
      )
    }),
  )
}

/** An existing bookmark on another angle already puts this problem in To do. */
export function saveProjects(marks: Marks, selected: Climb[]) {
  const kept = new Set([...marks.saved, ...marks.sent].map(problemOf))
  const add = sessionClimbs(selected).filter((c) => !kept.has(problemOf(c.id)))
  return { ...marks, saved: [...marks.saved, ...add.map((c) => c.id)] }
}
