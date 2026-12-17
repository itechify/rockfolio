import { useEffect, useState } from 'react'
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

/** The dialogs whose code loads when first asked for: keyboard shortcuts and quick jump. */
export function useSheets(say: (text: string) => void) {
  const [help, setHelp] = useState<typeof import('./Shortcuts')>()
  const [jump, setJump] = useState<{ Palette: typeof import('./Palette').Palette; query?: string }>()
  // Fetched while idle, so the first letters typed after the shortcut reach the box.
  useEffect(() => {
    const early = () => void import('./Palette').catch(() => {})
    const idle = globalThis.requestIdleCallback ?? ((go: () => void) => setTimeout(go, 2000))
    idle(early)
  }, [])
  return {
    help,
    jump,
    async shortcuts() {
      const sheet = await load(() => import('./Shortcuts'), 'Keyboard shortcuts', say)
      if (sheet && !linked() && !covered()) setHelp(sheet)
    },
    /** Opens quick jump, with this search to start from, or closes it. */
    async togglePalette(query?: string) {
      const palette = await load(() => import('./Palette'), 'Quick jump', say)
      if (palette) setJump((open) => (open ? undefined : { Palette: palette.Palette, query }))
    },
    closeHelp: () => setHelp(undefined),
    closePalette: () => setJump(undefined),
    dismiss() {
      setJump(undefined)
      setHelp(undefined)
    },
  }
}
