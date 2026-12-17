import type { Climb } from './catalog.ts'
import { isSent, type Marks } from './marks.ts'
import { gradeOrder, matchesGrade, sorts } from './view.ts'

/** Count the rows each button would show, including both ends of a split grade. */
export function gradeBuckets(items: Climb[], marks: Marks) {
  return gradeOrder(items).map((grade) => {
    const list = items.filter((c) => matchesGrade(c, grade))
    return {
      grade,
      count: list.length,
      sent: list.filter((c) => isSent(marks, c.id)).length,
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
