import { useEffect, useRef } from 'react'
import type { Climb } from './catalog'
import { toggleSaved, type Marks, type useMarks } from './marks'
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
  function removed(climbs: Climb[], keyboard: boolean) {
    setToast({
      text: 'Removed ' + (climbs.length === 1 ? climbs[0].name : climbs.length + ' climbs'),
      // Other marks can change before Undo, so it brings back these climbs only. Their notes and
      // cruxes never left.
      undo: () =>
        keep((marks) =>
          climbs.reduce((m, c) => (m.saved.includes(c.id) ? m : toggleSaved(m, c.id)), marks),
        ),
      keyboard,
      restores: climbs.at(-1)!.id,
    })
  }
  /** What was saved when the video opened, and what its Save button took off since. */
  const before = useRef<string[]>(undefined)
  const taken = useRef(new Set<Climb>())
  const last = useRef<Climb>(undefined)
  useEffect(() => {
    if (now) {
      before.current ??= marks.saved
      last.current = now
      return
    }
    const gone = [...taken.current].filter(
      (c) => before.current?.includes(c.id) && !marks.saved.includes(c.id),
    )
    before.current = undefined
    taken.current.clear()
    if (!tracked || !gone.length) return
    // Without its row, focus has nowhere to return to. After stepping on, it goes to another row.
    const keyboard = !document.documentElement.hasAttribute('data-pointer')
    removed(gone, keyboard && gone.includes(last.current!))
  }, [now])
  function toggle(c: Climb) {
    keep((marks) => toggleSaved(marks, c.id))
    if (!tracked || !marks.saved.includes(c.id)) return
    if (now) return void taken.current.add(c)
    // The row disappears from this page, so offer a way back.
    removed([c], !!document.activeElement?.matches(':focus-visible'))
    toResults()
  }
  return { toggle }
}
