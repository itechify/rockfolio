import { createRoot } from 'react-dom/client'
import { useState, useEffect, useMemo, useRef, lazy, Suspense, type ReactNode } from 'react'
import {
  ArrowDownWideNarrow,
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  Link2,
  MapPin,
  MapPinned,
  Mountain,
  Play,
  Search,
  Shuffle,
  Star,
  X,
  ListFilter,
  Map as MapIcon,
  List,
  BarChart3,
  CirclePlay,
  Columns2,
} from 'lucide-react'
import {
  type Climb,
  areaInfo,
  climbs,
  channel,
  channels,
  portfolios,
  otherBeta,
  locationName,
  ratingName,
  normalize,
  duration,
  groupBy,
  regions,
} from './catalog'
import { type Cluster } from './geo'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/manrope'
import { Compare } from './Compare'
import './app.css'
import './compare.css'

const MapView = lazy(() => import('./MapView').then((module) => ({ default: module.MapView })))

document.title = 'Rockfolio · ' + channel.name
const pages = ['Explore', 'Areas', 'Compare', 'Saved'] as const
type Page = (typeof pages)[number]
const compare: Record<string, (a: Climb, b: Climb) => number> = {
  Featured: (a, b) => a.rank - b.rank,
  Newest: (a, b) => a.position - b.position,
  'Highest rated': (a, b) => (b.rating ?? -1) - (a.rating ?? -1),
  Hardest: (a, b) => (b.difficulty ?? -2) - (a.difficulty ?? -2),
  Easiest: (a, b) => (a.difficulty ?? 99) - (b.difficulty ?? 99),
  'Name (A–Z)': (a, b) => a.name.localeCompare(b.name),
}
const sorts = Object.keys(compare)
const grades = [...new Set(climbs.flatMap((c) => c.filters))].sort((a, b) => {
  const kind = (v: string) =>
    v === 'V-Easy' ? 0 : /^V\d/.test(v) ? 1 : v.startsWith('V-') ? 2 : v === 'Ungraded' ? 4 : 3
  return kind(a) - kind(b) || a.localeCompare(b, 'en', { numeric: true })
})
const types = [...new Set(climbs.map((c) => c.type))].sort()
const allRatings = [-1, 4, 3, 2, 1, 0, null].filter(
  (n) => n === -1 || climbs.some((c) => c.rating === n),
)
const storageKey = 'rockfolio:' + channel.handle
const getSaved = (): string[] => {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    if (Array.isArray(stored)) return stored.filter((id) => climbs.some((c) => c.id === id))
  } catch {
    /* Local storage may be disabled. */
  }
  return []
}
function Rating({ value }: { value: number | null }) {
  if (value === null) return <span className="unrated">Unrated</span>
  if (value === 4)
    return (
      <span className="classic">
        <span aria-hidden="true">🌟</span> Classic
      </span>
    )
  if (value === 0) return <span className="unrated">No stars</span>
  return (
    <span className="stars" aria-label={ratingName(value)}>
      {Array.from({ length: value }, (_, i) => (
        <Star key={i} size={15} fill="currentColor" strokeWidth={1.5} />
      ))}
    </span>
  )
}
function Dropdown({
  label,
  children,
  kind = '',
  active = false,
}: {
  label: ReactNode
  children: ReactNode
  kind?: string
  active?: boolean
}) {
  const [open, set] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  return (
    <div
      className={'dropdown ' + kind}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          set(false)
          btn.current?.focus()
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set(false)
      }}
    >
      <button
        ref={btn}
        aria-label={kind === 'profile' ? 'Switch Rockfolio, current channel ' + channel.name : undefined}
        className={'toggle ' + (active ? 'applied' : '')}
        aria-expanded={open}
        onClick={() => set(!open)}
      >
        {label}
        <ChevronDown size={15} />
      </button>
      {open && (
        <div
          className="popover"
          onClick={(e) => {
            if ((e.target as Element).closest('button,a')) set(false)
          }}
        >
          {children}
        </div>
      )}
    </div>
  )
}
function Options({
  values,
  selected,
  choose,
}: {
  values: string[]
  selected: string
  choose: (s: string) => void
}) {
  return values.map((label, i) => (
    <button
      key={label}
      aria-pressed={selected === label}
      onClick={() => choose(i === 0 && label.startsWith('All ') ? '' : label)}
    >
      {label}
      {selected === label && <Check size={16} />}
    </button>
  ))
}

type SaveProps = { saved: boolean; toggle: () => void }
function SaveButton({ c, saved, toggle, large = false }: SaveProps & { c: Climb; large?: boolean }) {
  return (
    <button
      className={'save ' + (saved ? 'marked' : '')}
      aria-label={(saved ? 'Unsave ' : 'Save ') + c.name}
      title={saved ? 'Remove from saved' : 'Save climb'}
      aria-pressed={saved}
      onClick={toggle}
    >
      <Bookmark size={19} fill={saved ? 'currentColor' : 'none'} />
      {large && (saved ? 'Saved' : 'Save')}
    </button>
  )
}
function Watch({
  c,
  saved,
  toggle,
  close,
  step,
  total,
  locate,
  comparePair,
}: SaveProps & {
  c: Climb
  close: () => void
  step: (by: number) => void
  total: number
  locate: () => void
  comparePair: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [shared, setShared] = useState(false)
  const [manual, setManual] = useState(false)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    setShared(false)
    setManual(false)
  }, [c])
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.href)
      setShared(true)
    } catch {
      setManual(true)
    }
  }
  const alternate = otherBeta(c)
  const guide = c.guide.includes('openbeta.io')
    ? 'OpenBeta'
    : c.guide.includes('mountainproject')
      ? 'Mountain Project'
      : c.guide.includes('kaya')
        ? 'KAYA'
        : 'theCrag'
  return (
    <dialog
      aria-label={c.name + ' beta video'}
      ref={ref}
      className={c.short ? 'short' : 'landscape'}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      onKeyDown={(e) => {
        if (total < 2) return
        if (e.key === 'ArrowRight') step(1)
        if (e.key === 'ArrowLeft') step(-1)
      }}
    >
      <div className="watch">
        <button className="close" onClick={close} aria-label="Close video">
          <X />
        </button>
        <div className="player">
          <iframe
            key={c.id}
            title={c.title}
            src={
              'https://www.youtube-nocookie.com/embed/' + c.videoId + '?autoplay=1&playsinline=1&rel=0'
            }
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
        <div className="details">
          <div className="author">
            <img src={channel.avatar} alt="" />
            {channel.name}
          </div>
          <h1>{c.name}</h1>
          <div className="meta">
            {c.grade && (
              <span className="grade" title={c.guideGrade ? 'Grade from climbing guide' : undefined}>
                {c.grade}
              </span>
            )}
            <Rating value={c.rating} />
            <span className="discipline">
              {c.type}
              {c.guideGrade ? ' · Grade from ' + guide : ''}
            </span>
          </div>
          {alternate && (
            <button className="compare-link" onClick={comparePair}>
              <Columns2 size={18} />
              Compare with {alternate.channel.name}
              <ChevronRight size={16} />
            </button>
          )}
          <button className="location" onClick={locate} disabled={!c.point}>
            <MapPin size={18} />
            <span>
              {locationName(c)}
              <small>
                {[
                  c.sector,
                  c.crag,
                  c.creatorPoint
                    ? 'Channel coordinates'
                    : c.point
                      ? c.precise
                        ? 'Guide location'
                        : 'Approximate area'
                      : 'No map location',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </span>
            {c.point && <ChevronRight size={16} />}
          </button>
          <div className="actions">
            <SaveButton c={c} saved={saved} toggle={toggle} large />
            <button onClick={copy}>
              {shared ? <Check size={17} /> : <Link2 size={17} />}
              {shared ? 'Copied' : 'Copy link'}
            </button>
          </div>
          {manual && (
            <input
              aria-label="Climb link"
              readOnly
              value={location.href}
              onFocus={(e) => e.target.select()}
            />
          )}
          <a href={'https://www.youtube.com/watch?v=' + c.videoId} target="_blank" rel="noreferrer">
            <CirclePlay size={17} />
            Watch on YouTube
            <ArrowUpRight size={15} />
          </a>
          {c.guide && (
            <a href={c.guide} target="_blank" rel="noreferrer">
              <Mountain size={17} />
              {guide}
              <ArrowUpRight size={15} />
            </a>
          )}
          {alternate && (
            <a
              className="other-beta"
              href={'?channel=' + alternate.channel.key + '#climb/' + alternate.climb.id}
            >
              <img src={alternate.channel.avatar} alt="" />
              <span>
                Also filmed by <b>{alternate.channel.name}</b>
              </span>
              <ChevronRight size={15} />
            </a>
          )}
          <div className="next">
            <button disabled={total < 2} onClick={() => step(-1)}>
              <ChevronLeft size={17} />
              Previous
            </button>
            <button disabled={total < 2} onClick={() => step(1)}>
              Next climb
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      </div>
    </dialog>
  )
}
function linked() {
  const [mode, id] = location.hash.split('/')
  if (mode !== '#climb' && mode !== '#compare') return
  return climbs.find((c) => c.id === id)
}
function pairLink() {
  return location.hash === '#compare' || location.hash.startsWith('#compare/')
}
function App() {
  const [home, recenter] = useState(0)
  const [page, setPage] = useState<Page>(pairLink() ? 'Compare' : 'Explore')
  const [q, query] = useState('')
  const [grade, gradeSet] = useState('')
  const [rating, rate] = useState<number | null>(-1)
  const [limit, setLimit] = useState(150)
  const [type, kind] = useState('')
  const [sort, order] = useState(sorts[0])
  const [scope, scopeSet] = useState<Pick<Cluster, 'label' | 'items'> | null>(null)
  const [hover, setHover] = useState('')
  const [saved, save] = useState(getSaved)
  const [now, watch] = useState(linked)
  const [comparing, setComparing] = useState(pairLink)
  const paired = page === 'Compare'
  const [wide, expand] = useState(false)
  const [fullList, listOnly] = useState(false)
  const [temporary, temp] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const reset = () => {
    query('')
    gradeSet('')
    rate(-1)
    kind('')
    scopeSet(null)
  }
  function navigate(p: Page) {
    if (!linked())
      history.replaceState(
        null,
        '',
        location.pathname + location.search + (p === 'Compare' ? '#compare' : ''),
      )
    reset()
    recenter((x) => x + 1)
    setPage(p)
    expand(false)
    listOnly(false)
    setHover('')
  }
  const filtered = !!(grade || type || q || rating !== -1 || scope)
  const results = useMemo(() => {
    const words = normalize(q).split(/\s+/)
    return (scope?.items ?? climbs)
      .filter(
        (c) =>
          (page !== 'Saved' || saved.includes(c.id)) &&
          (!paired || otherBeta(c)) &&
          (!grade || c.filters.includes(grade)) &&
          (rating === -1 || c.rating === rating) &&
          (!type || c.type === type) &&
          words.every((w) => c.search.includes(w)),
      )
      .sort((a, b) => compare[sort](a, b) || a.rank - b.rank)
  }, [page, scope, grade, rating, type, q, sort, saved])
  const matches = useMemo(() => climbs.filter(otherBeta), [])
  const pairs = useMemo(() => results.filter(otherBeta), [results])
  const byArea = groupBy(results, (c) => c.area).sort((a, b) => b[1].length - a[1].length)
  const focus = useMemo(() => {
    if (!results.length) return null
    if (scope?.label === 'Map view') return null
    if (scope || page === 'Saved' || (filtered && new Set(results.map((c) => c.area)).size <= 4))
      return results
    return null
  }, [scope, page, filtered, results])
  useEffect(() => {
    setLimit(150)
    list.current?.scrollTo(0, 0)
  }, [q, grade, rating, type, page, scope, sort])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.key === '/' && !linked() && document.activeElement !== input.current) {
        e.preventDefault()
        expand(false)
        listOnly(true)
        input.current?.focus()
      }
      if (e.key === 'Escape' && !linked() && document.activeElement === input.current) {
        query('')
        input.current?.blur()
      }
    }
    const change = () => {
      watch(linked())
      setComparing(pairLink())
    }
    window.addEventListener('keydown', keys)
    window.addEventListener('hashchange', change)
    return () => {
      window.removeEventListener('keydown', keys)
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
    if (items[next]) play(items[next], true, pair)
  }
  function close() {
    if (history.state?.video) history.back()
    else history.replaceState(null, '', location.pathname + location.search + (paired ? '#compare' : ''))
    watch(undefined)
  }
  function toggle(c: Climb) {
    const next = saved.includes(c.id) ? saved.filter((id) => id !== c.id) : [...saved, c.id]
    save(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      temp(true)
    }
  }
  function select(group: Pick<Cluster, 'label' | 'items'>, force = false) {
    setHover('')
    if (group.items.length === 1 && !force) {
      play(group.items[0])
      return
    }
    if (page === 'Areas') setPage('Explore')
    if (scope && scope.items.length === group.items.length && !force) {
      play(group.items[0])
      return
    }
    const grouped = !force && group.items.some((c) => c.area !== group.label)
    const areaItems = climbs.filter((c) => (grouped ? c.group === group.label : c.area === group.label))
    scopeSet(
      (force || !scope) && areaItems.length && group.items.every((c) => areaItems.includes(c))
        ? { ...group, items: areaItems }
        : group,
    )
    expand(false)
    listOnly(false)
  }
  function locate(c: Climb) {
    close()
    navigate('Explore')
    scopeSet({ label: c.name, items: [c] })
  }
  const isAreas = page === 'Areas'
  const random = () => play(results[Math.floor(Math.random() * results.length)])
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
              <button key={p} onClick={() => navigate(p)} aria-current={page === p ? 'page' : undefined}>
                <Icon size={18} />
                {p}
                {p === 'Saved' && saved.length > 0 && <small>{saved.length}</small>}
              </button>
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
              navigate('Explore')
              rate(4)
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
                  query(e.target.value)
                  scopeSet(null)
                }}
                onFocus={() => listOnly(true)}
              />
              {q ? (
                <button aria-label="Clear search" onClick={() => query('')}>
                  <X size={16} />
                </button>
              ) : (
                <kbd>/</kbd>
              )}
            </div>
            <div className="buttons">
              <Dropdown
                active={!!grade}
                kind="grade-filter"
                label={
                  <>
                    <BarChart3 />
                    {grade || 'Grade'}
                  </>
                }
              >
                <div className="grades">
                  <Options
                    values={[
                      'All grades',
                      ...grades.filter((g) => !paired || matches.some((c) => c.filters.includes(g))),
                    ]}
                    selected={grade || 'All grades'}
                    choose={gradeSet}
                  />
                </div>
              </Dropdown>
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
                      onClick={() => rate(n)}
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
                    choose={kind}
                  />
                </Dropdown>
              )}
            </div>
            {filtered && (
              <div className="reset">
                {scope && (
                  <button onClick={() => scopeSet(null)}>
                    {scope.label}
                    <X size={14} />
                  </button>
                )}
                <button onClick={reset}>Clear filters</button>
              </div>
            )}
          </div>
          <div className="summary">
            <h2 aria-live="polite">
              {count.toLocaleString('en-US')} {page === 'Saved' ? 'saved ' : ''}
              {name}
              {count === 1 ? '' : 's'}
            </h2>
            {!isAreas ? (
              <Dropdown
                kind="sort"
                label={
                  <>
                    <ArrowDownWideNarrow size={17} />
                    {sort}
                  </>
                }
              >
                <Options values={sorts} selected={sort} choose={order} />
              </Dropdown>
            ) : (
              <span>Most climbs first</span>
            )}
          </div>
          {temporary && <div className="notice">Saved for this session only. Storage is disabled.</div>}
          <div
            ref={list}
            className="results"
            onScroll={(e) => {
              const el = e.currentTarget
              if (limit < results.length && el.scrollHeight - el.scrollTop - el.clientHeight < 700)
                setLimit((n) => n + 100)
            }}
          >
            {!count && (
              <div className="empty">
                {page === 'Saved' && !saved.length ? (
                  <>
                    <Bookmark />
                    <h3>Save your next climb</h3>
                    <p>Use the bookmark beside a climb to keep it here on this device.</p>
                    <button onClick={() => navigate('Explore')}>Explore climbs</button>
                  </>
                ) : (
                  <>
                    <ListFilter />
                    <h3>No matching climbs</h3>
                    <p>Try a different area, name or grade.</p>
                    <button onClick={reset}>Clear filters</button>
                  </>
                )}
              </div>
            )}
            {isAreas
              ? byArea.map(([area, items]) => {
                  const { range, classics } = areaInfo(items)
                  return (
                    <button
                      key={area}
                      className="area"
                      onMouseEnter={() => setHover(items[0].id)}
                      onMouseLeave={() => setHover('')}
                      onClick={() => select({ label: area, items }, true)}
                    >
                      <img src={items[0].thumb} style={{ objectPosition: items[0].crop }} alt="" />
                      <span>
                        <strong>{area}</strong>
                        <small>
                          {items[0].region && (regions[items[0].region] || items[0].region) + ' · '}
                          {items.length} climb
                          {items.length === 1 ? '' : 's'}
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
                      </span>
                      <ChevronRight size={18} />
                    </button>
                  )
                })
              : results.slice(0, limit).map((c) => (
                  <article
                    key={c.id}
                    className={hover === c.id || hover === 'pin-' + c.id ? 'over' : ''}
                    onMouseEnter={() => setHover(c.id)}
                    onMouseLeave={() => setHover('')}
                  >
                    <button
                      className="row"
                      onClick={() => play(c)}
                      aria-label={
                        (paired ? 'Compare ' : 'Watch ') + c.name + ' ' + c.grade + ' in ' + c.area
                      }
                    >
                      <span className={'thumbnail' + (paired ? ' split' : '')}>
                        <img src={c.thumb} style={{ objectPosition: c.crop }} alt="" loading="lazy" />
                        {paired ? (
                          <img
                            src={otherBeta(c)!.climb.thumb}
                            style={{ objectPosition: otherBeta(c)!.climb.crop }}
                            alt=""
                            loading="lazy"
                          />
                        ) : (
                          <span>
                            <Play size={10} fill="white" />
                            {duration(c.seconds)}
                          </span>
                        )}
                      </span>
                      <span className="info">
                        <strong>{c.name}</strong>
                        <span className="place">
                          <MapPin size={14} />
                          {locationName(c)}
                        </span>
                        <span className="meta">
                          {c.grade ? (
                            <span
                              className="grade"
                              title={c.guideGrade ? 'Grade from climbing guide' : undefined}
                            >
                              {c.grade}
                            </span>
                          ) : (
                            <span className="discipline">{c.type}</span>
                          )}
                          <Rating value={c.rating} />
                        </span>
                      </span>
                    </button>
                    <SaveButton c={c} saved={saved.includes(c.id)} toggle={() => toggle(c)} />
                    {!paired && otherBeta(c) && (
                      <button
                        className="compare-row"
                        title="Compare both videos"
                        aria-label={'Compare beta for ' + c.name}
                        onClick={() => play(c, false, true)}
                      >
                        <Columns2 size={18} />
                      </button>
                    )}
                  </article>
                ))}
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
            searchView={(items) => {
              scopeSet({ label: 'Map view', items })
              expand(false)
              setHover('')
            }}
            keepView={scope?.label === 'Map view'}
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
            locate={() => locate(now)}
            comparePair={() => play(now, true, true)}
            step={(n) => step(results, n, false)}
          />
        ))}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
