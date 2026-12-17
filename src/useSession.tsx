import { useEffect, useMemo, useRef, useState } from 'react'
import { Timer, ChevronDown, ChevronRight } from 'lucide-react'
import { channel, climbs, groupBy, type Climb } from './catalog'
import {
  recordSend,
  removeRecordedSend,
  today,
  undoCorrection,
  undoDraft,
  type useMarks,
  type Marks,
} from './marks'
import { remainingProjects } from './sessionStops'
import { remember } from './address'
import {
  correctSession,
  adjustAttempts,
  otherCredits,
  undoSessionSend,
  finishedSession,
  syncSend,
  samePlan,
  joinGroup,
  type Group,
  sessionClimbs,
  startSession,
  restoreSession,
  reduceSession,
  type Action,
  type Session,
} from './session'
import { Prepare } from './Offline'
import { PinnedStart } from './Warmup'
import './sessionTools.css'

const key = 'rockfolio:' + channel.handle + ':sessions'
type Shelf = { active?: Session; finished: Session[] }

function outings({ finished, active }: Shelf) {
  return active ? [...finished, active] : finished
}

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

export function useSession(keep: ReturnType<typeof useMarks>['keep'], marks: Marks) {
  const [shelf, setShelf] = useState(read)
  const unstored = useRef<Shelf | null>(null)
  const [temporary, setTemporary] = useState(false)
  const [selected, select] = useState<number | undefined>(() => history.state?.session)
  const { active } = shelf
  const finished = useMemo(
    () => shelf.finished.map((day) => finishedSession(day, marks)),
    [shelf.finished, marks],
  )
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
      unstored.current = null
      setTemporary(false)
    } catch {
      unstored.current = next
      setTemporary(true)
    }
  }
  function open(item: Session) {
    // Private progress stays out of links. Back minimizes the session.
    remember('push', location.href, { ...history.state, session: item.started })
    select(item.started)
  }
  function start(
    items: Climb[],
    circuit?: { stops: NonNullable<Session['stops']>; finish?: number; group: Group; meet?: number },
    quick?: Session['quick'],
  ) {
    const latest = unstored.current ?? read()
    if (latest.active && latest.active.started !== circuit?.finish) {
      setShelf(latest)
      if (samePlan(latest.active, items)) {
        if (circuit && latest.active.started === active?.started) {
          const day = joinGroup(
            { ...latest.active, stops: latest.active.group ? latest.active.stops : circuit.stops },
            circuit.group,
            circuit.meet,
          )
          save({ ...latest, active: day })
          open(day)
        } else open(latest.active)
      }
      return
    }
    const time = Date.now()
    const previous = latest.active && reduceSession(latest.active, { type: 'end', time })
    const initial = startSession(items, time, circuit?.stops)
    const day = circuit ? joinGroup(initial, circuit.group, circuit.meet) : { ...initial, quick }
    save({
      finished: previous?.ids.length ? [previous, ...latest.finished] : latest.finished,
      active: day,
    })
    open(day)
    return day
  }
  function pin(item: Session, pin?: Session['pin']) {
    const latest = unstored.current ?? read()
    save({
      ...latest,
      finished: latest.finished.map((day) => {
        if (day.started !== item.started) return day
        // Pinning a corrected attempt makes it a project on the next reload too.
        const entries = { ...day.entries }
        for (const id of pin?.ids ?? []) if (!item.entries[id]?.sent) entries[id] = item.entries[id]
        return { ...day, entries, pin }
      }),
    })
  }
  function dispatch(action: Action) {
    const latest = unstored.current ?? read()
    if (
      !latest.active ||
      latest.active.started !== selected ||
      latest.active.current !== active?.current
    ) {
      setShelf(latest)
      return
    }
    const day = reduceSession(latest.active, action)
    if (action.type === 'undoAttempt' && day !== latest.active) {
      const at = latest.active.entries[day.current].drafts?.at(-1)
      if (at != null) keep((current) => undoDraft(current, day.current, at))
    }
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
      const latest = unstored.current ?? read()
      if (latest.active?.started === active.started) {
        const day = syncSend(latest.active, video, before, after, credit)
        if (day !== latest.active) {
          removed = latest.active.ids.some(
            (id) => latest.active!.entries[id]?.sent && !day.entries[id]?.sent,
          )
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
    else edit(c.id, (marks) => recordSend(marks, c.id, today()), true)
  }
  function adjust(id: string, delta: -1 | 1) {
    const latest = unstored.current ?? read()
    save({
      ...latest,
      finished: latest.finished.map((day) =>
        day.started === selected ? adjustAttempts(day, marks, id, delta) : day,
      ),
    })
  }
  function correct(id: string, moveFrom?: number[]) {
    let undo: (() => void) | undefined
    keep((before) => {
      const latest = unstored.current ?? read()
      const original = latest.finished.find((day) => day.started === selected)
      if (!original) return before
      const result = correctSession(original, before, id, outings(latest), moveFrom)
      if (!result) return before
      const changes = [{ outing: original, key: id, next: result.session }, ...result.moved]
      save({
        ...latest,
        finished: latest.finished.map(
          (day) => changes.find(({ outing }) => outing === day)?.next ?? day,
        ),
      })
      undo = () =>
        keep((current) => {
          const stored = unstored.current ?? read()
          save({
            ...stored,
            finished: stored.finished.map((day) => {
              const change = changes.find(({ outing }) => outing.started === day.started)
              return change ? undoSessionSend(day, change.outing, change.key) : day
            }),
          })
          return undoCorrection(current, before, result.marks, result.owner)
        })
      return result.marks
    })
    return undo
  }
  const walk = useMemo(() => {
    if (!active) return []
    const byId = new Map(climbs.map((c) => [c.id, c]))
    return (active.group?.mine ?? active.ids).map((id) => byId.get(id)!)
  }, [active])
  const shown = active?.started === selected ? active : finished.find((day) => day.started === selected)
  return {
    active,
    walk,
    finished,
    shown,
    start,
    startQuick: (items: Climb[], plan: NonNullable<Session['quick']>) => !!start(items, undefined, plan),
    open,
    dispatch,
    pin,
    send,
    correct,
    adjust,
    credits: (day: Session, id: string) => otherCredits(day, id, outings(shelf)),
    edit,
    temporary,
    leave: () => select(undefined),
    close: () => history.back(),
  }
}

export function SessionPill({ active, resume }: { active: Session; resume: () => void }) {
  const ids = active.group?.mine ?? active.ids
  const progress = ids.includes(active.current)
    ? ids.indexOf(active.current) + 1 + '/' + ids.length
    : 'Stop ' + ((active.stops?.findIndex((s) => s.ids.includes(active.current)) ?? 0) + 1)
  return (
    <button
      className="primary session-pill"
      aria-label={'Resume ' + active.area + ' · ' + progress}
      onClick={resume}
    >
      <Timer size={18} />
      <span>
        <span className="resume-verb">Resume </span>
        {active.area}
      </span>{' '}
      · {progress}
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
      {groups.length > 1 ? (
        <label className="session-area">
          <span aria-hidden="true">
            {area}
            <small>{list.length} to do</small>
          </span>
          <ChevronDown size={16} />
          <select aria-label="Session area" value={area} onChange={(e) => choose(e.target.value)}>
            {groups.map(([name, rows]) => (
              <option key={name} value={name}>
                {name} · {rows.length} to do
              </option>
            ))}
          </select>
        </label>
      ) : saved ? (
        <strong>{area}</strong>
      ) : (
        <span>
          {list.length} {list.length === 1 ? 'climb' : 'climbs'}
        </span>
      )}
      <button className="primary" onClick={() => start(list)}>
        <Timer size={18} />
        Start session
      </button>
      {saved && (
        <Prepare
          compact
          items={groups.length > 1 ? items.filter((c) => c.area === area) : items}
          allAreas={groups.length > 1 ? items : undefined}
        />
      )}
    </div>
  )
}

/** A pin belongs to one outing. Keep its selection and order separate from ordinary bookmarks. */
export function PinnedProjects({
  finished,
  active,
  start,
  open,
  marks,
}: ReturnType<typeof useSession> & { marks: Marks }) {
  return finished.map((day) => {
    const pin = day.pin
    if (!pin) return null
    const remaining = remainingProjects(pin.ids, marks)
    return (
      <PinnedStart key={day.started} ids={active ? [] : remaining} marks={marks} start={start}>
        <button onClick={() => open(day)}>
          <strong>{pin.name}</strong>
          <span>
            {day.area} ·{' '}
            {remaining.length ? remaining.length + ' of ' + pin.ids.length + ' to do' : 'Complete'}
          </span>
        </button>
      </PinnedStart>
    )
  })
}
