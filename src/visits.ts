import type { Climb } from './catalog.ts'
import { chapterCues, cueHistory, nextMove, type CueEvent } from './crux.ts'
import { today, writePractice, type Marks } from './marks.ts'
import type { Session } from './session.ts'
import { attemptsByDay } from './story.ts'

/** Session days span angles. Only the selected chapter owns the words and video cues. */
export function lastVisits(c: Climb, marks: Marks, finished: Session[]) {
  const days = [...attemptsByDay(c.id, finished)].sort(([a], [b]) => a.localeCompare(b)).slice(-2)
  const cues = new Map(chapterCues(c, marks.cruxes).map((cue) => [cue.id, cue]))
  const history = cueHistory(marks, c.id)
  // Free-form notes have no timestamp. Only use lines explicitly dated by the climber.
  const lines = marks.notes[c.id]?.split('\n') ?? []
  const visits = days.map(([day, attempts]) => {
    const star = history.filter((event) => event.kind === 'star' && event.day <= day).at(-1)
    const move = star && cues.get(star.move)
    const corrections = history.filter(
      (event) =>
        event.day === day && event.kind === 'correction' && (!event.move || cues.has(event.move)),
    )
    const notes = lines.flatMap((line) => {
      const match = line.trim().match(/^(\d{4}-\d\d-\d\d)(?:\s*[:·–—-]\s*|\s+)(.+)$/)
      return match?.[1] === day ? [match[2]] : []
    })
    return { day, attempts, move: star && move && { ...move, cue: star.text }, corrections, notes }
  })
  return visits.map((visit, i) => {
    const previous = visits[i - 1]
    return {
      ...visit,
      newMove: !!previous && !!visit.move && visit.move.id !== previous.move?.id,
      corrections: visit.corrections.map((event) => ({
        event,
        fresh:
          !!previous &&
          !previous.corrections.some((old) => old.text === event.text && old.move === event.move),
      })),
    }
  })
}

/** Apply the wording to today's focus, just like entering a new correction. */
export function repeatCorrection(marks: Marks, c: Climb, correction: CueEvent, now = Date.now()) {
  const last = cueHistory(marks, c.id).at(-1)
  return writePractice(marks, c.id, {
    kind: 'correction',
    move: nextMove(marks, c).move?.id ?? '',
    text: correction.text,
    day: today(new Date(now)),
    at: Math.max(now, (last?.at ?? -1) + 1),
  })
}
