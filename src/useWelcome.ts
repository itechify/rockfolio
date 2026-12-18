import { useEffect, useState } from 'react'
import { returning, seenKey, unseen, whatsNew, type Feature } from './whatsNew'

/** Shortcuts are of no use to a thumb. */
const relevant = ({ id }: { id: Feature }) =>
  id !== 'shortcuts' || !matchMedia('(pointer: coarse)').matches

function record() {
  try {
    const saved = JSON.parse(localStorage.getItem(seenKey) ?? '[]')
    const ids = new Set<string>(Array.isArray(saved) ? saved : [])
    for (const entry of whatsNew) ids.add(entry.id)
    localStorage.setItem(seenKey, JSON.stringify([...ids]))
  } catch {
    /* Storage may be disabled. */
  }
}

// Check before nameChannel records this visit. Leave shared links alone.
function visit() {
  try {
    if (returning(Object.keys(localStorage))) {
      const fresh = unseen(JSON.parse(localStorage.getItem(seenKey) ?? '[]')).filter(relevant)
      const home =
        !location.hash &&
        !document.querySelector('base') &&
        [...new URLSearchParams(location.search).keys()].every((key) => key === 'channel')
      return { fresh, offer: home && fresh.length ? ('updates' as const) : null }
    }
    // Choosing a channel in the welcome can reload the app. Start new visitors at this release.
    record()
    if (!location.search && !location.hash) {
      localStorage.setItem('rockfolio:welcome', '1')
      return { fresh: [], offer: 'about' as const }
    }
  } catch {
    // Without storage we can't promise to ask only once.
  }
  return { fresh: [], offer: null }
}
const { fresh, offer } = visit()
type Panel = typeof import('./Welcome') | typeof import('./WhatsNew')

export function useWelcome(say: (message: string) => void) {
  const [panel, setPanel] = useState<Panel | typeof offer>(offer)
  const [entries, setEntries] = useState<readonly (typeof whatsNew)[number][]>(fresh)
  const [asked, ask] = useState(false)
  const [dot, setDot] = useState(!!fresh.length)
  const [demo, show] = useState<Feature>()
  const close = () => {
    setPanel(null)
    show(undefined)
  }
  useEffect(() => {
    if (typeof panel !== 'string') return
    // A late download should never interrupt someone who's already started exploring.
    let active = true
    const cancel = () => {
      active = false
      close()
    }
    const interactions = ['pointerdown', 'keydown', 'input']
    for (const event of interactions) window.addEventListener(event, cancel)
    const about = panel === 'about'
    const load = about ? import('./Welcome') : import('./WhatsNew')
    load.then(
      (module) => {
        if (active) setPanel(module)
      },
      () => {
        if (!active) return
        close()
        say((about ? 'About Rockfolio' : 'What’s new') + ' unavailable. Reload to try again.')
      },
    )
    return () => {
      active = false
      for (const event of interactions) window.removeEventListener(event, cancel)
    }
  }, [panel])
  const ui = typeof panel === 'string' ? null : panel
  const updates = ui && 'WhatsNew' in ui ? ui.WhatsNew : null
  useEffect(() => {
    if (updates && dot) {
      record()
      setDot(false)
    }
  }, [updates, dot])
  return {
    Welcome: ui && 'Welcome' in ui ? ui.Welcome : null,
    WhatsNew: updates,
    /** Asked for, rather than shown to someone new. */
    again: offer !== 'about' || asked,
    open: () => {
      ask(true)
      setPanel('about')
    },
    openUpdates: () => {
      setEntries(whatsNew.filter(relevant))
      setPanel('updates')
    },
    dot,
    demo,
    entries,
    show,
    close,
  }
}
