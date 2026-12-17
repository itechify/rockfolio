import { createRoot } from 'react-dom/client'
import {
  Fragment,
  startTransition,
  useState,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  lazy,
  Suspense,
} from 'react'
import { useScout } from './scout'
import {
  ArrowDownWideNarrow,
  ChevronRight,
  Footprints,
  List,
  MapPinned,
  Sheet,
  Sparkles,
} from 'lucide-react'
import {
  type Channel,
  type Climb,
  climbs,
  heading,
  channel,
  channels,
  portfolios,
  catalogInfo,
  otherBeta,
  rated,
  groupBy,
  sandstone,
  slug,
} from './catalog'
import { awayLabel, legLabel, nearestOrder, planWalk, waysOf, type Cluster } from './geo'
import { circuit } from './circuit'
import { trailFinder } from './trails'
import { useTrails } from './useTrails'
import {
  blank,
  filterClimbs,
  fold,
  isFiltered,
  savedMatch,
  searchableMarks,
  scopeItems,
  scopeOf,
  sorts,
  walking,
  writeView,
  type Page,
  type View,
} from './view'
import { metric, number, useHere, useOnline } from './here'
import { useWelcome } from './useWelcome'
import { useNews } from './news'
import {
  dedupeSends,
  isSent,
  removeSend,
  sendId,
  siblingSend,
  sentRows,
  sentOn,
  toggleSaved,
  toggleSent,
  undoSent,
  useMarks,
  writeDate,
  writeNote,
  VideoCruxes,
} from './marks'
import { keepFirstView, keepPhotos, useKept, watchPhotos } from './offline'
import { Prepare, Storage } from './Offline'
import { Sidebar } from './Sidebar'
import { Shortlist, ShortlistTray, useShortlist } from './ShortlistTray'
import { heightLabel, sharedHeight, warmth } from './heights'
import { inSeason } from './season'
import { useForecast, weekendRain } from './forecast'
import { download, follow, gpx, pageLink, share, sharesNatively } from './share'
import { dateLabel, Dropdown, Options } from './ui'
import { rowIndex, shortcut } from './keys'
import { Row, type RowActions } from './Row'
import { PinnedProjects, SessionPill, StartSession, useSession } from './useSession'
import { Drive, Home, WalkNote } from './WalkNote'
import {
  address,
  currentView,
  hidden,
  identity,
  linked,
  nameChannel,
  pairLink,
  remember,
  rightChannel,
  savedQuery,
} from './address'
import { CatalogStatus } from './CatalogStatus'
import { useCatalogs } from './useCatalogs'
import { Empty, OnChannel, SavedThere, type Elsewhere } from './Empty'
import { rescue } from './rescue'
import { Filters, grades } from './Filters'
import { Header } from './Header'
import { Toast, type Message } from './Toast'
import { animateChart, morph, turnPage } from './motion'
import { chapterCues } from './crux'
import { SavedWarmup, useWarmupPair } from './Warmup'
import { places, playback, preparePage, savedTools } from './features'
import './compare.css'
import './motion.css'

const SessionScreen = lazy(async () => {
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

const MapView = lazy(async () => {
  // Give the foreground download a head start over installing the complete offline shell.
  // Still install it if the map stalls or fails.
  let started = false
  const install = () => {
    if (started) return
    started = true
    if (import.meta.env.PROD && 'serviceWorker' in navigator)
      navigator.serviceWorker.register('./sw.js').catch(() => {
        /* The site works without offline support. */
      })
  }
  const timer = window.setTimeout(install, 8000)
  try {
    const { MapView } = await import('./MapView')
    return { default: MapView }
  } catch {
    return { default: NoMap }
  } finally {
    clearTimeout(timer)
    install()
  }
})
/** The list, search and videos work without the map, so a lost download leaves them alone. */
const NoMap = () => (
  <section className="map" aria-label="Climbing map">
    <div className="map-error">
      Map unavailable <button onClick={() => location.reload()}>Reload</button>
    </div>
  </section>
)

/** Heads one part of a walk. */
function Stretch({ name, items }: { name: string; items: Climb[] }) {
  const height = sharedHeight(items)
  return (
    <h2 className="stretch">
      {name}
      {height > 0 && (
        <small>
          {heightLabel(height)}, usually {warmth(height, items[0].area)}
        </small>
      )}
    </h2>
  )
}

/** Rows drawn at first. A phone shows three, and every one drawn delays the answer to a tap. */
const first = 30
const more = 60
/** Keep the previous array while its items are the same. */
function useSame<T>(next: T[]) {
  const kept = useRef(next)
  if (next.length !== kept.current.length || next.some((item, i) => item !== kept.current[i]))
    kept.current = next
  return kept.current
}
function App() {
  const [home, recenter] = useState(0)
  const [view, setView] = useState(currentView)
  const { page, q, grade, rating, type, sort, scope, list: shared, show: part } = view
  const { done, dates, repeats, notes, cruxes, practice } = view
  const [hover, setHover] = useState('')
  const { marks, keep, temporary } = useMarks()
  const { saved } = marks
  const session = useSession(keep, marks)
  const warmup = useWarmupPair(saved)
  const news = useNews()
  const [now, watch] = useState(linked)
  const scout = useScout()
  const [comparing, setComparing] = useState(pairLink)
  const partners = now && comparing && now.timed ? scout.partners(now) : []
  const paired = page === 'Compare'
  const isAreas = page === 'Areas'
  const inArea = scope?.kind === 'area' && !isAreas ? scope.label : ''
  const player = now || paired ? playback.read() : undefined
  const tools = page === 'Saved' ? savedTools.read() : undefined
  const guide = isAreas || inArea ? places.read() : undefined
  // A link to one video opens on top of everything else. The list, the map and the offline copy wait
  // until it has loaded or closed, since they would take most of a slow connection from it.
  const [waiting, setWaiting] = useState(!!now && !!player && navigator.onLine)
  const start = () => setWaiting(false)
  const [wide, expand] = useState(false)
  const [fullList, listOnly] = useState(false)
  const [toast, setToast] = useState<Message | null>(null)
  const say = (text: string) => setToast({ text })
  const welcome = useWelcome(say)
  const [mapReady, setMapReady] = useState(false)
  const [help, setHelp] = useState<typeof import('./Shortcuts')>()
  async function shortcuts() {
    try {
      const sheet = await import('./Shortcuts')
      if (!linked() && !document.querySelector('dialog[open]')) setHelp(sheet)
    } catch {
      say('Keyboard shortcuts unavailable. Reload to try again.')
    }
  }
  const [story, setStory] = useState<{ c: Climb; Sheet: typeof import('./SendStory').SendStory }>()
  async function openStory(c: Climb) {
    try {
      const { SendStory } = await import('./SendStory')
      if (!document.querySelector('dialog[open]')) setStory({ c, Sheet: SendStory })
    } catch {
      say('Send story unavailable. Reload to try again.')
    }
  }
  const [jump, setJump] = useState<{ Palette: typeof import('./Palette').Palette; query?: string }>()
  async function togglePalette(fromField = false) {
    welcome.close()
    try {
      const palette = await import('./Palette')
      setJump((open) =>
        open
          ? undefined
          : { Palette: palette.Palette, query: fromField && page !== 'Saved' ? q : undefined },
      )
    } catch {
      say('Quick jump unavailable. Reload to try again.')
    }
  }
  // Fetched while idle, so the first letters typed after the shortcut reach the box.
  useEffect(() => {
    const early = () => void import('./Palette').catch(() => {})
    const idle = globalThis.requestIdleCallback ?? ((go: () => void) => setTimeout(go, 2000))
    idle(early)
  }, [])
  const position = useHere()
  const { here, locating, problem, locate: findMe, dismiss } = position
  /** Needs the visitor's position, so it stays out of the address. */
  const [byDistance, setByDistance] = useState(false)
  const nearest = byDistance && !!here
  /** The order chosen on each page, to come back to. A walk belongs to the place it was planned for. */
  const orders = useRef<Partial<Record<Page, string>>>({})
  orders.current[page] = sort === walking ? blank.sort : sort
  const orderOf = (to: Page) => orders.current[to] ?? blank.sort
  const weather = useForecast(page === 'Areas' || scope?.kind === 'area')
  const { forecasts, fell, since } = weather
  /** Frame this climb alone, though the list holds its whole area. */
  const [center, centerOn] = useState<Climb | null>(null)
  const dayPlan = view.plan ? shared : null
  const [finding, setFinding] = useState(false)
  const showTools = !dayPlan || finding
  const input = useRef<HTMLInputElement>(null)
  const searchPending = useRef(false)
  useLayoutEffect(() => {
    if (searchPending.current && !wide && input.current) {
      searchPending.current = false
      input.current.focus()
    }
  }, [wide, view.circuit, showTools])
  const list = useRef<HTMLDivElement>(null)
  const stepped = useRef<Climb | null>(null)
  /** Counts sort choices, so that a slow position fix can't replace a later one. */
  const chosen = useRef(0)
  const heard = useRef<HTMLHeadingElement>(null)
  /** Where focus goes when the control that had it is about to disappear. */
  const toResults = () => heard.current?.focus({ preventScroll: true })

  // Filters rewrite the current history entry. Moving to another page or place adds one.
  /** A view on its way in. Changes made before the page turns build on it, not on the old one. */
  const coming = useRef<View | null>(null)
  function show(next: View, mode: 'push' | 'replace' = 'replace', resetMap = false) {
    const from = coming.current ?? view
    const pageReady = preparePage(next.page)
    const areaReady = next.scope?.kind === 'area' && places.wait()
    coming.current = next
    const turn = () =>
      turnPage(from, next, () => {
        if (coming.current === next) coming.current = null
        setView(next)
        centerOn(null)
        if (resetMap) recenter((x) => x + 1)
      })
    // Keep the current page interactive while the new view downloads. A second
    // navigation or Back can supersede this one before the transition starts.
    if (pageReady || areaReady) {
      void Promise.all([pageReady, areaReady]).then(() => {
        if (coming.current === next) turn()
      })
    } else turn()
    const url = address(next)
    if (
      mode === 'replace' ||
      url !== location.pathname + location.search + location.hash ||
      savedQuery(next) !== savedQuery(from)
    )
      remember(mode, url, {
        savedQuery: savedQuery(next),
        fromTray: !!next.shortlist && (mode === 'push' || history.state?.fromTray),
        fromComparison:
          next.scope?.kind === 'area' &&
          (mode === 'push' ? !!from.shortlist : history.state?.fromComparison),
      })
  }
  const shortlist = useShortlist(view, show, setToast, weather)
  const update = (patch: Partial<View>) => show({ ...(coming.current ?? view), ...patch })
  const reset = () => {
    show({
      ...blank,
      page,
      sort,
      list: shared,
      plan: view.plan,
      done,
      dates,
      repeats,
      notes,
      cruxes,
      practice,
      show: part,
    })
    toResults()
  }
  function navigate(to: Page, patch: Partial<View> = {}, mode: 'push' | 'replace' = 'push') {
    show({ ...blank, sort: orderOf(to), page: to, ...patch }, mode, true)
    expand(false)
    listOnly(false)
    setHover('')
  }
  /** Keep the chosen region and climbing filters when switching between the list and its areas. */
  const along = (to: Page): Partial<View> =>
    to !== page && [to, page].every((p) => p === 'Explore' || p === 'Areas')
      ? { grade, rating, type, scope: scope?.kind === 'region' ? scope : null }
      : {}
  const filtered = isFiltered(view)
  // Keep typing responsive on a large catalog. The list and map catch up between keystrokes.
  // Never carry a deferred Saved search into another page's links.
  const deferred = useDeferredValue(view)
  const typed = deferred.page === page ? deferred.q : q
  const filter = { ...view, q: typed }
  const filterKey = identity({ ...filter, shortlist: undefined, sort: blank.sort })
  const searchable = useMemo(() => searchableMarks(marks, scout.still), [marks, scout])
  const onSaved = page === 'Saved' ? searchable : null
  const match = useMemo(
    () => (onSaved && !shared && typed ? savedMatch(typed, onSaved) : null),
    [onSaved, shared, typed],
  )
  const eligible = (c: Climb) => !paired || !!otherBeta(c)
  // Sorting, saving and marking leave this list alone, so none of them moves the map.
  const listed = useSame(
    useMemo(() => filterClimbs(climbs, filter, searchable).filter(eligible), [filterKey, onSaved]),
  )
  const anyGrade = useMemo(
    () => (grade ? filterClimbs(climbs, filter, searchable, 'grade').filter(eligible) : listed),
    [filterKey, onSaved, listed],
  )
  const [returnPlan, setReturnPlan] = useState<string[]>()
  const tracked = page === 'Saved' && !shared
  const datable = tracked && listed.some((c) => sentOn(marks, c.id))
  const mostCruxes = tracked && sort === 'Most cruxes'
  const logged = sort === 'Last sent' && datable
  /** What has been sent needs no plan. */
  const walkable = page === 'Saved' ? part !== 'sent' : !!scope && !isAreas
  const onFoot = walkable && sort === walking
  // Within one area its name says nothing new, so rows name the boulder.
  const oneArea = !!scope && listed.every((c) => c.area === listed[0].area)
  const spotOf = (c: Climb) => {
    const spot = c.crag || c.sector
    if (oneArea) return spot || (c.precise ? '' : 'Approximate location')
    return page === 'Saved' && spot ? spot + ', ' + c.area : ''
  }
  const ordered = useMemo(() => {
    if (nearest) return nearestOrder(listed, here)
    if (mostCruxes) {
      const count = (c: Climb) => chapterCues(c, searchable.cruxes).length
      return [...listed].sort((a, b) => count(b) - count(a) || a.rank - b.rank)
    }
    if (logged)
      return [...listed].sort(
        (a, b) => sentOn(marks, b.id).localeCompare(sentOn(marks, a.id)) || a.rank - b.rank,
      )
    const by = sorts[sort] ?? sorts[blank.sort]
    return [...listed].sort((a, b) => by(a, b) || a.rank - b.rank)
  }, [listed, sort, nearest, logged, onSaved, here])
  const planning = onFoot && !nearest && !logged
  /** The part of a walk that a climb belongs to: its area, or its sector within one area. */
  const stretch = (c?: Climb) => {
    if (!c) return ''
    if (!c.precise) return 'Somewhere in ' + c.area
    return oneArea ? c.sector || 'Elsewhere in ' + c.area : c.area
  }
  // A day reaches few areas. A longer list is for looking at, and would load them all.
  const toured = planning || view.circuit ? groupBy(ordered, (c) => c.area).map(([area]) => area) : []
  const trails = useTrails(toured.length < 7 ? toured : [])
  // Remembers the ways it has found, so that marking a climb plans the rest again in no time.
  const finder = useMemo(() => trailFinder(trails), [trails])
  const walk = useMemo(
    () => (planning ? planWalk(ordered, shared ? null : here, finder) : null),
    [planning, ordered, shared, here, finder],
  )
  const group = useMemo(
    () => (view.circuit?.length ? circuit(listed, view.circuit, grades, finder, type) : null),
    [view.circuit, listed, finder, type],
  )
  const results = group?.climbs ?? walk?.list ?? ordered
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
  const pairs = useMemo(
    () => (partners.length ? queue.filter(otherBeta) : []),
    [queue, !!partners.length],
  )
  const driest = sort === 'Driest weekend' && !!forecasts
  const seasonal = sort === 'In season'
  const month = new Date().getMonth()
  const todo = useMemo(() => new Set(saved.filter((id) => !isSent(marks, id))), [marks])
  const todoIn = (items: Climb[]) => items.filter((c) => todo.has(c.id)).length
  const busiest = sort === 'Most to do' && todo.size > 0
  const kept = useKept()
  const online = useOnline()
  // Only the area list and shortlist tray need groups. Keep their charts stable on pin hover.
  const groupAreas = isAreas || !!inArea || !!view.shortlist
  const grouped = useMemo(
    () => (groupAreas ? groupBy(results, (c) => c.area) : []),
    [groupAreas, results],
  )
  const byArea = useMemo(() => {
    const groups = grouped.slice()
    if (!nearest) groups.sort((a, b) => b[1].length - a[1].length)
    if (busiest) groups.sort((a, b) => todoIn(b[1]) - todoIn(a[1]))
    if (seasonal) groups.sort((a, b) => Number(inSeason(b[0], month)) - Number(inSeason(a[0], month)))
    if (driest) groups.sort((a, b) => weekendRain(forecasts[a[0]]) - weekendRain(forecasts[b[0]]))
    // Without a signal, the areas that open completely come first.
    if (!online) groups.sort((a, b) => Number(kept[b[0]] === 1) - Number(kept[a[0]] === 1))
    return groups
  }, [grouped, nearest, busiest, todo, seasonal, month, driest, forecasts, online, kept])
  const framed = useRef<Climb[] | null>(null)
  const focus = useMemo(() => {
    if (center && listed.includes(center)) return [center]
    if (scope?.kind === 'map') return null
    // Nothing left to do somewhere is no reason to leave it.
    if (!listed.length) return scope ? scopeItems(scope, climbs) : framed.current
    if (scope || page === 'Saved' || (filtered && new Set(listed.map((c) => c.area)).size <= 4))
      return listed
    return null
  }, [listed, center, scope?.kind, !listed.length && scope?.label])
  framed.current = focus
  const suggestions = useMemo(
    () => (results.length ? null : rescue(climbs, filter, searchable, metric)),
    [results, filterKey, onSaved],
  )

  // Counted for one list, so that a new one starts short even after scrolling far down the last.
  const listKey = [filterKey, sort, byDistance].join()
  const [cursor, setCursor] = useState<Climb>()
  const cursorIndex = cursor ? results.indexOf(cursor) : -1
  const [drawn, setDrawn] = useState({ listKey, rows: first })
  // Render the visible rows first. React can interrupt the rest of the initial
  // batch for a keystroke, while keyboard navigation still advances by 30.
  const filled = useDeferredValue(!waiting, false)
  const limit = drawn.listKey === listKey ? drawn.rows : first
  const tabStop = cursorIndex < 0 || cursorIndex >= limit ? 0 : cursorIndex
  const draw = (rows: number) => setDrawn({ listKey, rows: Math.max(limit, rows) })
  /** A climb to move to as soon as its row is drawn. */
  const wanted = useRef('')
  const steady = useRef(false)
  useEffect(() => {
    wanted.current = ''
    setCursor(undefined)
    if (drawn.rows !== first) setDrawn({ listKey, rows: first })
    list.current?.scrollTo(0, 0)
  }, [listKey])
  useEffect(() => {
    const name = now ? heading(now) : scope?.label
    document.title = [name, channel.name, 'Rockfolio'].filter(Boolean).join(' · ')
  }, [now, scope])
  useEffect(() => keepPhotos(saved), [saved])
  useEffect(() => {
    if (!now) start()
    const timer = setTimeout(start, 15000)
    return () => clearTimeout(timer)
  }, [now])
  useEffect(() => {
    if (session.shown) return
    if (problem) say(problem)
    dismiss()
  }, [problem])
  // After stepping through videos, return to the last one instead of where the list was left.
  useEffect(() => {
    if (now || !stepped.current) return
    const index = results.indexOf(stepped.current)
    const { id } = stepped.current
    stepped.current = null
    if (index < 0 || isAreas) return
    draw(index + 20)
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
  // Deep links, comparisons and a climb reached by stepping have no originating photo.
  const origin = useRef<{ climb: Climb; photo: HTMLElement | null } | null>(null)
  function returnToPhoto(update: () => void) {
    morph(origin.current?.climb === now ? origin.current?.photo : null, false, update)
  }
  const change = useEffectEvent(() => {
    welcome.close()
    setJump(undefined)
    setHelp(undefined)
    setStory(undefined)
    coming.current = null
    if (!rightChannel()) return
    const next = currentView()
    const climb = linked()
    // Back from a nearby climb to the one before it, which is now the place to return to.
    if (stepped.current) stepped.current = climb ?? stepped.current
    const restore = () => {
      setView((prev) => (identity(prev) === identity(next) ? prev : next))
      watch(climb)
      setComparing(pairLink())
    }
    if (now && !climb) returnToPhoto(restore)
    else if (!now && !climb) turnPage(view, next, restore)
    else restore()
  })
  const keys = useEffectEvent((e: KeyboardEvent) => {
    const target = e.target
    if (document.querySelector('dialog.session')) return
    if (e.defaultPrevented || e.isComposing || !(target instanceof HTMLElement)) return
    const typing = target.matches('input, select, textarea') || target.isContentEditable
    if (typing || searchPending.current || linked() || document.querySelector('dialog[open]')) return
    const row = target.closest('article[data-id]')
    const action = shortcut(e, !!list.current?.contains(target), !!row)
    if (!action) return
    if (action === 'next' || action === 'previous') {
      if (view.circuit || isAreas || waiting || !results.length) return
      e.preventDefault()
      const next = rowIndex(row ? cursorIndex : -1, results.length, action)
      const id = results[next].id
      expand(false)
      if (wide || next >= limit) {
        wanted.current = id
        steady.current = false
        if (next >= limit) draw(limit + more)
      } else {
        const link = list.current?.querySelector<HTMLElement>(`[data-id="${id}"] .row`)
        link?.focus({ preventScroll: true })
        link?.scrollIntoView({ block: 'nearest' })
      }
      return
    }
    e.preventDefault()
    if (action === 'jump') return void togglePalette()
    if (action === 'help') return void shortcuts()
    if (action === 'search') {
      // Filters remount when the planner closes. Focus before the next keystroke.
      searchPending.current = wide || !!view.circuit || !showTools
      if (dayPlan) setFinding(true)
      if (view.circuit) update({ circuit: undefined })
      expand(false)
      listOnly(true)
      if (!searchPending.current) input.current?.focus()
      return
    }
    if (!cursor || cursorIndex < 0) return
    if (action === 'save') toggle(cursor)
    if (action === 'open') play(cursor)
    if (action === 'compare' && otherBeta(cursor)) play(cursor, false, true)
  })
  useEffect(() => {
    window.addEventListener('keydown', keys)
    window.addEventListener('popstate', change)
    window.addEventListener('hashchange', change)
    return () => {
      window.removeEventListener('keydown', keys)
      window.removeEventListener('popstate', change)
      window.removeEventListener('hashchange', change)
    }
  }, [])
  /** Which way the last pair was reached, so that focus stays on Previous or Next. */
  const arrived = useRef(0)
  /** How many entries back the list is. Zero when a link opened the first climb. */
  const depth = () => Number(history.state?.video ?? 0)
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
  function toggle(c: Climb) {
    session.edit(c.id, (marks) => toggleSaved(marks, c.id))
    // The row disappears from this page, so offer a way back.
    if (page === 'Saved' && !shared && !now && saved.includes(c.id)) {
      const keyboard = !!document.activeElement?.matches(':focus-visible')
      // Other marks can change before Undo, so it brings back this climb only.
      const undo = () => keep((marks) => (marks.saved.includes(c.id) ? marks : toggleSaved(marks, c.id)))
      setToast({ text: 'Removed ' + c.name, undo, keyboard })
      toResults()
    }
  }
  /** The last mark taken off and its date, which comes back if that was a slip of the finger. */
  const slip = useRef<{ id: string; date: string; time: number; session?: number }>({
    id: '',
    date: '',
    time: 0,
  })
  function mark(c: Climb, owner = sendId(marks, c.id), mergeDay?: string, removedDay?: string) {
    const date = owner ? (removedDay ?? ((!now && view.day) || marks.dates[owner] || '')) : ''
    const { id, time } = slip.current
    const back = !date && id === c.id && Date.now() - time < 60000 ? slip.current.date : undefined
    let changed = false
    const removed = session.edit(
      owner ?? c.id,
      (current) => {
        if (owner && mergeDay !== undefined && !siblingSend(current, owner, mergeDay)) return current
        const next = owner
          ? removeSend(current, owner, date)
          : isSent(current, c.id)
            ? current
            : toggleSent(current, c.id, back)
        changed = next !== current
        return next
      },
      !owner && (back === undefined || slip.current.session === session.active?.started),
    )
    if (!changed) return
    slip.current = {
      id: c.id,
      date,
      time: Date.now(),
      session: removed ? session.active?.started : undefined,
    }
    const undo = () => {
      session.edit(owner ?? c.id, (current) => undoSent(current, marks, owner ?? c.id, date), removed)
    }
    // The video has its own Undo, leaving an import toast intact underneath.
    if (now) return undo
    // The row moves to the other part of the list, so say so and offer a way back.
    const corrected =
      owner &&
      session.finished.some((day) =>
        Object.values(day.entries).some(
          ({ sent }) => sent && sent !== true && sent.owner === owner && sent.day === date,
        ),
      )
    if (!tracked || (part === 'all' && !corrected && !marks.repeats?.[owner ?? ''])) return
    const keyboard = !!document.activeElement?.matches(':focus-visible')
    setToast({
      text: corrected
        ? 'Removed ' + c.name + ' send from session and logbook'
        : owner
          ? 'Removed send for ' + c.name
          : 'Marked ' + c.name + ' sent',
      undo,
      keyboard,
    })
    toResults()
  }
  function select(group: Pick<Cluster, 'label' | 'items'>, zoom: number) {
    setHover('')
    if (view.circuit?.length) {
      expand(false)
      requestAnimationFrame(() => {
        const stop = document.getElementById('stop-' + group.items[0].id)
        stop?.focus({ preventScroll: true })
        stop?.scrollIntoView({ block: 'start' })
      })
      return
    }
    // Choosing a pin again once it is the whole list starts its first video.
    if (group.items.length === 1 || (scope && results.length === group.items.length)) {
      play(group.items[0], false, paired, true)
      return
    }
    show(
      {
        ...view,
        ...(isAreas && { page: 'Explore', sort: orderOf('Explore') }),
        circuit: undefined,
        scope: scopeOf(group.label, group.items, listed, zoom),
      },
      'push',
    )
    expand(false)
    listOnly(false)
    toResults()
  }
  function locate(c: Climb) {
    setCrag(undefined)
    const area: View['scope'] = { kind: 'area', label: c.area }
    // The list returns to this climb, with the rest of its area around it. In a list of saved climbs
    // that is the rest of the list.
    stepped.current = c
    const own = page === 'Saved' && results.includes(c)
    if (own && scope?.label === c.area && !session.shown) close()
    else {
      watch(undefined)
      session.leave()
      navigate(own ? page : 'Explore', { ...(own && view), scope: area })
    }
    expand(false)
    listOnly(false)
    if (c.precise) centerOn(c)
    setHover(c.id)
  }
  async function shareList() {
    const ids = results.map((c) => c.id)
    const link = pageLink(
      fold(
        writeView(
          { ...blank, page: 'Saved', list: ids, sort: listOrder, plan: listOrder === walking },
          '',
        ),
      ).replace('?', '&'),
    )
    if (!(await share(link, ids.length + ' climbs on Rockfolio'))) prompt('Copy this link', link)
    else if (!sharesNatively())
      say('Link to ' + ids.length + (ids.length === 1 ? ' climb' : ' climbs') + ' copied')
  }
  /** Saves stay in one browser, so this link carries all of them, which were sent and when, and any notes. */
  async function shareMarks() {
    const sent = marks.sent.filter((id) => saved.includes(id))
    const texts = {
      dates: marks.dates,
      repeats: marks.repeats,
      notes: marks.notes,
      cruxes: marks.cruxes,
      practice: marks.practice,
    }
    const own: View = { ...blank, page: 'Saved', list: saved, done: sent, ...texts }
    const link = pageLink(fold(writeView(own, '')).replace('?', '&'))
    if (!(await share(link, 'My climbs on Rockfolio'))) prompt('Copy this link', link)
    else if (!sharesNatively())
      say('Link copied. Open or paste it on your other device to import your climbs.')
  }
  async function bring(file: File) {
    if (!tools) return
    const { toast, part } = await tools.bringTicks(file, keep)
    setToast(toast)
    if (part) navigate('Saved', { show: part })
  }
  const actions = useRef<RowActions>(null!)
  actions.current = { play, toggle, toggleSent: mark, hover: setHover, focus: setCursor, openStory }
  /** The same search on another channel, in the same area if that channel has been there. */
  const abroad = (profile: Channel): View => {
    const theirs = catalogInfo[profile.key]
    return {
      ...blank,
      ...{ q: typed, grade, type },
      // Some channels don't rate climbs.
      rating: rating !== null && theirs.ratings.includes(rating) ? rating : -1,
      page: page === 'Areas' ? 'Areas' : 'Explore',
      scope:
        (scope?.kind === 'area' && Object.hasOwn(theirs.areas, scope.label)) ||
        (scope?.kind === 'region' &&
          (scope.label === 'World' || theirs.mapRegions.includes(scope.label)))
          ? scope
          : null,
    }
  }
  // Use the current input even if the deferred list is still catching up. Saved searches
  // may contain private notes and must never appear on another channel's links.
  const across = (
    profile: Channel,
    query = page === 'Explore' || isAreas ? q : '',
    extra: Partial<View> = {},
  ) =>
    '?channel=' +
    profile.key +
    writeView({ ...abroad(profile), ...extra, q: query }, '').replace('?', '&')
  const checkOthers =
    page !== 'Saved' && !paired && (!results.length || (!isAreas && scope?.kind === 'area'))
  const totalsOnly =
    scope?.kind === 'area' && results.length > 0 && !isFiltered({ ...filter, scope: null })
  const status = useCatalogs(checkOthers && !waiting && !totalsOnly)
  const elsewhere = useMemo<Elsewhere>(
    () =>
      !checkOthers || waiting
        ? []
        : channels.flatMap((profile) => {
            const to = abroad(profile)
            if (scope?.kind === 'map') to.scope = scope
            if (profile === channel || (results.length > 0 && !to.scope)) return []
            if (to.rating !== rating || (!totalsOnly && !status?.ready.includes(profile))) return []
            let count = totalsOnly
              ? catalogInfo[profile.key].areas[scope.label]
              : filterClimbs(portfolios[profile.key], to).length
            if (!count && to.scope?.kind === 'region') {
              to.scope = null
              count = filterClimbs(portfolios[profile.key], to).length
            }
            const outside = scope?.kind === 'region' && !to.scope ? scope.label : undefined
            return count ? [{ profile, count, outside, href: across(profile, typed, to) }] : []
          }),
    [results, filterKey, status, waiting],
  )
  const listOrder = sort in sorts && (sort !== walking || onFoot) ? sort : blank.sort
  const order = nearest
    ? 'Nearest'
    : mostCruxes
      ? sort
      : logged
        ? 'Last sent'
        : isAreas
          ? driest || seasonal || busiest
            ? sort
            : 'Most climbs'
          : listOrder
  const week = forecasts?.[inArea]
  /** The day ahead in the open area: what is left to do, from one boulder to the next. */
  const plan: View = {
    ...{ ...blank, page: 'Saved', show: 'todo', sort: walking },
    scope: inArea ? { kind: 'area', label: inArea } : null,
  }
  const areaItems = useMemo(
    () => (page === 'Explore' && inArea ? scopeItems(plan.scope!, climbs) : []),
    [page, inArea],
  )
  const [crag, setCrag] = useState<typeof import('./MyCrag')>()
  const visited = useMemo(() => {
    if (!areaItems.length) return false
    const ids = new Set(areaItems.map((c) => c.id))
    return (
      saved.some((id) => ids.has(id)) ||
      session.finished.some((day) => day.ids.some((id) => ids.has(id) && day.entries[id]?.attempts))
    )
  }, [areaItems, saved, session.finished])
  useEffect(() => setCrag(undefined), [areaItems, visited])
  async function openCrag() {
    try {
      const ui = await import('./MyCrag')
      if (!document.querySelector('dialog[open]')) setCrag(ui)
    } catch {
      say('My crag unavailable. Reload to try again.')
    }
  }
  const planned = todoIn(areaItems)
  const remaining = useMemo(
    () => (tracked && part !== 'sent' ? results.filter((c) => todo.has(c.id)) : []),
    [tracked, part, results, todo],
  )
  // The open area, and those on this device, which have to make do without the map's own roads.
  const grounds = Object.keys(kept).filter((area) => kept[area] === 1)
  const around = scope?.kind === 'spot' ? scope.area : inArea
  if (around && !grounds.includes(around)) grounds.push(around)
  const noted = shared ? notes : marks.notes
  const waypoints = (title: string, file: string, includeNotes = false) =>
    results.some((c) => c.point && (!includeNotes || noted[c.id])) && (
      <button
        title="Waypoints for Gaia GPS, onX and other map apps"
        onClick={() =>
          download(
            [
              gpx(
                results,
                'Rockfolio · ' + title,
                includeNotes ? noted : {},
                walk ? waysOf(walk).walks : [],
              ),
            ],
            'rockfolio-' + file + (includeNotes ? '-with-notes' : '') + '.gpx',
            'application/gpx+xml',
          )
        }
      >
        <MapPinned size={16} />
        {includeNotes ? 'GPX with my notes' : 'GPX'}
      </button>
    )
  const exportSheet = (includeNotes = false) =>
    tools && (
      <button
        title="With dates and links"
        onClick={() =>
          download(
            tools.spreadsheet(results, marks, { includeNotes }),
            'rockfolio-' + channel.key + (includeNotes ? '-with-notes' : '') + '.xlsx',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          )
        }
      >
        <Sheet size={16} />
        {includeNotes ? 'Spreadsheet with my notes' : 'Spreadsheet'}
      </button>
    )
  const incoming = useMemo(
    () =>
      shared
        ? dedupeSends({ saved: shared, sent: done, notes, dates, repeats, cruxes, practice })
        : null,
    [shared, done, notes, dates, repeats, cruxes, practice],
  )
  function random() {
    const others = results.filter((c) => c !== now)
    play(others[Math.floor(Math.random() * others.length)] ?? results[0])
  }
  /** The saved climbs that the other filters leave, whichever part is open. */
  const parts = useMemo(() => {
    if (!tracked) return null
    const all = part === 'all' ? listed : filterClimbs(climbs, { ...filter, show: 'all' }, searchable)
    return [
      ['all', 'All', all.length],
      ['todo', 'To do', all.filter((c) => !isSent(marks, c.id)).length],
      ['sent', 'Sent', sentRows(all, marks).length],
    ] as const
  }, [tracked, listed, part, filterKey, searchable])
  const count = isAreas ? byArea.length : results.length
  const empty = suggestions && (
    <Empty
      {...{
        view: filter,
        update,
        toResults,
        suggestions,
        elsewhere,
        status,
        navigate,
      }}
      imports={tools && <tools.ImportMenu {...{ say, bring }} />}
      onMap={(c) => {
        show(
          {
            ...filter,
            page: isAreas ? 'Explore' : page,
            scope: { kind: 'climb', id: c.id, label: c.name },
          },
          'push',
        )
        listOnly(false)
        toResults()
      }}
      none={!saved.length}
    />
  )
  // Start and Resume both disappear when the session opens. Return keyboard
  // focus to the replacement button when the dialog is minimized (including Back).
  const previousSession = useRef(session.shown)
  useEffect(() => {
    if (
      previousSession.current &&
      !session.shown &&
      session.active &&
      !now &&
      document.activeElement === document.body
    )
      document.querySelector<HTMLButtonElement>('.session-pill')?.focus({ preventScroll: true })
    previousSession.current = session.shown
  }, [session.shown, session.active, now])
  // Native dialogs restore their opener unless it disappeared (e.g. an edited note
  // no longer matches). Leave focus placed by Logbook or a surviving row alone.
  const hadDialog = useRef(false)
  const dialogOpen = !!(now || jump || help || session.shown)
  useEffect(() => {
    if (hadDialog.current && !dialogOpen && document.activeElement === document.body) toResults()
    hadDialog.current = dialogOpen
  }, [dialogOpen])
  const resume = session.active && !session.shown && (
    <SessionPill active={session.active} resume={() => session.open(session.active!)} />
  )
  const startDay = (items: Climb[]) => session.start(planWalk(items, here).list)
  // Launching the demo resets the page, circuit and list layout. These blockers persist.
  const tourBlocked = session.active
    ? 'Finish your session to take the tour.'
    : now || jump || welcome.Welcome || catalogInfo[channel.key].mapped < 2
      ? 'The tour is unavailable here.'
      : undefined
  const name = isAreas ? 'area' : paired ? 'pair' : 'climb'
  return (
    <VideoCruxes value={shared && !cruxes ? undefined : searchable.cruxes}>
      <Shortlist value={shortlist}>
        <Header
          {...{ page, navigate, along, across, random }}
          saved={saved.length}
          empty={!count}
          search={() => togglePalette()}
          shortcuts={shortcuts}
          about={welcome.open}
          updates={welcome.openUpdates}
          unseen={welcome.dot}
        />
        {welcome.Welcome && <welcome.Welcome close={welcome.close} across={across} />}
        {welcome.WhatsNew && (
          <welcome.WhatsNew
            {...welcome}
            tourBlocked={
              tourBlocked ?? (!mapReady ? 'The map must load before the tour can start.' : undefined)
            }
            {...{ navigate, shortcuts }}
            play={(c) => play(c, false, false)}
          />
        )}
        {tracked && story && isSent(marks, story.c.id) && (
          <story.Sheet
            c={story.c}
            marks={marks}
            sessions={session.active ? [session.active, ...session.finished] : session.finished}
            close={() => setStory(undefined)}
          />
        )}
        {crag && visited && (
          <crag.MyCrag
            items={areaItems}
            marks={marks}
            finished={session.finished}
            play={play}
            start={session.active ? undefined : startDay}
            close={() => setCrag(undefined)}
          />
        )}
        {help && <help.Shortcuts close={() => setHelp(undefined)} />}
        {jump && (
          <jump.Palette
            query={jump.query}
            localSearch={(q) => {
              update({ q })
              requestAnimationFrame(() => input.current?.focus())
            }}
            close={() => setJump(undefined)}
            play={(c) => play(c, false, false)}
            navigate={(to, area) => {
              watch(undefined)
              navigate(to, area ? { scope: { kind: 'area', label: area } } : along(to))
            }}
            across={across}
            random={count ? random : undefined}
          />
        )}
        {wide && resume}
        {session.shown && (
          <Suspense fallback={null}>
            <SessionScreen
              day={session.shown}
              dayPlan={!!dayPlan}
              {...{ marks, keep, position }}
              finished={session.finished}
              pin={session.pin}
              dispatch={session.dispatch}
              close={session.close}
              temporary={temporary || session.temporary}
              play={(c, move) => play(c, false, false, false, move)}
              correct={session.correct}
              credits={session.credits}
              adjust={session.adjust}
              send={session.send}
            />
          </Suspense>
        )}
        <main className={(wide ? 'wide ' : '') + (fullList ? 'full-list' : '')}>
          <Sidebar
            resume={!wide && resume}
            shortlist={
              (isAreas || areaItems.length > 0 || view.shortlist) && (
                <ShortlistTray
                  {...{ view, weather, byArea, marks, month }}
                  guide={(next) => {
                    navigate('Explore', next)
                    toResults()
                  }}
                />
              )
            }
            {...{ fullList, listOnly }}
            reveal={() => {
              listOnly(false)
              recenter((x) => x + 1)
              input.current?.blur()
            }}
            planner={
              view.circuit && areaItems.length
                ? {
                    items: areaItems,
                    type,
                    bands: view.circuit,
                    meet: view.meet,
                    plan: group,
                    marks,
                    keep,
                    say,
                    play,
                    session,
                    hover,
                    setHover,
                    build: (circuit) => {
                      update({ circuit, meet: undefined })
                      listOnly(false)
                      setHover('')
                    },
                  }
                : undefined
            }
          >
            {tools && dayPlan && (
              <tools.PlanHeading
                ref={heard}
                total={dayPlan.length}
                count={count}
                open={finding}
                toggle={() => {
                  if (!finding) listOnly(true)
                  setFinding(!finding)
                }}
              />
            )}
            {showTools && (
              <Filters
                searchAll={() => togglePalette(true)}
                {...{ view, update, reset, toResults, input, anyGrade }}
                expand={() => listOnly(true)}
              />
            )}
            <div className={showTools ? 'summary' : undefined} hidden={!showTools}>
              {dayPlan ? (
                <span>Sort climbs</span>
              ) : (
                <h1 ref={heard} tabIndex={-1} aria-live="polite" aria-atomic="true">
                  {!count && status?.loading ? (
                    channel.name
                  ) : (
                    <>
                      {number(count)}
                      {areaItems.length > count && ' of ' + number(areaItems.length)}{' '}
                      {shared ? 'shared ' : tracked && part === 'all' ? 'saved ' : ''}
                      {name}
                      {count === 1 && areaItems.length <= 1 ? '' : 's'}
                      {tracked && (part === 'todo' ? ' to do' : part === 'sent' ? ' sent' : '')}
                      {suggestions?.correction && (
                        <span className="sr">. Did you mean {suggestions.correction}?</span>
                      )}
                    </>
                  )}
                </h1>
              )}
              {areaItems.length > 0 && count > 0 && (
                <button
                  className="show-climbs"
                  onClick={() => {
                    const row = list.current?.querySelector<HTMLAnchorElement>('.row')
                    row?.focus({ preventScroll: true })
                    row?.scrollIntoView({ block: 'start' })
                  }}
                >
                  Show climbs
                </button>
              )}
              <Dropdown
                kind="sort"
                name={'Sort: ' + (locating ? 'Locating…' : order)}
                label={
                  <>
                    <ArrowDownWideNarrow size={17} />
                    {locating ? 'Locating…' : order}
                  </>
                }
              >
                <Options
                  values={[
                    ...(isAreas
                      ? [
                          'Most climbs',
                          ...(todo.size ? ['Most to do'] : []),
                          'In season',
                          ...(forecasts ? ['Driest weekend'] : []),
                        ]
                      : Object.keys(sorts).filter(
                          (name) =>
                            (name !== walking || walkable) && (name !== 'Highest rated' || rated),
                        )),
                    ...(datable ? ['Last sent'] : []),
                    ...(tracked ? ['Most cruxes'] : []),
                    'Nearest',
                  ]}
                  selected={order}
                  choose={(next) => {
                    const turn = ++chosen.current
                    if (next === 'Nearest')
                      return findMe(() => turn === chosen.current && setByDistance(true))
                    setByDistance(false)
                    update({ sort: next === 'Most climbs' ? blank.sort : next })
                  }}
                />
                {planned > 0 && (
                  <a
                    href={address(plan)}
                    onClick={follow(() => {
                      setByDistance(false)
                      navigate('Saved', plan)
                      toResults()
                    })}
                  >
                    Saved to do · Walking order ({planned})
                  </a>
                )}
              </Dropdown>
            </div>
            <button
              className="skip"
              onClick={() => {
                listOnly(false)
                requestAnimationFrame(() => document.querySelector<HTMLElement>('.map')?.focus())
              }}
            >
              Skip to map
            </button>
            {!online && (
              <div className="photo-hint" role="status">
                Photos unavailable offline
              </div>
            )}
            {temporary && (
              <div className="notice">Saved for this session only. Storage is disabled.</div>
            )}
            <div
              ref={list}
              className="results"
              onLoadCapture={(e) => {
                if (e.target instanceof HTMLImageElement) e.target.classList.add('loaded')
              }}
              onScroll={(e) => {
                const el = e.currentTarget
                // Draw the next batch in slices, so the scroll keeps moving while the rows arrive.
                if (limit < results.length && el.scrollHeight - el.scrollTop - el.clientHeight < 1500)
                  startTransition(() => draw(limit + more))
              }}
            >
              {(player === null || tools === null || guide === null) && (
                <button className="secondary" onClick={() => location.reload()}>
                  Couldn’t load {player === null ? 'videos' : tools === null ? 'Saved' : 'areas'} ·
                  Reload
                </button>
              )}
              {player && paired && !filtered && !waiting && (
                <player.MostFilmed results={results} play={play} />
              )}
              {tracked && <PinnedProjects marks={marks} {...session} />}
              {tools && tracked && (saved.length > 0 || view.day || session.finished.length > 0) && (
                <tools.Logbook
                  {...{ marks, say, openStory }}
                  sessions={session.finished}
                  review={session.open}
                  day={view.day}
                  viewing={now?.id}
                  tools={
                    results.length > 0 && (
                      <tools.SavedTools {...{ count, say, bring }} list={shareList} marks={shareMarks}>
                        {waypoints(channel.name, channel.key)}
                        {exportSheet()}
                        {waypoints(channel.name, channel.key, true)}
                        {results.some((c) => noted[c.id]) && exportSheet(true)}
                      </tools.SavedTools>
                    )
                  }
                  select={(day) => show({ ...blank, page: 'Saved', show: 'sent', sort, day })}
                />
              )}
              {tracked && (filtered || view.day) && (saved.length > 0 || part !== 'all') && (
                <div className="parts-label">
                  {view.day
                    ? 'All saved climbs'
                    : view.bucket
                      ? 'First grade · ' + grade
                      : 'Matching climbs'}
                </div>
              )}
              {parts && (saved.length > 0 || part !== 'all') && (
                <div className="parts" role="group" aria-label="Saved climbs to show">
                  {parts.map(([key, label, n]) => (
                    <button
                      key={key}
                      aria-pressed={part === key}
                      onClick={() => {
                        update({ show: key, day: '' })
                        if (key === 'sent' && part !== key) animateChart()
                      }}
                    >
                      {label} <small>{n}</small>
                    </button>
                  ))}
                </div>
              )}
              {tools && dayPlan && (
                <tools.SharedDay
                  key={dayPlan.join('.')}
                  ids={dayPlan}
                  results={results}
                  session={session}
                />
              )}
              {tracked && returnPlan && (
                <button
                  className="elsewhere"
                  onClick={() => {
                    setByDistance(false)
                    show(
                      { ...blank, page: 'Saved', list: returnPlan, plan: true, sort: walking },
                      'push',
                    )
                    toResults()
                  }}
                >
                  <Footprints size={18} />
                  Back to day plan · {returnPlan.length} {returnPlan.length === 1 ? 'climb' : 'climbs'}
                </button>
              )}
              {!session.active && warmup.pair && (
                <SavedWarmup pair={warmup.pair} items={remaining} start={session.start} />
              )}
              {remaining.length > 0 && (
                <div className="trip-launch saved-trip">
                  {session.active ? (
                    <Prepare items={remaining} />
                  ) : (
                    <StartSession saved items={remaining} start={startDay} />
                  )}
                </div>
              )}
              {tracked && <Storage />}
              {tools && incoming && (dayPlan || results.length > 0) && (
                <div className="list-tools">
                  <tools.ImportActions
                    {...{ incoming, results, marks, keep, setToast }}
                    plan={!!dayPlan}
                  />
                  <button
                    onClick={() => {
                      setReturnPlan(dayPlan ?? undefined)
                      navigate('Saved')
                    }}
                  >
                    <List size={16} />
                    My saved climbs
                  </button>
                  {waypoints(channel.name, channel.key)}
                </div>
              )}
              {tools && tracked && saved.length > 0 && <tools.Reminder send={shareMarks} />}
              {guide && inArea && (
                <guide.AreaGuide
                  key={inArea}
                  myCrag={visited ? openCrag : undefined}
                  outing={results}
                  previewTrip={welcome.demo === 'offline'}
                  items={areaItems}
                  recovery={empty}
                  planGroup={() => {
                    show({ ...blank, scope, type, circuit: [] }, 'push')
                    listOnly(true)
                    setHover('')
                  }}
                  {...{ anyGrade, grade, marks }}
                  session={!session.active && <StartSession items={results} start={startDay} />}
                  quick={{
                    items: results,
                    start: session.active ? undefined : session.startQuick,
                    weather,
                  }}
                  todo={planned}
                  choose={(grade) => update({ grade })}
                  fell={fell[inArea]}
                >
                  {week?.[0] && (
                    <guide.Week
                      area={inArea}
                      days={week}
                      fell={fell[inArea]}
                      partial={weather.partial?.has(inArea)}
                      timing={weather.timing?.[inArea]}
                      sandstone={sandstone(inArea)}
                      since={since}
                    />
                  )}
                  {count > 0 && <guide.About area={inArea} guide={areaItems.length > 0} />}
                  {!tracked && count > 0 && (
                    <div className="list-tools">{waypoints(inArea, slug(inArea))}</div>
                  )}
                  {count > 0 && <CatalogStatus status={status} />}
                  {count > 0 &&
                    elsewhere.map(({ profile, count, href }) => (
                      <OnChannel
                        key={profile.key}
                        {...{ profile, href }}
                        text={number(count) + ' more ' + (count === 1 ? 'climb' : 'climbs') + ' here'}
                      />
                    ))}
                </guide.AreaGuide>
              )}
              {news.count > 0 && page === 'Explore' && !filtered && (
                <button
                  className="elsewhere"
                  onClick={() => {
                    setByDistance(false)
                    update({ sort: 'Newest' })
                    news.seen()
                    toResults()
                  }}
                >
                  <Sparkles size={20} />
                  <span>
                    {number(news.count)} new {news.count === 1 ? 'climb' : 'climbs'} since{' '}
                    {dateLabel(news.since)}
                  </span>
                  <ChevronRight size={16} />
                </button>
              )}
              {tools && tracked && part === 'sent' && !view.day && (
                <tools.Sends
                  {...{ grades, marks, grade }}
                  items={anyGrade}
                  bucket={view.bucket}
                  choose={(grade, bucket) => update({ grade, bucket })}
                />
              )}
              {walk && <WalkNote walk={walk} />}
              {!areaItems.length && empty}
              {isAreas && guide ? (
                <guide.AreaList
                  {...{ byArea, month, weather, todoIn, marks, kept, here }}
                  hover={setHover}
                  open={(area) => {
                    show(
                      {
                        ...view,
                        page: 'Explore',
                        sort: orderOf('Explore'),
                        scope: { kind: 'area', label: area },
                      },
                      'push',
                      true,
                    )
                    listOnly(false)
                    setHover('')
                    toResults()
                  }}
                />
              ) : (
                results.slice(0, waiting ? 0 : filled ? limit : 10).map((c, i) => (
                  <Fragment key={c.id}>
                    {walk && stretch(c) !== stretch(results[i - 1]) && (
                      <Stretch
                        name={stretch(c)}
                        items={results.filter((r) => stretch(r) === stretch(c))}
                      />
                    )}
                    {walk?.legs.get(c.id)?.drive && <Drive leg={walk.legs.get(c.id)!} />}
                    <Row
                      priority={i < 3}
                      tabIndex={i === tabStop ? 0 : -1}
                      c={c}
                      saved={saved.includes(c.id)}
                      sent={isSent(incoming ?? marks, c.id)}
                      tracking={page === 'Saved' && !shared}
                      over={hover === c.id || hover === 'pin-' + c.id}
                      paired={paired}
                      spot={spotOf(c)}
                      away={walk ? legLabel(walk, c, metric) : awayLabel(here, c, metric)}
                      note={(page === 'Saved' && (match?.(c) || noted[c.id])) || ''}
                      date={page === 'Saved' ? view.day || sentOn(incoming ?? marks, c.id) : ''}
                      actions={actions}
                    />
                    {walk?.home && walk.legs.has(c.id) && !walk.legs.has(results[i + 1]?.id) && (
                      <Home meters={walk.home.meters} />
                    )}
                  </Fragment>
                ))
              )}
              {guide && isAreas && forecasts && count > 0 && <guide.Credit since={since} />}
              {tracked && count > 0 && <SavedThere />}
              {!isAreas && !waiting && limit < results.length && (
                <button
                  className="more"
                  onClick={() => {
                    draw(limit + more)
                    // The first new row takes this button's place.
                    wanted.current = results[limit].id
                    steady.current = true
                  }}
                >
                  Show more climbs
                </button>
              )}
            </div>
          </Sidebar>
          <Suspense fallback={<section className="map" aria-label="Loading map" />}>
            {waiting ? (
              <section className="map" aria-label="Loading map" />
            ) : (
              <MapView
                home={home}
                fullList={fullList}
                onMapReady={setMapReady}
                startTour={welcome.demo === 'tour'}
                tourActions={
                  page === 'Explore' &&
                  !view.circuit &&
                  !tourBlocked &&
                  (!welcome.WhatsNew || welcome.demo) &&
                  !fullList
                    ? {
                        play,
                        openArea: (label) => {
                          navigate('Explore', { scope: { kind: 'area', label } })
                          toResults()
                        },
                      }
                    : undefined
                }
                selectedRegion={scope?.kind === 'region' ? scope.label : undefined}
                chooseRegion={
                  page === 'Explore' || isAreas
                    ? (label) =>
                        show(
                          { ...view, circuit: undefined, scope: { kind: 'region', label } },
                          'push',
                          true,
                        )
                    : undefined
                }
                items={group?.walk.list ?? results}
                stops={group?.names}
                paired={paired}
                searchView={(box) => {
                  show(
                    { ...view, circuit: undefined, scope: { kind: 'map', label: 'Map view', box } },
                    'push',
                  )
                  expand(false)
                  setHover('')
                }}
                box={scope?.kind === 'map' ? scope.box : null}
                here={here}
                findMe={findMe}
                locating={locating}
                focus={group?.walk.list ?? focus}
                grounds={grounds}
                walk={group?.walk ?? walk}
                hovered={hover}
                setHover={setHover}
                select={select}
                wide={wide}
                expand={() => {
                  listOnly(false)
                  expand(!wide)
                }}
                say={say}
              />
            )}
          </Suspense>
          {wide && (
            <button className="show-list" onClick={() => expand(false)}>
              <List size={17} />
              Show list
            </button>
          )}
        </main>
        {player &&
          now &&
          (partners.length ? (
            <player.Compare
              key={now.id + partners.map((o) => o.channel.key).join()}
              others={partners}
              c={now}
              close={close}
              solo={() => play(now, true, false)}
              arrived={arrived.current}
              step={(n) => {
                arrived.current = n
                step(pairs, n, true)
              }}
              ready={start}
              total={pairs.length}
            />
          ) : (
            <player.Watch
              c={now}
              close={close}
              onWalk={onWalk}
              results={queue}
              total={queue.length + (queue.includes(now) ? 0 : 1)}
              position={
                queue === results ? Math.min(place.current, results.length) + 1 : queue.indexOf(now) + 1
              }
              previous={adjacent(queue, -1)}
              next={adjacent(queue, 1)}
              pairWarmup={warmup.pairWith}
              finished={session.finished}
              pinned={session.finished.some((day) => day.pin?.ids.includes(now.id))}
              saved={saved.includes(now.id)}
              toggle={() => toggle(now)}
              marks={marks}
              toggleSent={(owner, mergeDay, day) => mark(now, owner, mergeDay, day)}
              writeDate={(owner, day) =>
                session.edit(owner, (current) =>
                  sendId(current, now.id) === owner ? writeDate(current, owner, day) : current,
                )
              }
              cruxes={marks.cruxes?.[now.videoId] ?? []}
              keep={keep}
              note={marks.notes[now.id] ?? ''}
              write={(text) => keep((marks) => writeNote(marks, now.id, text))}
              locate={() => locate(now)}
              here={here}
              watch={(c) => {
                if (!onWalk) stepped.current = c
                play(c, false, false)
              }}
              comparePair={() => play(now, true, true)}
              solo={() => play(now, true, false)}
              step={(n) => step(queue, n, false)}
              ready={start}
            />
          ))}
        <Toast {...{ toast, setToast, toResults }} />
      </Shortlist>
    </VideoCruxes>
  )
}

// Development has no offline shell to supply these views after losing signal.
if (import.meta.env.DEV) await Promise.all([playback.preload(), places.preload(), savedTools.preload()])
if (import.meta.env.PROD) keepFirstView()
watchPhotos()
for (const type of ['pointerdown', 'keydown'])
  addEventListener(
    type,
    () => document.documentElement.toggleAttribute('data-pointer', type === 'pointerdown'),
    { capture: true, passive: true },
  )
nameChannel()
if (rightChannel()) createRoot(document.getElementById('root')!).render(<App />)
