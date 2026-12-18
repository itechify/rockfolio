import { createRoot } from 'react-dom/client'
import {
  Fragment,
  useState,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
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
  type Climb,
  climbs,
  heading,
  channel,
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
  seal,
  searchableMarks,
  scopeItems,
  scopeOf,
  nameRank,
  rankText,
  sorts,
  walking,
  writeView,
  type Page,
  type View,
} from './view'
import { metric, number, switched, useHere, useOnline } from './here'
import { useWelcome } from './useWelcome'
import { useNews } from './news'
import { forgetRetired, useMarks, VideoCruxes } from './marks'
import { keepFirstView, keepPhotos, useKept, watchPhotos } from './offline'
import { Prepare, Storage } from './Offline'
import { Sidebar } from './Sidebar'
import { Shortlist, ShortlistTray, useShortlist } from './ShortlistTray'
import { heightLabel, sharedHeight, warmth } from './heights'
import { inSeason } from './season'
import { nextSaturday, useForecast, weekendRain } from './forecast'
import { download, follow, gpx, pageLink, share, sharesNatively } from './share'
import { dateLabel, Dropdown, Options, Settled } from './ui'
import { shortcut } from './keys'
import { Row, type RowActions } from './Row'
import { Drive, Home, WalkNote } from './WalkNote'
import {
  address,
  currentView,
  deadLink,
  incomplete,
  identity,
  linked,
  nameChannel,
  pairLink,
  rightChannel,
  listOf,
} from './address'
import { Empty, MoreHere, savedElsewhere, SavedHere } from './Empty'
import { rescue } from './rescue'
import { Filters, grades } from './Filters'
import { Header, mac } from './Header'
import { Toast, type Message } from './Toast'
import { turnPage } from './motion'
import { chapterCues } from './crux'
import { places, playback, savedTools, useRetries } from './features'
import { Waiting } from './Waiting'
import { useNavigation } from './useNavigation'
import { useSheets } from './useSheets'
import { useRows } from './useRows'
import { useElsewhere } from './useElsewhere'
import { useMarking } from './useMarking'
import { usePlayer } from './usePlayer'
import { loadMap, MapView } from './screens'
import { watching } from './useBack'
import './compare.css'
import './motion.css'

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

/** Keep the previous array while its items are the same. */
function useSame<T>(next: T[]) {
  const kept = useRef(next)
  if (next.length !== kept.current.length || next.some((item, i) => item !== kept.current[i]))
    kept.current = next
  return kept.current
}
function App() {
  const { view, show, update, orderOf, cancel, restore, home, center, centerOn } = useNavigation()
  const { page, q, grade, rating, type, sort, scope, list: shared } = view
  const { notes, cruxes } = view
  const [hover, setHover] = useState('')
  const { marks, keep, temporary } = useMarks()
  const { saved } = marks
  const news = useNews()
  const [now, watch] = useState(linked)
  const scout = useScout()
  const [comparing, setComparing] = useState(pairLink)
  const partners = now && comparing && now.timed ? scout.partners(now) : []
  const paired = page === 'Compare'
  const isAreas = page === 'Areas'
  const inArea = scope?.kind === 'area' && !isAreas ? scope.label : ''
  useRetries()
  const player = now || paired ? playback.read() : undefined
  const tools = page === 'Saved' ? savedTools.read() : undefined
  const guide = isAreas || inArea ? places.read() : undefined
  // A link to one video opens on top of everything else. The list, the map and the offline copy wait
  // until it has loaded or closed, since they would take most of a slow connection from it.
  const [waiting, setWaiting] = useState(!!now && !!player && navigator.onLine)
  const start = () => setWaiting(false)
  const [wide, expand] = useState(false)
  /** Your own saves cover a phone's map at first, and so does a day plan someone sent. A walk of your
   * own in one place is for looking at on the map. */
  const opensFull = ({ page, list, sort, scope, plan }: View) =>
    page === 'Saved' && (list ? !!plan : (sort !== walking || !scope) && saved.length > 0)
  const [fullList, listOnly] = useState(() => opensFull(view))
  const [toast, setToast] = useState<Message | null>(null)
  const say = (text: string) => setToast({ text })
  const [cut] = useState(incomplete)
  /** For screen readers: what a key did to a button that doesn't have the focus. */
  const [spoken, speak] = useState('')
  const welcome = useWelcome(say)
  const [mapReady, setMapReady] = useState(false)
  const sheets = useSheets(say)
  const { help, jump, shortcuts } = sheets
  /** Starts from what is typed, if anything. A search on Saved stays there. */
  function togglePalette(fromField = false) {
    welcome.close()
    void sheets.togglePalette(page !== 'Saved' && (q || fromField) ? q : undefined)
  }
  const position = useHere()
  const { here, locating, problem, locate: findMe, dismiss } = position
  /** Needs the visitor's position, so it stays out of the address. */
  const [byDistance, setByDistance] = useState(false)
  const nearest = byDistance && !!here
  // New units and grades take a reload. Say what changed, and go back to where it was done.
  useEffect(() => {
    if (!switched) return
    say(switched.said)
    document.querySelector<HTMLElement>('.profile .toggle')?.focus({ preventScroll: true })
    if (switched.nearest) findMe(() => setByDistance(true))
  }, [])
  const weather = useForecast(page === 'Areas' || scope?.kind === 'area')
  const { forecasts, fell, since } = weather
  const dayPlan = view.plan ? shared : null
  const planItems = useMemo(() => climbs.filter((c) => dayPlan?.includes(c.id)), [dayPlan])
  const [finding, setFinding] = useState(false)
  const showTools = !dayPlan || finding
  /** There is nothing to search, filter or sort. */
  const noneSaved = page === 'Saved' && !shared && !saved.length
  /** With nothing to find or put in order, the page leaves out what does that. */
  const choice = !noneSaved && !(page === 'Saved' && !shared && saved.length === 1 && !isFiltered(view))
  const input = useRef<HTMLInputElement>(null)
  const searchPending = useRef(false)
  useLayoutEffect(() => {
    if (searchPending.current && !wide && input.current) {
      searchPending.current = false
      input.current.focus()
    }
  }, [wide, view.circuit, showTools])
  /** Counts sort choices, so that a slow position fix can't replace a later one. */
  const chosen = useRef(0)
  const heard = useRef<HTMLHeadingElement>(null)
  /** Where focus goes when the control that had it is about to disappear. */
  const toResults = () => heard.current?.focus({ preventScroll: true })

  const shortlist = useShortlist(view, show, setToast)
  const reset = () => {
    show({
      ...blank,
      page,
      sort,
      list: shared,
      plan: view.plan,
      notes,
      cruxes,
    })
    toResults()
  }
  function navigate(
    to: Page,
    patch: Partial<View> = {},
    mode: 'push' | 'replace' = 'push',
    around: Climb | null = null,
  ) {
    const next = { ...blank, sort: orderOf(to), page: to, ...patch }
    show(next, mode, true, around)
    expand(false)
    if (to === page) listOnly(opensFull(next))
    setHover('')
  }
  // A page can arrive a while after it was chosen. Until then the one that shows stays as it is.
  const turned = useRef(page)
  useLayoutEffect(() => {
    if (turned.current !== page) listOnly(opensFull(view))
    turned.current = page
  }, [page])
  /** Keep the climbing filters when switching pages, and the place between the list and its areas. One
   * area or climb would leave nothing to choose between there. */
  function along(to: Page): Partial<View> {
    if (to === page || [to, page].includes('Saved')) return {}
    const wide = scope && ['region', 'place', 'map'].includes(scope.kind)
    return { grade, rating, type, scope: wide && ![to, page].includes('Compare') ? scope : null }
  }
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
  const mostCruxes = tracked && sort === 'Most cruxes'
  /** Your own saves start with the one you are most likely to be looking for. */
  const latest = tracked && sort === blank.sort
  const walkable = page === 'Saved' || (!!scope && !isAreas)
  const onFoot = walkable && sort === walking
  const together = listed.every((c) => c.area === listed[0].area)
  // Within one area its name says nothing new, so rows name the boulder.
  const oneArea = !!scope && together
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
    if (latest) {
      const at = new Map(saved.map((id, i) => [id, i]))
      return [...listed].sort((a, b) => at.get(b.id)! - at.get(a.id)!)
    }
    const by = sorts[sort] ?? sorts[blank.sort]
    const query = sort === blank.sort && rankText(typed)
    // Featured has no say over a climb asked for by name.
    const named = query && new Map(listed.map((c) => [c, nameRank(rankText(c.name), query)]))
    return [...listed].sort(
      (a, b) => (named ? named.get(a)! - named.get(b)! : 0) || by(a, b) || a.rank - b.rank,
    )
  }, [listed, sort, nearest, latest, onSaved, here, typed])
  const planning = onFoot && !nearest
  /** The part of a walk that a climb belongs to: its area, or its sector within one area. */
  const stretch = (c?: Climb) => {
    if (!c) return ''
    if (!c.precise) return 'Somewhere in ' + (c.around || c.area)
    return oneArea ? c.sector || 'Elsewhere in ' + c.area : c.area
  }
  // A day reaches few areas. A longer list is for looking at, and would load them all.
  const toured = planning || view.circuit ? groupBy(ordered, (c) => c.area).map(([area]) => area) : []
  const trails = useTrails(toured.length < 7 ? toured : [])
  // Remembers the ways it has found, so that marking a climb plans the rest again in no time.
  const finder = useMemo(() => trailFinder(trails), [trails])
  const walk = useMemo(
    () =>
      !planning
        ? null
        : dayPlan
          ? // The partner's order stands, though theirs may have started from where they were.
            planWalk(
              [...listed].sort((a, b) => dayPlan.indexOf(a.id) - dayPlan.indexOf(b.id)),
              null,
              finder,
              true,
            )
          : planWalk(ordered, shared ? null : here, finder),
    [planning, dayPlan, listed, ordered, shared, here, finder],
  )
  const group = useMemo(
    () => (view.circuit?.length ? circuit(listed, view.circuit, grades, finder, type) : null),
    [view.circuit, listed, finder, type],
  )
  const results = group?.climbs ?? walk?.list ?? ordered
  const driest = sort === 'Driest weekend' && !!forecasts
  const seasonal = sort === 'In season'
  // Best bets, cards and the comparison are about the coming weekend, which can be in the next month.
  const month = Number(nextSaturday().slice(5, 7)) - 1
  const savedSet = useMemo(() => new Set(saved), [saved])
  const savedIn = (items: Climb[]) => items.filter((c) => savedSet.has(c.id)).length
  const busiest = sort === 'Most saved' && savedSet.size > 0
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
    if (busiest) groups.sort((a, b) => savedIn(b[1]) - savedIn(a[1]))
    if (seasonal) groups.sort((a, b) => Number(inSeason(b[0], month)) - Number(inSeason(a[0], month)))
    if (driest) groups.sort((a, b) => weekendRain(forecasts[a[0]]) - weekendRain(forecasts[b[0]]))
    // Without a signal, the areas that open completely come first.
    if (!online) groups.sort((a, b) => Number(kept[b[0]] === 1) - Number(kept[a[0]] === 1))
    return groups
  }, [grouped, nearest, busiest, savedSet, seasonal, month, driest, forecasts, online, kept])
  const framed = useRef<Climb[] | null>(null)
  const framedFor = useRef<unknown[]>([])
  const frameKey = [filterKey, center, home]
  const focus = useMemo(() => {
    // Taking a climb off your saves, and Undo, leave the map where you put it.
    const before = framed.current
    if (tracked && before && frameKey.every((part, i) => part === framedFor.current[i]))
      if ((center && before[0] === center) || listed.every((c) => before.includes(c))) return before
    if (center && listed.includes(center)) return [center]
    if (scope?.kind === 'map') return null
    // A filter that matches nothing is no reason to leave the place.
    if (!listed.length) return scope ? scopeItems(scope, climbs) : framed.current
    if (scope || page === 'Saved' || (filtered && new Set(listed.map((c) => c.area)).size <= 4))
      return listed
    return null
  }, [listed, center, home, scope?.kind, !listed.length && scope?.label])
  framed.current = focus
  framedFor.current = frameKey
  const rescued = useMemo(
    () => (results.length ? null : rescue(climbs, filter, searchable, metric)),
    [results, filterKey, onSaved],
  )

  // Counted for one list, so that a new one starts short even after scrolling far down the last.
  const listKey = [filterKey, sort, byDistance].join()
  const rows = useRows(listKey, results, waiting, now, isAreas, view, nearest, fullList, listOnly)
  const { list, stepped, cursor, cursorIndex } = rows
  const { play, close, solo, returnToPhoto, queue, pairs } = usePlayer({
    now,
    watch,
    comparing,
    setComparing,
    view,
    results,
    stepped,
    pairing: partners.length > 0,
  })
  useEffect(() => {
    const names = now ? [heading(now)] : [scope?.label, page !== 'Explore' && page]
    document.title = [...names, channel.name, 'Rockfolio'].filter(Boolean).join(' · ')
  }, [now, scope, page])
  useEffect(() => keepPhotos(saved), [saved])
  useEffect(() => void deadLink().then((news) => news && say(news)), [])
  useEffect(() => {
    if (!now) start()
    const timer = setTimeout(start, 15000)
    return () => clearTimeout(timer)
  }, [now])
  useEffect(() => {
    if (problem) say(problem)
    dismiss()
  }, [problem])
  const change = useEffectEvent(() => {
    welcome.close()
    cancel()
    if (!rightChannel()) return
    const next = currentView()
    const climb = linked()
    // Back from a nearby climb to the one before it, which is now the place to return to.
    if (stepped.current) stepped.current = climb ?? stepped.current
    const arrive = () => {
      restore(next)
      watch(climb)
      setComparing(pairLink())
    }
    if (now && !climb) returnToPhoto(arrive)
    else if (!now && !climb) turnPage(view, next, arrive)
    else arrive()
  })
  const keys = useEffectEvent((e: KeyboardEvent) => {
    const target = e.target
    if (sheets.typeAhead(e)) return
    if (e.defaultPrevented || e.isComposing || !(target instanceof HTMLElement)) return
    const typing = target.matches('input, select, textarea') || target.isContentEditable
    // Control+K deletes to the end of the line on a Mac.
    const jumping = mac ? e.metaKey : e.ctrlKey
    if (
      (typing && !jumping) ||
      searchPending.current ||
      watching() ||
      document.querySelector('dialog[open]')
    )
      return
    const row = target.closest('article[data-id]')
    const inList = target === heard.current || !!list.current?.contains(target)
    const action = shortcut(e, inList, !!row)
    if (!action || (typing && action !== 'jump')) return
    if (action === 'next' || action === 'previous') {
      if (view.circuit || isAreas || waiting || !results.length) return
      e.preventDefault()
      expand(false)
      rows.move(action, !!row, wide)
      return
    }
    e.preventDefault()
    if (action === 'jump') return void togglePalette()
    if (action === 'help') return void shortcuts()
    if (action === 'search') {
      if (!choice) return void togglePalette()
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
    if (action === 'save') {
      toggle(cursor)
      speak((saved.includes(cursor.id) ? 'Removed ' : 'Saved ') + cursor.name)
    }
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
  const { toggle, write } = useMarking({ marks, keep, view, now, toast, setToast, toResults })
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
    // Areas are there to be opened, even one with a single climb.
    if (!isAreas && (group.items.length === 1 || (scope && results.length === group.items.length))) {
      play(group.items[0], false, paired, 'pin')
      return
    }
    const { area } = group.items[0]
    const one = group.items.every((c) => c.area === area)
    show(
      {
        ...view,
        // Several areas are still something to choose from.
        ...(isAreas && one && { page: 'Explore', sort: orderOf('Explore') }),
        circuit: undefined,
        scope: scopeOf(group.label, group.items, listed, zoom),
      },
      'push',
    )
    // Several areas are more pins to choose from, on a map as large as before.
    if (one) expand(false)
    listOnly(false)
    toResults()
  }
  function locate(c: Climb) {
    const area: View['scope'] = { kind: 'area', label: c.area }
    // The list returns to this climb, with the rest of its area around it. In a list of saved climbs
    // that is the rest of the list.
    stepped.current = c
    const own = page === 'Saved' && results.includes(c)
    const around = c.precise ? c : null
    if (own && scope?.label === c.area) {
      close()
      centerOn(around)
    } else {
      watch(undefined)
      navigate(own ? page : 'Explore', { ...(own && view), scope: area }, 'push', around)
    }
    expand(false)
    listOnly(false)
    setHover(c.id)
  }
  async function shareList() {
    const ids = results.map((c) => c.id)
    // Saves are kept oldest first, so whoever saves them all has them in the same order.
    if (latest) ids.reverse()
    // One area is a day out. Saves from several are a list, even in an order that could be driven.
    const plan = listOrder === walking && results.every((c) => c.area === results[0].area)
    const link = pageLink(
      fold(writeView({ ...blank, page: 'Saved', list: ids, sort: listOrder, plan }, '')).replace(
        '?',
        '&',
      ),
    )
    const what = ids.length + (ids.length === 1 ? ' climb' : ' climbs')
    if (!(await share(link, what + ' on Rockfolio'))) prompt('Copy this link', link)
    else if (!sharesNatively()) say('Link to ' + what + ' copied')
  }
  /** Saves stay in one browser, so this link carries all of them, with their notes and cues. */
  async function shareMarks() {
    const own: View = { ...blank, page: 'Saved', list: saved, notes: marks.notes, cruxes: marks.cruxes }
    const link = pageLink(fold(seal(writeView(own, ''))).replace('?', '&'))
    if (!(await share(link, 'My climbs on Rockfolio'))) prompt('Copy this link', link)
    else if (!sharesNatively())
      say('Link copied. Open or paste it on your other device to import your climbs.')
  }
  async function bring(file: File) {
    if (!tools) return
    const { toast, saved } = await tools.bringTicks(file, keep)
    setToast(toast)
    if (saved) navigate('Saved')
  }
  const actions = useRef<RowActions>(null!)
  actions.current = { play, toggle, hover: setHover, focus: rows.setCursor }
  const { across, elsewhere, status, spelling, filmedBy } = useElsewhere(
    view,
    typed,
    filterKey,
    results,
    waiting,
    now,
  )
  const listOrder = sort in sorts && (sort !== walking || onFoot) ? sort : blank.sort
  const firstName = tracked ? 'Last saved' : blank.sort
  /** Across several areas, what shows first is that each area's climbs come together. */
  const walkName = page === 'Saved' && !dayPlan && !together ? 'By area' : walking
  const order = nearest
    ? 'Nearest'
    : mostCruxes
      ? sort
      : isAreas
        ? driest || seasonal || busiest
          ? sort
          : 'Most climbs'
        : listOrder === walking
          ? walkName
          : latest
            ? firstName
            : listOrder
  const week = forecasts?.[inArea]
  /** The day ahead in the open area: what is saved there, from one boulder to the next. */
  const plan: View = {
    ...{ ...blank, page: 'Saved', sort: walking },
    scope: inArea ? { kind: 'area', label: inArea } : null,
  }
  const areaItems = useMemo(
    () => (page === 'Explore' && inArea ? scopeItems(plan.scope!, climbs) : []),
    [page, inArea],
  )
  const planned = savedIn(areaItems)
  // The open area, and those on this device, which have to make do without the map's own roads.
  const grounds = Object.keys(kept).filter((area) => kept[area] === 1)
  const around = scope?.kind === 'spot' ? scope.area : inArea
  if (around && !grounds.includes(around)) grounds.push(around)
  const noted = shared ? notes : marks.notes
  const placed = results.filter((c) => c.point).length
  /** A GPS app has no use for a climb without a position. */
  const some = placed < results.length ? ' · ' + placed + ' of ' + results.length : ''
  const waypoints = (title: string, file: string, includeNotes = false) =>
    results.some((c) => c.point && (!includeNotes || noted[c.id])) && (
      <button
        title={
          'Waypoints for Gaia GPS, onX and other map apps' +
          (some && '. The rest have no known position.')
        }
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
        {(includeNotes ? 'GPX with my notes' : 'GPX') + some}
      </button>
    )
  const exportSheet = (includeNotes = false) =>
    tools && (
      <button
        title="With grades, areas and links"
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
    () => (shared ? { saved: shared, notes, ...(cruxes && { cruxes }) } : null),
    [shared, notes, cruxes],
  )
  function random() {
    const others = results.filter((c) => c !== now)
    // Nobody has seen its row, so closing the video goes there.
    play(others[Math.floor(Math.random() * others.length)] ?? results[0], false, undefined, 'search')
  }
  const count = isAreas ? byArea.length : results.length
  // A spelling from this channel comes first.
  const suggestions = rescued && { ...rescued, correction: rescued.correction || spelling }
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
  // Native dialogs restore their opener unless it disappeared (e.g. an edited note
  // no longer matches). Leave focus placed by a surviving row alone.
  const hadDialog = useRef(false)
  const dialogOpen = !!(now || jump || help)
  useEffect(() => {
    if (hadDialog.current && !dialogOpen && document.activeElement === document.body) toResults()
    hadDialog.current = dialogOpen
  }, [dialogOpen])
  // Launching the demo resets the page, circuit and list layout. These blockers persist.
  const tourBlocked =
    now || jump || welcome.Welcome || catalogInfo[channel.key].mapped < 2
      ? 'The tour is unavailable here.'
      : undefined
  const name = isAreas ? 'area' : paired ? 'pair' : 'climb'
  const counted =
    !count && status?.loading
      ? channel.name
      : number(count) +
        (areaItems.length > count ? ' of ' + number(areaItems.length) : '') +
        ' ' +
        (shared ? 'shared ' : tracked ? 'saved ' : '') +
        name +
        (count === 1 && areaItems.length <= 1 ? '' : 's')
  const savedThere = tracked && !noneSaved ? savedElsewhere() : []
  const correction = suggestions?.correction ? '. Did you mean ' + suggestions.correction + '?' : ''
  return (
    <VideoCruxes value={shared && !cruxes ? undefined : searchable.cruxes}>
      <Shortlist value={shortlist}>
        <Header
          {...{ page, navigate, along, across, random }}
          saved={saved.length}
          empty={!count}
          nearest={nearest}
          say={setToast}
          search={() => togglePalette()}
          shortcuts={shortcuts}
          about={welcome.open}
          updates={welcome.openUpdates}
          unseen={welcome.dot}
        />
        {welcome.Welcome && (
          <welcome.Welcome close={welcome.close} across={across} again={welcome.again} />
        )}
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
        {help && <help.Shortcuts close={sheets.closeHelp} />}
        {jump && (
          <jump.Palette
            query={jump.query}
            typed={jump.typed}
            localSearch={(q) => {
              update({ q })
              requestAnimationFrame(() => input.current?.focus())
            }}
            close={sheets.closePalette}
            play={(c) => play(c, false, false, 'search')}
            navigate={(to, area) => {
              watch(undefined)
              navigate(to, area ? { scope: { kind: 'area', label: area } } : along(to))
            }}
            searchAll={(q) => {
              watch(undefined)
              navigate('Explore', { q })
            }}
            across={across}
            random={count ? random : undefined}
          />
        )}
        <main className={(wide ? 'wide ' : '') + (fullList ? 'full-list' : '')}>
          <Sidebar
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
                    setToast,
                    play,
                    hover,
                    setHover,
                    build: (circuit) => {
                      // Back to the guide it came from, with its filters.
                      if (!circuit && history.state?.fromGuide) history.back()
                      else update({ circuit, meet: undefined })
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
                typed={view.q}
                toggle={() => {
                  if (!finding) listOnly(true)
                  setFinding(!finding)
                }}
              />
            )}
            {showTools && choice && (
              <Filters
                searchAll={() => togglePalette(true)}
                {...{ view, update, reset, toResults, input, anyGrade }}
                expand={() => listOnly(true)}
              />
            )}
            {/* The empty page has a title of its own. Keep the count for screen readers, and for focus. */}
            <div
              className={showTools ? 'summary' + (noneSaved ? ' sr' : '') : undefined}
              hidden={!showTools}
            >
              {dayPlan ? (
                <span>Sort climbs</span>
              ) : (
                <>
                  <div>
                    <h1 ref={heard} tabIndex={-1}>
                      {/* The channel's name needs the room when several have saves. */}
                      {savedThere.length > 1 ? (
                        <>
                          {counted.replace(/ climbs?$/, '')}
                          <span className="sr">{counted.match(/ climbs?$/)}</span>
                        </>
                      ) : (
                        counted
                      )}
                      {correction && <span className="sr">{correction}</span>}
                    </h1>
                    {tracked && !noneSaved && <SavedHere others={savedThere} />}
                  </div>
                  <Settled text={counted + correction} typed={view.q} heard={heard} />
                </>
              )}
              {choice && (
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
                            ...(savedSet.size ? ['Most saved'] : []),
                            'In season',
                            ...(forecasts ? ['Driest weekend'] : []),
                          ]
                        : Object.keys(sorts)
                            .filter(
                              (name) =>
                                (name !== walking || walkable) && (name !== 'Highest rated' || rated),
                            )
                            .map((name) =>
                              name === walking ? walkName : name === blank.sort ? firstName : name,
                            )),
                      ...(mostCruxes || (tracked && Object.keys(searchable.cruxes ?? {}).length)
                        ? ['Most cruxes']
                        : []),
                      'Nearest',
                    ]}
                    selected={order}
                    choose={(next) => {
                      const turn = ++chosen.current
                      if (next === 'Nearest')
                        return findMe(() => turn === chosen.current && setByDistance(true))
                      setByDistance(false)
                      update({
                        sort:
                          next === 'Most climbs' || next === firstName
                            ? blank.sort
                            : next === walkName
                              ? walking
                              : next,
                      })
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
                      Saved · Walking order ({planned})
                    </a>
                  )}
                </Dropdown>
              )}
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
              <div className="notice">
                This browser can’t store your changes. They last only while this tab is open.
              </div>
            )}
            {/* In sight however far the list is scrolled. */}
            <div role="alert">
              {(player === null || tools === null || guide === null) && (
                <button className="secondary unloaded" onClick={() => location.reload()}>
                  Couldn’t load {player === null ? 'videos' : tools === null ? 'Saved' : 'areas'} ·
                  Reload
                </button>
              )}
            </div>
            <div
              ref={list}
              className="results"
              onLoadCapture={(e) => {
                if (e.target instanceof HTMLImageElement) e.target.classList.add('loaded')
              }}
              onScroll={rows.onScroll}
            >
              {player && paired && !filtered && !waiting && (
                <player.MostFilmed results={results} play={play} />
              )}
              {tools && dayPlan && <tools.SharedDay key={dayPlan.join('.')} ids={dayPlan} />}
              {tools && incoming && (dayPlan || results.length > 0) && (
                <div className="list-tools">
                  <tools.ImportActions
                    {...{ incoming, results, marks, keep, setToast }}
                    plan={!!dayPlan}
                    cut={cut}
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
                  {dayPlan && <Prepare items={planItems} compact />}
                </div>
              )}
              <div className={tracked && count > 0 ? 'saved-actions' : undefined}>
                {tools && tracked && count > 0 && (
                  <tools.SavedTools {...{ count, say, bring }} list={shareList} marks={shareMarks}>
                    {waypoints(channel.name, channel.key)}
                    {exportSheet()}
                    {waypoints(channel.name, channel.key, true)}
                    {results.some((c) => noted[c.id]) && exportSheet(true)}
                  </tools.SavedTools>
                )}
                {guide && inArea ? (
                  <guide.AreaGuide
                    key={inArea}
                    area={inArea}
                    items={areaItems}
                    outing={results}
                    recovery={areaItems.length > 0 && empty}
                    compact={tracked && count > 0}
                    previewTrip={welcome.demo === 'offline'}
                    planGroup={() => {
                      show({ ...blank, scope, type, circuit: [] }, 'push')
                      listOnly(true)
                      setHover('')
                    }}
                    fell={fell[inArea]}
                    last={weather.timing?.[inArea]?.last}
                  >
                    {tracked && <Prepare items={results} />}
                    {walk && <WalkNote walk={walk} />}
                    {week?.[0] ? (
                      <guide.Week
                        area={inArea}
                        days={week}
                        fell={fell[inArea]}
                        partial={weather.partial?.has(inArea)}
                        timing={weather.timing?.[inArea]}
                        sandstone={sandstone(inArea)}
                        since={since}
                      />
                    ) : (
                      !weather.pending && <guide.NoForecast area={inArea} month={month} />
                    )}
                    {areaItems.length > 0 && <guide.DryAlternative area={inArea} weather={weather} />}
                    {count > 0 && <guide.About area={inArea} guide={areaItems.length > 0} />}
                    {!tracked && count > 0 && (
                      <div className="list-tools">{waypoints(inArea, slug(inArea))}</div>
                    )}
                  </guide.AreaGuide>
                ) : (
                  tracked && <Prepare items={results} compact />
                )}
              </div>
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
              {tracked && <Storage />}
              {tools && tracked && saved.length > 0 && <tools.Reminder send={shareMarks} />}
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
              {/* Saves all over the map are no single outing, so only their areas have a walk. */}
              {walk && !inArea && (together || dayPlan) && <WalkNote walk={walk} />}
              {!areaItems.length && empty}
              {rows.above > 0 && <div style={{ height: rows.above }} />}
              {isAreas && guide ? (
                <guide.AreaList
                  {...{ byArea, month, weather, savedIn, kept, here }}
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
                rows.shown.map(([c, i]) => (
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
                      tabIndex={i === rows.tabStop ? 0 : -1}
                      c={c}
                      saved={saved.includes(c.id)}
                      over={hover === c.id || hover === 'pin-' + c.id}
                      paired={paired}
                      spot={spotOf(c)}
                      away={walk ? legLabel(walk, c, metric) : awayLabel(here, c, metric)}
                      note={(page === 'Saved' && (match?.(c) || noted[c.id])) || ''}
                      actions={actions}
                    />
                    {walk?.home && walk.legs.has(c.id) && !walk.legs.has(results[i + 1]?.id) && (
                      <Home meters={walk.home.meters} />
                    )}
                  </Fragment>
                ))
              )}
              {guide && isAreas && forecasts && count > 0 && <guide.Credit since={since} />}
              {!isAreas && !waiting && rows.partial && (
                <button className="more" onClick={rows.showMore}>
                  Show more climbs
                </button>
              )}
              {count > 0 && !rows.partial && <MoreHere {...{ elsewhere, status }} />}
            </div>
          </Sidebar>
          <Suspense fallback={<section className="map" aria-label="Loading map" />}>
            {waiting ? (
              <section className="map" aria-label="Loading map" />
            ) : (
              <MapView
                home={home}
                listed={listOf(view)}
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
                placed={!!scope && !isAreas}
                searchView={(box) => {
                  show(
                    { ...view, circuit: undefined, scope: { kind: 'map', label: 'Map view', box } },
                    'push',
                  )
                  expand(false)
                  setHover('')
                  // The button goes away.
                  toResults()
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
              solo={solo}
              {...pairs}
              ready={start}
            />
          ) : (
            <player.Watch
              c={now}
              close={close}
              {...queue(now)}
              saved={saved.includes(now.id)}
              toggle={() => toggle(now)}
              cruxes={marks.cruxes?.[now.videoId] ?? []}
              keep={keep}
              temporary={temporary}
              note={marks.notes[now.id] ?? ''}
              write={(text) => write(now, text)}
              locate={() => locate(now)}
              here={here}
              filmedBy={filmedBy}
              watch={(c, crux) => {
                stepped.current = c
                play(c, false, false, 'row', crux)
              }}
              comparePair={() => play(now, false, true)}
              solo={solo}
              ready={start}
            />
          ))}
        <Toast {...{ toast, setToast, toResults }} onSaved={tracked} />
        <Waiting />
        <div className="sr" role="status">
          {spoken}
        </div>
      </Shortlist>
    </VideoCruxes>
  )
}

// Development has no offline shell to supply these views after losing signal.
if (import.meta.env.DEV) await Promise.all([playback.preload(), places.preload(), savedTools.preload()])
if (import.meta.env.PROD) keepFirstView()
watchPhotos()
// Sessions, sends and attempt notes are no longer kept. Remove what older versions stored.
forgetRetired(() => localStorage)
forgetRetired(() => sessionStorage)
for (const type of ['pointerdown', 'keydown'])
  addEventListener(
    type,
    () => document.documentElement.toggleAttribute('data-pointer', type === 'pointerdown'),
    { capture: true, passive: true },
  )
nameChannel()
if (rightChannel()) {
  // Everything the list needs has arrived by now. Fetch the map while the list draws,
  // unless a linked video should have the connection to itself first.
  if (!linked() || !navigator.onLine) void loadMap()
  createRoot(document.getElementById('root')!).render(<App />)
}
