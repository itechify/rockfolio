import type { Climb } from './catalog.ts'
import { chapterCues, cueHistory, nextMove, type CueEvent } from './crux.ts'
import { practiceTime, today, writePractice, type Marks } from './marks.ts'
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

/** Append today's choice, including a new star when restoring a different focus. */
export function repeatCorrection(
  marks: Marks,
  c: Climb,
  correction: CueEvent,
  now = Date.now(),
  move = nextMove(marks, c).move?.id ?? '',
) {
  const at = practiceTime(marks, c.id, now)
  const day = today(new Date(now))
  if (move !== (nextMove(marks, c).move?.id ?? '')) {
    const cue = chapterCues(c, marks.cruxes).find((item) => item.id === move)
    if (move && !cue) return marks
    marks = writePractice(marks, c.id, { kind: 'star', move, text: cue?.cue ?? '', at, day })
  }
  return writePractice(marks, c.id, { kind: 'correction', move, text: correction.text, day, at })
}
