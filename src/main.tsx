import { createRoot } from 'react-dom/client'
import { useState, useDeferredValue, useEffect, useMemo, useRef, lazy, Suspense } from 'react'
import {
  ArrowDownWideNarrow,
  Bookmark,
  Check,
  ChevronRight,
  CircleCheck,
  Columns2,
  Compass,
  Download,
  ExternalLink,
  Footprints,
  Link2,
  List,
  ListFilter,
  Map as MapIcon,
  MapPinned,
  MonitorSmartphone,
  Mountain,
  Search,
  Share2,
  Sheet,
  Shuffle,
  Star,
  X,
} from 'lucide-react'
import {
  type Climb,
  areas,
  climbs,
  heading,
  channel,
  channels,
  portfolios,
  otherBeta,
  ratingName,
  groupBy,
  sandstone,
  slug,
} from './catalog'
import { awayLabel, legLabel, nearestOrder, planWalk, type Cluster } from './geo'
import {
  blank,
  filterClimbs,
  fold,
  folded,
  gradeOrder,
  isFiltered,
  pages,
  readView,
  scopeItems,
  scopeOf,
  sorts,
  suggest,
  walking,
  writeView,
  type Page,
  type View,
} from './view'
import { metric, useHere, useOnline } from './here'
import {
  isSent,
  joinDates,
  joinNotes,
  sentOn,
  toggleSaved,
  toggleSent,
  useMarks,
  writeDate,
  writeNote,
} from './marks'
import { keepPhotos, useKept, watchPhotos } from './offline'
import { KeepArea } from './Offline'
import { About } from './About'
import { AreaCard } from './AreaCard'
import { inSeason } from './season'
import { useForecast, weekendRain } from './forecast'
import { Credit, Week } from './Weather'
import { download, follow, gpx, pageLink, share, sharesNatively, spreadsheet } from './share'
import { Dropdown, Options, Rating } from './ui'
import { Row, type RowActions } from './Row'
import { WalkNote } from './WalkNote'
import { GradeFilter } from './GradeFilter'
import { Compare } from './Compare'
import { Watch } from './Watch'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/manrope'
import './app.css'
import './compare.css'

const MapView = lazy(() =>
  import('./MapView').then((module) => ({ default: module.MapView })).catch(() => ({ default: NoMap })),
)
/** The list, search and videos work without the map, so a lost download leaves them alone. */
const NoMap = () => (
  <section className="map" aria-label="Climbing map">
    <div className="map-error">
      Map unavailable <button onClick={() => location.reload()}>Reload</button>
    </div>
  </section>
)

const grades = gradeOrder(climbs)
const types = [...new Set(climbs.map((c) => c.type))].sort()
const allRatings = [-1, 4, 3, 2, 1, 0, null].filter(
  (n) => n === -1 || climbs.some((c) => c.rating === n),
)
const matches = climbs.filter(otherBeta)
function linked() {
  const [mode, id] = location.hash.split('/')
  if (mode !== '#climb' && mode !== '#compare') return
  return climbs.find((c) => c.id === id)
}
let leaving = ''
/** A link can name a climb without its channel. Open the channel that filmed it. */
function rightChannel() {
  const [, id] = location.hash.split('/')
  if (!id || climbs.some((c) => c.id === id)) return true
  const owner = channels.find((profile) => portfolios[profile.key].some((c) => c.id === id))
  if (!owner) return true
  // One new address is announced twice, and asking again would start the page over.
  if (leaving !== id) location.replace('?channel=' + owner.key + location.hash)
  leaving = id
  return false
}
const pairLink = () => location.hash === '#compare' || location.hash.startsWith('#compare/')
/**
 * A long list and private notes follow the #, where the address of an open video goes as well.
 * The browser's history holds them in the meantime.
 */
const hidden = (): string => (folded.test(location.hash) ? location.hash : (history.state?.hidden ?? ''))
const currentView = () => readView(location.search + hidden().replace('#', '&'), location.hash, climbs)
const address = (view: View) =>
  location.pathname +
  fold(writeView(view, location.search)) +
  (view.page === 'Compare' ? '#compare' : '')
const identity = (view: View) => view.page + writeView(view, '')

/** Keep the previous array while its items are the same. */
function useSame<T>(next: T[]) {
  const kept = useRef(next)
  if (next.length !== kept.current.length || next.some((item, i) => item !== kept.current[i]))
    kept.current = next
  return kept.current
}
/** Safari limits how often the address can change. What it points to still opens. */
function remember(mode: 'push' | 'replace', url: string, state: unknown = null) {
  try {
    if (mode === 'push') history.pushState(state, '', url)
    else history.replaceState(state, '', url)
  } catch {
    /* The address catches up with the next change. */
  }
}
/** Orders that depend on the visitor or the weather, which stay out of shared links. */
const lives = ['Nearest', 'Last sent', 'Most to do', 'In season', 'Driest weekend'] as const
function App() {
  const [home, recenter] = useState(0)
  const [view, setView] = useState(currentView)
  const { page, q, grade, rating, type, sort, scope, list: shared, show: part } = view
  const { done, dates, notes } = view
  const [limit, setLimit] = useState(150)
  const [hover, setHover] = useState('')
  const { marks, keep, temporary } = useMarks()
  const { saved } = marks
  const [now, watch] = useState(linked)
  const [comparing, setComparing] = useState(pairLink)
  const paired = page === 'Compare'
  const [wide, expand] = useState(false)
  const [fullList, listOnly] = useState(false)
  const [toast, setToast] = useState<{
    text: string
    undo?: () => void
    /** The row that had focus is gone, so move focus to Undo. */
    keyboard?: boolean
  } | null>(null)
  const say = (text: string) => setToast({ text })
  // Undo stays for as long as the keyboard is on it.
  const [held, hold] = useState(false)
  const { here, locating, problem, locate: findMe, dismiss } = useHere()
  const [live, setLive] = useState<(typeof lives)[number] | ''>('')
  const nearest = live === 'Nearest' && !!here
  const { forecasts, offset, fell, pending, since } = useForecast(
    page === 'Areas' || scope?.kind === 'area',
  )
  /** Frame this climb alone, though the list holds its whole area. */
  const [center, centerOn] = useState<Climb | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const stepped = useRef<Climb | null>(null)
  /** Counts sort choices, so that a slow position fix can't replace a later one. */
  const chosen = useRef(0)
  const heard = useRef<HTMLHeadingElement>(null)
  /** Where focus goes when the control that had it is about to disappear. */
  const toResults = () => heard.current?.focus({ preventScroll: true })

  // Filters rewrite the current history entry. Moving to another page or place adds one.
  function show(next: View, mode: 'push' | 'replace' = 'replace') {
    setView(next)
    centerOn(null)
    const url = address(next)
    if (mode === 'replace' || url !== location.pathname + location.search + location.hash)
      remember(mode, url)
  }
  const update = (patch: Partial<View>) => show({ ...view, ...patch })
  const reset = () => {
    show({ ...blank, page, sort, list: shared, done, dates, notes, show: part })
    toResults()
  }
  function navigate(to: Page, patch: Partial<View> = {}, mode: 'push' | 'replace' = 'push') {
    show({ ...blank, sort, page: to, ...patch }, mode)
    recenter((x) => x + 1)
    expand(false)
    listOnly(false)
    setHover('')
  }
  /** Grades and ratings describe the climber, so they hold between the list and its areas. */
  const along = (to: Page): Partial<View> =>
    to !== page && [to, page].every((p) => p === 'Explore' || p === 'Areas')
      ? { grade, rating, type }
      : {}
  const filtered = isFiltered(view)
  // Keep typing responsive on a large catalog. The list and map catch up between keystrokes.
  const typed = useDeferredValue(q)
  const filter = { ...view, q: typed }
  const filterKey = identity({ ...filter, sort: blank.sort })
  const onSaved = page === 'Saved' ? marks : null
  const eligible = (c: Climb) => !paired || !!otherBeta(c)
  // Sorting, saving and marking leave this list alone, so none of them moves the map.
  const listed = useSame(
    useMemo(() => filterClimbs(climbs, filter, marks).filter(eligible), [filterKey, onSaved]),
  )
  const anyGrade = useMemo(
    () => filterClimbs(climbs, filter, marks, 'grade').filter(eligible),
    [filterKey, onSaved],
  )
  const tracked = page === 'Saved' && !shared
  const datable = tracked && listed.some((c) => sentOn(marks, c.id))
  const logged = live === 'Last sent' && datable
  const walkable = page === 'Saved' || (!!scope && page !== 'Areas')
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
    if (logged)
      return [...listed].sort(
        (a, b) => sentOn(marks, b.id).localeCompare(sentOn(marks, a.id)) || a.rank - b.rank,
      )
    return [...listed].sort((a, b) => sorts[sort](a, b) || a.rank - b.rank)
  }, [listed, sort, nearest, logged, onSaved, here])
  const planning = onFoot && !nearest && !logged
  const walk = useMemo(() => (planning ? planWalk(ordered, here) : null), [planning, ordered, here])
  const results = walk?.list ?? ordered
  // Marking the open climb can take it off the list. Stepping goes on from where it was.
  const place = useRef(0)
  if (now && results.includes(now)) place.current = results.indexOf(now)
  const pairs = useMemo(() => results.filter(otherBeta), [results])
  const byArea = groupBy(results, (c) => c.area)
  const driest = live === 'Driest weekend' && !!forecasts
  if (!nearest) byArea.sort((a, b) => b[1].length - a[1].length)
  const seasonal = live === 'In season'
  const month = new Date().getMonth()
  const todo = new Set(saved.filter((id) => !isSent(marks, id)))
  const todoIn = (items: Climb[]) => items.filter((c) => todo.has(c.id)).length
  const busiest = live === 'Most to do' && todo.size > 0
  if (busiest) byArea.sort((a, b) => todoIn(b[1]) - todoIn(a[1]))
  if (seasonal) byArea.sort((a, b) => Number(inSeason(b[0], month)) - Number(inSeason(a[0], month)))
  if (driest) byArea.sort((a, b) => weekendRain(forecasts[a[0]]) - weekendRain(forecasts[b[0]]))
  // Without a signal, the areas that open completely come first.
  const kept = useKept()
  if (!useOnline()) byArea.sort((a, b) => Number(kept[b[0]] === 1) - Number(kept[a[0]] === 1))
  const focus = useMemo(() => {
    if (center && listed.includes(center)) return [center]
    if (!listed.length || scope?.kind === 'map') return null
    if (scope || page === 'Saved' || (filtered && new Set(listed.map((c) => c.area)).size <= 4))
      return listed
    return null
  }, [listed, center])
  const correction = useMemo(() => {
    if (results.length || !typed) return ''
    const ids = shared ?? saved
    const pool = page === 'Saved' ? climbs.filter((c) => ids.includes(c.id)) : paired ? matches : climbs
    return suggest(typed, pool)
  }, [results, typed, page])

  useEffect(() => {
    setLimit(150)
    list.current?.scrollTo(0, 0)
  }, [filterKey, sort, live])
  useEffect(() => {
    const name = now ? heading(now) : scope?.label
    document.title = [name, channel.name, 'Rockfolio'].filter(Boolean).join(' · ')
  }, [now, scope])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), held ? 2 ** 31 - 1 : toast.undo ? 7000 : 3500)
    return () => clearTimeout(timer)
  }, [toast, held])
  useEffect(() => keepPhotos(saved), [saved])
  useEffect(() => {
    if (problem) say(problem)
    dismiss()
  }, [problem])
  // After stepping through videos, return to the last one instead of where the list was left.
  useEffect(() => {
    if (now || !stepped.current) return
    const index = results.indexOf(stepped.current)
    const { id } = stepped.current
    stepped.current = null
    if (index < 0) return
    setLimit((n) => Math.max(n, index + 20))
    requestAnimationFrame(() => {
      const row = list.current?.querySelector<HTMLElement>('[data-id="' + id + '"] .row')
      row?.scrollIntoView({ block: 'center' })
      row?.focus({ preventScroll: true })
    })
  }, [now])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const typing = e.target instanceof Element && e.target.matches('input, select, textarea')
      if (e.key === '/' && !linked() && !typing) {
        e.preventDefault()
        expand(false)
        listOnly(true)
        input.current?.focus()
      }
    }
    const change = () => {
      if (!rightChannel()) return
      const next = currentView()
      // Back from a nearby climb to the one before it, which is now the place to return to.
      if (stepped.current) stepped.current = linked() ?? stepped.current
      setView((prev) => (identity(prev) === identity(next) ? prev : next))
      watch(linked())
      setComparing(pairLink())
    }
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
  function play(c: Climb, replace = false, pair = paired) {
    if (!replace) arrived.current = 0
    const hash = (pair ? '#compare/' : '#climb/') + c.id
    if (replace) remember('replace', hash, history.state)
    else remember('push', hash, { video: now ? depth() && depth() + 1 : 1, hidden: hidden() })
    setComparing(pair)
    watch(c)
  }
  function step(items: Climb[], n: number, pair: boolean) {
    const index = items.indexOf(now!)
    const at = index < 0 ? place.current - (n > 0 ? 1 : 0) : index
    const next = (at + n + items.length) % items.length
    if (!items[next]) return
    stepped.current = items[next]
    play(items[next], true, pair)
  }
  function close() {
    if (depth()) history.go(-depth())
    else remember('replace', address(view))
    watch(undefined)
  }
  function toggle(c: Climb) {
    keep((marks) => toggleSaved(marks, c.id))
    // The row disappears from this page, so offer a way back.
    if (page === 'Saved' && !shared && !now && saved.includes(c.id)) {
      const keyboard = !!document.activeElement?.matches(':focus-visible')
      // Other marks can change before Undo, so it brings back this climb only.
      const undo = () => keep((marks) => (marks.saved.includes(c.id) ? marks : toggleSaved(marks, c.id)))
      setToast({ text: 'Removed ' + c.name, undo, keyboard })
    }
  }
  /** The last mark taken off and its date, which comes back if that was a slip of the finger. */
  const slip = useRef({ id: '', date: '', time: 0 })
  function mark(c: Climb) {
    const date = sentOn(marks, c.id)
    const { id, time } = slip.current
    const back = !date && id === c.id && Date.now() - time < 60000 ? slip.current.date : undefined
    slip.current = { id: c.id, date, time: Date.now() }
    keep((marks) => toggleSent(marks, c.id, back))
  }
  function select(group: Pick<Cluster, 'label' | 'items'>, zoom: number) {
    setHover('')
    // Choosing a pin again once it is the whole list starts its first video.
    if (group.items.length === 1 || (scope && results.length === group.items.length)) {
      play(group.items[0])
      return
    }
    show(
      {
        ...view,
        page: page === 'Areas' ? 'Explore' : page,
        scope: scopeOf(group.label, group.items, listed, zoom),
      },
      'push',
    )
    expand(false)
    listOnly(false)
    toResults()
  }
  function locate(c: Climb) {
    // The list returns to this climb, with the rest of its area around it.
    stepped.current = c
    watch(undefined)
    navigate('Explore', { scope: { kind: 'area', label: c.area } }, 'replace')
    if (c.precise) centerOn(c)
    setHover(c.id)
  }
  async function shareList() {
    const ids = results.map((c) => c.id)
    const link = pageLink(
      fold(writeView({ ...blank, page: 'Saved', list: ids, sort: listOrder }, '')).replace('?', '&'),
    )
    if (!(await share(link, ids.length + ' climbs on Rockfolio'))) prompt('Copy this link', link)
    else if (!sharesNatively())
      say('Link to ' + ids.length + (ids.length === 1 ? ' climb' : ' climbs') + ' copied')
  }
  /** Saves stay in one browser, so this link carries all of them, which were sent and when, and any notes. */
  async function shareMarks() {
    const sent = saved.filter((id) => isSent(marks, id))
    const texts = { dates: marks.dates, notes: marks.notes }
    const own: View = { ...blank, page: 'Saved', list: saved, done: sent, ...texts }
    const link = pageLink(fold(writeView(own, '')).replace('?', '&'))
    if (!(await share(link, 'My climbs on Rockfolio'))) prompt('Copy this link', link)
    else if (!sharesNatively()) say('Link copied. Open it on your other device and choose Save all.')
  }
  function saveShared() {
    keep((marks) => ({
      saved: [...new Set([...marks.saved, ...unsaved])],
      sent: [...new Set([...marks.sent, ...newlySent])],
      notes: joinNotes(marks.notes, notes),
      dates: joinDates(marks, dates),
    }))
    const counts = [
      unsaved.length && unsaved.length + ' saved',
      newlySent.length && newlySent.length + ' marked sent',
      newDates && newDates + (newDates === 1 ? ' date' : ' dates'),
      newNotes && newNotes + (newNotes === 1 ? ' note' : ' notes'),
    ]
    say(counts.filter(Boolean).join(', '))
  }
  const actions = useRef<RowActions>(null!)
  actions.current = { play, toggle, toggleSent: mark, hover: setHover }
  /** The same search on another channel, in the same area if that channel has been there. */
  const other = channels.find((profile) => profile !== channel)!
  const there = portfolios[other.key]
  const abroad: View = {
    ...blank,
    ...{ q: typed, grade, rating, type },
    page: page === 'Areas' ? 'Areas' : 'Explore',
    scope: scope?.kind === 'area' && there.some((c) => c.area === scope.label) ? scope : null,
  }
  const across = (profile: (typeof channels)[number], to: Partial<View> = {}) =>
    '?channel=' + profile.key + writeView({ ...abroad, q: '', ...to }, '').replace('?', '&')
  const elsewhere = useMemo(
    () =>
      page === 'Saved' || paired || (results.length > 0 && !abroad.scope)
        ? 0
        : filterClimbs(there, abroad).length,
    [results, filterKey],
  )
  const wider = useMemo(
    () =>
      results.length || !scope ? 0 : filterClimbs(climbs, { ...filter, scope: null }, marks).length,
    [results, filterKey],
  )
  const isAreas = page === 'Areas'
  const listOrder = sort === walking && !onFoot ? blank.sort : sort
  const order = nearest
    ? 'Nearest'
    : logged
      ? 'Last sent'
      : isAreas
        ? driest || seasonal || busiest
          ? live
          : 'Most climbs'
        : listOrder
  const inArea = scope?.kind === 'area' && !isAreas ? scope.label : ''
  const week = forecasts?.[inArea]
  /** The day ahead in the open area: what is left to do, from one boulder to the next. */
  const plan: View = {
    ...{ ...blank, page: 'Saved', show: 'todo', sort: walking },
    scope: inArea ? { kind: 'area', label: inArea } : null,
  }
  const planned = page === 'Explore' && inArea ? todoIn(scopeItems(plan.scope!, climbs)) : 0
  // The open area, and those on this device, which have to make do without the map's own roads.
  const grounds = Object.keys(kept).filter((area) => kept[area] === 1)
  const around = scope?.kind === 'spot' ? scope.area : inArea
  if (around && !grounds.includes(around)) grounds.push(around)
  const noted = shared ? notes : marks.notes
  const waypoints = (title: string, file: string) =>
    results.some((c) => c.point) && (
      <button
        title="Waypoints for Gaia GPS, onX and other map apps"
        onClick={() =>
          download(
            // Only the Saved page shows notes, so only its file has them.
            gpx(results, 'Rockfolio · ' + title, page === 'Saved' ? noted : {}),
            'rockfolio-' + file + '.gpx',
            'application/gpx+xml',
          )
        }
      >
        <MapPinned size={16} />
        GPX
      </button>
    )
  const exportSheet = () =>
    download(spreadsheet(results, marks), 'rockfolio-' + channel.key + '.csv', 'text/csv')
  const unsaved = shared?.filter((id) => !saved.includes(id)) ?? []
  const newlySent = done.filter((id) => !isSent(marks, id))
  const newDates = done.filter((id) => dates[id] && isSent(marks, id) && !marks.dates[id]).length
  const joined = joinNotes(marks.notes, notes)
  const newNotes = Object.keys(notes).filter((id) => joined[id] !== marks.notes[id]).length
  function random() {
    const others = results.filter((c) => c !== now)
    play(others[Math.floor(Math.random() * others.length)] ?? results[0])
  }
  /** The saved climbs that the other filters leave, whichever part is open. */
  const parts = tracked ? filterClimbs(climbs, { ...filter, show: 'all' }, marks) : []
  const sentCount = saved.filter((id) => isSent(marks, id)).length
  const count = isAreas ? byArea.length : results.length
  const name = isAreas ? 'area' : paired ? 'pair' : 'climb'
  return (
    <>
      <header>
        <button className="brand" onClick={() => navigate('Explore')}>
          <img src="./icon.svg" alt="" />
          Rockfolio
        </button>
        <nav>
          {pages.map((p, i) => {
            const Icon = [Compass, MapPinned, Columns2, Bookmark][i]
            return (
              <a
                key={p}
                href={address({ ...blank, page: p, ...along(p) })}
                onClick={follow(() => navigate(p, along(p)))}
                aria-current={page === p ? 'page' : undefined}
              >
                <Icon size={18} />
                {p}
                {p === 'Saved' && saved.length > 0 && <small>{saved.length}</small>}
              </a>
            )
          })}
        </nav>
        <button
          className="random"
          onClick={random}
          disabled={!count}
          title="Random climb"
          aria-label="Random climb"
        >
          <Shuffle size={17} />
          <span>Random climb</span>
        </button>
        <Dropdown
          kind="profile"
          name={'Switch Rockfolio, current channel ' + channel.name}
          label={
            <>
              <img src={channel.avatar} alt="" />
              <strong>{channel.name}</strong>
            </>
          }
        >
          <div className="channels">
            <h3>Switch Rockfolio</h3>
            {channels.map((profile) => {
              const entries = portfolios[profile.key]
              return (
                <a
                  key={profile.key}
                  href={profile === channel ? '?channel=' + profile.key : across(profile)}
                  aria-current={profile === channel ? 'page' : undefined}
                >
                  <img src={profile.avatar} alt="" />
                  <span>
                    <b>{profile.name}</b>
                    <small>
                      {entries.length.toLocaleString('en-US')} entries ·{' '}
                      {new Set(entries.filter((c) => c.point).map((c) => c.area)).size} mapped areas
                    </small>
                  </span>
                  {profile === channel && <Check size={17} />}
                </a>
              )
            })}
          </div>
          <a href={channel.url} target="_blank" rel="noreferrer">
            YouTube channel <ExternalLink size={15} />
          </a>
          <button
            onClick={() => {
              navigate('Explore', { rating: 4 })
            }}
          >
            🌟 View {climbs.filter((c) => c.rating === 4).length} Classics
          </button>
        </Dropdown>
      </header>
      <main className={(wide ? 'wide ' : '') + (fullList ? 'full-list' : '')}>
        <aside>
          <button
            className="grip"
            aria-label="Toggle climb list"
            aria-expanded={fullList}
            onTouchStart={(e) => {
              e.currentTarget.dataset.start = String(e.touches[0].clientY)
            }}
            onTouchEnd={(e) => {
              const move = e.changedTouches[0].clientY - Number(e.currentTarget.dataset.start)
              if (Math.abs(move) > 25) listOnly(move < 0)
            }}
            onClick={() => listOnly(!fullList)}
          >
            <span />
          </button>
          <div className="filters">
            {paired && (
              <div className="duo">
                <div>
                  {channels.map((profile) => (
                    <img key={profile.key} src={profile.avatar} alt="" />
                  ))}
                </div>
                <div>
                  <strong>Compare beta</strong>
                  <p>
                    {channel.name} and {channels.find((p) => p !== channel)?.name} on the same climb
                  </p>
                </div>
              </div>
            )}
            <div className="search">
              <Search size={20} />
              <input
                type="search"
                placeholder={
                  scope?.kind === 'map'
                    ? 'Search this part of the map'
                    : scope && scope.kind !== 'climb'
                      ? 'Search ' + scope.label
                      : 'Search climbs or areas'
                }
                aria-label="Search climbs or areas"
                value={q}
                ref={input}
                onChange={(e) => {
                  // One climb is not a place to search in.
                  update({ q: e.target.value, scope: scope?.kind === 'climb' ? null : scope })
                }}
                onFocus={() => listOnly(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    update({ q: '' })
                    toResults()
                  }
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) toResults()
                }}
              />
              {q ? (
                <button
                  aria-label="Clear search"
                  onClick={() => {
                    update({ q: '' })
                    input.current?.focus()
                  }}
                >
                  <X size={16} />
                </button>
              ) : (
                <kbd>/</kbd>
              )}
            </div>
            <div className="buttons">
              <GradeFilter
                grades={grades}
                items={anyGrade}
                grade={grade}
                choose={(next) => update({ grade: next })}
              />
              <Dropdown
                active={rating !== -1}
                kind="rating-filter"
                name={rating === -1 ? '' : 'Rating: ' + ratingName(rating)}
                label={
                  <>
                    <Star />
                    {rating === -1 ? 'Rating' : ratingName(rating)}
                  </>
                }
              >
                {allRatings
                  .filter((n) => n === -1 || !paired || matches.some((c) => c.rating === n))
                  .map((n) => (
                    <button
                      key={String(n)}
                      aria-label={n === -1 ? 'All ratings' : ratingName(n)}
                      aria-pressed={rating === n}
                      onClick={() => update({ rating: n })}
                    >
                      {n === -1 ? 'All ratings' : <Rating value={n} />}
                      {n === rating && <Check size={16} />}
                    </button>
                  ))}
              </Dropdown>
              {(!paired || new Set(matches.map((c) => c.type)).size > 1) && (
                <Dropdown
                  active={!!type}
                  kind="type-filter"
                  name={type && 'Type: ' + type}
                  label={
                    <>
                      <Mountain />
                      {type || 'Type'}
                    </>
                  }
                >
                  <Options
                    values={[
                      'All types',
                      ...types.filter((t) => !paired || matches.some((c) => c.type === t)),
                    ]}
                    selected={type || 'All types'}
                    choose={(next) => update({ type: next })}
                  />
                </Dropdown>
              )}
            </div>
            {filtered && (
              <div className="reset">
                {scope && (
                  <button
                    onClick={() => {
                      update({ scope: null })
                      toResults()
                    }}
                  >
                    {scope.label}
                    <X size={14} />
                  </button>
                )}
                <button onClick={reset}>Clear filters</button>
              </div>
            )}
          </div>
          <div className="summary">
            <h1 ref={heard} tabIndex={-1} aria-live="polite" aria-atomic="true">
              {count.toLocaleString('en-US')}{' '}
              {shared ? 'shared ' : tracked && part === 'all' ? 'saved ' : ''}
              {name}
              {count === 1 ? '' : 's'}
              {tracked && (part === 'todo' ? ' to do' : part === 'sent' ? ' sent' : '')}
              {correction && <span className="sr">. Did you mean {correction}?</span>}
            </h1>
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
                    : Object.keys(sorts).filter((name) => name !== walking || walkable)),
                  ...(datable ? ['Last sent'] : []),
                  'Nearest',
                ]}
                selected={order}
                choose={(next) => {
                  const turn = ++chosen.current
                  if (next === 'Nearest')
                    return findMe(() => turn === chosen.current && setLive('Nearest'))
                  setLive(lives.find((order) => order === next) ?? '')
                  // Orders that depend on the visitor stay out of the address.
                  if (next in sorts) update({ sort: next })
                }}
              />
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
          {temporary && <div className="notice">Saved for this session only. Storage is disabled.</div>}
          {tracked && (sentCount > 0 || part !== 'all') && (
            <div className="parts" role="group" aria-label="Saved climbs to show">
              {(
                [
                  ['all', 'All', parts.length],
                  ['todo', 'To do', parts.filter((c) => !isSent(marks, c.id)).length],
                  ['sent', 'Sent', parts.filter((c) => isSent(marks, c.id)).length],
                ] as const
              ).map(([key, label, n]) => (
                <button key={key} aria-pressed={part === key} onClick={() => update({ show: key })}>
                  {label} <small>{n}</small>
                </button>
              ))}
            </div>
          )}
          {page === 'Saved' && results.length > 0 && (
            <div className="list-tools">
              {shared &&
                (unsaved.length > 0 || newlySent.length > 0 || newDates > 0 || newNotes > 0) && (
                  <button onClick={saveShared}>
                    <Bookmark size={16} />
                    {done.length > 0 || newNotes > 0 || unsaved.length === shared.length
                      ? 'Save all'
                      : 'Save ' + unsaved.length + ' more'}
                  </button>
                )}
              {shared ? (
                <button onClick={() => navigate('Saved')}>
                  <List size={16} />
                  My saved climbs
                </button>
              ) : (
                <>
                  <button onClick={shareList}>
                    {sharesNatively() ? <Share2 size={16} /> : <Link2 size={16} />}
                    Share list
                  </button>
                  <button
                    title="Get a link that brings your saved and sent climbs, dates and notes to another device"
                    onClick={shareMarks}
                  >
                    <MonitorSmartphone size={16} />
                    Other device
                  </button>
                </>
              )}
              {shared ? (
                waypoints(channel.name, channel.key)
              ) : (
                <Dropdown
                  kind="export"
                  name="Export"
                  label={
                    <>
                      <Download size={16} />
                      Export
                    </>
                  }
                >
                  {waypoints(channel.name, channel.key)}
                  <button title="With dates, notes and links" onClick={exportSheet}>
                    <Sheet size={16} />
                    Spreadsheet
                  </button>
                </Dropdown>
              )}
            </div>
          )}
          <div
            ref={list}
            className="results"
            onScroll={(e) => {
              const el = e.currentTarget
              if (limit < results.length && el.scrollHeight - el.scrollTop - el.clientHeight < 700)
                setLimit((n) => n + 100)
            }}
          >
            {inArea && count > 0 && (
              <div className="list-tools">
                <KeepArea area={inArea} say={say} />
                {!tracked && waypoints(inArea, slug(inArea))}
              </div>
            )}
            {week?.[0] && (
              <Week
                days={week}
                at={areas[inArea].center!}
                offset={offset(inArea)}
                fell={fell[inArea]}
                sandstone={sandstone(inArea)}
                since={since}
              />
            )}
            {inArea && count > 0 && <About key={inArea} area={inArea} />}
            {planned > 0 && (
              <a
                className="elsewhere"
                href={address(plan)}
                onClick={follow(() => {
                  setLive('')
                  navigate('Saved', plan)
                  toResults()
                })}
              >
                <Footprints size={20} />
                <span>
                  {planned} saved {planned === 1 ? 'climb' : 'climbs'} to do here, in walking order
                </span>
                <ChevronRight size={16} />
              </a>
            )}
            {walk && count > 1 && <WalkNote walk={walk} />}
            {elsewhere > 0 && count > 0 && !isAreas && (
              <a className="elsewhere" href={across(other, { q: typed })}>
                <img src={other.avatar} alt="" />
                <span>
                  {elsewhere.toLocaleString('en-US')} more {elsewhere === 1 ? 'climb' : 'climbs'} here by{' '}
                  {other.name}
                </span>
                <ChevronRight size={16} />
              </a>
            )}
            {!count && (
              <div className="empty">
                {page === 'Saved' && !saved.length && !shared ? (
                  <>
                    <Bookmark />
                    <h2>Save your next climb</h2>
                    <p>Use the bookmark beside a climb to keep it here on this device.</p>
                    <button onClick={() => navigate('Explore')}>Explore climbs</button>
                  </>
                ) : tracked && part !== 'all' && !filtered ? (
                  <>
                    <CircleCheck />
                    <h2>{part === 'sent' ? 'Nothing sent yet' : 'Every saved climb is sent'}</h2>
                    <p>
                      {part === 'sent'
                        ? 'Choose the check beside a saved climb once you’ve done it.'
                        : 'Save another climb to plan what’s next.'}
                    </p>
                    <button
                      onClick={() => {
                        update({ show: 'all' })
                        toResults()
                      }}
                    >
                      Show all saved climbs
                    </button>
                  </>
                ) : (
                  <>
                    <ListFilter />
                    <h2>No matching climbs</h2>
                    {correction ? (
                      <p>
                        Did you mean{' '}
                        <button
                          onClick={() => {
                            update({ q: correction })
                            toResults()
                          }}
                        >
                          {correction}
                        </button>
                        ?
                      </p>
                    ) : (
                      <p>Try a different area, name or grade.</p>
                    )}
                    {wider > 0 && (
                      <button
                        onClick={() => {
                          update({ scope: null })
                          toResults()
                        }}
                      >
                        Search everywhere
                      </button>
                    )}
                    {elsewhere > 0 && (
                      <a className="elsewhere" href={across(other, { q: typed })}>
                        <img src={other.avatar} alt="" />
                        <span>
                          {elsewhere.toLocaleString('en-US')} by {other.name}
                        </span>
                        <ChevronRight size={16} />
                      </a>
                    )}
                    <button onClick={reset}>Clear filters</button>
                  </>
                )}
              </div>
            )}
            {isAreas
              ? byArea.map(([area, items]) => (
                  <AreaCard
                    key={area}
                    area={area}
                    items={items}
                    days={forecasts?.[area]}
                    waiting={pending}
                    fell={fell[area]}
                    todo={todoIn(items)}
                    kept={kept[area] === 1}
                    here={here}
                    hover={setHover}
                    open={() => {
                      show({ ...view, page: 'Explore', scope: { kind: 'area', label: area } }, 'push')
                      toResults()
                    }}
                  />
                ))
              : results
                  .slice(0, limit)
                  .map((c) => (
                    <Row
                      key={c.id}
                      c={c}
                      saved={saved.includes(c.id)}
                      sent={isSent(marks, c.id)}
                      tracking={page === 'Saved' && !shared}
                      over={hover === c.id || hover === 'pin-' + c.id}
                      paired={paired}
                      spot={spotOf(c)}
                      away={walk ? legLabel(walk, c, metric) : awayLabel(here, c, metric)}
                      note={(page === 'Saved' && noted[c.id]) || ''}
                      date={tracked ? sentOn(marks, c.id) : ''}
                      actions={actions}
                    />
                  ))}
            {isAreas && forecasts && count > 0 && <Credit since={since} />}
            {!isAreas && limit < results.length && (
              <button className="more" onClick={() => setLimit((n) => n + 100)}>
                Show more climbs
              </button>
            )}
          </div>
          {fullList && (
            <button
              className="show-map"
              onClick={() => {
                listOnly(false)
                recenter((x) => x + 1)
                input.current?.blur()
              }}
            >
              <MapIcon size={16} />
              Show map
            </button>
          )}
        </aside>
        <Suspense fallback={<section className="map" aria-label="Loading map" />}>
          <MapView
            home={home}
            items={results}
            paired={paired}
            searchView={(box) => {
              show({ ...view, scope: { kind: 'map', label: 'Map view', box } }, 'push')
              expand(false)
              setHover('')
            }}
            box={scope?.kind === 'map' ? scope.box : null}
            here={here}
            findMe={findMe}
            locating={locating}
            focus={focus}
            grounds={grounds}
            walk={walk}
            hovered={hover}
            setHover={setHover}
            select={select}
            wide={wide}
            expand={() => {
              listOnly(false)
              expand(!wide)
            }}
          />
        </Suspense>
        {wide && (
          <button className="show-list" onClick={() => expand(false)}>
            <List size={17} />
            Show list
          </button>
        )}
      </main>
      {now &&
        (comparing && otherBeta(now) ? (
          <Compare
            key={now.id}
            c={now}
            close={close}
            solo={() => play(now, true, false)}
            arrived={arrived.current}
            step={(n) => {
              arrived.current = n
              step(pairs, n, true)
            }}
            total={pairs.length}
          />
        ) : (
          <Watch
            c={now}
            close={close}
            total={results.length + (results.includes(now) ? 0 : 1)}
            saved={saved.includes(now.id)}
            toggle={() => toggle(now)}
            sent={isSent(marks, now.id)}
            toggleSent={() => mark(now)}
            date={sentOn(marks, now.id)}
            writeDate={(day) => keep((marks) => writeDate(marks, now.id, day))}
            note={marks.notes[now.id] ?? ''}
            write={(text) => keep((marks) => writeNote(marks, now.id, text))}
            locate={() => locate(now)}
            here={here}
            watch={(c) => {
              stepped.current = c
              play(c, false, false)
            }}
            comparePair={() => play(now, true, true)}
            step={(n) => step(results, n, false)}
          />
        ))}
      <div role="status">
        {toast && (
          <div className="toast">
            {toast.text}
            {toast.undo && (
              <button
                autoFocus={toast.keyboard}
                onFocus={(e) => hold(e.currentTarget.matches(':focus-visible'))}
                onBlur={() => hold(false)}
                onClick={() => {
                  toast.undo!()
                  hold(false)
                  setToast(null)
                  toResults()
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </>
  )
}

watchPhotos()
for (const type of ['pointerdown', 'keydown'])
  addEventListener(
    type,
    () => document.documentElement.toggleAttribute('data-pointer', type === 'pointerdown'),
    { capture: true, passive: true },
  )
if (rightChannel()) createRoot(document.getElementById('root')!).render(<App />)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('./sw.js').catch(() => {
    /* The site works without offline support. */
  })
