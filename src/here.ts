import { useState, useSyncExternalStore } from 'react'
import type { Point } from './catalog'

/** Countries that sign roads in miles. */
export const metric = !/-(US|GB|LR|MM)$/i.test(navigator.language) && navigator.language !== 'en'
/** Few countries give temperatures in Fahrenheit, and Britain is not one of them. */
export const celsius =
  !/-(US|LR|BS|BZ|KY|PW|FM|MH)$/i.test(navigator.language) && navigator.language !== 'en'
/** The visitor's position, asked for only when a control needs it. It stays in this tab. */
export function useHere() {
  const [here, setHere] = useState<Point | null>(null)
  const [locating, setLocating] = useState(false)
  const [problem, setProblem] = useState('')
  function locate(then?: (point: Point) => void) {
    if (here) then?.(here)
    if (!('geolocation' in navigator)) {
      setProblem('This browser cannot share your location.')
      return
    }
    // With a position already shown, look for a newer one in the background.
    setLocating(!here)
    setProblem('')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point: Point = [coords.longitude, coords.latitude]
        setHere(point)
        setLocating(false)
        if (!here) then?.(point)
      },
      ({ code }) => {
        setLocating(false)
        if (here) return
        setProblem(
          code === 1
            ? 'Allow location access in your browser to see distances.'
            : 'Your location is unavailable. Try again in the open.',
        )
      },
      { timeout: 12000, maximumAge: 30000 },
    )
  }
  return { here, locating, problem, locate, dismiss: () => setProblem('') }
}

function watchConnection(changed: () => void) {
  window.addEventListener('online', changed)
  window.addEventListener('offline', changed)
  return () => {
    window.removeEventListener('online', changed)
    window.removeEventListener('offline', changed)
  }
}
export const useOnline = () => useSyncExternalStore(watchConnection, () => navigator.onLine)
