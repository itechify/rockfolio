import { groupBy, problemOf, type Climb } from './catalog.ts'
import { cueHistory } from './crux.ts'
import { isDate, sendDays, sendId, today, type Marks } from './marks.ts'
import type { Session } from './session.ts'

export type CragRow = {
  c: Climb
  status: 'Sent' | 'Project' | 'Tried' | 'Saved, untried'
  attempts: number
  day: string
  hint?: string
}

/** Compare local calendar dates across midnight and daylight saving changes. */
export function relativeDay(day: string, now = new Date()) {
  if (day === today(now)) return 'today'
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  return day === today(yesterday) ? 'yesterday' : undefined
}

const rock = (c: Climb) => c.crag || c.sector || 'Rock unknown'

/** A session can cover several areas. Count tries on the same problem across
 * videos, but only show a hint from the angle that the row opens. */
export function cragIndex(items: Climb[], marks: Marks, finished: Session[], still: Set<string>) {
  const visits = new Map<
    string,
    { id: string; started: number; attempts: number; skipped: boolean; pinned: boolean; sent?: string }
  >()
  for (const day of finished) {
    for (const id of day.ids) {
      const entry = day.entries[id]
      if (!entry?.attempts) continue
      const key = problemOf(id)
      const previous = visits.get(key)
      const latest = !previous || previous.started < day.started
      const sent = entry.sent === true ? today(new Date(day.started)) : entry.sent?.day
      visits.set(key, {
        id: latest ? id : previous.id,
        started: latest ? day.started : previous.started,
        attempts: (previous?.attempts ?? 0) + entry.attempts,
        skipped: latest ? !!entry.skipped : previous.skipped,
        pinned: !!previous?.pinned || !!day.pin?.ids.includes(id),
        sent: sent && sent > (previous?.sent ?? '') ? sent : previous?.sent,
      })
    }
  }

  const rows: CragRow[] = []
  const todo: Climb[] = []
  const rest: Climb[] = []
  for (const [key, angles] of groupBy(items, (c) => problemOf(c.id))) {
    const visit = visits.get(key)
    const saved = angles.find((c) => marks.saved.includes(c.id))
    const owner = sendId(marks, key)
    const c = angles.find((c) => c.id === (owner ?? visit?.id)) ?? saved ?? angles[0]
    if (!owner && !saved && !visit) {
      rest.push(c)
      continue
    }
    const attempts = visit?.attempts ?? 0
    const last = visit ? today(new Date(visit.started)) : ''
    // An unbookmarked send stays hidden from Saved. A recorded session
    // still belongs here and must never restart that climb as a project.
    if (owner || visit?.sent || (visit && angles.some((a) => marks.sent.includes(a.id)))) {
      const day = angles
        .flatMap(({ id }) => sendDays(marks, id))
        .concat(visit?.sent ?? '')
        .filter(isDate)
        .sort()
        .at(-1)
      rows.push({ c, status: 'Sent', attempts, day: day ?? '' })
    } else if (visit && !visit.skipped && (attempts > 1 || visit.pinned)) {
      const hint = still.has(c.videoId)
        ? undefined
        : ([...cueHistory(marks, c.id)].reverse().find((event) => event.kind === 'correction')?.text ??
          marks.notes[c.id])
      todo.push(c)
      rows.push({ c, status: 'Project', attempts, day: last, hint })
    } else {
      if (saved) todo.push(saved)
      rows.push({ c, status: visit ? 'Tried' : 'Saved, untried', attempts, day: last })
    }
  }

  // Sorting before grouping puts the rock with the most recent visit first.
  rows.sort((a, b) => b.day.localeCompare(a.day) || a.c.name.localeCompare(b.c.name))
  const groups = groupBy(rows, ({ c }) => rock(c)).map(([name, climbs]) => ({
    name,
    climbs,
    more: name === 'Rock unknown' ? [] : rest.filter((c) => rock(c) === name),
  }))
  const projects = rows.filter((r) => r.status === 'Project')
  return {
    groups,
    projects: projects.map(({ c }) => c),
    todo,
    sent: rows.filter((r) => r.status === 'Sent').length,
    untried: rows.filter((r) => r.status === 'Saved, untried').length,
    tried: rows.filter((r) => r.status === 'Tried').length,
  }
}
