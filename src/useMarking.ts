import { useEffect, useRef } from 'react'
import type { Climb } from './catalog'
import {
  importPreview,
  joinMarks,
  restoreSaved,
  toggleSaved,
  writeNote,
  type Marks,
  type useMarks,
} from './marks'
import type { Message } from './Toast'
import type { View } from './view'

/**
 * Saving a climb from its row or its video. Taking a row off the Saved page says so with Undo, at once
 * or when the video closes.
 */
export function useMarking({
  marks,
  keep,
  view,
  now,
  toast,
  setToast,
  toResults,
}: {
  marks: Marks
  keep: ReturnType<typeof useMarks>['keep']
  view: View
  /** The open video, which keeps its own Save button in view. */
  now: Climb | undefined
  /** The message on the screen. */
  toast: Message | null
  setToast: (message: Message) => void
  /** Moves focus to the list, as the row that had it is leaving. */
  toResults: () => void
}) {
  const tracked = view.page === 'Saved' && !view.list
  const undoable = useRef<{ toast: Message; climbs: Climb[]; saved: string[] }>(undefined)
  /** @param saved What was saved before, for the order. */
  function removed(climbs: Climb[], keyboard: boolean, saved: string[]) {
    const earlier = undoable.current
    // Undo is still offered for the ones before, so it goes on covering them.
    if (earlier && earlier.toast === toast) {
      climbs = [...earlier.climbs.filter((c) => !saved.includes(c.id)), ...climbs]
      saved = [...new Set([...earlier.saved, ...saved])]
    }
    const message: Message = {
      text: 'Removed ' + (climbs.length === 1 ? climbs[0].name : climbs.length + ' climbs'),
      // Other marks can change before Undo, so it brings back these climbs only. Their notes and
      // cruxes never left.
      undo: () =>
        keep((marks) =>
          restoreSaved(
            marks,
            climbs.map((c) => c.id),
            saved,
          ),
        ),
      keyboard,
      restores: climbs.at(-1)!.id,
    }
    undoable.current = { toast: message, climbs, saved }
    setToast(message)
  }
  /** What was saved when the video opened, and what its Save button took off since. */
  const before = useRef<string[]>(undefined)
  const taken = useRef(new Set<Climb>())
  const last = useRef<Climb>(undefined)
  /** The climb that a note saved. Clearing the note at once takes the save back, unless more was added. */
  const saver = useRef('')
  useEffect(() => {
    saver.current = ''
    if (now) {
      before.current ??= marks.saved
      last.current = now
      return
    }
    const saved = before.current ?? []
    const gone = [...taken.current].filter((c) => saved.includes(c.id) && !marks.saved.includes(c.id))
    before.current = undefined
    taken.current.clear()
    if (!tracked || !gone.length) return
    // Without its row, focus has nowhere to return to. After stepping on, it goes to another row.
    const keyboard = !document.documentElement.hasAttribute('data-pointer')
    removed(gone, keyboard && gone.includes(last.current!), saved)
  }, [now])
  function write(c: Climb, text: string) {
    keep((marks) => {
      const next = writeNote(marks, c.id, text)
      if (next.saved !== marks.saved) saver.current = c.id
      const alone = !text && saver.current === c.id && !next.cruxes?.[c.videoId]
      return alone && next.saved.includes(c.id) ? toggleSaved(next, c.id) : next
    })
  }
  function toggle(c: Climb) {
    saver.current = ''
    // Taken off and saved again while its video plays, a climb keeps its place among the saves.
    const back = before.current?.includes(c.id)
    const { list, notes, cruxes } = view
    keep((marks) => {
      if (marks.saved.includes(c.id)) return toggleSaved(marks, c.id)
      if (back) return restoreSaved(marks, [c.id], before.current!)
      // A climb in a private link comes with the note and cues shown there.
      if (!list?.includes(c.id)) return toggleSaved(marks, c.id)
      return joinMarks(marks, importPreview({ saved: list, notes, cruxes }, [c.id]).brought)
    })
    if (!tracked || !marks.saved.includes(c.id)) return
    if (now) return void taken.current.add(c)
    // The row disappears from this page, so offer a way back.
    removed([c], !!document.activeElement?.matches(':focus-visible'), marks.saved)
    toResults()
  }
  return { toggle, write }
}
