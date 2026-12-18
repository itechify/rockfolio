import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { allBeta, otherBeta, type Climb } from './catalog'
import { address, hidden, leave, linedUp, partnerOf, remember, savedQuery } from './address'
import { playback } from './features'
import { waitFor } from './Waiting'
import { morph } from './motion'
import { leaveVideo } from './useBack'
import { loadMap } from './screens'
import type { View } from './view'
import { cruxHash, type Range } from './crux'

/**
 * Opening, stepping through and closing videos. Opening one from the page adds a history entry, so
 * Back closes it, and stepping to the next replaces that entry. A video opened from a photo grows
 * out of it and shrinks back into it on closing. A comparison opened from a video adds an entry of its
 * own, so closing it or going Back returns to that video.
 */
export function usePlayer({
  now,
  watch,
  comparing,
  setComparing,
  view,
  results,
  stepped,
  pairing,
}: {
  /** The open video. */
  now: Climb | undefined
  watch: (c: Climb | undefined) => void
  comparing: boolean
  setComparing: (pair: boolean) => void
  view: View
  results: Climb[]
  /** Takes the climb that the list returns to after stepping, a link or a search. */
  stepped: RefObject<Climb | null>
  /** Other channels filmed the open climb, so stepping goes from one comparison to the next. */
  pairing: boolean
}) {
  // The first tap would otherwise wait for this app's own player or page code. It comes after the map's,
  // which a slow first visit needs sooner. Nothing here asks YouTube for anything, and a failed download
  // is left for the tap to repeat.
  useEffect(() => {
    if (now) return
    const early = async () => {
      await import('./playback').catch(() => {})
      await import('./places').catch(() => {})
      await import('./savedTools').catch(() => {})
    }
    const idle = globalThis.requestIdleCallback ?? ((go: () => void) => setTimeout(go, 2000))
    void loadMap().then(() => idle(() => void early()))
  }, [])
  const paired = view.page === 'Compare'
  // Marking the open climb can take it off the list. Stepping goes on from where it was.
  const place = useRef(0)
  if (now && results.includes(now)) place.current = results.indexOf(now)
  // A jump outside the list plays alone. Remember that choice per history entry so
  // Back restores its queue, and removing a save during playback still allows stepping.
  const queue = now && history.state?.standalone ? [now] : results
  const pairs = useMemo(() => (pairing ? queue.filter(otherBeta) : []), [queue, pairing])
  // Deep links, comparisons and a climb reached by stepping have no originating photo.
  const origin = useRef<{ climb: Climb; photo: HTMLElement | null } | null>(null)
  /** Which way the last pair was reached, so that focus stays on Previous or Next. */
  const arrived = useRef(0)
  /** How many entries back the list is. Zero when a link opened the first climb. */
  const depth = () => Number(history.state?.video ?? 0)
  /** The video that a comparison was opened from, which is the entry before it. */
  const below = (): string | undefined => history.state?.below
  // Back on that video, focus returns to the button that opened the comparison.
  const left = useRef<string>(undefined)
  useEffect(() => {
    if (comparing) left.current = below()
    else {
      if (now && left.current === now.id)
        document.querySelector<HTMLElement>('dialog[open] .compare-link')?.focus()
      left.current = undefined
    }
  }, [comparing, now])
  /** The last video asked for, as its player can still be on its way when another is. */
  const asked = useRef<() => void>(undefined)
  /** Its address, while it is on its way. */
  const waiting = useRef<string>(undefined)
  function returnToPhoto(update: () => void) {
    morph(origin.current?.climb === now ? origin.current?.photo : null, false, update)
  }
  /**
   * @param from Where it was chosen. A search result has no place in the list to return to.
   * @param crux What to start with.
   */
  function play(
    c: Climb,
    replace = false,
    pair = paired,
    from: 'row' | 'pin' | 'search' = 'row',
    crux?: Range,
  ) {
    const loading = playback.wait()
    if (!replace) arrived.current = 0
    const others = allBeta(c)
    const other = pair ? partnerOf(c, others) : undefined
    const starts = other && linedUp(c, other)
    // Any partner but the first is named after the starts.
    const tail =
      other && other !== others[0]
        ? [...(starts ?? [c.start, other.climb.start]), other.channel.key]
        : (starts ?? [])
    const hash = crux ? cruxHash(c.id, crux) : [pair ? '#compare' : '#climb', c.id, ...tail].join('/')
    const over = pair && !comparing && now
    // A second tap while the first still waits for the player's code takes its place in the history.
    const again = waiting.current === location.href
    if (replace || again)
      remember('replace', hash, { ...history.state, ...(!pair && { below: undefined }) })
    else {
      const place = leave()
      remember('push', hash, {
        video: now ? depth() && depth() + 1 : 1,
        hidden: hidden(),
        savedQuery: savedQuery(view),
        standalone: over ? history.state?.standalone : !results.includes(c),
        sought: from === 'search',
        // The address of a comparison opens the list of them, which starts at its top.
        ...((!pair || view.page !== 'Explore') && { place }),
        ...(over && { below: now.id }),
      })
    }
    const open = () => {
      setComparing(pair)
      watch(c)
    }
    let show = open
    if (!now && !pair) {
      const photo = document.querySelector<HTMLElement>(
        from === 'pin'
          ? `.pin[data-id="${c.id}"] > img`
          : `article[data-id="${c.id}"] .thumbnail:not(.split) img`,
      )
      origin.current = { climb: c, photo }
      show = () => morph(photo, true, open)
    }
    asked.current = show
    waiting.current = undefined
    if (!loading) return show()
    // Wait before capturing the photo so the transition has a player to land on.
    const url = location.href
    waiting.current = url
    void waitFor(loading).then(() => {
      if (waiting.current === url) waiting.current = undefined
      if (asked.current === show && location.href === url) show()
    })
  }
  function adjacent(items: Climb[], n: number) {
    const index = items.indexOf(now!)
    // Its place was one in the whole list, which can hold climbs that `items` lacks.
    const before = () => results.slice(0, place.current).filter((c) => items.includes(c)).length
    const at = index < 0 ? before() - (n > 0 ? 1 : 0) : index
    return items[(at + n + items.length) % items.length]
  }
  function step(items: Climb[], n: number, pair: boolean) {
    const next = adjacent(items, n)
    if (!next) return
    stepped.current = next
    play(next, true, pair)
  }
  /** Nobody knows when each climb comes in some long videos, so those play whole, and once is enough. */
  function onward(open: Climb) {
    const same = (c: Climb) => !open.timed && !c.timed && c.videoId === open.videoId
    const n = queue.findIndex((_, i) => !same(adjacent(queue, i + 1))) + 1
    return n ? () => step(queue, n, false) : undefined
  }
  function close() {
    if (comparing && below()) return history.back()
    // Nobody has seen the row of a climb that a link or a search opened, so the list goes to it.
    if (!depth() || history.state?.sought) stepped.current = now!
    returnToPhoto(() => {
      if (depth()) leaveVideo(depth())
      else remember('replace', address(view), { savedQuery: savedQuery(view) })
      watch(undefined)
    })
  }
  return {
    play,
    close,
    /** Leaves a comparison for the video alone, without listing that video in the history twice. */
    solo() {
      if (comparing && below() === now!.id) history.back()
      else play(now!, true, false)
    },
    /** Shrinks the open video back into the photo it came from, if any, around this update. */
    returnToPhoto,
    /** The videos that stepping goes through from the open one, for the player. */
    queue: (open: Climb) => ({
      results: queue,
      total: queue.length + (queue.includes(open) ? 0 : 1),
      position:
        queue === results ? Math.min(place.current, results.length) + 1 : queue.indexOf(open) + 1,
      previous: adjacent(queue, -1),
      next: adjacent(queue, 1),
      step: (n: number) => step(queue, n, false),
      onward: onward(open),
    }),
    /** The comparisons that stepping goes through. */
    pairs: {
      total: pairs.length,
      arrived: arrived.current,
      step(n: number) {
        arrived.current = n
        step(pairs, n, true)
      },
    },
  }
}
