import { useRef, useState } from 'react'
import type { Climb } from './catalog'
import { address, currentView, identity, leave, listOf, remember, savedQuery } from './address'
import { blank, walking, type Page, type View } from './view'
import { places, preparePage } from './features'
import { turnPage } from './motion'
import { waitFor } from './Waiting'

/**
 * The view in the address bar, and the ways to change it. Filters rewrite the current history entry.
 * Moving to another page or place adds one. A page whose code is still downloading turns once it
 * arrives, unless a later change or Back has replaced it by then.
 */
export function useNavigation() {
  const [view, setView] = useState(currentView)
  /** Counts the requests to frame the results again. */
  const [home, setHome] = useState(0)
  /** Frame this climb alone, though the list holds its whole area. */
  const [center, centerOn] = useState<Climb | null>(null)
  /** The order chosen on each page, to come back to. A walk belongs to the place or the list it was planned for. */
  const orders = useRef<Partial<Record<Page, string>>>({})
  orders.current[view.page] = view.sort === walking && (view.scope || view.list) ? blank.sort : view.sort
  /** A view on its way in. Changes made before the page turns build on it, not on the old one. */
  const coming = useRef<View | null>(null)
  /** @param around The climb to frame in the new view, once it shows. */
  function show(
    to: View,
    mode: 'push' | 'replace' = 'replace',
    resetMap = false,
    around: Climb | null = null,
  ) {
    const from = coming.current ?? view
    // A walk needs a place or your saves. Left on the way out, it would come back in the next place.
    const lost = to.sort === walking && !to.scope && to.page !== 'Saved'
    const next = lost ? { ...to, sort: blank.sort } : to
    const pageReady = preparePage(next.page)
    const areaReady = next.scope?.kind === 'area' && places.wait()
    coming.current = next
    const turn = () =>
      turnPage(from, next, () => {
        if (coming.current === next) coming.current = null
        setView(next)
        centerOn(around)
        if (resetMap) setHome((x) => x + 1)
      })
    // Keep the current page interactive while the new view downloads. A second
    // navigation or Back can supersede this one before the transition starts.
    if (pageReady || areaReady) {
      void waitFor(Promise.all([pageReady, areaReady])).then(() => {
        if (coming.current === next) turn()
      })
    } else turn()
    const url = address(next)
    // Another list, or the same one filtered or sorted anew, starts at its top.
    const same = listOf(next) === listOf(from)
    const place = same || mode === 'push' ? leave() : undefined
    if (
      mode === 'replace' ||
      url !== location.pathname + location.search + location.hash ||
      savedQuery(next) !== savedQuery(from)
    )
      remember(mode, url, {
        savedQuery: savedQuery(next),
        ...(same && { place }),
        fromTray: !!next.shortlist && (mode === 'push' || history.state?.fromTray),
        fromGuide: !!next.circuit && (mode === 'push' || history.state?.fromGuide),
        fromComparison:
          next.scope?.kind === 'area' &&
          (mode === 'push' ? !!from.shortlist : history.state?.fromComparison),
      })
  }
  return {
    view,
    show,
    /** Changes part of the view, keeping the history entry. */
    update: (patch: Partial<View>) => show({ ...(coming.current ?? view), ...patch }),
    /** The order last chosen on that page. */
    orderOf: (to: Page) => orders.current[to] ?? blank.sort,
    /** Forgets a view still on its way in, once the address has moved on without it. */
    cancel: () => {
      coming.current = null
    },
    /** Takes the view that the address names after Back or Forward, keeping an equal one as it is. */
    restore: (next: View) => setView((prev) => (identity(prev) === identity(next) ? prev : next)),
    home,
    center,
    centerOn,
  }
}
