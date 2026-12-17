import type { Climb } from './catalog.ts'
import { sentRows, type Marks } from './marks.ts'
import { boulderGrade, gradeOrder, sorts } from './view.ts'

/** Count the rows each button would show, including both ends of a split grade. */
export function gradeBuckets(items: Climb[], marks: Marks) {
  // One pass over the climbs, since the area list draws a chart for every area.
  // A V grade takes every climb with the same value, as `matchesGrade` would.
  const lists = new Map<string | number, Climb[]>()
  for (const c of items) {
    const keys = new Set(c.filters.map((g) => boulderGrade(g) ?? g))
    for (const key of keys) {
      const list = lists.get(key)
      if (list) list.push(c)
      else lists.set(key, [c])
    }
  }
  return gradeOrder(items).map((grade) => {
    const list = lists.get(boulderGrade(grade) ?? grade)!
    return {
      grade,
      count: list.length,
      sent: sentRows(list, marks).length,
      sources: [...new Set(list.map((c) => c.gradeFrom).filter(Boolean))],
      /** Some grades are the channel's own, from its titles. */
      own: list.some((c) => c.grade && !c.gradeFrom),
    }
  })
}

/** Chapters of the same video share a frame. */
export function featuredPhotos(items: Climb[]) {
  const photos: Climb[] = []
  for (const item of [...items].sort(sorts.Featured)) {
    if (!photos.some((c) => c.videoId === item.videoId)) photos.push(item)
    if (photos.length === 3) break
  }
  return photos
}
