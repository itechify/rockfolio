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
  Link2,
  List,
  ListFilter,
  Map as MapIcon,
  MapPinned,
  MonitorSmartphone,
  Mountain,
  Search,
  Share2,
  Shuffle,
  Star,
  X,
} from 'lucide-react'
import {
  type Climb,
  areaInfo,
  climbs,
  heading,
  channel,
  channels,
  portfolios,
  otherBeta,
  ratingName,
  groupBy,
  regions,
} from './catalog'
import { distance, distanceLabel, walkingOrder, type Cluster } from './geo'
import {
  blank,
  filterClimbs,
  gradeOrder,
  isFiltered,
  pages,
  readView,
  scopeOf,
  sorts,
  suggest,
  walking,
  writeView,
  type Page,
  type View,
} from './view'
import { metric, useHere } from './here'
import { isSent, toggleSaved, toggleSent, useMarks } from './marks'
import { keepPhotos } from './offline'
import { useForecast, weekendRain } from './forecast'
import { Credit, Week, Weekend } from './Weather'
import { areaLink, download, follow, gpx, pageLink, share, sharesNatively } from './share'
import { Dropdown, Options, Rating } from './ui'
import { Row, type RowActions } from './Row'
import { GradeFilter } from './GradeFilter'
import { Compare } from './Compare'
import { Watch } from './Watch'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/manrope'
import './app.css'
import './compare.css'

const MapView = lazy(() => import('./MapView').then((module) => ({ default: module.MapView })))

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
/** A link can name a climb without its channel. Open the channel that filmed it. */
function rightChannel() {
  const [, id] = location.hash.split('/')
  if (!id || climbs.some((c) => c.id === id)) return true
  const owner = channels.find((profile) => portfolios[profile.key].some((c) => c.id === id))
  if (!owner) return true
  location.replace('?channel=' + owner.key + location.hash)
  return false
}
const pairLink = () => location.hash === '#compare' || location.hash.startsWith('#compare/')
const currentView = () => readView(location.search, location.hash, climbs)
const address = (view: View) =>
  location.pathname + writeView(view, location.search) + (view.page === 'Compare' ? '#compare' : '')
const identity = (view: View) => view.page + writeView(view, '')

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
  const { page, q, grade, rating, type, sort, scope, list: shared, done, show: part } = view
  const [limit, setLimit] = useState(150)
  const [hover, setHover] = useState('')
  const { marks, keep, temporary } = useMarks()
  const { saved } = marks
  const [now, watch] = useState(linked)
  const [comparing, setComparing] = useState(pairLink)
  const paired = page === 'Compare'
  const [wide, expand] = useState(false)
  const [fullList, listOnly] = useState(false)
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null)
  const say = (text: string) => setToast({ text })
  const { here, locating, problem, locate: findMe, dismiss } = useHere()
  // Orders that depend on the visitor or the weather stay out of shared links.
  const [live, setLive] = useState<'' | 'Nearest' | 'Driest weekend'>('')
  const nearest = live === 'Nearest' && !!here
  const { forecasts, pending } = useForecast(page === 'Areas' || scope?.kind === 'area', metric)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const stepped = useRef<Climb | null>(null)

  // Filters rewrite the current history entry. Moving to another page or place adds one.
  function show(next: View, mode: 'push' | 'replace' = 'replace') {
    setView(next)
    const url = address(next)
    try {
      if (mode === 'replace') history.replaceState(null, '', url)
      else if (url !== location.pathname + location.search + location.hash)
        history.pushState(null, '', url)
    } catch {
      /* Safari limits how often the address can change. The view still applies. */
    }
  }
  const update = (patch: Partial<View>) => show({ ...view, ...patch })
  const reset = () => show({ ...blank, page, sort, list: shared, done, show: part })
  function navigate(to: Page, patch: Partial<View> = {}, mode: 'push' | 'replace' = 'push') {
    show({ ...blank, sort, page: to, ...patch }, mode)
    recenter((x) => x + 1)
    expand(false)
    listOnly(false)
    setHover('')
  }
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
  const walkable = page === 'Saved' || (!!scope && page !== 'Areas')
  const onFoot = walkable && sort === walking
  // Within one area its name says nothing new, so rows name the boulder.
  const oneArea = !!scope && listed.every((c) => c.area === listed[0].area)
  const results = useMemo(() => {
    const away = (c: Climb) => (here && c.point ? distance(here, c.point) : Infinity)
    if (nearest) {
      const distances = new Map(listed.map((c) => [c, away(c)]))
      return [...listed].sort((a, b) => distances.get(a)! - distances.get(b)! || a.rank - b.rank)
    }
    const ordered = [...listed].sort((a, b) => sorts[sort](a, b) || a.rank - b.rank)
    return onFoot ? walkingOrder(ordered, here) : ordered
  }, [listed, sort, nearest, here, onFoot])
  const pairs = useMemo(() => results.filter(otherBeta), [results])
  const byArea = groupBy(results, (c) => c.area)
  const driest = live === 'Driest weekend' && !!forecasts
  if (!nearest) byArea.sort((a, b) => b[1].length - a[1].length)
  if (driest) byArea.sort((a, b) => weekendRain(forecasts[a[0]]) - weekendRain(forecasts[b[0]]))
  const focus = useMemo(() => {
    if (!listed.length || scope?.kind === 'map') return null
    if (scope || page === 'Saved' || (filtered && new Set(listed.map((c) => c.area)).size <= 4))
      return listed
    return null
  }, [listed])
  const correction = useMemo(() => {
    if (results.length || !typed) return ''
    const ids = shared ?? saved
    const pool = page === 'Saved' ? climbs.filter((c) => ids.includes(c.id)) : paired ? matches : climbs
    return suggest(typed, pool)
  }, [results])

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
    const timer = setTimeout(() => setToast(null), toast.undo ? 7000 : 3500)
    return () => clearTimeout(timer)
  }, [toast])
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
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement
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
  function play(c: Climb, replace = false, pair = paired) {
    const hash = (pair ? '#compare/' : '#climb/') + c.id
    if (!replace) history.pushState({ video: true }, '', hash)
    else history.replaceState(history.state, '', hash)
    setComparing(pair)
    watch(c)
  }
  function step(items: Climb[], n: number, pair: boolean) {
    const index = items.indexOf(now!)
    const next = index < 0 ? (n > 0 ? 0 : items.length - 1) : (index + n + items.length) % items.length
    if (!items[next]) return
    stepped.current = items[next]
    play(items[next], true, pair)
  }
  function close() {
    if (history.state?.video) history.back()
    else history.replaceState(null, '', address(view))
    watch(undefined)
  }
  function toggle(c: Climb) {
    keep(toggleSaved(marks, c.id))
    // The row disappears from this page, so offer a way back.
    if (page === 'Saved' && !shared && !now && saved.includes(c.id))
      setToast({ text: 'Removed ' + c.name, undo: () => keep(marks) })
  }
  const mark = (c: Climb) => keep(toggleSent(marks, c.id))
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
  }
  function locate(c: Climb) {
    stepped.current = null
    watch(undefined)
    navigate('Explore', { scope: { kind: 'climb', label: c.name, id: c.id } }, 'replace')
  }
  async function shareList() {
    const ids = results.map((c) => c.id)
    const link = pageLink(writeView({ ...blank, page: 'Saved', list: ids }, '').replace('?', '&'))
    if (!(await share(link, ids.length + ' climbs on Rockfolio'))) prompt('Copy this link', link)
    else if (!sharesNatively())
      say('Link to ' + ids.length + (ids.length === 1 ? ' climb' : ' climbs') + ' copied')
  }
  /** Saves stay in one browser, so this link carries all of them and which were sent. */
  async function shareMarks() {
    const sent = saved.filter((id) => isSent(marks, id))
    const own: View = { ...blank, page: 'Saved', list: saved, done: sent }
    const link = pageLink(writeView(own, '').replace('?', '&'))
    if (!(await share(link, 'My climbs on Rockfolio'))) prompt('Copy this link', link)
    else if (!sharesNatively()) say('Link copied. Open it on your other device and choose Save all.')
  }
  function saveShared() {
    keep({
      saved: [...saved, ...unsaved],
      sent: [...marks.sent, ...newlySent.filter((id) => !marks.sent.includes(id))],
    })
    const counts = [
      unsaved.length && unsaved.length + ' saved',
      newlySent.length && newlySent.length + ' marked sent',
    ]
    say(counts.filter(Boolean).join(', '))
  }
  const actions = useRef<RowActions>(null!)
  actions.current = { play, toggle, toggleSent: mark, hover: setHover }
  const isAreas = page === 'Areas'
  const listOrder = sort === walking && !onFoot ? blank.sort : sort
  const order = nearest ? 'Nearest' : isAreas ? (driest ? 'Driest weekend' : 'Most climbs') : listOrder
  const week = scope?.kind === 'area' && !isAreas ? forecasts?.[scope.label] : undefined
  const unsaved = shared?.filter((id) => !saved.includes(id)) ?? []
  const newlySent = done.filter((id) => !isSent(marks, id))
  function random() {
    const others = results.filter((c) => c !== now)
    play(others[Math.floor(Math.random() * others.length)] ?? results[0])
  }
  const tracked = page === 'Saved' && !shared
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
                href={address({ ...blank, page: p })}
                onClick={follow(() => navigate(p))}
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
                  href={'?channel=' + profile.key}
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
                placeholder="Search climbs or areas"
                aria-label="Search climbs or areas"
                value={q}
                ref={input}
                onChange={(e) => {
                  update({ q: e.target.value, scope: null })
                }}
                onFocus={() => listOnly(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    update({ q: '' })
                    e.currentTarget.blur()
                  }
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
                }}
              />
              {q ? (
                <button aria-label="Clear search" onClick={() => update({ q: '' })}>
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
                  <button onClick={() => update({ scope: null })}>
                    {scope.label}
                    <X size={14} />
                  </button>
                )}
                <button onClick={reset}>Clear filters</button>
              </div>
            )}
          </div>
          <div className="summary">
            <h1 aria-live="polite">
              {count.toLocaleString('en-US')}{' '}
              {shared ? 'shared ' : tracked && part === 'all' ? 'saved ' : ''}
              {name}
              {count === 1 ? '' : 's'}
              {tracked && (part === 'todo' ? ' to do' : part === 'sent' ? ' sent' : '')}
            </h1>
            <Dropdown
              kind="sort"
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
                    ? ['Most climbs', ...(forecasts ? ['Driest weekend'] : [])]
                    : Object.keys(sorts).filter((name) => name !== walking || walkable)),
                  'Nearest',
                ]}
                selected={order}
                choose={(next) => {
                  if (next === 'Nearest') return findMe(() => setLive('Nearest'))
                  setLive(next === 'Driest weekend' ? next : '')
                  if (!isAreas) update({ sort: next })
                }}
              />
            </Dropdown>
          </div>
          {temporary && <div className="notice">Saved for this session only. Storage is disabled.</div>}
          {tracked && (sentCount > 0 || part !== 'all') && (
            <div className="parts" role="group" aria-label="Saved climbs to show">
              {(
                [
                  ['all', 'All', saved.length],
                  ['todo', 'To do', saved.length - sentCount],
                  ['sent', 'Sent', sentCount],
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
              {shared && (unsaved.length > 0 || newlySent.length > 0) && (
                <button onClick={saveShared}>
                  <Bookmark size={16} />
                  {done.length > 0 || unsaved.length === shared.length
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
                    title="Get a link that brings your saved and sent climbs to another device"
                    onClick={shareMarks}
                  >
                    <MonitorSmartphone size={16} />
                    Other device
                  </button>
                </>
              )}
              {results.some((c) => c.point) && (
                <button
                  title="Waypoints for Gaia GPS, onX and other map apps"
                  onClick={() =>
                    download(
                      gpx(results, 'Rockfolio · ' + channel.name),
                      'rockfolio-' + channel.key + '.gpx',
                      'application/gpx+xml',
                    )
                  }
                >
                  <Download size={16} />
                  GPX
                </button>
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
            {week && <Week days={week} />}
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
                    <button onClick={() => update({ show: 'all' })}>Show all saved climbs</button>
                  </>
                ) : (
                  <>
                    <ListFilter />
                    <h2>No matching climbs</h2>
                    {correction ? (
                      <p>
                        Did you mean{' '}
                        <button onClick={() => update({ q: correction })}>{correction}</button>?
                      </p>
                    ) : (
                      <p>Try a different area, name or grade.</p>
                    )}
                    <button onClick={reset}>Clear filters</button>
                  </>
                )}
              </div>
            )}
            {isAreas
              ? byArea.map(([area, items]) => {
                  const { range, classics } = areaInfo(items)
                  return (
                    <a
                      key={area}
                      className="area"
                      href={areaLink(area)}
                      onMouseEnter={() => setHover('area-' + items[0].id)}
                      onMouseLeave={() => setHover('')}
                      onClick={follow(() =>
                        show({ ...view, page: 'Explore', scope: { kind: 'area', label: area } }, 'push'),
                      )}
                    >
                      <img
                        loading="lazy"
                        src={items[0].small}
                        style={{ objectPosition: items[0].crop }}
                        alt=""
                      />
                      <span>
                        <strong>{area}</strong>
                        <small>
                          {items[0].region && (regions[items[0].region] || items[0].region) + ' · '}
                          {items.length} climb
                          {items.length === 1 ? '' : 's'}
                          {here &&
                            items[0].point &&
                            ' · ' + distanceLabel(distance(here, items[0].point), metric)}
                        </small>
                        {(range || classics > 0) && (
                          <span className="area-stats">
                            {range && <span className="grade">{range}</span>}
                            {classics > 0 && (
                              <span className="classic">
                                🌟 {classics} Classic{classics === 1 ? '' : 's'}
                              </span>
                            )}
                          </span>
                        )}
                        {forecasts?.[area] ? (
                          <Weekend days={forecasts[area]} />
                        ) : (
                          pending && items[0].point && <span className="weekend" />
                        )}
                      </span>
                      <ChevronRight size={18} />
                    </a>
                  )
                })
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
                      spot={
                        oneArea ? c.crag || c.sector || (c.precise ? '' : 'Approximate location') : ''
                      }
                      away={here && c.point ? distanceLabel(distance(here, c.point), metric) : ''}
                      actions={actions}
                    />
                  ))}
            {isAreas && forecasts && count > 0 && <Credit />}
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
            step={(n) => step(pairs, n, true)}
            total={pairs.length}
          />
        ) : (
          <Watch
            c={now}
            close={close}
            total={results.length}
            saved={saved.includes(now.id)}
            toggle={() => toggle(now)}
            sent={isSent(marks, now.id)}
            toggleSent={() => mark(now)}
            locate={() => locate(now)}
            here={here}
            watch={(c) => {
              stepped.current = c
              play(c, true, false)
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
                onClick={() => {
                  toast.undo!()
                  setToast(null)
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

if (rightChannel()) createRoot(document.getElementById('root')!).render(<App />)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('./sw.js').catch(() => {
    /* The site works without offline support. */
  })
