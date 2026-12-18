import { useEffect, useRef, useState } from 'react'
import { watching } from './useBack'
import { waitFor } from './Waiting'

/** Fetches a sheet's code on first use, and says so if it can't. */
async function load<T>(get: () => Promise<T>, name: string, say: (text: string) => void) {
  try {
    return await waitFor(get())
  } catch {
    say(name + ' unavailable. Reload to try again.')
  }
}
/** A sheet that arrives after another dialog took the screen stays closed. */
const covered = () => !!document.querySelector('dialog[open]')

/** The dialogs whose code loads when first asked for: keyboard shortcuts and search of all channels. */
export function useSheets(say: (text: string) => void) {
  const [help, setHelp] = useState<typeof import('./Shortcuts')>()
  const [jump, setJump] = useState<{
    Palette: typeof import('./Palette').Palette
    query?: string
    typed?: boolean
  }>()
  /** What is typed while the search is still loading. */
  const early = useRef<string>(undefined)
  // Fetched while idle, so that it seldom has to load then.
  useEffect(() => {
    const fetch = () => void import('./Palette').catch(() => {})
    const idle = globalThis.requestIdleCallback ?? ((go: () => void) => setTimeout(go, 2000))
    idle(fetch)
  }, [])
  return {
    help,
    jump,
    async shortcuts() {
      const sheet = await load(() => import('./Shortcuts'), 'Keyboard shortcuts', say)
      if (sheet && !watching() && !covered()) setHelp(sheet)
    },
    /** Opens the search of all channels, with this to start from, or closes it. */
    async togglePalette(query?: string) {
      if (!jump) early.current ??= ''
      const palette = await load(() => import('./Palette'), 'Search', say)
      const typed = early.current
      early.current = undefined
      if (palette)
        setJump((open) =>
          open ? undefined : { Palette: palette.Palette, query: typed || query, typed: !!typed },
        )
    },
    /** Keeps what is typed before the box is there, instead of taking it for shortcuts. */
    typeAhead(e: KeyboardEvent) {
      if (early.current === undefined) return false
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey
      if (e.key.length === 1 && (plain || e.key.toLowerCase() === 'k')) e.preventDefault()
      if (e.key.length === 1 && plain) early.current += e.key
      return true
    },
    closeHelp: () => setHelp(undefined),
    closePalette: () => setJump(undefined),
  }
}
