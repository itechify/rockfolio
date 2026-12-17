import { lazy } from 'react'
import { installOffline } from './offline'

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

let map: Promise<{ default: typeof import('./MapView').MapView }> | undefined
/**
 * Starts the map's download once. The app calls this before its first render, while the network
 * would otherwise wait for the list to be drawn.
 */
export function loadMap() {
  map ??= (async () => {
    // The map installs the offline shell once it has drawn. Still install it if the map stalls or fails.
    const timer = window.setTimeout(installOffline, 8000)
    try {
      const { MapView } = await import('./MapView')
      window.setTimeout(installOffline, 8000)
      return { default: MapView }
    } catch {
      installOffline()
      return { default: NoMap }
    } finally {
      clearTimeout(timer)
    }
  })()
  return map
}
export const MapView = lazy(loadMap)
/** The list, search and videos work without the map, so a lost download leaves them alone. */
const NoMap = () => (
  <section className="map" aria-label="Climbing map">
    <div className="map-error">
      Map unavailable <button onClick={() => location.reload()}>Reload</button>
    </div>
  </section>
)
