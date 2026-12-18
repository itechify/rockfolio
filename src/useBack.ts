// Back closes the top dialog, as it closes a video. A phone has no other button for that.
import { useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { leave, linked, remember } from './address'

/** The open dialogs that Back closes, the top one last. Each has a history entry, numbered from 1. */
const open: (() => void)[] = []
const entry = (): number => history.state?.dialog ?? 0
/** A way back that the app takes itself, slow enough for a dialog to open meanwhile. */
let returning: 'dialog' | 'video' | undefined
let next: (() => void) | undefined

/** Adds the entries that open dialogs lack, or leaves those whose dialog is gone. */
function settle() {
  if (returning) return
  const extra = entry() - open.length
  if (extra > 0) {
    returning = 'dialog'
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
window.addEventListener('popstate', (e) => {
  if (returning) {
    // The page itself went nowhere under a dialog, so nothing else has to hear of it.
    if (returning === 'dialog') e.stopImmediatePropagation()
    returning = undefined
  } else while (open.length > entry()) open.pop()!()
  settle()
  if (!returning) proceed()
})
/** Leaves the entries of a video that closes. */
export function leaveVideo(entries: number) {
  returning = 'video'
  history.go(-entries)
}
/** A video is open or on its way. The address still names one that just closed. */
export const watching = () => returning !== 'video' && !!linked()
function proceed() {
  const run = next
  next = undefined
  run?.()
}
/**
 * Closes a dialog, then does this once its entry is gone. A video or page opened meanwhile would
 * follow that entry instead of the page, and Forward could not get past it.
 */
export function closeThen(close: () => void, run: () => void) {
  flushSync(close)
  next = run
  if (!returning) proceed()
}

/** Closes this dialog on Back while it shows. However else it closes, its entry goes with it. */
export function useBack(close: () => void, shows = true) {
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    if (!shows) return
    const shut = () => latest.current()
    open.push(shut)
    settle()
    return () => {
      const at = open.indexOf(shut)
      if (at >= 0) open.splice(at, 1)
      settle()
    }
  }, [shows])
}
