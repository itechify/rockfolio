import { useDeferredValue, useEffect, useLayoutEffect, useRef, useState, type UIEvent } from 'react'
import type { Climb } from './catalog'
import { rowIndex } from './keys'
import { useKeptPlace } from './useKeptPlace'
import type { View } from './view'

/** Rows drawn at first. A phone shows three, and every one drawn delays the answer to a tap. */
const first = 30
const batch = 60
/**
 * Rows added by each scroll event near the end. A whole batch drawn as a transition kept yielding
 * to the scroll's own frames, so a fast scroll on a phone or a wheel on a slow laptop reached the
 * end first. A third of a batch, drawn at once, still commits faster than the whole batch did.
 */
const slice = 20

/** A row's height until one has been drawn. */
const tall = 115

/**
 * How much of a long list is drawn, which row holds the keyboard's place, and where focus goes when
 * the list changes, grows or comes back from a video.
 * @param listKey Names one list, so that a new one starts short even after scrolling far down the last.
 * @param waiting Draws nothing while a linked video loads.
 * @param now The open video. Closing it returns to the last climb stepped to, or the one that a link
 * or a search opened.
 * @param stay Keeps the list where it was after a video, as the area list has no rows to return to.
 * @param view What the list shows, so that its place is only kept with its own address.
 * @param nearest The list goes by distance, which the address leaves out.
 * @param full Whether the list covers the map on a phone.
 * @param cover Makes it do so, or not, as it was when the visitor left.
 */
export function useRows(
  listKey: string,
  results: Climb[],
  waiting: boolean,
  now: Climb | undefined,
  stay: boolean,
  view: View,
  nearest: boolean,
  full: boolean,
  cover: (full: boolean) => void,
) {
  const list = useRef<HTMLDivElement>(null)
  /** The climb to come back to once the video closes. */
  const stepped = useRef<Climb | null>(null)
  const [cursor, setCursor] = useState<Climb>()
  const cursorIndex = cursor ? results.indexOf(cursor) : -1
  const [drawn, setDrawn] = useState({ listKey, from: 0, rows: first })
  // Render the visible rows first. React can interrupt the rest of the initial
  // batch for a keystroke, while keyboard navigation still advances by 30.
  const filled = useDeferredValue(!waiting, false)
  const limit = drawn.listKey === listKey ? drawn.rows : first
  /** The first row drawn. Those above it wait behind an empty stretch until the list is scrolled up. */
  const from = drawn.listKey === listKey ? Math.min(drawn.from, Math.max(0, results.length - first)) : 0
  const draw = (rows: number) => setDrawn({ listKey, from, rows: Math.max(limit, rows) })
  /** The height of a row, for the stretch that stands in for those not drawn. */
  const height = useRef(tall)
  const rowsIn = () => list.current?.querySelectorAll<HTMLElement>('article[data-id]')
  /** A row that has to stay where it is while others are drawn above it. */
  const anchor = useRef<{ row: HTMLElement; top: number } | null>(null)
  function drawAbove(index: number) {
    const row = rowsIn()?.[0]
    if (row) anchor.current = { row, top: row.getBoundingClientRect().top }
    setDrawn({ listKey, from: Math.max(0, index), rows: limit })
  }
  useLayoutEffect(() => {
    const held = anchor.current
    anchor.current = null
    if (!held?.row.isConnected) return
    const moved = held.row.getBoundingClientRect().top - held.top
    if (Math.abs(moved) >= 1) list.current!.scrollTop += moved
  }, [from])
  /**
   * Draws a climb's row. All the rows on the way to one far down would hold up a phone for over a
   * second, so only those around it are drawn.
   */
  function drawAround(index: number) {
    const near = index >= from - slice && index < limit + batch
    if (near && index >= from) return draw(index + slice)
    height.current = rowsIn()?.[rowsIn()!.length - 1]?.offsetHeight || height.current
    setDrawn({
      listKey,
      from: Math.max(0, index - slice),
      rows: near ? limit : Math.max(first, index + slice),
    })
  }
  /** A climb to move to as soon as its row is drawn. */
  const wanted = useRef('')
  /** Leaves the scroll alone on reaching the wanted row. */
  const steady = useRef(false)
  /** The climb that a video was closed on, until the visitor does something else. */
  const target = useRef<Climb | null>(null)
  useEffect(() => {
    const forget = () => void (target.current = null)
    const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'popstate']
    for (const type of inputs) window.addEventListener(type, forget, { capture: true, passive: true })
    return () => {
      for (const type of inputs) window.removeEventListener(type, forget, { capture: true })
    }
  }, [])
  /** Its row, in the list that shows now or in one that arrives after the video has closed. */
  function goToTarget() {
    const index = target.current ? results.indexOf(target.current) : -1
    if (index < 0 || stay) return
    drawAround(index)
    release()
    wanted.current = results[index].id
    steady.current = false
  }
  const { kept, returnTo, release, scrolled } = useKeptPlace(list, view, nearest, full)
  // A new list starts at its top. Back, Forward and Reload return to where this one was, before it
  // shows, once the rows around it are drawn.
  useLayoutEffect(() => {
    wanted.current = ''
    setCursor(undefined)
    release()
    const place = kept()
    const index = place ? results.findIndex((c) => (stay ? c.area : c.id) === place.id) : -1
    const start = index < 0 || stay ? 0 : Math.max(0, index - slice)
    const rows = index < 0 || stay ? first : Math.max(first, index + slice)
    if (from !== start || limit !== rows) setDrawn({ listKey, from: start, rows })
    list.current?.scrollTo(0, 0)
    if (place && index >= 0) {
      cover(place.full)
      returnTo(place)
    } else goToTarget()
  }, [listKey])
  // After stepping through videos, a link or a search, go to the last climb instead of where the list
  // was left.
  useEffect(() => {
    if (now || !stepped.current) return
    target.current = stepped.current
    stepped.current = null
    goToTarget()
  }, [now])
  useEffect(() => {
    if (!wanted.current) return
    const row = list.current?.querySelector<HTMLElement>('[data-id="' + wanted.current + '"] .row')
    if (!row) return
    wanted.current = ''
    if (!steady.current) row.scrollIntoView({ block: 'center' })
    row.focus({ preventScroll: true })
  })
  return {
    list,
    stepped,
    cursor,
    setCursor,
    /** Where the cursor is in the results, or -1. */
    cursorIndex,
    /** The row that Tab reaches first. */
    tabStop: cursorIndex < from || cursorIndex >= limit ? from : cursorIndex,
    /** The rows to draw now, each with its place in the results. */
    shown: results
      .slice(from, waiting ? from : filled || from ? limit : 10)
      .map((c, i) => [c, from + i] as const),
    /** The height of the rows above those, which are not drawn yet. */
    above: waiting ? 0 : from * height.current,
    /** Some rows are not drawn yet. */
    partial: limit < results.length,
    /**
     * Moves focus to the next or previous row, drawing more rows on the way. A hidden list
     * focuses the row once it shows again.
     */
    move(action: 'next' | 'previous', fromRow: boolean, hidden: boolean) {
      const next = rowIndex(fromRow ? cursorIndex : -1, results.length, action)
      const id = results[next].id
      release()
      if (hidden || next >= limit || next < from) {
        wanted.current = id
        steady.current = false
        if (next >= limit) draw(limit + batch)
        if (next < from) drawAround(next)
      } else {
        const link = list.current?.querySelector<HTMLElement>(`[data-id="${id}"] .row`)
        link?.focus({ preventScroll: true })
        link?.scrollIntoView({ block: 'nearest' })
      }
    },
    /** Draws the next batch, and puts focus on its first row, in place of the button. */
    showMore() {
      draw(limit + batch)
      release()
      wanted.current = results[limit].id
      steady.current = true
    },
    onScroll(e: UIEvent<HTMLDivElement>) {
      const el = e.currentTarget
      scrolled()
      // In a short window the filters scroll away with the list. Elsewhere this does nothing.
      const panel = el.parentElement!
      if (el.scrollTop > panel.scrollTop) panel.scrollTop = el.scrollTop
      // By keyboard, reaching the button for more scrolls to it. New rows would push it out of sight.
      const asking = !!document.activeElement?.matches('.more:focus-visible')
      if (!asking && limit < results.length && el.scrollHeight - el.scrollTop - el.clientHeight < 1500)
        draw(limit + slice)
      if (!from) return
      // A jump into the empty stretch draws every row from there on.
      const gap = rowsIn()![0].getBoundingClientRect().top - el.getBoundingClientRect().top
      if (gap > -1500) drawAbove(from - slice - Math.ceil(Math.max(0, gap) / height.current))
    },
  }
}
