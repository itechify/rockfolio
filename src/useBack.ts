// Back closes the top dialog, as it closes a video. A phone has no other button for that.
import { useEffect, useRef } from 'react'
import { leave, remember } from './address'

/** The open dialogs that Back closes, the top one last. Each has a history entry, numbered from 1. */
const open: (() => void)[] = []
const entry = (): number => history.state?.dialog ?? 0
/** The way back to an earlier entry is slow enough for a dialog to open meanwhile. */
let returning = false

/** Adds the entries that open dialogs lack, or leaves those whose dialog is gone. */
function settle() {
  if (returning) return
  const extra = entry() - open.length
  if (extra > 0) {
    returning = true
    history.go(-extra)
  }
  for (let n = entry() + 1; n <= open.length; n++) {
    leave()
    // The same page with the same state, so going back changes nothing under the dialog.
    remember('push', location.href, { ...history.state, dialog: n })
  }
}
// Reload closes dialogs but keeps their entries, and Forward leads to those already closed.
settle()
window.addEventListener('popstate', () => {
  if (!returning) while (open.length > entry()) open.pop()!()
  returning = false
  settle()
})

/** Closes this dialog on Back. However else it closes, its entry goes with it. */
export function useBack(close: () => void) {
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    const shut = () => latest.current()
    open.push(shut)
    settle()
    return () => {
      const at = open.indexOf(shut)
      if (at >= 0) open.splice(at, 1)
      settle()
    }
  }, [])
}
