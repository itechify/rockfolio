import { anglesOf, type Climb } from './catalog.ts'
import { isDate, sendDays, today, type Marks } from './marks.ts'
import type { Session } from './session.ts'
import { movesFor } from './sessionStops.ts'

const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
export const storyDate = (day: string) => (day ? date.format(new Date(day)) : 'Date unknown')
export const tries = (n: number) => n + (n === 1 ? ' attempt' : ' attempts')

/** Sessions count tries across angles. The logbook owns the dates (including
 * corrections), while notes and video times belong to the selected angle. */
export function sendStory(c: Climb, marks: Marks, sessions: Session[]) {
  const ids = anglesOf(c.id) ?? [c.id]
  const sends = new Set<string>()
  for (const id of ids) {
    if (!marks.sent.includes(id) || !marks.saved.includes(id)) continue
    for (const day of sendDays(marks, id)) sends.add(isDate(day) ? day : '')
  }
  const dated = [...sends].filter(Boolean).sort()
  const last = dated.at(-1)
  const attemptsByDay = new Map<string, number>()
  for (const session of sessions) {
    const day = today(new Date(session.started))
    // A later outing isn't part of the build-up to this send.
    if (last && day > last && !sends.has('')) continue
    for (const id of ids) {
      const entry = session.entries[id]
      if (entry?.attempts) attemptsByDay.set(day, (attemptsByDay.get(day) ?? 0) + entry.attempts)
    }
  }
  const days = [...new Set([...attemptsByDay.keys(), ...dated])].sort()
  if (sends.has('')) days.push('')
  const timeline = days.map((day) => ({
    day,
    attempts: attemptsByDay.get(day) ?? 0,
    milestone: !sends.has(day) ? '' : day && day !== dated[0] ? 'Repeat' : 'Sent',
  }))
  const attempts = timeline.reduce((sum, item) => sum + item.attempts, 0)
  const first = timeline.find((item) => item.attempts)?.day
  // Subtract local calendar dates at UTC midnight, independent of DST.
  const elapsed =
    first && last && !sends.has('') ? (Date.parse(last) - Date.parse(first)) / 86400000 : null
  const summary = attempts
    ? tries(attempts) +
      (elapsed === null
        ? ''
        : elapsed === 0
          ? ' · same day'
          : ' · ' + elapsed + (elapsed === 1 ? ' day' : ' days'))
    : (sends.size > 1 ? sends.size + ' sends' : last ? 'Sent ' + storyDate(last) : 'Sent') +
      ' · no attempts logged'
  return { timeline, attempts, elapsed, summary, note: marks.notes[c.id], cues: movesFor(c, marks) }
}
