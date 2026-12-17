import { useEffect, useState } from 'react'
import type { Climb } from './catalog'
import { linked } from './address'

/** Fetches a sheet's code on first use, and says so if it can't. */
async function load<T>(get: () => Promise<T>, name: string, say: (text: string) => void) {
  try {
    return await get()
  } catch {
    say(name + ' unavailable. Reload to try again.')
  }
}
/** A sheet that arrives after another dialog took the screen stays closed. */
const covered = () => !!document.querySelector('dialog[open]')

/**
 * The dialogs whose code loads when first asked for: keyboard shortcuts, the story of a send,
 * quick jump and My crag.
 */
export function useSheets(say: (text: string) => void) {
  const [help, setHelp] = useState<typeof import('./Shortcuts')>()
  const [story, setStory] = useState<{ c: Climb; Sheet: typeof import('./SendStory').SendStory }>()
  const [jump, setJump] = useState<{ Palette: typeof import('./Palette').Palette; query?: string }>()
  const [crag, setCrag] = useState<typeof import('./MyCrag')>()
  // Fetched while idle, so the first letters typed after the shortcut reach the box.
  useEffect(() => {
    const early = () => void import('./Palette').catch(() => {})
    const idle = globalThis.requestIdleCallback ?? ((go: () => void) => setTimeout(go, 2000))
    idle(early)
  }, [])
  return {
    help,
    story,
    jump,
    crag,
    async shortcuts() {
      const sheet = await load(() => import('./Shortcuts'), 'Keyboard shortcuts', say)
      if (sheet && !linked() && !covered()) setHelp(sheet)
    },
    async openStory(c: Climb) {
      const sheet = await load(() => import('./SendStory'), 'Send story', say)
      if (sheet && !covered()) setStory({ c, Sheet: sheet.SendStory })
    },
    /** Opens quick jump, with this search to start from, or closes it. */
    async togglePalette(query?: string) {
      const palette = await load(() => import('./Palette'), 'Quick jump', say)
      if (palette) setJump((open) => (open ? undefined : { Palette: palette.Palette, query }))
    },
    async openCrag() {
      const ui = await load(() => import('./MyCrag'), 'My crag', say)
      if (ui && !covered()) setCrag(ui)
    },
    closeHelp: () => setHelp(undefined),
    closeStory: () => setStory(undefined),
    closePalette: () => setJump(undefined),
    closeCrag: () => setCrag(undefined),
    /** Closes every sheet but My crag, which closes with its area. */
    dismiss() {
      setJump(undefined)
      setHelp(undefined)
      setStory(undefined)
    },
  }
}
