import { problemOf, type Climb } from './catalog.ts'
import { gradeOrder } from './view.ts'
import { dedupeSends, isSent, sendDays, type Marks } from './marks.ts'

/** Use UTC only as a calendar for arithmetic. Both endpoints are local date strings. */
export function calendar(today: string, dates: string[]) {
  const end = new Date(today + 'T00:00Z')
  const first = new Date(end)
  first.setUTCFullYear(end.getUTCFullYear() - 1)
  // A leap day rolls forward to March 1 on its own.
  if (first.getUTCMonth() === end.getUTCMonth()) first.setUTCDate(first.getUTCDate() + 1)
  const start = first.toISOString().slice(0, 10)
  const offset = first.getUTCDay()
  const counts = new Map<string, number>()
  for (const day of dates) {
    if (day >= start && day <= today) counts.set(day, (counts.get(day) ?? 0) + 1)
  }
  const days = []
  for (const d = first; d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const day = d.toISOString().slice(0, 10)
    days.push({ day, count: counts.get(day) ?? 0 })
  }
  return { days, offset, active: counts.size, total: [...counts.values()].reduce((a, b) => a + b, 0) }
}

const shade = (grade: string) => (grade.endsWith('+') ? 1 : grade.endsWith('-') ? -1 : 0)

/** Keep YDS boulders separate from both routes and V-graded boulders. */
export function progress(sent: Climb[]) {
  const problems = new Set<string>()
  const areas = new Set<string>()
  const best = new Map<string, Climb>()
  let ungraded = 0
  let routes = 0
  for (const c of sent) {
    const problem = problemOf(c.id)
    if (problems.has(problem)) continue
    problems.add(problem)
    if (c.area && c.area !== 'Area unknown' && c.area !== 'Multiple areas') areas.add(c.area)
    if (c.type === 'Route') routes++
    if (c.filters[0] === 'Ungraded') ungraded++
    if (c.difficulty === null) continue
    const label =
      c.type === 'Route' ? 'route' : c.filters[0].startsWith('5.') ? 'YDS boulder' : 'boulder'
    const previous = best.get(label)
    // At equal difficulty prefer a plus over a plain grade, then a minus.
    // Break remaining ties by catalog ID, independent of date and photo order.
    if (
      !previous ||
      c.difficulty > previous.difficulty! ||
      (c.difficulty === previous.difficulty &&
        (shade(c.grade) - shade(previous.grade) || previous.id.localeCompare(c.id)) > 0)
    )
      best.set(label, c)
  }
  const records = ['boulder', 'YDS boulder', 'route'].flatMap((label) => {
    const climb = best.get(label)
    return climb ? [{ label, climb }] : []
  })
  return { areas: areas.size, records, ungraded, routes, boulders: problems.size - routes }
}

export function logbook(climbs: Climb[], marks: Marks, today: string) {
  marks = dedupeSends(marks)
  const saved = new Set(marks.saved)
  const done = new Set(marks.sent)
  const kept = climbs.filter((c) => saved.has(c.id))
  const ascents = kept
    .filter((c) => done.has(c.id))
    .flatMap((climb) => sendDays(marks, climb.id).map((day) => ({ climb, day })))
  const dates = ascents.map((a) => a.day)
  const sent = ascents.map((a) => a.climb)
  const year = today.slice(0, 4)
  return {
    ...progress(sent),
    ascents,
    sent,
    todo: kept.filter((c) => !isSent(marks, c.id)).length,
    thisYear: dates.filter((day) => day.startsWith(year) && day <= today).length,
    calendar: calendar(today, dates),
  }
}

/** Count each ascent at its first listed grade. Search still matches both ends. */
export function pyramid(items: Climb[], grades: string[]) {
  const rows = grades.map((grade) => ({
    grade,
    count: items.filter((c) => c.filters[0] === grade).length,
  }))
  const peak = Math.max(0, ...rows.map((row) => row.count))
  return rows.map((row) => ({ ...row, fraction: peak ? row.count / peak : 0 }))
}

export function sendCharts(items: Climb[], grades = gradeOrder(items)) {
  const charts = ['V', '5.'].flatMap((prefix) => {
    const rows = pyramid(
      items,
      grades.filter((g) => g.startsWith(prefix)),
    )
    const filled = rows.filter((row) => row.count)
    if (!filled.length) return []
    return [
      {
        title: prefix === 'V' ? 'V grades' : 'YDS grades',
        total: filled.reduce((sum, row) => sum + row.count, 0),
        rows: rows.slice(rows.indexOf(filled[0]), rows.indexOf(filled.at(-1)!) + 1),
      },
    ]
  })
  const split = items.some((c) => c.filters.length > 1)
  const sources = [...new Set(items.map((c) => c.gradeFrom).filter(Boolean))]
  return { charts, split, sources }
}
