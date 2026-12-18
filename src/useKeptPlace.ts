// Where the list stood, kept with its entry in the browser's history for Back, Forward and Reload.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { currentView, listOf, onLeave, remember } from './address'
import type { View } from './view'

/**
 * A climb or area at the top edge of the list, and how far from that edge it was. Rows out of sight
 * only have an estimated height, so a distance from the top of the list would lead elsewhere.
 */
type Place = { id: string; offset: number; nearest: boolean; full: boolean }

const items = '[data-id], [data-area]'
const idOf = ({ dataset }: HTMLElement) => dataset.id ?? dataset.area!
const find = (list: HTMLElement, id: string) =>
  list.querySelector<HTMLElement>(`:is([data-id="${CSS.escape(id)}"], [data-area="${CSS.escape(id)}"])`)
const offsetOf = (list: HTMLElement, item: HTMLElement) =>
  item.getBoundingClientRect().top - list.getBoundingClientRect().top

/**
 * Keeps the place in the list with the history entry, and returns to it.
 * @param nearest The order by distance is not in the address, so a place in it only holds there.
 * @param full Whether the list covers the map on a phone.
 */
export function useKeptPlace(
  list: RefObject<HTMLElement | null>,
  view: View,
  nearest: boolean,
  full: boolean,
) {
  /** The place to return to. It holds while rows and forecasts arrive, until the list is scrolled. */
  const held = useRef<Place | null>(null)
  /** Frames left in which rows coming into sight can still change height. */
  const settling = useRef(0)
  const timer = useRef<number>(undefined)

  function hold() {
    const el = list.current
    const item = held.current && el && find(el, held.current.id)
    if (!item) return false
    const off = offsetOf(el, item) - held.current!.offset
    if (Math.abs(off) >= 1) el.scrollTop += off
    return true
  }
  /** Rows that are still to come, and forecasts above them, would move the place. */
  function keep() {
    if (!hold() || settling.current >= 0) return
    settling.current = 3
    requestAnimationFrame(settle)
  }
  function settle() {
    if (!held.current || settling.current <= 0) return
    settling.current--
    hold()
    requestAnimationFrame(settle)
  }

  function note() {
    clearTimeout(timer.current)
    const el = list.current
    // While Back or a download is on its way, the address is already another list's.
    if (!el || held.current || listOf(currentView()) !== listOf(view)) return
    let place: Place | undefined
    if (el.scrollTop > 0)
      for (const item of el.querySelectorAll<HTMLElement>(items)) {
        const offset = offsetOf(el, item)
        if (offset + item.offsetHeight <= 0) continue
        place = { id: idOf(item), offset: Math.round(offset), nearest, full }
        break
      }
    const last: Place | undefined = history.state?.place
    if (
      place?.id === last?.id &&
      place?.offset === last?.offset &&
      place?.nearest === last?.nearest &&
      place?.full === last?.full
    )
      return
    remember('replace', location.href, { ...history.state, place })
  }
  const latest = useRef(note)
  latest.current = note
  useEffect(() => {
    onLeave(() => latest.current())
    // From the first touch on, the list is the visitor's. Until its rows have been drawn and have their
    // real height, the place still holds, or a tap in those few frames would leave it somewhere else.
    const release = () => {
      if (!settling.current) held.current = null
    }
    const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown']
    for (const type of inputs) window.addEventListener(type, release, { capture: true, passive: true })
    return () => {
      onLeave(() => {})
      for (const type of inputs) window.removeEventListener(type, release, { capture: true })
    }
  }, [])
  useLayoutEffect(keep)
  useEffect(() => latest.current(), [full])

  return {
    /** The place kept with this entry, if it has one for the list being drawn. */
    kept(): Place | undefined {
      const place: Place | undefined = history.state?.place
      return place?.nearest === nearest ? place : undefined
    },
    returnTo(place: Place) {
      held.current = place
      settling.current = -1
      keep()
    },
    release() {
      held.current = null
    },
    /**
     * Safari limits how often an entry can change, so wait until the list comes to rest. Not for long,
     * since a page that is already reloading can no longer write to it.
     */
    scrolled() {
      const item = held.current && find(list.current!, held.current.id)
      if (
        item &&
        !settling.current &&
        Math.abs(offsetOf(list.current!, item) - held.current!.offset) > 2
      )
        held.current = null
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => latest.current(), 100)
    },
  }
}
