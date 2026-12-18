import { useState, useSyncExternalStore } from 'react'
import type { Point } from './catalog'

function setting(key: string) {
  try {
    return globalThis.document ? localStorage.getItem(key) : null
  } catch {
    return null
  }
}
const switchedKey = 'rockfolio:switched'
type Switched = { said: string; nearest: boolean }
/** What was switched just before this page reloaded, told once. */
export const switched = (() => {
  try {
    const raw = sessionStorage.getItem(switchedKey)
    sessionStorage.removeItem(switchedKey)
    return raw ? (JSON.parse(raw) as Switched) : null
  } catch {
    return null
  }
})()
/** Choosing what the visitor's country uses goes back to following it. */
function choose(key: string, value: string | null, note: Switched) {
  try {
    sessionStorage.setItem(switchedKey, JSON.stringify(note))
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    location.reload()
  } catch {
    /* Without storage the choice could not last. */
  }
}
const unitsKey = 'rockfolio:units'
const chosen = setting(unitsKey)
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
/** @param nearest The list is in order of distance, which the reload should bring back. */
export const switchUnits = (nearest: boolean) =>
  choose(unitsKey, chosen ? null : kilometers ? 'miles' : 'metric', {
    said: 'Showing ' + otherUnits,
    nearest,
  })

const gradesKey = 'rockfolio:grades'
const chosenGrades = setting(gradesKey)
/** Many Europeans keep their browser in American English, but not their clock. */
const inEurope = Intl.DateTimeFormat().resolvedOptions().timeZone?.startsWith('Europe/') ?? false
/** Give European grades beside the channel's own. */
export const bothGrades = chosenGrades ? chosenGrades === 'both' : inEurope
export const switchGrades = (nearest: boolean) =>
  choose(gradesKey, chosenGrades ? null : inEurope ? 'plain' : 'both', {
    said: 'European grades ' + (bothGrades ? 'hidden' : 'shown'),
    nearest,
  })

/** The words around a date are English, so its month and day are too, in the visitor's own order. */
export const english = /^en\b/i.test(navigator.language) ? navigator.language : 'en-US'
/** Times keep to 12 or 24 hours, whichever the visitor's language uses. */
export const clock: Intl.DateTimeFormatOptions = {
  hour: 'numeric',
  minute: '2-digit',
  hourCycle: new Intl.DateTimeFormat([], { hour: 'numeric' }).resolvedOptions().hourCycle,
}
const formats = new Map<number, Intl.NumberFormat>()
/** Written as in the visitor's country. One formatter per precision, since lists write hundreds. */
export function number(n: number, digits = 0) {
  let format = formats.get(digits)
  if (!format) {
    format = new Intl.NumberFormat(undefined, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
    formats.set(digits, format)
  }
  return format.format(n)
}
/** The visitor's position, asked for only when a control needs it. It stays in this tab. */
export function useHere() {
  const [here, setHere] = useState<Point | null>(null)
  const [accuracy, setAccuracy] = useState(0)
  const [locating, setLocating] = useState(false)
  const [problem, setProblem] = useState('')
  function locate(then?: (point: Point) => void) {
    if (here) then?.(here)
    if (!('geolocation' in navigator)) {
      setProblem('This browser can’t share your location.')
      return
    }
    // With a position already shown, look for a newer one in the background.
    setLocating(!here)
    setProblem('')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point: Point = [coords.longitude, coords.latitude]
        setHere(point)
        setAccuracy(coords.accuracy)
        setLocating(false)
        if (!here) then?.(point)
      },
      ({ code }) => {
        setLocating(false)
        if (here) return
        setProblem(
          code === 1
            ? 'Allow location access in your browser to see what’s near you.'
            : 'Your location is unavailable. Try again in the open.',
        )
      },
      { timeout: 12000, maximumAge: 30000 },
    )
  }
  return { here, accuracy, locating, problem, locate, dismiss: () => setProblem('') }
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
