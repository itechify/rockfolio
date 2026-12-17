import type { Climb } from './catalog'
import { toggleSaved, type Marks, type useMarks } from './marks'
import type { Message } from './Toast'
import type { View } from './view'

/** Saving a climb from its row or its video. Taking a row off the Saved page says so with Undo. */
export function useMarking({
  marks,
  keep,
  view,
  now,
  setToast,
  toResults,
}: {
  marks: Marks
  keep: ReturnType<typeof useMarks>['keep']
  view: View
  /** The open video, which keeps its own Save button in view. */
  now: Climb | undefined
  setToast: (message: Message) => void
  /** Moves focus to the list, as the row that had it is leaving. */
  toResults: () => void
}) {
  const tracked = view.page === 'Saved' && !view.list
  function toggle(c: Climb) {
    keep((marks) => toggleSaved(marks, c.id))
    // The row disappears from this page, so offer a way back.
    if (tracked && !now && marks.saved.includes(c.id)) {
      const keyboard = !!document.activeElement?.matches(':focus-visible')
      // Other marks can change before Undo, so it brings back this climb only.
      setToast({
        text: 'Removed ' + c.name,
        undo: () => keep((marks) => (marks.saved.includes(c.id) ? marks : toggleSaved(marks, c.id))),
        keyboard,
        restores: c.id,
      })
      toResults()
    }
  }
  return { toggle }
}
