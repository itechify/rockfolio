import { useRef } from 'react'
import type { Climb } from './catalog'
import {
  isSent,
  removeSend,
  sendId,
  siblingSend,
  toggleSaved,
  toggleSent,
  undoSent,
  type Marks,
  type useMarks,
} from './marks'
import type { useSession } from './useSession'
import type { Message } from './Toast'
import type { View } from './view'

/**
 * Saving a climb and marking it sent, from its row or its video. A change that moves the row off
 * the list says so with Undo. A send taken off by mistake keeps its date if marked again within a minute.
 */
export function useMarking({
  marks,
  keep,
  session,
  view,
  now,
  setToast,
  toResults,
}: {
  marks: Marks
  keep: ReturnType<typeof useMarks>['keep']
  session: ReturnType<typeof useSession>
  view: View
  /** The open video, which has its own Undo. */
  now: Climb | undefined
  setToast: (message: Message) => void
  /** Moves focus to the list, as the row that had it is leaving. */
  toResults: () => void
}) {
  const tracked = view.page === 'Saved' && !view.list
  /** The last mark taken off and its date, which comes back if that was a slip of the finger. */
  const slip = useRef<{ id: string; date: string; time: number; session?: number }>({
    id: '',
    date: '',
    time: 0,
  })
  function offer(text: string, undo: () => void, restores: string) {
    const keyboard = !!document.activeElement?.matches(':focus-visible')
    setToast({ text, undo, keyboard, restores })
    toResults()
  }
  function toggle(c: Climb) {
    session.edit(c.id, (marks) => toggleSaved(marks, c.id))
    // The row disappears from this page, so offer a way back.
    if (tracked && !now && marks.saved.includes(c.id))
      // Other marks can change before Undo, so it brings back this climb only.
      offer(
        'Removed ' + c.name,
        () => keep((marks) => (marks.saved.includes(c.id) ? marks : toggleSaved(marks, c.id))),
        c.id,
      )
  }
  function mark(c: Climb, owner = sendId(marks, c.id), mergeDay?: string, removedDay?: string) {
    const date = owner ? (removedDay ?? ((!now && view.day) || marks.dates[owner] || '')) : ''
    const { id, time } = slip.current
    const back = !date && id === c.id && Date.now() - time < 60000 ? slip.current.date : undefined
    let changed = false
    const removed = session.edit(
      owner ?? c.id,
      (current) => {
        if (owner && mergeDay !== undefined && !siblingSend(current, owner, mergeDay)) return current
        const next = owner
          ? removeSend(current, owner, date)
          : isSent(current, c.id)
            ? current
            : toggleSent(current, c.id, back)
        changed = next !== current
        return next
      },
      !owner && (back === undefined || slip.current.session === session.active?.started),
    )
    if (!changed) return
    slip.current = {
      id: c.id,
      date,
      time: Date.now(),
      session: removed ? session.active?.started : undefined,
    }
    const undo = () => {
      session.edit(owner ?? c.id, (current) => undoSent(current, marks, owner ?? c.id, date), removed)
    }
    // The video has its own Undo, leaving an import toast intact underneath.
    if (now) return undo
    // The row moves to the other part of the list, so say so and offer a way back.
    const corrected =
      owner &&
      session.finished.some((day) =>
        Object.values(day.entries).some(
          ({ sent }) => sent && sent !== true && sent.owner === owner && sent.day === date,
        ),
      )
    if (!tracked || (view.show === 'all' && !corrected && !marks.repeats?.[owner ?? ''])) return
    offer(
      corrected
        ? 'Removed ' + c.name + ' send from session and logbook'
        : owner
          ? 'Removed send for ' + c.name
          : 'Marked ' + c.name + ' sent',
      undo,
      c.id,
    )
  }
  return { toggle, mark }
}
