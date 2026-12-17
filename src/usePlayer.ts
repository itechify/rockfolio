import { useMemo, useRef, type RefObject } from 'react'
import { otherBeta, type Climb } from './catalog'
import { address, hidden, remember, savedQuery } from './address'
import { playback } from './features'
import { morph } from './motion'
import type { useSession } from './useSession'
import type { View } from './view'

/**
 * Opening, stepping through and closing videos. Opening one from the page adds a history entry, so
 * Back closes it, and stepping to the next replaces that entry. A video opened from a photo grows
 * out of it and shrinks back into it on closing.
 */
export function usePlayer({
  now,
  watch,
  setComparing,
  view,
  results,
  session,
  stepped,
  pairing,
}: {
  /** The open video. */
  now: Climb | undefined
  watch: (c: Climb | undefined) => void
  setComparing: (pair: boolean) => void
  view: View
  results: Climb[]
  session: ReturnType<typeof useSession>
  /** Takes the climb that the list returns to after stepping. */
  stepped: RefObject<Climb | null>
  /** Other channels filmed the open climb, so stepping goes from one comparison to the next. */
  pairing: boolean
}) {
  const paired = view.page === 'Compare'
  // Marking the open climb can take it off the list. Stepping goes on from where it was.
  const place = useRef(0)
  if (now && results.includes(now)) place.current = results.indexOf(now)
  // A jump outside the list plays alone. Remember that choice per history entry so
  // Back restores its queue, and removing a save during playback still allows stepping.
  const onWalk =
    !!now &&
    !!session.active &&
    history.state?.walk === session.active.started &&
    session.walk.includes(now)
  const queue = onWalk ? session.walk : now && history.state?.standalone ? [now] : results
  const pairs = useMemo(() => (pairing ? queue.filter(otherBeta) : []), [queue, pairing])
  // Deep links, comparisons and a climb reached by stepping have no originating photo.
  const origin = useRef<{ climb: Climb; photo: HTMLElement | null } | null>(null)
  /** Which way the last pair was reached, so that focus stays on Previous or Next. */
  const arrived = useRef(0)
  /** How many entries back the list is. Zero when a link opened the first climb. */
  const depth = () => Number(history.state?.video ?? 0)
  function returnToPhoto(update: () => void) {
    morph(origin.current?.climb === now ? origin.current?.photo : null, false, update)
  }
  function play(c: Climb, replace = false, pair = paired, fromPin = false, move?: string) {
    const loading = playback.wait()
    if (!replace) arrived.current = 0
    const hash = (pair ? '#compare/' : '#climb/') + c.id
    if (replace) remember('replace', hash, { ...history.state, move })
    else
      remember('push', hash, {
        video: now ? depth() && depth() + 1 : 1,
        hidden: hidden(),
        savedQuery: savedQuery(view),
        standalone: !results.includes(c),
        move,
        walk: session.shown?.started ?? history.state?.walk,
      })
    const open = () => {
      setComparing(pair)
      watch(c)
    }
    if (now || pair) return open()
    const photo =
      document.querySelector<HTMLElement>('.session-photo img') ??
      document.querySelector<HTMLElement>(
        fromPin
          ? `.pin[data-id="${c.id}"] > img`
          : `article[data-id="${c.id}"] .thumbnail:not(.split) img`,
      )
    const source = { climb: c, photo }
    origin.current = source
    if (!loading || !photo) return morph(photo, true, open)
    // Wait before capturing the photo so the transition has a player to land on.
    const url = location.href
    void loading.then(() => {
      if (origin.current === source && location.href === url) morph(photo, true, open)
    })
  }
  function adjacent(items: Climb[], n: number) {
    const index = items.indexOf(now!)
    const at = index < 0 ? place.current - (n > 0 ? 1 : 0) : index
    return items[(at + n + items.length) % items.length]
  }
  function step(items: Climb[], n: number, pair: boolean) {
    const next = adjacent(items, n)
    if (!next) return
    if (!onWalk) stepped.current = next
    play(next, true, pair)
  }
  function close() {
    returnToPhoto(() => {
      if (depth()) history.go(-depth())
      else remember('replace', address(view), { savedQuery: savedQuery(view) })
      watch(undefined)
    })
  }
  return {
    play,
    close,
    /** Shrinks the open video back into the photo it came from, if any, around this update. */
    returnToPhoto,
    /** The video belongs to the session's walk, which it steps along. */
    onWalk,
    /** The videos that stepping goes through from the open one, for the player. */
    queue: (open: Climb) => ({
      results: queue,
      total: queue.length + (queue.includes(open) ? 0 : 1),
      position:
        queue === results ? Math.min(place.current, results.length) + 1 : queue.indexOf(open) + 1,
      previous: adjacent(queue, -1),
      next: adjacent(queue, 1),
      step: (n: number) => step(queue, n, false),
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
