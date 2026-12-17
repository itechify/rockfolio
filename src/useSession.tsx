import { useEffect, useState } from 'react'
import { Timer, ChevronRight } from 'lucide-react'
import { channel, climbs, groupBy, type Climb } from './catalog'
import { remember } from './address'
import {
  sessionClimbs,
  startSession,
  restoreSession,
  reduceSession,
  type Action,
  type Session,
} from './session'
import './sessionTools.css'

const key = 'rockfolio:' + channel.handle + ':sessions'
type Shelf = { active?: Session; finished: Session[] }

function read(): Shelf {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (stored) {
      const known = new Set(climbs.map((c) => c.id))
      const active = restoreSession(stored.active, known)
      const finished = Array.isArray(stored.finished)
        ? stored.finished.flatMap((value: unknown) => {
            const item = restoreSession(value, known)
            return item?.ended !== undefined ? [item] : []
          })
        : []
      return { active: active?.ended === undefined ? active : undefined, finished }
    }
  } catch {
    /* Storage may be disabled. */
  }
  return { finished: [] }
}

export function useSession() {
  const [shelf, setShelf] = useState(read)
  const [temporary, setTemporary] = useState(false)
  const [selected, select] = useState<number | undefined>(() => history.state?.session)
  const { active, finished } = shelf
  useEffect(() => {
    const back = () => select(history.state?.session)
    const refresh = () => {
      if (!temporary) setShelf(read())
    }
    const change = (e: StorageEvent) => {
      if (!e.key || e.key === key) refresh()
    }
    window.addEventListener('popstate', back)
    window.addEventListener('storage', change)
    window.addEventListener('pageshow', refresh)
    return () => {
      window.removeEventListener('popstate', back)
      window.removeEventListener('storage', change)
      window.removeEventListener('pageshow', refresh)
    }
  }, [temporary])
  function save(next: Shelf) {
    setShelf(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
      setTemporary(false)
    } catch {
      setTemporary(true)
    }
  }
  function open(item: Session) {
    // Private progress stays out of links. Back minimizes the session.
    remember('push', location.href, { ...history.state, session: item.started })
    select(item.started)
  }
  function start(items: Climb[]) {
    const latest = temporary ? shelf : read()
    if (latest.active) {
      setShelf(latest)
      return open(latest.active)
    }
    const day = startSession(items, Date.now())
    save({ ...latest, active: day })
    open(day)
  }
  function dispatch(action: Action) {
    const latest = temporary ? shelf : read()
    if (
      !latest.active ||
      latest.active.started !== selected ||
      latest.active.current !== active?.current
    ) {
      setShelf(latest)
      return
    }
    const day = reduceSession(latest.active, action)
    save(day.ended === undefined ? { ...latest, active: day } : { finished: [day, ...latest.finished] })
    return day
  }
  const shown = active?.started === selected ? active : finished.find((day) => day.started === selected)
  return {
    active,
    finished,
    shown,
    start,
    open,
    dispatch,
    temporary,
    leave: () => select(undefined),
    close: () => history.back(),
  }
}

export function SessionPill({ active, resume }: { active: Session; resume: () => void }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10000)
    return () => clearInterval(timer)
  }, [])
  return (
    <button className="session-pill" onClick={resume}>
      <Timer size={17} />
      Session in progress · {Math.max(0, Math.floor((now - active.started) / 60000))} min{' '}
      <ChevronRight size={16} />
    </button>
  )
}

export function StartSession({
  items,
  start,
  saved = false,
}: {
  items: Climb[]
  start: (items: Climb[]) => void
  saved?: boolean
}) {
  const [chosen, choose] = useState('')
  if (!items.length) return null
  const groups = groupBy(sessionClimbs(items), (c) => c.area)
  const [area, list] = groups.find(([name]) => name === chosen) ?? groups[0]
  return (
    <div className="session-start">
      <button onClick={() => start(list)}>
        <Timer size={17} />
        Start session
      </button>
      {groups.length > 1 ? (
        <select aria-label="Session area" value={area} onChange={(e) => choose(e.target.value)}>
          {groups.map(([name, rows]) => (
            <option key={name} value={name}>
              {name} · {rows.length} to do
            </option>
          ))}
        </select>
      ) : (
        <span>
          {list.length} {saved ? 'to do' : list.length === 1 ? 'climb' : 'climbs'}
        </span>
      )}
    </div>
  )
}
