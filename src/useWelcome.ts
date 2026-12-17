import { useEffect, useState } from 'react'

// Check before nameChannel records this visit. The channel also identifies visitors
// who used Rockfolio before the welcome was introduced.
function firstVisit() {
  try {
    if (
      location.search ||
      location.hash ||
      localStorage.getItem('rockfolio:channel') ||
      localStorage.getItem('rockfolio:welcome')
    )
      return false
    localStorage.setItem('rockfolio:welcome', '1')
    return true
  } catch {
    // Without storage we can't promise to ask only once.
    return false
  }
}
const offer = firstVisit()

export function useWelcome(say: (message: string) => void) {
  const [panel, setPanel] = useState<typeof import('./Welcome') | 'loading' | null>(
    offer ? 'loading' : null,
  )
  const close = () => setPanel(null)
  useEffect(() => {
    if (panel !== 'loading') return
    // A late download should never interrupt someone who's already started exploring.
    let active = true
    const cancel = () => {
      active = false
      close()
    }
    const interactions = ['pointerdown', 'keydown', 'input']
    for (const event of interactions) window.addEventListener(event, cancel)
    import('./Welcome').then(
      (module) => {
        if (active) setPanel(module)
      },
      () => {
        if (!active) return
        close()
        say('About Rockfolio unavailable. Reload to try again.')
      },
    )
    return () => {
      active = false
      for (const event of interactions) window.removeEventListener(event, cancel)
    }
  }, [panel])
  return {
    Welcome: panel && panel !== 'loading' ? panel.Welcome : null,
    open: () => setPanel('loading'),
    close,
  }
}
