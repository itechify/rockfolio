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

/**
 * How much of a long list is drawn, which row holds the keyboard's place, and where focus goes when
 * the list changes, grows or comes back from a video.
 * @param listKey Names one list, so that a new one starts short even after scrolling far down the last.
 * @param waiting Draws nothing while a linked video loads.
 * @param now The open video. Closing it returns to the last climb stepped to.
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
  const [drawn, setDrawn] = useState({ listKey, rows: first })
  // Render the visible rows first. React can interrupt the rest of the initial
  // batch for a keystroke, while keyboard navigation still advances by 30.
  const filled = useDeferredValue(!waiting, false)
  const limit = drawn.listKey === listKey ? drawn.rows : first
  const draw = (rows: number) => setDrawn({ listKey, rows: Math.max(limit, rows) })
  /** A climb to move to as soon as its row is drawn. */
  const wanted = useRef('')
  /** Leaves the scroll alone on reaching the wanted row. */
  const steady = useRef(false)
  const { kept, returnTo, release, scrolled } = useKeptPlace(list, view, nearest, full)
  // A new list starts at its top. Back, Forward and Reload return to where this one was, before it
  // shows, once enough of its rows are drawn.
  useLayoutEffect(() => {
    wanted.current = ''
    setCursor(undefined)
    release()
    const place = kept()
    const index = place ? results.findIndex((c) => (stay ? c.area : c.id) === place.id) : -1
    const rows = index < 0 || stay ? first : Math.max(first, index + 20)
    if (limit !== rows) setDrawn({ listKey, rows })
    list.current?.scrollTo(0, 0)
    if (place && index >= 0) {
      cover(place.full)
      returnTo(place)
    }
  }, [listKey])
  // After stepping through videos, return to the last one instead of where the list was left.
  useEffect(() => {
    if (now || !stepped.current) return
    const index = results.indexOf(stepped.current)
    const { id } = stepped.current
    stepped.current = null
    if (index < 0 || stay) return
    draw(index + 20)
    release()
    wanted.current = id
    steady.current = false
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
    tabStop: cursorIndex < 0 || cursorIndex >= limit ? 0 : cursorIndex,
    /** The rows to draw now. */
    shown: results.slice(0, waiting ? 0 : filled ? limit : 10),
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
      if (hidden || next >= limit) {
        wanted.current = id
        steady.current = false
        if (next >= limit) draw(limit + batch)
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
      if (limit < results.length && el.scrollHeight - el.scrollTop - el.clientHeight < 1500)
        draw(limit + slice)
    },
  }
}
