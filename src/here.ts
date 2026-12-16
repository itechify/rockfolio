import { useState, useSyncExternalStore } from 'react'
import type { Point } from './catalog'

const unitsKey = 'rockfolio:units'
function chosenUnits() {
  try {
    return globalThis.document ? localStorage.getItem(unitsKey) : null
  } catch {
    return null
  }
}
const chosen = chosenUnits()
const american = navigator.language === 'en'
/** Countries that sign roads in miles. */
const kilometers = !/-(US|GB|LR|MM)$/i.test(navigator.language) && !american
/** Few countries give temperatures in Fahrenheit, and Britain is not one of them. */
const centigrade = !/-(US|LR|BS|BZ|KY|PW|FM|MH)$/i.test(navigator.language) && !american
export const metric = chosen ? chosen === 'metric' : kilometers
export const celsius = chosen ? chosen === 'metric' : centigrade
const unitNames = (metric: boolean, celsius: boolean) =>
  (metric ? 'kilometers' : 'miles') + ' and ' + (celsius ? '°C' : '°F')
/** Away from the units of the visitor's country, or back to them. */
export const otherUnits = chosen
  ? unitNames(kilometers, centigrade)
  : unitNames(!kilometers, !kilometers)
export function switchUnits() {
  try {
    if (chosen) localStorage.removeItem(unitsKey)
    else localStorage.setItem(unitsKey, kilometers ? 'miles' : 'metric')
    location.reload()
  } catch {
    /* Without storage the choice could not last. */
  }
}
/** Written as in the visitor's country. */
export const number = (n: number, digits = 0) =>
  n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })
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
