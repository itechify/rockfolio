import { useEffect, useMemo, useState } from 'react'
import { Timer, ChevronRight } from 'lucide-react'
import { channel, climbs, groupBy, type Climb } from './catalog'
import { isSent, removeRecordedSend, toggleSent, type useMarks, type Marks } from './marks'
import { remember } from './address'
import {
  syncSend,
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

export function useSession(keep: ReturnType<typeof useMarks>['keep']) {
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
  function pin(item: Session, pin?: Session['pin']) {
    const latest = temporary ? shelf : read()
    save({
      ...latest,
      finished: latest.finished.map((day) => (day.started === item.started ? { ...day, pin } : day)),
    })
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
    if (day.ended === undefined) save({ ...latest, active: day })
    else if (day.ids.length) save({ finished: [day, ...latest.finished] })
    else {
      save({ finished: latest.finished })
      history.back()
    }
    return day
  }
  // The viewer can be previewing a different stop, or the session can be minimized.
  // Only credit Undo when it restores an ascent removed from this same session.
  function edit(video: string, change: (marks: Marks) => Marks, credit = false) {
    let removed = false
    keep((before) => {
      const after = change(before)
      if (!active || before === after) return after
      const latest = temporary ? shelf : read()
      if (latest.active?.started === active.started) {
        const day = syncSend(latest.active, video, before, after, credit)
        if (day !== latest.active) {
          removed = before.sent.includes(video) && !after.sent.includes(video)
          save({ ...latest, active: day })
        }
      }
      return after
    })
    return removed
  }
  function send(c: Climb) {
    if (!active || active.started !== selected || active.current !== c.id) return
    const sent = active.entries[c.id]?.sent
    if (sent === true) dispatch({ type: 'clearLegacy' })
    else if (sent) edit(sent.owner, (marks) => removeRecordedSend(marks, sent.owner, sent.day))
    else edit(c.id, (marks) => (isSent(marks, c.id) ? marks : toggleSent(marks, c.id)), true)
  }
  const walk = useMemo(() => {
    if (!active) return []
    const byId = new Map(climbs.map((c) => [c.id, c]))
    return active.ids.map((id) => byId.get(id)!)
  }, [active])
  const shown = active?.started === selected ? active : finished.find((day) => day.started === selected)
  return {
    active,
    walk,
    finished,
    shown,
    start,
    open,
    dispatch,
    pin,
    send,
    edit,
    temporary,
    leave: () => select(undefined),
    close: () => history.back(),
  }
}

export function SessionPill({ active, resume }: { active: Session; resume: () => void }) {
  return (
    <button className="primary session-pill" onClick={resume}>
      <Timer size={18} />
      <span>Resume {active.area}</span> · {active.ids.indexOf(active.current) + 1}/{active.ids.length}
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
      <button className="primary" onClick={() => start(list)}>
        <Timer size={18} />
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

/** A pin belongs to one outing. Keep its selection and order separate from ordinary bookmarks. */
export function PinnedProjects({ finished, active, start, open }: ReturnType<typeof useSession>) {
  return finished.map((day) => {
    const pin = day.pin
    if (!pin) return null
    return (
      <div className="session-start session-pinned" key={day.started}>
        <button onClick={() => open(day)}>
          <strong>{pin.name}</strong>
          <span>
            {day.area} · {pin.ids.length} {pin.ids.length === 1 ? 'project' : 'projects'}
          </span>
        </button>
        {!active && (
          <button onClick={() => start(pin.ids.map((id) => climbs.find((c) => c.id === id)!))}>
            <Timer size={16} />
            Start list
          </button>
        )}
      </div>
    )
  })
}
