import { lazy } from 'react'

// The session screen and the map are the heaviest views, so each loads on its own.
// A failed download leaves the rest of the page working and offers a reload.

export const SessionScreen = lazy(async () => {
  try {
    return await import('./Session')
  } catch {
    return {
      default: () => (
        <button className="primary session-pill" onClick={() => location.reload()}>
          Session unavailable · Reload
        </button>
      ),
    }
  }
})

export const MapView = lazy(async () => {
  // Give the foreground download a head start over installing the complete offline shell.
  // Still install it if the map stalls or fails.
  let started = false
  const install = () => {
    if (started) return
    started = true
    if (import.meta.env.PROD && 'serviceWorker' in navigator)
      navigator.serviceWorker.register('./sw.js').catch(() => {
        /* The site works without offline support. */
      })
  }
  const timer = window.setTimeout(install, 8000)
  try {
    const { MapView } = await import('./MapView')
    return { default: MapView }
  } catch {
    return { default: NoMap }
  } finally {
    clearTimeout(timer)
    install()
  }
})
/** The list, search and videos work without the map, so a lost download leaves them alone. */
const NoMap = () => (
  <section className="map" aria-label="Climbing map">
    <div className="map-error">
      Map unavailable <button onClick={() => location.reload()}>Reload</button>
    </div>
  </section>
)
