import type { Climb } from './catalog.ts'
import type { Marks } from './marks.ts'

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

export function progress(sent: Climb[]) {
  const areas = new Set<string>()
  let hardest: Climb | undefined
  for (const c of sent) {
    if (c.area && c.area !== 'Area unknown' && c.area !== 'Multiple areas') areas.add(c.area)
    if (c.difficulty !== null && c.difficulty > (hardest?.difficulty ?? -Infinity)) hardest = c
  }
  return { areas: areas.size, hardest }
}

export function logbook(climbs: Climb[], marks: Marks, today: string) {
  const saved = new Set(marks.saved)
  const done = new Set(marks.sent)
  const kept = climbs.filter((c) => saved.has(c.id))
  const sent = kept.filter((c) => done.has(c.id))
  const dates = sent.map((c) => marks.dates[c.id] || '')
  const year = today.slice(0, 4)
  return {
    ...progress(sent),
    sent,
    todo: kept.length - sent.length,
    thisYear: dates.filter((day) => day.startsWith(year) && day <= today).length,
    calendar: calendar(today, dates),
  }
}

/** Range grades belong to both filters, just as in the grade picker. */
export function pyramid(items: Climb[], grades: string[]) {
  const rows = grades.map((grade) => ({
    grade,
    count: items.filter((c) => c.filters.includes(grade)).length,
  }))
  const peak = Math.max(0, ...rows.map((row) => row.count))
  return rows.map((row) => ({ ...row, fraction: peak ? row.count / peak : 0 }))
}
